import { env, waitUntil } from "cloudflare:workers";
import {
  createStackParser,
  createTransport,
  linkedErrorsIntegration,
  Scope,
} from "@sentry/core";
import { nodeStackLineParser, ServerRuntimeClient } from "@sentry/core/server";
import { getRequestUrl } from "@tanstack/react-start/server";
import { classifyServerError } from "../shared/server-error";
import { eventFilter, routeOf, sdkOptions, type Context } from "./event";
import { isUnsettled, settle } from "./faults";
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
 * Where Cloudflare's data center remembers which outages were reported, as the
 * site runs as many copies that come and go. It is forgotten at midnight UTC,
 * when the daily allowances start over.
 */
const cache = (caches as unknown as { default: Cache }).default;
const marker = (key: string) => "https://outages.osrskit.invalid/" + key;
const outages = new Outages({
  async claim(key) {
    if (await cache.match(marker(key))) return false;
    const day = 24 * 60 * 60;
    const left = day - (Math.floor(Date.now() / 1000) % day);
    await cache.put(
      marker(key),
      new Response("reported", {
        headers: { "Cache-Control": "max-age=" + left },
      }),
    );
    return true;
  },
  release: (key) => cache.delete(marker(key)),
});

/**
 * Reports something that is likely to keep failing for a while, only the first
 * time until `recovered` is called with the same key.
 */
export function reportOutage(outage: string, error: unknown, context: Context) {
  settle(error);
  if (!isOn()) return;
  inBackground(
    outages.begin(outage).then((first) => {
      if (first) send(error, { ...context, outage });
    }),
  );
}

/** Says that something works, after which it is reported again if it fails. */
export function recovered(outage: string) {
  if (outages.has(outage)) inBackground(outages.end(outage));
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

/** Notices when D1 works again, which only matters after reaching a limit. */
export const watchDatabase = (database: D1Database) =>
  outages.watch(database, recovered);

/**
 * TanStack Start only logs the errors of a page that it can partly show, so this
 * reports what is logged and was not reported yet.
 */
export function reportLoggedErrors() {
  if (!isOn()) return;
  const log = console.error;
  console.error = (...parts: unknown[]) => {
    log(...parts);
    for (const part of parts)
      if (isUnsettled(part))
        reportServerError(part, { surface: "ssr", route: currentRoute() });
  };
}

function currentRoute() {
  try {
    return routeOf(getRequestUrl().pathname);
  } catch {
    // Not while answering a request.
  }
}
