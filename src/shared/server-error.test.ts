import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryObserver } from "@tanstack/react-query";
import {
  classifyServerError,
  createServerError,
  isNonRetryableServerError,
  readServerErrorResponse,
  serverErrorDetail,
  serverErrorHeader,
  serverErrorNotice,
  serverErrorResponse,
  serverErrors,
  type ServerErrorInfo,
} from "./server-error.ts";
import {
  createQueryClient,
  getServiceError,
  isServiceUnavailable,
  patiently,
  probeImageError,
  recordServerError,
  recordServerResponse,
  resetServiceError,
  serviceErrorQueryKey,
  shouldRetryServerQuery,
} from "./query-client.ts";

test("classifyServerError detects Cloudflare D1 limits, 503 outages, and 500s", () => {
  const dbLimitSamples = [
    new Error(
      "D1_ERROR: You have exceeded your daily row read limit on D1's free tier",
    ),
    new Error(
      "D1's free tier daily row write quota has been exceeded for this account",
    ),
    new Error("D1_ERROR: exceeded maximum DB size (500 MB)"),
    new Error("database or disk is full: SQLITE_FULL"),
    // Drizzle wraps D1 errors in a DrizzleQueryError with the D1 message on `cause`.
    new Error("Failed query: select * from users", {
      cause: new Error(
        "D1_ERROR: D1's free tier daily row read limit exceeded",
      ),
    }),
    createServerError("db-limit"),
  ];

  for (const error of dbLimitSamples) {
    const info = classifyServerError(error);
    assert.equal(info?.code, "db-limit", String(error));
    assert.equal(info?.retryable, false);
    assert.equal(isNonRetryableServerError(error), true);
  }

  const unavailableSamples = [
    new Error("D1_ERROR: database is temporarily unavailable"),
    Object.assign(new Error("Service unavailable"), { status: 503 }),
    createServerError("service-unavailable"),
  ];
  for (const error of unavailableSamples) {
    const info = classifyServerError(error);
    assert.equal(info?.code, "service-unavailable", String(error));
    assert.equal(info?.retryable, false);
  }

  const serverErrorSamples = [
    Object.assign(new Error("Boom"), { status: 500 }),
    Object.assign(new Error("Bad gateway"), { status: 502 }),
    createServerError("server-error"),
  ];
  for (const error of serverErrorSamples) {
    const info = classifyServerError(error);
    assert.equal(info?.code, "server-error", String(error));
    assert.equal(info?.retryable, true);
    assert.equal(isNonRetryableServerError(error), false);
  }

  const domainSamples = [
    new Error("Not logged in"),
    new Error("Too many requests"),
    new Error("Too many characters"),
    new Error("No room"),
    new Error("SQLITE_CONSTRAINT_UNIQUE"),
    Object.assign(new Error("Bad request"), { status: 400 }),
    null,
    undefined,
  ];
  for (const error of domainSamples) {
    assert.equal(classifyServerError(error), undefined, String(error));
  }
});

test("classifyServerError handles cyclic cause chains safely", () => {
  const a: Error & { cause?: unknown } = new Error("outer");
  const b: Error & { cause?: unknown } = new Error("inner");
  a.cause = b;
  b.cause = a;
  assert.equal(classifyServerError(a), undefined);
  assert.equal(serverErrorDetail(a), "inner");
});

test("serverErrorNotice prefers outage notices over fallbacks, and keeps fallbacks for retryable 500s", () => {
  assert.equal(
    serverErrorNotice(createServerError("db-limit"), "Couldn't load."),
    serverErrors["db-limit"].notice,
  );
  assert.equal(
    serverErrorNotice(
      createServerError("service-unavailable"),
      "Couldn't load.",
    ),
    serverErrors["service-unavailable"].notice,
  );
  assert.equal(
    serverErrorNotice(createServerError("server-error"), "Couldn't load."),
    "Couldn't load.",
  );
  assert.equal(
    serverErrorNotice(createServerError("server-error")),
    serverErrors["server-error"].notice,
  );
  assert.equal(serverErrorNotice(new Error("Not logged in")), undefined);
});

