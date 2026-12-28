import pRetry from "p-retry";
import { create } from "zustand";

/** Canonical error message returned when Cloudflare D1 hits a quota/size limit. */
export const dbLimitErrorMessage = "Database limit reached";

/** Response header marking HTTP 503 responses caused by a D1 limit. */
export const dbLimitHeader = "X-OSRSKit-DB-Limit";

/** User-facing explanation shown when the database limit has been reached. */
export const dbLimitNotice =
  "The site's database has reached its limit for now. Try again later.";

const dbLimitPatterns = [
  /\bd1(?:'s)?\b.*\b(?:free tier|daily|row read|row write|storage|account)\b.*\b(?:limit|quota)\b/i,
  /\b(?:free tier|daily|row read|row write|storage|account)\b.*\bd1(?:'s)?\b.*\b(?:limit|quota)\b/i,
  /\bd1_error\b.*(?:row read limit|row write limit|storage limit|maximum db size|free tier.*limit|daily.*limit|quota)/i,
  /\bexceeded maximum db size\b/i,
  /\bdatabase or disk is full\b/i,
  /\bsqlite_full\b/i,
];

function collectMessages(error: unknown): string[] {
  const messages: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (
    let depth = 0;
    current != null && depth < 8 && !seen.has(current);
    depth++
  ) {
    seen.add(current);
    if (typeof current === "string") {
      messages.push(current);
      break;
    }
    if (typeof current === "object") {
      if ("message" in current && typeof current.message === "string") {
        messages.push(current.message);
      }
      current = "cause" in current ? current.cause : undefined;
    } else {
      break;
    }
  }
  return messages;
}

/** Whether an error (or any wrapped cause, e.g. from Drizzle) is a Cloudflare D1 limit error. */
export function isDbLimitError(error: unknown): boolean {
  for (const message of collectMessages(error)) {
    if (
      message === dbLimitErrorMessage ||
      dbLimitPatterns.some((pattern) => pattern.test(message))
    ) {
      return true;
    }
  }
  return false;
}

/** Deepest error message in a cause chain, suitable for concise server logs. */
export function dbErrorDetail(error: unknown): string {
  const messages = collectMessages(error);
  return messages.at(-1) ?? String(error);
}

/** Standardized 503 error thrown by server functions when D1 hits its limit. */
export function dbLimitError(): Error & { status: number } {
  return Object.assign(new Error(dbLimitErrorMessage), { status: 503 });
}

/** Standardized 503 response returned by server routes when D1 hits its limit. */
export function dbLimitResponse(): Response {
  return new Response(dbLimitErrorMessage, {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      [dbLimitHeader]: "1",
    },
  });
}

/** Whether an HTTP response signals that the database has reached its limit. */
export function isDbLimitResponse(response: Response): boolean {
  return (
    response.status === 503 && response.headers.get(dbLimitHeader) === "1"
  );
}

// ---------- Client-side Zustand circuit breaker ----------

type DbLimitState = {
  /** Whether the browser has already seen a database-limit response this session. */
  limited: boolean;
  markLimited: () => void;
  reset: () => void;
};

export const useDbLimit = create<DbLimitState>()((set) => ({
  limited: false,
  markLimited: () =>
    set((state) => (state.limited ? state : { limited: true })),
  reset: () => set({ limited: false }),
}));

/** Whether the browser has already seen a database-limit response this session. */
export const isDbLimited = () => useDbLimit.getState().limited;

/** Latches the database-limit state so the UI shows an error and stops retrying. */
export const markDbLimited = () => useDbLimit.getState().markLimited();

/** Resets the client latch (intended for tests). */
export const resetDbLimited = () => useDbLimit.getState().reset();

/** React hook that updates when the database limit is hit anywhere in the app. */
export const useDbLimited = () => useDbLimit((state) => state.limited);

/** Marks the client as DB-limited if `error` is a database limit error. */
export function recordDbError(error: unknown): boolean {
  if (!isDbLimitError(error)) return false;
  markDbLimited();
  return true;
}

/** Marks the client as DB-limited if `response` is a database limit response. */
export function recordDbResponse(response: Response): boolean {
  if (!isDbLimitResponse(response)) return false;
  markDbLimited();
  return true;
}

/** Retries transient failures, but never retries DB-limit or permanent errors. */
export function shouldRetryDbQuery(
  failureCount: number,
  error: unknown,
  maxRetries: number,
): boolean {
  if (recordDbError(error) || isDbLimited()) return false;
  if (
    error instanceof Error &&
    /^(Not logged in|Invalid|Too many requests)/.test(error.message)
  )
    return false;
  return failureCount < maxRetries;
}

/** Waits, unless it is stopped meanwhile. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), done()), {
      once: true,
    });
  });

export type PatientlyOptions = {
  signal: AbortSignal;
  rateLimitMs?: number;
  minTimeout?: number;
};

/**
 * Asks for something until it works, unless it never will.
 * Pauses for rate limits without consuming retries, and stops immediately on
 * DB-limit, auth, quota, or validation errors.
 */
export function patiently<T>(
  request: () => Promise<T>,
  signalOrOptions: AbortSignal | PatientlyOptions,
): Promise<T> {
  const {
    signal,
    rateLimitMs = 10_000,
    minTimeout = 2_000,
  } = signalOrOptions instanceof AbortSignal
    ? { signal: signalOrOptions }
    : signalOrOptions;

  return pRetry(request, {
    retries: 2,
    minTimeout,
    factor: 2,
    signal,
    shouldConsumeRetry: ({ error }) => error.message !== "Too many requests",
    onFailedAttempt: async ({ error }) => {
      if (recordDbError(error) || isDbLimited()) return;
      if (error.message === "Too many requests")
        await pause(rateLimitMs, signal);
    },
    shouldRetry: ({ error }) =>
      !isDbLimited() &&
      !isDbLimitError(error) &&
      !/^(No room|Too many today|Invalid|Not logged in)/.test(error.message),
  });
}
