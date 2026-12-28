import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { DrizzleQueryError } from "drizzle-orm/errors";
import {
  dbErrorDetail,
  dbLimitError,
  dbLimitErrorMessage,
  dbLimitHeader,
  dbLimitResponse,
  isDbLimited,
  isDbLimitError,
  isDbLimitResponse,
  patiently,
  recordDbError,
  recordDbResponse,
  resetDbLimited,
  shouldRetryDbQuery,
  useDbLimit,
} from "./db-limit.ts";
import { createQueryClient, probeImageError } from "./query-client.ts";

afterEach(() => {
  resetDbLimited();
});

test("isDbLimitError recognizes Cloudflare D1 quota and storage limit errors", () => {
  const cases = [
    new Error(dbLimitErrorMessage),
    new Error(
      "D1_ERROR: Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.",
    ),
    new Error(
      "Your account has reached its daily D1 Free tier row read limit",
    ),
    new Error(
      "D1_ERROR: Your account has exceeded D1's free tier daily row write limit",
    ),
    new Error(
      "Your account has exceeded D1's maximum account storage limit, please contact Cloudflare to raise your limit",
    ),
    new Error("D1_ERROR: Exceeded maximum DB size"),
    new Error("D1_ERROR: database or disk is full: SQLITE_FULL"),
    // Wrapped by Drizzle ORM (single-query failures)
    new DrizzleQueryError(
      "select 1 from screenshots",
      [],
      new Error(
        "D1_ERROR: Your account has exceeded D1's free tier daily row read limit",
      ),
    ),
  ];

  for (const err of cases) {
    assert.ok(isDbLimitError(err), `Expected DB limit match for: ${err.message}`);
  }
});

test("isDbLimitError ignores transient, query-size, rate-limit, and app errors", () => {
  const cases = [
    new Error("D1 exceeded its CPU time limit and was reset"),
    new Error(
      "D1 query result exceeded the maximum response size limit of 50 MB",
    ),
    new Error("D1 DB is overloaded"),
    new Error("Too many requests"),
    new Error("Too many characters"),
    new Error("Too many today"),
    new Error("No room"),
    new Error("Not logged in"),
    new TypeError("Failed to fetch"),
    null,
    undefined,
  ];

  for (const err of cases) {
    assert.ok(
      !isDbLimitError(err),
      `Did not expect DB limit match for: ${String(err)}`,
    );
  }

  // Cyclic cause chain must not hang
  const cyclic: { message: string; cause?: unknown } = { message: "boom" };
  cyclic.cause = cyclic;
  assert.equal(isDbLimitError(cyclic), false);
});

test("dbErrorDetail extracts deepest cause without SQL wrapper", () => {
  const wrapped = new DrizzleQueryError(
    "select * from users",
    ["secret"],
    new Error(
      "D1_ERROR: Your account has exceeded D1's free tier daily row read limit",
    ),
  );
  assert.equal(
    dbErrorDetail(wrapped),
    "D1_ERROR: Your account has exceeded D1's free tier daily row read limit",
  );
});

test("dbLimitError and dbLimitResponse carry HTTP 503 and marker header", async () => {
  const err = dbLimitError();
  assert.equal(err.message, dbLimitErrorMessage);
  assert.equal(err.status, 503);
  assert.ok(isDbLimitError(err));

  const res = dbLimitResponse();
  assert.equal(res.status, 503);
  assert.equal(res.headers.get(dbLimitHeader), "1");
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(await res.text(), dbLimitErrorMessage);
  assert.ok(isDbLimitResponse(res));

  assert.equal(isDbLimitResponse(new Response("down", { status: 503 })), false);
  assert.equal(isDbLimitResponse(new Response("err", { status: 500 })), false);
});

test("shouldRetryDbQuery never retries DB limits or auth/rate errors and latches Zustand store", () => {
  assert.equal(shouldRetryDbQuery(0, new TypeError("Failed to fetch"), 3), true);
  assert.equal(shouldRetryDbQuery(2, new TypeError("Failed to fetch"), 3), true);
  assert.equal(shouldRetryDbQuery(3, new TypeError("Failed to fetch"), 3), false);

  assert.equal(shouldRetryDbQuery(0, new Error("Not logged in"), 3), false);
  assert.equal(shouldRetryDbQuery(0, new Error("Too many requests"), 3), false);
  assert.equal(useDbLimit.getState().limited, false);

  assert.equal(shouldRetryDbQuery(0, dbLimitError(), 3), false);
  assert.equal(useDbLimit.getState().limited, true);
  assert.equal(isDbLimited(), true);

  assert.equal(shouldRetryDbQuery(0, new TypeError("Failed to fetch"), 3), false);
});

