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
