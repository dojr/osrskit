import type { RootOptions } from "react-dom/client";
import { getQueryClient } from "../shared/query-client";
import { routeOf, type Context } from "./event";
import { isUnsettled, settle } from "./faults";
import type { Send, Settings } from "./sdk.browser";

/** Filled in by `vite.config.ts`, and null in a build without reporting. */
declare const __SENTRY__: Settings | null;

let sending: Promise<Send> | undefined;
/** Apart from the rest, as the page does not need it to show. */
function loadSdk() {
  // So that nothing of the SDK is in builds that do not need it.
  if (!__SENTRY__ || import.meta.env.SSR) return;
  return (sending ??= import("./sdk.browser").then(
    ({ createSend }) => createSend(__SENTRY__),
    (error) => {
      // The next error tries again.
      sending = undefined;
      throw error;
    },
  ));
}

/** Connections that drop, and files of a version that was replaced meanwhile. */
const offline =
  /^(Failed to fetch|NetworkError when|Load failed|network error|error loading dynamically|Importing a module script failed)/i;

/** Reports an error unless that happened already or it is expected. */
export function reportBrowserError(
  error: unknown,
  context: Omit<Context, "route">,
) {
  if (!isUnsettled(error) || offline.test(error.message)) return;
  settle(error);
  const route = routeOf(location.pathname);
  loadSdk()?.then(
    (send) => send(error, { ...context, route }),
    // Nothing is said of it, as that would be another error to report.
    () => {},
  );
}

/**
 * How many parts of the page the server left to the browser as they failed there,
 * which is what React starts those with.
 */
function countServerFaults() {
  const comments = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
  let count = 0;
  while (comments.nextNode())
    if (comments.currentNode.nodeValue === "$!") count++;
  return count;
}

/**
 * Reports what goes wrong in this browser, each by the first that catches it:
 * React for what is drawn, React Query for what is looked up, and the window for
 * everything else. Returns how to have React tell.
 */
export function reportBrowserErrors(): RootOptions | undefined {
  if (!__SENTRY__) return;
  window.addEventListener("error", ({ error }) =>
    reportBrowserError(error, { surface: "window" }),
  );
  window.addEventListener("unhandledrejection", ({ reason }) =>
    reportBrowserError(reason, { surface: "window" }),
  );
  // While the files of this version are still there.
  window.addEventListener("load", () =>
    setTimeout(() => void loadSdk()?.catch(() => {}), 2_000),
  );

  getQueryClient()
    .getQueryCache()
    .subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      const { error } = event.action;
      // The others say that something could not be had, which the page shows.
      if (
        error instanceof TypeError ||
        error instanceof ReferenceError ||
        error instanceof RangeError
      )
        reportBrowserError(error, {
          surface: "query",
          operation: String(event.query.queryKey[0]),
        });
    });

  // React draws those parts again first, which either fails the same way or not.
  let serverFaults = countServerFaults();
  // Without these React passes on what no boundary catches to the window, and logs
  // the rest. That stays the same.
  return {
    onCaughtError(error) {
      console.error(error);
      if (serverFaults && isUnsettled(error)) {
        serverFaults--;
        settle(error);
      }
      reportBrowserError(error, { surface: "react" });
    },
    onRecoverableError(error) {
      console.error(error);
      // The page is fine by now. Without a cause it is only not what the server
      // sent, as with extensions, or what already failed and was reported there.
      if (!(error instanceof Error)) return;
      if ("digest" in error) serverFaults = Math.max(0, serverFaults - 1);
      else reportBrowserError(error.cause, { surface: "react" });
    },
  };
}