test("serverErrorResponse and readServerErrorResponse handle structured headers and bare 5xx", () => {
  const dbRes = serverErrorResponse("db-limit");
  assert.equal(dbRes.status, 503);
  assert.equal(dbRes.headers.get(serverErrorHeader), "db-limit");
  assert.equal(readServerErrorResponse(dbRes)?.code, "db-limit");

  const bare503 = new Response("down", { status: 503 });
  assert.equal(readServerErrorResponse(bare503)?.code, "service-unavailable");

  const bare500 = new Response("err", { status: 500 });
  assert.equal(readServerErrorResponse(bare500)?.code, "server-error");

  assert.equal(
    readServerErrorResponse(new Response("missing", { status: 404 })),
    undefined,
  );
});

test("service error state lives in React Query cache and notifies observers", () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    const seen: (ServerErrorInfo | null | undefined)[] = [];
    const observer = new QueryObserver<ServerErrorInfo | null>(queryClient, {
      queryKey: serviceErrorQueryKey,
      queryFn: () => null,
      enabled: false,
      staleTime: Infinity,
      gcTime: Infinity,
    });
    const unsubscribe = observer.subscribe((result) => {
      seen.push(result.data ?? null);
    });

    assert.equal(getServiceError(queryClient), null);
    recordServerError(createServerError("db-limit"), queryClient);
    assert.equal(getServiceError(queryClient)?.code, "db-limit");
    assert.equal(seen.at(-1)?.code, "db-limit");

    resetServiceError(queryClient);
    assert.equal(getServiceError(queryClient), null);
    assert.equal(seen.at(-1), null);
    unsubscribe();
  } finally {
    queryClient.clear();
  }
});

test("shouldRetryServerQuery retries transient 500s/network errors but latches non-retryable outages", () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    assert.equal(
      shouldRetryServerQuery(
        0,
        new TypeError("Failed to fetch"),
        3,
        queryClient,
      ),
      true,
    );
    assert.equal(
      shouldRetryServerQuery(
        1,
        createServerError("server-error"),
        3,
        queryClient,
      ),
      true,
    );
    assert.equal(
      shouldRetryServerQuery(
        3,
        createServerError("server-error"),
        3,
        queryClient,
      ),
      false,
    );
    // Generic 500s do not latch the global circuit breaker.
    assert.equal(getServiceError(queryClient), null);

    assert.equal(
      shouldRetryServerQuery(0, new Error("Not logged in"), 3, queryClient),
      false,
    );
    assert.equal(
      shouldRetryServerQuery(0, new Error("Too many requests"), 3, queryClient),
      false,
    );

    // Non-retryable outages stop retries immediately and latch in React Query.
    assert.equal(
      shouldRetryServerQuery(0, createServerError("db-limit"), 3, queryClient),
      false,
    );
    assert.equal(getServiceError(queryClient)?.code, "db-limit");
    assert.equal(isServiceUnavailable(queryClient), true);

    assert.equal(
      shouldRetryServerQuery(
        0,
        new TypeError("Failed to fetch"),
        3,
        queryClient,
      ),
      false,
    );
  } finally {
    queryClient.clear();
  }
});

test("createQueryClient QueryCache latches outages and cancels in-flight server queries only", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    let screenshotsAborted = false;
    let pricesAborted = false;

    const inflightScreenshots = queryClient
      .fetchQuery({
        queryKey: ["screenshots", "characters"],
        queryFn: ({ signal }) =>
          new Promise((_, reject) => {
            signal.addEventListener("abort", () => {
              screenshotsAborted = true;
              reject(new Error("aborted"));
            });
          }),
      })
      .catch(() => {});

    const inflightPrices = queryClient.fetchQuery({
      queryKey: ["prices", "guide"],
      queryFn: ({ signal }) =>
        new Promise<string>((resolve) => {
          signal.addEventListener("abort", () => {
            pricesAborted = true;
          });
          setTimeout(() => resolve("ok"), 30);
        }),
    });

    // A generic 500 should not cancel unrelated queries or latch globally.
    await assert.rejects(() =>
      queryClient.fetchQuery({
        queryKey: ["account"],
        queryFn: async () => {
          throw createServerError("server-error");
        },
      }),
    );
    assert.equal(isServiceUnavailable(queryClient), false);
    assert.equal(screenshotsAborted, false);

    // A non-retryable 503 outage latches and cancels in-flight server queries.
    await assert.rejects(() =>
      queryClient.fetchQuery({
        queryKey: ["account"],
        queryFn: async () => {
          throw createServerError("db-limit");
        },
      }),
    );

    await inflightScreenshots;
    assert.equal(isServiceUnavailable(queryClient), true);
    assert.equal(getServiceError(queryClient)?.code, "db-limit");
    assert.equal(screenshotsAborted, true);
    assert.equal(pricesAborted, false);
    assert.equal(await inflightPrices, "ok");
  } finally {
    queryClient.clear();
  }
});

