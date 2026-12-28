import pRetry from "p-retry";
import { create } from "zustand";

/** Machine-readable server error codes shared between server, client, and converter. */
export type ServerErrorCode =
  | "db-limit"
  | "service-unavailable"
  | "server-error";

export type ServerErrorInfo = {
  code: ServerErrorCode;
  status: number;
  /** Safe canonical message sent over the wire (never raw internal details). */
  wireMessage: string;
  /** User-facing message shown in the UI. */
  notice: string;
  /**
   * Whether an immediate retry makes sense. Non-retryable errors (like a D1
   * quota limit or 503 outage) trip the client circuit breaker so the app stops
   * retrying and shows the outage notice everywhere.
   */
  retryable: boolean;
};

/** Response header identifying structured 5xx server errors on raw HTTP routes. */
export const serverErrorHeader = "X-OSRSKit-Error";

export const serverErrors: Record<ServerErrorCode, ServerErrorInfo> = {
  "db-limit": {
    code: "db-limit",
    status: 503,
    wireMessage: "Database limit reached",
    notice:
      "The site's database has reached its limit for now. Try again later.",
    retryable: false,
  },
  "service-unavailable": {
    code: "service-unavailable",
    status: 503,
    wireMessage: "Service temporarily unavailable",
    notice: "The server is temporarily unavailable. Try again later.",
    retryable: false,
  },
  "server-error": {
    code: "server-error",
    status: 500,
    wireMessage: "Server error",
    notice: "Something went wrong on the server. Try again.",
    retryable: true,
  },
};

export function isServerErrorCode(value: string): value is ServerErrorCode {
  return Object.hasOwn(serverErrors, value);
}

const dbLimitPatterns = [
  /\bd1(?:'s)?\b.*\b(?:free tier|daily|row read|row write|storage|account)\b.*\b(?:limit|quota)\b/i,
  /\b(?:free tier|daily|row read|row write|storage|account)\b.*\bd1(?:'s)?\b.*\b(?:limit|quota)\b/i,
  /\bd1_error\b.*(?:row read limit|row write limit|storage limit|maximum db size|free tier.*limit|daily.*limit|quota)/i,
  /\bexceeded maximum db size\b/i,
  /\bdatabase or disk is full\b/i,
  /\bsqlite_full\b/i,
];

const unavailablePatterns = [
  /\bd1_error\b.*\b(?:overloaded|temporarily unavailable|service unavailable|starting up)\b/i,
];

type ErrorMeta = {
  messages: string[];
  code?: ServerErrorCode;
  status?: number;
};

function inspectError(error: unknown): ErrorMeta {
  const messages: string[] = [];
  let code: ServerErrorCode | undefined;
  let status: number | undefined;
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
      if (
        !code &&
        "code" in current &&
        typeof current.code === "string" &&
        isServerErrorCode(current.code)
      ) {
        code = current.code;
      }
      if (
        status === undefined &&
        "status" in current &&
        typeof current.status === "number"
      ) {
        status = current.status;
      }
      if ("message" in current && typeof current.message === "string") {
        messages.push(current.message);
      }
      current = "cause" in current ? current.cause : undefined;
    } else {
      break;
    }
  }
  return { messages, code, status };
}

/**
 * Classifies an error (or any wrapped cause, e.g. from Drizzle) into a
 * structured 5xx server error, or returns `undefined` for domain/4xx errors.
 */
export function classifyServerError(
  error: unknown,
): ServerErrorInfo | undefined {
  const { messages, code, status } = inspectError(error);
  if (code) return serverErrors[code];
  for (const message of messages) {
    if (
      message === serverErrors["db-limit"].wireMessage ||
      dbLimitPatterns.some((pattern) => pattern.test(message))
    ) {
      return serverErrors["db-limit"];
    }
  }
  for (const message of messages) {
    if (
      message === serverErrors["service-unavailable"].wireMessage ||
      unavailablePatterns.some((pattern) => pattern.test(message))
    ) {
      return serverErrors["service-unavailable"];
    }
  }
  if (status === 503) return serverErrors["service-unavailable"];
  if (
    (status !== undefined && status >= 500) ||
    messages.includes(serverErrors["server-error"].wireMessage)
  ) {
    return serverErrors["server-error"];
  }
  return undefined;
}

/** Whether `error` is a non-retryable service outage (e.g. D1 limit or 503). */
export const isNonRetryableServerError = (error: unknown): boolean => {
  const info = classifyServerError(error);
  return info !== undefined && !info.retryable;
};

/**
 * Picks the notice to display for `error`: returns a non-retryable outage
 * notice first, otherwise `fallback`, or any classified 5xx notice if no
 * fallback was provided.
 */
