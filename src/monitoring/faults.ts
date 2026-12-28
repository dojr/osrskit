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
  return !/^(ZodError|\$ZodError|TimeoutError|AbortError)$/.test(error.name);
}

/** Reads what a visitor sent, so that all it throws is about that. */
export function readSent<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    throw settle(error);
  }
}
