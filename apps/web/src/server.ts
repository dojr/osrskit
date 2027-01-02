import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { routeOf } from "./monitoring/event";
import { isBadCall, settle } from "./monitoring/faults";
import {
  reportLoggedErrors,
  reportServerError,
} from "./monitoring/report.server";

reportLoggedErrors();

const answer = createStartHandler((page) => {
  // The page shows these, so nothing throws them any further.
  for (const { status, error } of page.router.state.matches)
    if (status === "error")
      reportServerError(error, {
        surface: "ssr",
        route: routeOf(page.router.state.location.pathname),
      });
  return defaultStreamHandler(page);
});

/** Where the Worker starts, and the last to see an error before Cloudflare. */
export default createServerEntry({
  async fetch(request) {
    try {
      return await answer(request);
    } catch (error) {
      const route = routeOf(new URL(request.url).pathname);
      // The visitor left, or asked for a server function that there is not.
      if (
        request.signal.aborted ||
        (error instanceof Error && isBadCall(request, error))
      )
        settle(error);
      reportServerError(error, {
        surface: "worker",
        route,
        operation: `${request.method} ${route}`,
      });
      throw error;
    }
  },
});