test("probeImageError deduplicates concurrent tile failures and latches outages", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return serverErrorResponse("db-limit");
    };

    const results = await Promise.all([
      probeImageError("/screenshot/a-thumb.webp", { fetchImpl, queryClient }),
      probeImageError("/screenshot/b-thumb.webp", { fetchImpl, queryClient }),
      probeImageError("/screenshot/c-thumb.webp", { fetchImpl, queryClient }),
    ]);

    assert.deepEqual(results, ["db-limit", "db-limit", "db-limit"]);
    assert.equal(calls, 1);
    assert.equal(getServiceError(queryClient)?.code, "db-limit");

    // Subsequent probes short-circuit without calling fetch.
    const next = await probeImageError("/screenshot/d-thumb.webp", {
      fetchImpl,
      queryClient,
    });
    assert.equal(next, "db-limit");
    assert.equal(calls, 1);
  } finally {
    queryClient.clear();
  }
});

test("probeImageError caches generic 500 cooldowns without tripping global outage", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls++;
      return new Response("Internal Server Error", { status: 500 });
    };

    const first = await probeImageError("/screenshot/a-thumb.webp", {
      fetchImpl,
      queryClient,
    });
    const second = await probeImageError("/screenshot/b-thumb.webp", {
      fetchImpl,
      queryClient,
    });

    assert.equal(first, "server-error");
    assert.equal(second, "server-error");
    assert.equal(calls, 1);
    assert.equal(isServiceUnavailable(queryClient), false);
  } finally {
    queryClient.clear();
  }
});

test("patiently stops immediately on outages, retries transient 500s, and pauses on rate limits", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    const { signal } = new AbortController();

    let outageAttempts = 0;
    await assert.rejects(
      () =>
        patiently(
          async () => {
            outageAttempts++;
            throw createServerError("service-unavailable");
          },
          { signal, minTimeout: 1, rateLimitMs: 1, queryClient },
        ),
      /Service temporarily unavailable/,
    );
    assert.equal(outageAttempts, 1);
    assert.equal(getServiceError(queryClient)?.code, "service-unavailable");

    resetServiceError(queryClient);
    let transientAttempts = 0;
    const recovered = await patiently(
      async () => {
        transientAttempts++;
        if (transientAttempts <= 2) throw new Error("Too many requests");
        if (transientAttempts <= 4) throw createServerError("server-error");
        return "saved";
      },
      { signal, minTimeout: 1, rateLimitMs: 1, queryClient },
    );
    assert.equal(recovered, "saved");
    assert.equal(transientAttempts, 5);
    assert.equal(isServiceUnavailable(queryClient), false);
  } finally {
    queryClient.clear();
  }
});

test("recordServerError and recordServerResponse only latch on non-retryable outages", () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    assert.equal(
      recordServerError(new Error("something else"), queryClient),
      undefined,
    );
    assert.equal(
      recordServerResponse(new Response("err", { status: 500 }), queryClient)
        ?.code,
      "server-error",
    );
    assert.equal(isServiceUnavailable(queryClient), false);

    assert.equal(
      recordServerResponse(serverErrorResponse("db-limit"), queryClient)?.code,
      "db-limit",
    );
    assert.equal(isServiceUnavailable(queryClient), true);
  } finally {
    queryClient.clear();
  }
});
