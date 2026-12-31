import type { ErrorEvent, Exception, StackFrame } from "@sentry/browser";
import { classifyServerError } from "../shared/server-error.ts";

/** What a report says besides the error, all of which comes from the code. */
export type Context = {
  /** Which boundary caught it. */
  surface:
    | "window"
    | "react"
    | "query"
    | "handled"
    | "server-function"
    | "route"
    | "ssr"
    | "worker";
  /** What was being done, such as a server function's name. */
  operation?: string;
  /** The page it happened on, as in `routes`. */
  route?: string;
  /** Set when this is the only report of something that keeps failing. */
  outage?: string;
};

/** Every page and address the site has, as `src/routeTree.gen.ts` lists them. */
export const routes = [
  "/",
  "/api/planner/answers",
  "/auth/callback",
  "/auth/login",
  "/character",
  "/collection-log",
  "/convert",
  "/convert/$user/$hash",
  "/credits",
  "/dink/$token",
  "/everyone",
  "/faq",
  "/history",
  "/loot",
  "/planner",
  "/screenshot/$file",
  "/screenshots",
  "/share-image/$id",
  "/ships",
  "/storage-log",
  "/tidy",
  "/timeline",
  "/timeline-data/$id",
  "/timeline-picture/$id/$file",
  "/timeline/$name",
  "/timeline/link/$id",
];

/** The route of an address, without what is filled in, as that can be a secret. */
export function routeOf(pathname: string) {
  const parts = pathname.replace(/(?<=.)\/$/, "").split("/");
  const matches = (route: string, exact: boolean) => {
    const names = route.split("/");
    return (
      names.length === parts.length &&
      names.every(
        (name, index) =>
          name === parts[index] || (!exact && name.startsWith("$")),
      )
    );
  };
  return (
    routes.find((route) => matches(route, true)) ??
    routes.find((route) => matches(route, false)) ??
    "(unknown)"
  );
}

/**
 * What may be said of an error. Messages can quote anything, such as a name or
 * part of a file, so only what is known to be harmless is kept. Cloudflare's
 * logs still have the whole message of what fails on the server.
 */
const safeMessages: [RegExp, (...found: string[]) => string][] = [
  [
    /^Cannot (read|set) properties of (undefined|null)\b/,
    (_, what, of) => `Cannot ${what} properties of ${of}`,
  ],
  // The same in Firefox and Safari.
  [
    /^can't access property .* (undefined|null)$/s,
    (_, of) => `Cannot read properties of ${of}`,
  ],
  [
    /^(undefined|null) is not an object\b/,
    (_, of) => `Cannot read properties of ${of}`,
  ],
  [
    /\bis not (a function|a constructor|defined|iterable)\b/,
    (_, what) => `Something is not ${what}`,
  ],
  [
    /^Maximum call stack size exceeded$|^too much recursion$/,
    () => "Too much recursion",
  ],
  [
    /^Minified React error #(\d{1,4});/,
    (_, number) => `React error #${number}`,
  ],
  [/^Failed query:/, () => "Failed query"],
  [
    /\b(no such (?:table|column|index): \w{1,60}(?:\.\w{1,60})?)/,
    (_, what) => what,
  ],
  [
    /\b((?:UNIQUE|NOT NULL|CHECK|FOREIGN KEY) constraint failed)/,
    (_, what) => what,
  ],
  [/^(?:D1_ERROR|SQLITE)\b/, () => "D1 error"],
  [
    /^(Discord|The hiscores) answered (\d{3})\b/,
    (_, who, status) => `${who} answered ${status}`,
  ],
  [
    /^List unavailable \((\d{3})\):/,
    (_, status) => `List unavailable (${status})`,
  ],
  [
    /^(The picture has no size|The scan gave no scores|Network connection lost)\.?$/,
    (_, what) => what,
  ],
  [/\bIMAGES_\w*?ERROR:? (\d{4})\b/, (_, code) => `Images error ${code}`],
  [/^(?:AiError: )?(\d{4}): /, (_, code) => `Workers AI error ${code}`],
  [/\((100\d{2})\)$/, (_, code) => `R2 error ${code}`],
];