test("createQueryClient QueryCache latches DB limits and cancels in-flight DB queries only", async () => {
  const queryClient = createQueryClient({ trackDbLimit: true });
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
          setTimeout(() => resolve("ok"), 25);
        }),
    });

    await assert.rejects(
      queryClient.fetchQuery({
        queryKey: ["account"],
        queryFn: async () => {
          throw dbLimitError();
        },
      }),
      { message: dbLimitErrorMessage },
    );

    await inflightScreenshots;
    assert.equal(await inflightPrices, "ok");
    assert.equal(isDbLimited(), true);
    assert.equal(screenshotsAborted, true);
    assert.equal(pricesAborted, false);
  } finally {
    queryClient.clear();
  }
});

test("probeImageError deduplicates concurrent checks via React Query and latches on DB-limit 503", async () => {
  const queryClient = createQueryClient({ trackDbLimit: true });
  try {
    let calls = 0;
    const fakeFetch: typeof fetch = async (_input, init) => {
      calls++;
      assert.equal(init?.method, "HEAD");
      await new Promise((resolve) => setTimeout(resolve, 10));
      return dbLimitResponse();
    };

    const results = await Promise.all([
      probeImageError("/screenshot/a-thumb.webp", {
        fetchImpl: fakeFetch,
        queryClient,
      }),
      probeImageError("/screenshot/b-thumb.webp", {
        fetchImpl: fakeFetch,
        queryClient,
      }),
      probeImageError("/screenshot/c-thumb.webp", {
        fetchImpl: fakeFetch,
        queryClient,
      }),
    ]);

    assert.deepEqual(results, ["db-limit", "db-limit", "db-limit"]);
    assert.equal(calls, 1);
    assert.equal(isDbLimited(), true);

    // Subsequent probes short-circuit without calling fetch
    const later = await probeImageError("/screenshot/d-thumb.webp", {
      fetchImpl: fakeFetch,
      queryClient,
    });
    assert.equal(later, "db-limit");
    assert.equal(calls, 1);
  } finally {
    queryClient.clear();
  }
});

test("probeImageError cools down after generic 500s without tripping DB-limit latch", async () => {
  const queryClient = createQueryClient({ trackDbLimit: true });
  try {
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls++;
      return new Response("Internal Server Error", { status: 500 });
    };

    const first = await probeImageError("/screenshot/a-thumb.webp", {
      fetchImpl: fakeFetch,
      queryClient,
    });
    const second = await probeImageError("/screenshot/b-thumb.webp", {
      fetchImpl: fakeFetch,
      queryClient,
    });

    assert.equal(first, "server-error");
    assert.equal(second, "server-error");
    assert.equal(calls, 1);
    assert.equal(isDbLimited(), false);
  } finally {
    queryClient.clear();
  }
});

test("patiently uses p-retry: aborts immediately on DB limits and permanent errors, retries transient & rate-limit errors", async () => {
  const signal = new AbortController().signal;

  // DB-limit error: zero retries, latches Zustand store
  let dbLimitAttempts = 0;
  await assert.rejects(
    patiently(
      async () => {
        dbLimitAttempts++;
        throw dbLimitError();
      },
      { signal, minTimeout: 1, rateLimitMs: 1 },
    ),
    { message: dbLimitErrorMessage },
  );
  assert.equal(dbLimitAttempts, 1);
  assert.equal(isDbLimited(), true);

  resetDbLimited();

  // Permanent error: zero retries, does not latch DB limit
  let permanentAttempts = 0;
  await assert.rejects(
    patiently(
      async () => {
        permanentAttempts++;
        throw new Error("No room");
      },
      { signal, minTimeout: 1, rateLimitMs: 1 },
    ),
    { message: "No room" },
  );
  assert.equal(permanentAttempts, 1);
  assert.equal(isDbLimited(), false);

  // Rate limit pauses without consuming the 2 transient retries
  let attempts = 0;
  const result = await patiently(
    async () => {
      attempts++;
      if (attempts <= 2) throw new Error("Too many requests");
      if (attempts <= 4) throw new Error("Temporary glitch");
      return "saved";
    },
    { signal, minTimeout: 1, rateLimitMs: 1 },
  );
  assert.equal(result, "saved");
  assert.equal(attempts, 5);
});

test("recordDbError and recordDbResponse latch only on DB-limit failures", () => {
  assert.equal(recordDbError(new Error("something else")), false);
  assert.equal(recordDbResponse(new Response("err", { status: 500 })), false);
  assert.equal(isDbLimited(), false);

  assert.equal(recordDbResponse(dbLimitResponse()), true);
  assert.equal(isDbLimited(), true);
});
