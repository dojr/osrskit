import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import {
  dbErrorDetail,
  dbLimitError,
  dbLimitResponse,
  isDbLimitError,
  recordDbError,
} from "./shared/db-limit";

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

/** Turns D1 limit errors on server routes (images, webhooks, etc.) into clean 503s. */
const dbLimitRequestMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (isDbLimitError(error)) {
      console.warn("Database limit reached:", dbErrorDetail(error));
      return dbLimitResponse();
    }
    throw error;
  }
});

/** Turns D1 limit errors in server functions into 503s and trips the client latch. */
const dbLimitFunctionMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      // `.client` middleware also runs during SSR when a route loader invokes a
      // server function; never latch the module-level client store on the worker.
      if (typeof window !== "undefined") recordDbError(error);
      throw error;
    }
  })
  .server(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (isDbLimitError(error)) {
        console.warn("Database limit reached:", dbErrorDetail(error));
        setResponseStatus(503);
        throw dbLimitError();
      }
      throw error;
    }
  });

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, dbLimitRequestMiddleware],
  functionMiddleware: [dbLimitFunctionMiddleware],
}));
