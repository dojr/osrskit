import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryObserver } from "@tanstack/react-query";
import { runUploadBatch } from "../features/screenshots/upload-batch.ts";
import {
  classifyServerError,
  createServerError,
  isNonRetryableServerError,
  legacyDbLimitHeader,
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

test("classifyServerError distinguishes permanent db-limit from retryable overload, 5xx, and domain errors", () => {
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

  // Transient D1 overloads are classified as retryable service-unavailable.
  const overloadSamples = [
    new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long."),
    new Error("D1_ERROR: database is temporarily unavailable"),
    createServerError("service-unavailable"),
  ];
  for (const error of overloadSamples) {
    const info = classifyServerError(error);
    assert.equal(info?.code, "service-unavailable", String(error));
    assert.equal(info?.retryable, true);
    assert.equal(isNonRetryableServerError(error), false);
  }

  // Bare 503s, generic 5xx, and unrecognized database errors are retryable server-errors.
  const drizzleQueryError = Object.assign(
    new Error("Failed query: select 1 from sessions where token = ?\nparams: secret"),
    {
      name: "DrizzleQueryError",
      cause: new Error("D1_ERROR: Network connection lost"),
    },
  );
  const serverErrorSamples = [
    Object.assign(new Error("Worker exceeded CPU limit"), { status: 503 }),
    Object.assign(new Error("Boom"), { status: 500 }),
    Object.assign(new Error("Bad gateway"), { status: 502 }),
    new Error("D1_ERROR: Network connection lost"),
    new Error("SQLITE_BUSY: database is locked"),
    drizzleQueryError,
    createServerError("server-error"),
  ];
  for (const error of serverErrorSamples) {
    const info = classifyServerError(error);
    assert.equal(info?.code, "server-error", String(error));
    assert.equal(info?.retryable, true);
    assert.equal(isNonRetryableServerError(error), false);
  }

  // Domain and 4xx errors pass through untouched.
  const domainSamples = [
    new Error("Not logged in"),
    new Error("Too many requests"),
    new Error("Too many characters"),
    new Error("No room"),
    new Error("Too many today"),
    new Error("Invalid request"),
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

test("serverErrorNotice prefers db-limit notice over fallbacks, and keeps fallbacks for retryable 5xx", () => {
  assert.equal(
    serverErrorNotice(createServerError("db-limit"), "Couldn't load."),
    serverErrors["db-limit"].notice,
  );
  assert.equal(
    serverErrorNotice(
      createServerError("service-unavailable"),
      "Couldn't load.",
    ),
    "Couldn't load.",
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

test("serverErrorResponse sends both headers for db-limit, and bare 503 maps to retryable server-error", () => {
  const dbRes = serverErrorResponse("db-limit");
  assert.equal(dbRes.status, 503);
  assert.equal(dbRes.headers.get(serverErrorHeader), "db-limit");
  assert.equal(dbRes.headers.get(legacyDbLimitHeader), "1");
  assert.equal(readServerErrorResponse(dbRes)?.code, "db-limit");

  const legacyOnly = new Response("Database limit reached", {
    status: 503,
    headers: { [legacyDbLimitHeader]: "1" },
  });
  assert.equal(readServerErrorResponse(legacyOnly)?.code, "db-limit");

  // A bare 503 without our header is treated as retryable server-error, not a site-wide outage.
  const bare503 = new Response("Worker exceeded CPU limit", { status: 503 });
  const bare503Info = readServerErrorResponse(bare503);
  assert.equal(bare503Info?.code, "server-error");
  assert.equal(bare503Info?.retryable, true);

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

test("shouldRetryServerQuery retries D1 overloads and 500s, and latches only on db-limit", () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    const overload = new Error(
      "D1_ERROR: D1 DB is overloaded. Requests queued for too long.",
    );
    assert.equal(shouldRetryServerQuery(0, overload, 3, queryClient), true);
    assert.equal(
      shouldRetryServerQuery(
        1,
        createServerError("service-unavailable"),
        3,
        queryClient,
      ),
      true,
    );
    assert.equal(
      shouldRetryServerQuery(
        2,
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
    // Transient overloads and 500s must not latch the circuit breaker.
    assert.equal(getServiceError(queryClient), null);

    assert.equal(
      shouldRetryServerQuery(0, new Error("Not logged in"), 3, queryClient),
      false,
    );
    assert.equal(
      shouldRetryServerQuery(0, new Error("Too many requests"), 3, queryClient),
      false,
    );

    // db-limit stops retries immediately and latches globally.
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

test("createQueryClient QueryCache latches db-limit and cancels in-flight server queries only", async () => {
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

    // Neither transient overloads nor generic 500s cancel unrelated queries or latch.
    await assert.rejects(() =>
      queryClient.fetchQuery({
        queryKey: ["account"],
        queryFn: async () => {
          throw createServerError("service-unavailable");
        },
      }),
    );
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

    // db-limit latches and cancels in-flight server queries.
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

test("probeImageError deduplicates concurrent tile failures and latches db-limit", async () => {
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

test("probeImageError treats bare 503 and 500 as retryable cooldowns without stopping the app", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls++;
      return new Response("Worker exceeded CPU limit", { status: 503 });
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

test("patiently recovers from transient D1 overload, retries 500s, and stops immediately on db-limit", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    const { signal } = new AbortController();

    // D1 overload recovers on retry without latching the circuit breaker.
    let overloadAttempts = 0;
    const overloadRecovered = await patiently(
      async () => {
        overloadAttempts++;
        if (overloadAttempts === 1) {
          throw new Error(
            "D1_ERROR: D1 DB is overloaded. Requests queued for too long.",
          );
        }
        return "ok";
      },
      { signal, minTimeout: 1, rateLimitMs: 1, queryClient },
    );
    assert.equal(overloadRecovered, "ok");
    assert.equal(overloadAttempts, 2);
    assert.equal(isServiceUnavailable(queryClient), false);

    // Rate limits pause without consuming retries, and 500s retry twice.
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

    // db-limit stops on the first attempt and latches globally.
    let dbLimitAttempts = 0;
    await assert.rejects(
      () =>
        patiently(
          async () => {
            dbLimitAttempts++;
            throw createServerError("db-limit");
          },
          { signal, minTimeout: 1, rateLimitMs: 1, queryClient },
        ),
      /Database limit reached/,
    );
    assert.equal(dbLimitAttempts, 1);
    assert.equal(getServiceError(queryClient)?.code, "db-limit");
  } finally {
    queryClient.clear();
  }
});

test("runUploadBatch continues and allows retry after temporary overload, but stops on db-limit", async () => {
  const queryClient = createQueryClient({ trackServerErrors: true });
  try {
    const { signal } = new AbortController();

    // Case 1: shot "a" hits temporary D1 overload once then recovers.
    const attempts = new Map<string, number>();
    const recovered = await runUploadBatch(
      ["a", "b"],
      {
        prepare: async (item) => item,
        send: async (item) => {
          const count = (attempts.get(item) ?? 0) + 1;
          attempts.set(item, count);
          if (item === "a" && count === 1) {
            throw new Error(
              "D1_ERROR: D1 DB is overloaded. Requests queued for too long.",
            );
          }
          return "saved";
        },
      },
      () => {},
      signal,
      { concurrency: 1, minTimeout: 1, rateLimitMs: 1, queryClient },
    );
    assert.equal(recovered.saved, 2);
    assert.deepEqual(recovered.failed, []);
    assert.equal(recovered.full, undefined);
    assert.equal(isServiceUnavailable(queryClient), false);

    // Case 2: shot "a" keeps failing with overload across retries; "b" still uploads and "a" stays retryable.
    const partial = await runUploadBatch(
      ["a", "b"],
      {
        prepare: async (item) => item,
        send: async (item) => {
          if (item === "a") throw createServerError("service-unavailable");
          return "saved";
        },
      },
      () => {},
      signal,
      { concurrency: 1, minTimeout: 1, rateLimitMs: 1, queryClient },
    );
    assert.equal(partial.saved, 1);
    assert.deepEqual(partial.failed, ["a"]);
    assert.equal(partial.full, undefined);
    assert.equal(isServiceUnavailable(queryClient), false);

    // Case 3: db-limit stops the batch immediately and latches.
    const sent: string[] = [];
    const stopped = await runUploadBatch(
      ["a", "b"],
      {
        prepare: async (item) => item,
        send: async (item) => {
          sent.push(item);
          throw createServerError("db-limit");
        },
      },
      () => {},
      signal,
      { concurrency: 1, minTimeout: 1, rateLimitMs: 1, queryClient },
    );
    assert.deepEqual(sent, ["a"]);
    assert.deepEqual(stopped.failed, ["a"]);
    assert.equal(typeof stopped.full, "object");
    assert.equal((stopped.full as ServerErrorInfo).code, "db-limit");
    assert.equal(isServiceUnavailable(queryClient), true);
  } finally {
    queryClient.clear();
  }
});

test("recordServerError and recordServerResponse latch only on db-limit", () => {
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
    assert.equal(
      recordServerResponse(new Response("cpu limit", { status: 503 }), queryClient)
        ?.code,
      "server-error",
    );
    assert.equal(
      recordServerResponse(
        serverErrorResponse("service-unavailable"),
        queryClient,
      )?.code,
      "service-unavailable",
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
