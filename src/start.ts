import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { recordServerError } from "./shared/query-client";
import {
  classifyServerError,
  createServerError,
  serverErrorDetail,
  serverErrorResponse,
  type ServerErrorInfo,
} from "./shared/server-error";

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

function logServerError(info: ServerErrorInfo, error: unknown) {
  if (info.code === "server-error") {
    console.error("Server error:", error);
  } else {
    console.warn(`Server error (${info.code}):`, serverErrorDetail(error));
  }
}

/** Turns classified 5xx errors on server routes (images, webhooks, etc.) into clean responses. */
const serverErrorRequestMiddleware = createMiddleware().server(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      const info = classifyServerError(error);
      if (info) {
        logServerError(info, error);
        return serverErrorResponse(info.code);
      }
      throw error;
    }
  },
);

/**
 * Turns classified 5xx errors in server functions into safe status/messages and
 * trips the client circuit breaker for non-retryable outages.
 */
const serverErrorFunctionMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      // `.client` middleware also runs during SSR when a route loader invokes a
      // server function; never latch the module-level client store on the worker.
      if (typeof window !== "undefined") recordServerError(error);
      throw error;
    }
  })
  .server(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      const info = classifyServerError(error);
      if (info) {
        logServerError(info, error);
        setResponseStatus(info.status);
        throw createServerError(info.code);
      }
      throw error;
    }
  });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, serverErrorRequestMiddleware],
  functionMiddleware: [serverErrorFunctionMiddleware],
}));
