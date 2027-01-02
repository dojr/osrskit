import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ErrorEvent } from "@sentry/browser";
import { createServerError } from "../shared/server-error.ts";
import {
  eventFilter,
  routeOf,
  routes,
  safeEvent,
  safeMessage,
} from "./event.ts";
import { isUnsettled, readSent, refusal, settle } from "./faults.ts";

const secret = "s3cretMarker";

const event = (changes: Partial<ErrorEvent> = {}): ErrorEvent => ({
  type: undefined,
  event_id: "a".repeat(32),
  platform: "javascript",
  release: "osrskit@abc",
  dist: "1",
  environment: "preview",
  tags: { surface: "worker", route: "/dink/$token" },
  exception: {
    values: [
      {
        type: "TypeError",
        value: `Cannot read properties of undefined (reading '${secret}')`,
        mechanism: { type: "worker", handled: false, data: { secret } },
        stacktrace: {
          frames: [
            {
              filename: `/Users/${secret}/site/bundle/index.js`,
              function: `Object.${secret}?`,
              lineno: 1,
              colno: 2,
              vars: { secret },
              context_line: secret,
            },
            { filename: `https://site/storage-log?share=${secret}` },
            { filename: `moz-extension://${secret}/assets/a.js` },
            { filename: "https://site/assets/loot-1_a$.js", function: "read" },
          ],
        },
      },
    ],
  },
  debug_meta: {
    images: [
      {
        type: "sourcemap",
        code_file: "https://site/assets/loot-1_a$.js",
        debug_id: "id",
      },
      { type: "sourcemap", code_file: `/${secret}`, debug_id: "other" },
    ],
  },
  ...changes,
});

test("an event only keeps what is known to be safe", () => {
  const safe = safeEvent(
    event({
      message: secret,
      server_name: secret,
      transaction: secret,
      user: { id: secret, ip_address: secret },
      request: { url: secret, headers: { cookie: secret }, data: secret },
      breadcrumbs: [{ message: secret }],
      contexts: { any: { secret } },
      extra: { secret },
      modules: { [secret]: "1" },
      fingerprint: [secret],
      tags: { surface: "worker", route: "/dink/$token", other: secret },
    }),
  );
  assert.ok(safe);
  assert.doesNotMatch(JSON.stringify(safe), new RegExp(secret));
  assert.deepEqual(safe.tags, {
    app: "osrskit",
    surface: "worker",
    route: "/dink/$token",
  });
  const [{ value, stacktrace }] = safe.exception?.values ?? [];
  assert.equal(value, "Cannot read properties of undefined");
  assert.deepEqual(
    stacktrace?.frames?.map(({ filename, function: name }) => [filename, name]),
    [
      ["app:///index.js", undefined],
      ["app:///assets/loot-1_a$.js", "read"],
    ],
  );
  assert.deepEqual(safe.debug_meta?.images, [
    {
      type: "sourcemap",
      code_file: "app:///assets/loot-1_a$.js",
      debug_id: "id",
    },
  ]);
});

test("messages are only kept as far as they cannot quote anything", () => {
  const says = {
    [`Unexpected token 'a', "${secret}" is not valid JSON`]: "Message withheld",
    [secret]: "Message withheld",
    [`can't access property "${secret}", x is undefined`]:
      "Cannot read properties of undefined",
    [`undefined is not an object (evaluating '${secret}.a')`]:
      "Cannot read properties of undefined",
    [`${secret} is not a function`]: "Something is not a function",
    [`Failed query: select "${secret}"\nparams: ${secret}`]: "Failed query",
    "D1_ERROR: no such table: users: SQLITE_ERROR": "no such table: users",
    [`D1_ERROR: near "${secret}": syntax error: SQLITE_ERROR`]: "D1 error",
    "D1_ERROR: UNIQUE constraint failed: users.id: SQLITE_CONSTRAINT":
      "UNIQUE constraint failed",
    "D1_ERROR: You have exceeded your daily row read limit on D1's free tier":
      "D1 limit reached",
    [`Minified React error #418; visit https://react.dev/${secret}`]:
      "React error #418",
    [`Discord answered 503 to /${secret}`]: "Discord answered 503",
    [`List unavailable (503): https://${secret}`]: "List unavailable (503)",
  };
  for (const [message, expected] of Object.entries(says)) {
    assert.equal(safeMessage(message), expected);
    assert.doesNotMatch(safeMessage(message), new RegExp(secret));
  }
});

test("addresses become the route they are of", () => {
  assert.equal(routeOf("/"), "/");
  assert.equal(routeOf("/storage-log/"), "/storage-log");
  assert.equal(routeOf(`/dink/${secret}`), "/dink/$token");
  assert.equal(routeOf(`/timeline/${secret}`), "/timeline/$name");
  assert.equal(routeOf(`/timeline/link/${secret}`), "/timeline/link/$id");
  assert.equal(routeOf(`/${secret}/x/y`), "(unknown)");

  const tree = readFileSync(
    new URL("../routeTree.gen.ts", import.meta.url),
    "utf8",
  );
  const [, listed] = /interface FileRoutesByFullPath \{(.*?)\}/s.exec(tree)!;
  const known = [...listed.matchAll(/'(.+?)':/g)].map(([, path]) =>
    path.replace(/(?<=.)\/$/, ""),
  );
  assert.deepEqual(known.toSorted(), routes.toSorted());
});

test("scripts of others in the page are not reported", () => {
  const strange = event({ tags: { surface: "window" } });
  strange.exception!.values![0].stacktrace!.frames = [
    { filename: "moz-extension://1/assets/a.js" },
    { filename: "https://site/storage-log" },
  ];
  assert.equal(safeEvent(strange), null);
  assert.ok(safeEvent(event({ tags: { surface: "window" } })));
});

test("the same report is sent once an hour, and others right away", () => {
  let now = 0;
  const filter = eventFilter(() => now);
  assert.ok(filter(event()));
  assert.equal(filter(event({ event_id: "b".repeat(32) })), null);
  const other = event();
  other.exception!.values![0].value = "D1_ERROR: no such table: users";
  assert.ok(filter(other));
  assert.ok(filter(event({ tags: { surface: "ssr" } })));
  now = 60 * 60_000;
  assert.ok(filter(event()));
  const outage = { tags: { surface: "route", outage: "d1-reads" } };
  assert.ok(filter(event(outage)));
  assert.ok(filter(event(outage)));
});

test("only faults that nobody reported are left to report", () => {
  assert.ok(isUnsettled(new TypeError("x")));
  assert.ok(!isUnsettled(refusal("Not logged in")));
  assert.equal(refusal("Not logged in").message, "Not logged in");
  assert.ok(!isUnsettled(settle(new TypeError("x"))));
  assert.ok(!isUnsettled(createServerError("db-limit")));
  assert.ok(!isUnsettled(new DOMException("x", "AbortError")));
  assert.ok(!isUnsettled({ isNotFound: true }));
  let caught: unknown;
  try {
    readSent(() => JSON.parse(secret));
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof SyntaxError && !isUnsettled(caught));
  assert.equal(
    readSent(() => 1),
    1,
  );
});
