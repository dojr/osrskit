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
   * Whether an immediate retry makes sense. Only non-retryable errors (like a
   * D1 quota limit) trip the permanent client circuit breaker.
   */
  retryable: boolean;
};

/** Response header identifying structured 5xx server errors on raw HTTP routes. */
export const serverErrorHeader = "X-OSRSKit-Error";

/** Legacy header kept alongside `X-OSRSKit-Error` so existing converters recognize D1 limits. */
export const legacyDbLimitHeader = "X-OSRSKit-DB-Limit";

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
    notice: "The server is temporarily unavailable. Try again.",
    retryable: true,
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

const databaseErrorPatterns = [
  /^Failed query:/,
  /\bd1_error\b/i,
  /\bsqlite_[a-z_]+\b/i,
];

type ErrorMeta = {
  names: string[];
  messages: string[];
  code?: ServerErrorCode;
  status?: number;
};

function inspectError(error: unknown): ErrorMeta {
  const names: string[] = [];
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
      if ("name" in current && typeof current.name === "string") {
        names.push(current.name);
      }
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
  return { names, messages, code, status };
}

/**
 * Classifies an error (or any wrapped cause, e.g. from Drizzle) into a
 * structured 5xx server error, or returns `undefined` for domain/4xx errors.
 */
export function classifyServerError(
  error: unknown,
): ServerErrorInfo | undefined {
  const { names, messages, code, status } = inspectError(error);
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
  if (
    (status !== undefined && status >= 500) ||
    messages.includes(serverErrors["server-error"].wireMessage) ||
    names.some((name) => name === "DrizzleQueryError" || name === "DrizzleError") ||
    messages.some((message) =>
      databaseErrorPatterns.some((pattern) => pattern.test(message)),
    )
  ) {
    return serverErrors["server-error"];
  }
  return undefined;
}

/** Whether `error` is a non-retryable service outage (e.g. D1 quota limit). */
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
  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    [serverErrorHeader]: info.code,
  };
  if (info.code === "db-limit") headers[legacyDbLimitHeader] = "1";
  return new Response(info.wireMessage, { status: info.status, headers });
}

/** Reads a 5xx server error classification from an HTTP Response, if any. */
export function readServerErrorResponse(
  response: Response,
): ServerErrorInfo | undefined {
  const header = response.headers.get(serverErrorHeader);
  if (header && isServerErrorCode(header)) return serverErrors[header];
  if (
    response.status === 503 &&
    response.headers.get(legacyDbLimitHeader) === "1"
  ) {
    return serverErrors["db-limit"];
  }
  if (response.status >= 500) return serverErrors["server-error"];
  return undefined;
}