export function safeMessage(message = "") {
  // These name the limit in many ways, and are told apart by the outage.
  if (classifyServerError(message)?.code === "db-limit")
    return "D1 limit reached";
  for (const [pattern, say] of safeMessages) {
    const found = pattern.exec(message);
    if (found) return say(...found);
  }
  return "Message withheld";
}

/**
 * Where a file of the site is, without the address of the page or the folder it
 * was built in. Other files, such as those of extensions, have none.
 */
function safeFile(file = "") {
  if (/^[\w-]*extension:/.test(file)) return;
  const own = /(?:^|\/)((?:assets\/[\w.$-]+|index)\.js)$/.exec(file);
  if (own) return "app:///" + own[1];
  return /^(?:node|cloudflare)(?:-internal)?:[\w/-]+$/.test(file)
    ? file
    : undefined;
}

function safeFrame({
  filename,
  abs_path,
  function: name,
  lineno,
  colno,
}: StackFrame): StackFrame[] {
  const file = safeFile(filename) ?? safeFile(abs_path);
  if (!file) return [];
  return [
    {
      filename: file,
      abs_path: file,
      lineno,
      colno,
      function: name && /^[\w$.<>[\] ]{1,80}$/.test(name) ? name : undefined,
      in_app: file.startsWith("app:///"),
    },
  ];
}

const safeException = ({
  type,
  value,
  mechanism,
  stacktrace,
}: Exception): Exception => ({
  type: type && /^\w{1,60}$/.test(type) ? type : "Error",
  value: safeMessage(value),
  mechanism: mechanism && {
    type: mechanism.type,
    handled: mechanism.handled,
    exception_id: mechanism.exception_id,
    parent_id: mechanism.parent_id,
  },
  stacktrace: stacktrace?.frames && {
    frames: stacktrace.frames.flatMap(safeFrame),
  },
});

/**
 * Makes a new event with only what is known to be safe, so that whatever else the
 * SDK comes to add is left out. No addresses, headers, cookies, breadcrumbs,
 * people or their data are ever in it.
 */
export function safeEvent(event: ErrorEvent): ErrorEvent | null {
  const { surface, operation, route, outage } = (event.tags ??
    {}) as Partial<Context>;
  const values = event.exception?.values?.map(safeException) ?? [];
  // Extensions and scripts that others add to the page also end up there.
  if (
    surface === "window" &&
    !values.some(({ stacktrace }) =>
      stacktrace?.frames?.some((frame) => frame.in_app),
    )
  )
    return null;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: "error",
    release: event.release,
    dist: event.dist,
    environment: event.environment,
    transaction: operation ?? route,
    tags: {
      app: "osrskit",
      surface,
      ...(operation && { operation }),
      ...(route && { route }),
      ...(outage && { outage }),
    },
    exception: { values },
    // Which source map belongs to which file.
    debug_meta: {
      images: event.debug_meta?.images?.flatMap((image) => {
        if (image.type !== "sourcemap") return [];
        const file = safeFile(image.code_file);
        return file
          ? [{ type: image.type, code_file: file, debug_id: image.debug_id }]
          : [];
      }),
    },
  };
}

/** How long the same report is not sent again. */
const quietFor = 60 * 60_000;

/**
 * Prepares events for sending. Something that keeps failing in the same way, such
 * as for a converter that asks every minute, is only sent now and then.
 */
export function eventFilter(now = Date.now) {
  const sent = new Map<string, number>();
  return (event: ErrorEvent) => {
    const safe = safeEvent(event);
    // Outages keep track of whether they are over themselves.
    if (!safe || safe.tags?.outage) return safe;
    const same = JSON.stringify([safe.tags, safe.exception]);
    const last = sent.get(same);
    if (last !== undefined && now() - last < quietFor) return null;
    sent.set(same, now());
    return safe;
  };
}

/**
 * How both SDKs are set up. Only what is caught in `src/monitoring` is sent, so
 * nothing is instrumented and there is no tracing, replay, logs or sessions.
 */
export const sdkOptions = {
  defaultIntegrations: false as const,
  maxBreadcrumbs: 0,
  sendClientReports: false,
  traceLifecycle: "static" as const,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
};
