import { env, waitUntil } from "cloudflare:workers";
import {
  createStackParser,
  createTransport,
  linkedErrorsIntegration,
  Scope,
} from "@sentry/core";
import { nodeStackLineParser, ServerRuntimeClient } from "@sentry/core/server";
import { getRequest } from "@tanstack/react-start/server";
import { classifyServerError } from "../shared/server-error";
import {
  eventFilter,
  routeOf,
  safeMessage,
  sdkOptions,
  type Context,
} from "./event";
import { isBadCall, isCall, isUnsettled, settle } from "./faults";
import { limitReached, Outages } from "./outages";

/** Filled in by `vite.config.ts`, and empty in a build without reporting. */
declare const __SENTRY_DSN__: string;

const isOn = () => env.SENTRY_ENABLED === "true" && !!__SENTRY_DSN__;

// What was sent lately, for as long as this copy of the Worker runs.
const beforeSend = eventFilter();

/**
 * A client for one report. Requests cannot wait for each other's connections in a
 * Worker, which one for all of them would do.
 */
const newClient = () =>
  new ServerRuntimeClient({
    ...sdkOptions,
    platform: "javascript",
    dsn: __SENTRY_DSN__,
    environment: env.SENTRY_ENVIRONMENT,
    release: env.SENTRY_RELEASE,
    dist: env.SENTRY_DIST,
    integrations: [linkedErrorsIntegration()],
    stackParser: createStackParser(nodeStackLineParser()),
    transport: (options) =>
      createTransport(options, async ({ body }) => {
        const response = await fetch(options.url, {
          method: "POST",
          headers: options.headers,
          body: body as BodyInit,
          signal: AbortSignal.timeout(5_000),
        });
        await response.body?.cancel();
        return { statusCode: response.status };
      }),
    beforeSend,
  });

/** Goes on after the answer, and never gets in the way of it. */
function inBackground(work: Promise<unknown>) {
  waitUntil(work.catch(() => {}));
}

function send(error: unknown, context: Context) {
  const scope = new Scope();
  scope.setTags(context);
  const client = newClient();
  client.init();
  client.captureException(
    error,
    {
      // For the errors that caused it.
      originalException: error,
      mechanism: {
        type: context.surface,
        // Whether the visitor got an answer that was made for it.
        handled: context.surface !== "worker",
      },
    },
    scope,
  );
  inBackground(Promise.resolve(client.flush(6_000)));
}

/**
 * Cloudflare's data center remembers what is failing, as the site runs as many
 * copies that come and go. Its cache wants the site's own address, though nothing
 * answers there.
 */
const outages = new Outages(async (key, seconds) => {
  const cache = (caches as unknown as { default: Cache }).default;
  const mark = "https://osrskit.diarrhea.dev/outage/" + key;
  const told = !!(await cache.match(mark));
  const headers = { "Cache-Control": "max-age=" + seconds };
  await cache.put(mark, new Response("failing", { headers }));
  return told;
});

/**
 * Reports something that is likely to keep failing for a while, only the first
 * time of each outage.
 */
export function reportOutage(outage: string, error: unknown, context: Context) {
  settle(error);
  if (!isOn()) return;
  // The same thing can fail in several ways, and one must not hide another.
  const kind =
    outage.startsWith("d1-") || !(error instanceof Error)
      ? ""
      : `/${error.name}/${encodeURIComponent(safeMessage(error.message))}`;
  inBackground(
    outages.failed(outage + kind).then((news) => {
      if (news) send(error, { ...context, outage });
    }),
  );
}

/**
 * Reports an error unless that happened already or it is expected. Each boundary
 * calls it with what it catches, so the first one to see an error reports it.
 */
export function reportServerError(error: unknown, context: Context) {
  if (!isOn() || !isUnsettled(error)) return;
  settle(error);
  const limit =
    classifyServerError(error)?.code === "db-limit" && limitReached(error);
  if (limit) reportOutage(limit, error, context);
  else send(error, context);
}

/**
 * TanStack Start only logs the errors of a page that it can partly show, so this
 * reports what is logged and was not reported yet.
 */
export function reportLoggedErrors() {
  if (!isOn()) return;
  const log = console.error;
  console.error = (...parts: unknown[]) => {
    log(...parts);
    const error = parts.find(isUnsettled);
    if (!error) return;
    const request = currentRequest();
    if (request && isBadCall(request, error)) return;
    if (request && isCall(request))
      return reportServerError(error, { surface: "server-function" });
    const route = request && routeOf(new URL(request.url).pathname);
    reportServerError(error, { surface: "ssr", route });
  };
}

function currentRequest() {
  try {
    return getRequest();
  } catch {
    // Not while answering one.
  }
}
