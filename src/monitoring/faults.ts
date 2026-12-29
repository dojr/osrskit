import { isServerErrorCode } from "../shared/server-error.ts";

/** Errors that something else reports, or that nobody has to. */
const settled = new WeakSet<object>();

/** Leaves an error out of the reports from here on, and returns it. */
export function settle<T>(error: T): T {
  if (typeof error === "object" && error) settled.add(error);
  return error;
}

/**
 * An error that is an answer rather than a fault, such as "Not logged in". What
 * reads the message works the same as with any other error.
 */
export const refusal = (message: string) => settle(Error(message));

/** Whether an error still has to be reported by whoever has it now. */
export function isUnsettled(error: unknown): error is Error {
  if (!(error instanceof Error) || settled.has(error)) return false;
  // Made from an error that was reported where it was caught.
  if ("code" in error && isServerErrorCode(String(error.code))) return false;
  // What visitors send can be anything, other sites can take too long, and
  // people leave while things load.
  return (
    !/^(ZodError|\$ZodError|TimeoutError|AbortError)$/.test(error.name) &&
    !listsIssues(error.message)
  );
}

/**
 * Whether a message is what a schema had against what was sent. The validators
 * of server functions throw it as an ordinary error.
 */
function listsIssues(message: string) {
  if (!/^\[\s*\{/.test(message)) return false;
  try {
    const issues: unknown = JSON.parse(message);
    return (
      Array.isArray(issues) &&
      issues.every((issue) => "message" in issue && "path" in issue)
    );
  } catch {
    return false;
  }
}

const called = new WeakSet<Request>();

/** Notes that a request got as far as the server function that it is for. */
export const calledFunction = (request: Request) => void called.add(request);

export const isCall = (request: Request) =>
  new URL(request.url).pathname.startsWith("/_serverFn/");

/**
 * Whether a server function was not reached because of what was asked or sent, and
 * not because its own files do not load.
 */
export function isBadCall(request: Request, { name, message }: Error) {
  if (!isCall(request) || called.has(request)) return false;
  return (
    // Every function has such an ID, though it can be of an earlier version.
    !/^\/_serverFn\/[a-f\d]{64}(\/|$)/.test(new URL(request.url).pathname) ||
    message.startsWith("Server function info not found") ||
    // What JSON, Seroval and forms say of something that they cannot read.
    /^(SyntaxError$|Seroval)/.test(name) ||
    /\bboundary\b|FormData|multipart|^Payload too large$/i.test(message) ||
    // They left before all of it was there.
    request.signal.aborted ||
    /^Network connection lost/.test(message)
  );
}

/** Reads what a visitor sent, so that all it throws is about that. */
export function readSent<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw settle(error);
  }
}