export function serverErrorNotice(error: unknown): string | undefined;
export function serverErrorNotice(error: unknown, fallback: string): string;
export function serverErrorNotice(
  error: unknown,
  fallback?: string,
): string | undefined {
  const info = classifyServerError(error);
  if (info && !info.retryable) return info.notice;
  if (fallback !== undefined) return fallback;
  return info?.notice;
}

/** Deepest error message in a cause chain, suitable for concise server logs. */
export function serverErrorDetail(error: unknown): string {
  const { messages } = inspectError(error);
  return messages.at(-1) ?? String(error);
}

/** Standardized 5xx Error thrown by server functions. */
export function createServerError(
  code: ServerErrorCode = "server-error",
): Error & { code: ServerErrorCode; status: number } {
  const info = serverErrors[code];
  return Object.assign(new Error(info.wireMessage), {
    code: info.code,
    status: info.status,
  });
}

/** Standardized 5xx HTTP Response returned by server routes. */
export function serverErrorResponse(
  code: ServerErrorCode = "server-error",
): Response {
  const info = serverErrors[code];
  return new Response(info.wireMessage, {
    status: info.status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      [serverErrorHeader]: info.code,
    },
  });
}

/** Reads a 5xx server error classification from an HTTP Response, if any. */
export function readServerErrorResponse(
  response: Response,
): ServerErrorInfo | undefined {
  const header = response.headers.get(serverErrorHeader);
  if (header && isServerErrorCode(header)) return serverErrors[header];
  if (response.status === 503) return serverErrors["service-unavailable"];
  if (response.status >= 500) return serverErrors["server-error"];
  return undefined;
}

// ---------- Client-side Zustand circuit breaker ----------

type ServiceErrorState = {
  /** Active non-retryable service outage latched in this browser session. */
  error: ServerErrorInfo | null;
  latch: (info: ServerErrorInfo) => void;
  reset: () => void;
};

export const useServiceErrorStore = create<ServiceErrorState>()((set) => ({
  error: null,
  latch: (info) =>
    set((state) => (state.error?.code === info.code ? state : { error: info })),
  reset: () => set({ error: null }),
}));

/** Current latched service outage, or `null` when healthy. */
export const getServiceError = () => useServiceErrorStore.getState().error;

/** Whether the browser has latched a non-retryable service outage this session. */
export const isServiceUnavailable = () => getServiceError() !== null;

/** Latches a non-retryable service outage so the UI shows it and stops retrying. */
export const markServiceError = (code: ServerErrorCode) => {
  const info = serverErrors[code];
  if (!info.retryable) useServiceErrorStore.getState().latch(info);
};

/** Resets the client circuit breaker (intended for tests). */
export const resetServiceError = () => useServiceErrorStore.getState().reset();

/** React hook returning the active latched service outage, or `null`. */
export const useServiceError = () =>
  useServiceErrorStore((state) => state.error);

/**
 * Classifies `error` and latches the client circuit breaker if it is a
 * non-retryable service outage. Returns the classified `ServerErrorInfo`, if any.
 */
export function recordServerError(error: unknown): ServerErrorInfo | undefined {
  const info = classifyServerError(error);
  if (info && !info.retryable) useServiceErrorStore.getState().latch(info);
  return info;
}

/**
 * Classifies an HTTP `response` and latches the client circuit breaker if it is
 * a non-retryable service outage. Returns the classified `ServerErrorInfo`, if any.
 */
export function recordServerResponse(
  response: Response,
): ServerErrorInfo | undefined {
  const info = readServerErrorResponse(response);
  if (info && !info.retryable) useServiceErrorStore.getState().latch(info);
  return info;
}

/** Throws the active latched outage error if the circuit breaker is open. */
export function throwIfServiceUnavailable() {
  const active = getServiceError();
  if (active) throw createServerError(active.code);
}

/** Retries transient 500/network failures, but never retries outages or 4xx/domain errors. */
export function shouldRetryServerQuery(
  failureCount: number,
  error: unknown,
  maxRetries: number,
): boolean {
  const info = recordServerError(error);
  if ((info && !info.retryable) || isServiceUnavailable()) return false;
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
 * non-retryable server outages, auth, quota, or validation errors.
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
      const info = recordServerError(error);
      if ((info && !info.retryable) || isServiceUnavailable()) return;
      if (error.message === "Too many requests")
        await pause(rateLimitMs, signal);
    },
    shouldRetry: ({ error }) =>
      !isServiceUnavailable() &&
      !isNonRetryableServerError(error) &&
      !/^(No room|Too many today|Invalid|Not logged in)/.test(error.message),
  });
}
