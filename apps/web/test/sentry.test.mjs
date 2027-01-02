// Builds the site as for production, makes it fail, and looks at what it would have
// sent to Sentry. Nothing leaves this computer.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { SourceMap } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify, stripVTControlCharacters } from "node:util";
import { gunzipSync } from "node:zlib";
import test from "node:test";
import { chromium, firefox } from "playwright-core";

const root = fileURLToPath(new URL("../", import.meta.url));
const workspaceRoot = resolve(root, "../..");
const bin = (name) => join(workspaceRoot, "node_modules", ".bin", name);
const run = promisify(execFile);
const database = "00000000-0000-4000-8000-000000000001";
const secret = "s3cretMarker";
const output = ".cloudflare/output/v1/workers/default";

/** Copies the site to a folder of its own, where it can be broken. */
export function makeSite() {
  const site = mkdtempSync(join(tmpdir(), "osrskit-sentry-"));
  for (const path of [
    "src",
    "public",
    "migrations",
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "cloudflare.config.ts",
  ])
    cpSync(join(root, path), join(site, path), { recursive: true });
  symlinkSync(
    join(workspaceRoot, "node_modules"),
    join(site, "node_modules"),
    "dir",
  );
  cpSync(
    join(root, "test/fixtures/sentry-fault.tsx"),
    join(site, "src/routes/fault.tsx"),
  );
  // Fails as soon as the server function that uses it is loaded, which has a file
  // of its own as it takes all others in there down with it.
  writeFileSync(
    join(site, "src/on-broken.ts"),
    `import { createServerFn } from "@tanstack/react-start";
import { broken } from "./broken";

export const onBroken = createServerFn({ method: "POST" }).handler(() => broken);
`,
  );
  writeFileSync(
    join(site, "src/broken.ts"),
    `export const broken: string = (() => {
  throw new TypeError("${secret} of broken"); // fault: broken
})();
`,
  );
  const edit = (file, from, to) => {
    const text = readFileSync(join(site, file), "utf8");
    assert(text.includes(from), `${file} has no ${from}`);
    writeFileSync(join(site, file), text.replace(from, to));
  };
  edit(
    "vite.config.ts",
    "cloudflare(),",
    "cloudflare({ remoteBindings: false }),",
  );
  // The local database, also for what is built for production.
  edit("cloudflare.config.ts", 'mode === "development"', "mode");
  edit("src/monitoring/event.ts", '  "/faq",', '  "/faq",\n  "/fault",');
  return site;
}

/** Where the error of a stack was, according to the source maps of the build. */
function original(site, part, { filename, lineno, colno }) {
  const file = join(site, output, part, filename.replace("app:///", ""));
  const map = new SourceMap(JSON.parse(readFileSync(file + ".map", "utf8")));
  const found = map.findEntry(lineno - 1, colno - 1);
  const [, source] = /^(src\/.*?)(?:\?.*)?$/.exec(found.originalSource) ?? [];
  assert(source, `${filename}:${lineno}:${colno} is not in the source`);
  const lines = readFileSync(join(site, source), "utf8").split("\n");
  return { source, line: lines[found.originalLine] };
}

/** As the site's own calls are, which all others are refused for. */
const sameOrigin = { headers: { "Sec-Fetch-Site": "same-origin" } };

const settings = (enabled, dsn) => ({
  ...process.env,
  SENTRY_ENABLED: enabled,
  SENTRY_DSN: dsn,
  // Another project, to tell who sent something.
  SENTRY_BROWSER_DSN: dsn.replace(/1$/, "2"),
  SENTRY_ENVIRONMENT: "preview",
  SENTRY_RELEASE: "osrskit@test",
  SENTRY_DIST: "1",
});

test("what is reported to Sentry", { timeout: 400_000 }, async (t) => {
  const site = makeSite();
  const envelopes = [];
  let reachable = true;
  const sink = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    let body = Buffer.concat(chunks);
    if (request.headers["content-encoding"] === "gzip") body = gunzipSync(body);
    response.setHeader("Access-Control-Allow-Origin", "*");
    if (request.method === "POST")
      envelopes.push({
        from: request.url.startsWith("/api/2/") ? "browser" : "server",
        text: body.toString(),
      });
    if (reachable) response.end("{}");
  });
  sink.listen(0, "127.0.0.1");
  await once(sink, "listening");
  const dsn = `http://public@127.0.0.1:${sink.address().port}/1`;

  let worker;
  let origin;
  const stop = async () => {
    if (!worker || worker.exitCode !== null) return;
    const closed = once(worker, "close");
    worker.kill();
    await closed;
  };
  t.after(async () => {
    await stop();
    sink.closeAllConnections();
    sink.close();
    rmSync(site, { recursive: true, force: true });
  });

  async function build(enabled) {
    const env = settings(enabled, dsn);
    await run(bin("vite"), ["build"], { cwd: site, env, maxBuffer: 1e8 });
  }
  /** Starts the site, which forgets what it reported before. */
  async function start() {
    await stop();
    origin = undefined;
    let log = "";
    const args = ["preview", "--host", "127.0.0.1", "--port", "0"];
    worker = spawn(bin("vite"), args, { cwd: site });
    worker.stdout.on("data", (chunk) => (log += chunk));
    worker.stderr.on("data", (chunk) => (log += chunk));
    for (let tries = 0; tries < 200 && !origin; tries++) {
      assert.equal(worker.exitCode, null, log);
      origin = stripVTControlCharacters(log).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      await sleep(100);
    }
    assert(origin, log);
  }
  async function sql(command) {
    const response = await fetch(
      `${origin}/cdn-cgi/local/explorer/api/d1/database/${database}/raw`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: command, params: [] }),
      },
    );
    const answer = await response.json();
    assert(answer.success, JSON.stringify(answer));
  }
  const ask = (path, init) =>
    fetch(origin + path, {
      redirect: "manual",
      ...init,
      headers: {
        Accept: "text/html",
        Authorization: "Bearer " + secret,
        Cookie: "osrskit-session=" + secret,
        "X-Secret": secret,
        ...init?.headers,
      },
    });
  /** What comes in because of something, after which nothing else does. */
  async function reports(act) {
    envelopes.length = 0;
    const result = await act();
    await sleep(1_500);
    const events = envelopes.map(({ from, text: envelope }) => {
      assert.doesNotMatch(envelope, new RegExp(secret));
      assert.doesNotMatch(
        envelope,
        /127\.0\.0\.1:\d+\/(?!1)|\/Users\/|\/home\//,
      );
      const [, type, event] = envelope.split("\n");
      assert.equal(JSON.parse(type).type, "event");
      return { from, ...JSON.parse(event) };
    });
    return { result, events };
  }

  await run(bin("cf"), ["d1", "migrations", "apply", database, "--local"], {
    cwd: site,
  });
  await build("true");
  await start();

  await t.test("source maps name no folders of this computer", () => {
    for (const map of globSync(join(site, output, "**/*.map")))
      for (const source of JSON.parse(readFileSync(map, "utf8")).sources)
        assert.doesNotMatch(
          source,
          /^\/|\.\.\/|Users|home|osrskit-sentry/,
          map,
        );
  });

  for (const [name, path, init, tags] of [
    [
      "route",
      "/fault",
      { method: "POST" },
      { surface: "worker", operation: "POST /fault" },
    ],
    ["render", "/fault?how=render", {}, { surface: "ssr", route: "/fault" }],
    ["late", "/fault?how=late", {}, { surface: "ssr", route: "/fault" }],
    ["loader", "/fault?how=loader", {}, { surface: "ssr", route: "/fault" }],
  ])
    await t.test(
      `${name} faults give one event of the right line`,
      async () => {
        const { result, events } = await reports(async () => {
          const response = await ask(
            path + (path.includes("?") ? "&" : "?") + "token=" + secret,
            init,
          );
          await response.text();
          return response.status;
        });
        // The rest of a page is still shown, and drawn again by the browser.
        const partly = name === "late" || name === "render";
        assert.equal(result, partly ? 200 : 500);
        assert.equal(events.length, 1, JSON.stringify(events, null, 1));
        const [event] = events;
        assert.equal(event.release, "osrskit@test");
        assert.equal(event.dist, "1");
        assert.equal(event.environment, "preview");
        for (const [tag, value] of Object.entries(tags))
          assert.equal(event.tags[tag], value);
        assert.equal(event.exception.values.length, 2, "with its cause");
        const { frames } = event.exception.values.at(-1).stacktrace;
        const { source, line } = original(site, "bundle", frames.at(-1));
        assert.equal(source, "src/routes/fault.tsx");
        assert.match(line, new RegExp("fault: " + name));
      },
    );

  await t.test("probes, missing pages and refusals give none", async () => {
    const { events } = await reports(async () => {
      for (const [path, init] of [
        ["/" + secret],
        ["/%E0%A4%A"],
        ["/_serverFn/"],
        ["/_serverFn/" + secret],
        ["/_serverFn/__proto__", sameOrigin],
        ["/_serverFn/" + "a".repeat(64), sameOrigin],
        ["/_serverFn/x?payload={"],
        ["/dink/" + secret, { method: "POST", body: "{" }],
        ["/convert", { method: "POST" }],
        ["/screenshot/" + secret],
        ["/timeline/Nobody"],
        ["/auth/callback?code=" + secret],
        ["/auth/callback", { headers: { Cookie: "osrskit-login=null" } }],
        ["/share-image/" + secret.repeat(50)],
      ])
        await (await ask(path, init)).text();
    });
    assert.deepEqual(events, []);
  });

  await t.test(
    "nothing that a server function is sent is a fault",
    async () => {
      const ids = new Set(
        globSync(join(site, output, "assets/**/*.js")).flatMap(
          (file) => readFileSync(file, "utf8").match(/\b[a-f\d]{64}\b/g) ?? [],
        ),
      );
      assert(ids.size > 20, `found ${ids.size} functions`);
      const { result, events } = await reports(async () => {
        const answers = [];
        for (const id of ids) {
          const send = async (query, { type, ...init } = {}) => {
            const headers = {
              "Sec-Fetch-Site": "same-origin",
              "x-tsr-serverfn": "true",
              "Content-Type": type ?? "application/json",
            };
            const path = `/_serverFn/${id}${query}`;
            const response = await ask(path, { ...init, headers });
            answers.push(response.status);
            await response.text();
          };
          const wrong = JSON.stringify({ data: { id: secret } });
          const unknown = JSON.stringify({ t: { t: 10 }, f: 127, m: [] });
          for (const body of ["", "{", "{}", "[]", "null", wrong, unknown])
            await send("", { method: "POST", body });
          const form = "multipart/form-data";
          for (const type of [form, form + "; boundary=a"])
            await send("", { method: "POST", body: "x", type });
          await send("");
          for (const payload of ["{", "{}", "[]", wrong])
            await send("?payload=" + encodeURIComponent(payload));
        }
        return answers;
      });
      assert(result.includes(500), "some of it is refused");
      // Except for the one that does not load, whatever it is sent.
      assert.equal(events.length, 1, JSON.stringify(events, null, 1));
      assert.equal(events[0].tags.surface, "server-function");
      const { frames } = events[0].exception.values.at(-1).stacktrace;
      const { source } = original(site, "bundle", frames.at(-1));
      assert.equal(source, "src/broken.ts");
    },
  );

  await t.test("a D1 limit is reported once until it is over", async () => {
    const poll = async () => {
      const response = await ask("/convert", { method: "POST" });
      return [
        response.status,
        response.headers.get("X-OSRSKit-Error"),
        await response.text(),
      ];
    };
    const limited = [503, "db-limit", "Database limit reached"];
    // The same error through D1 itself, as it has no limits here.
    const breakIt = () =>
      sql(`CREATE TRIGGER over BEFORE UPDATE ON converters BEGIN
          SELECT RAISE(ABORT, 'D1_ERROR: You have exceeded your daily row write limit on D1''s free tier');
        END`);
    const fixIt = () => sql("DROP TRIGGER over");
    // The key above is known, so that polling writes.
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(secret),
    );
    const hash = Buffer.from(digest).toString("base64url");
    await sql(
      `INSERT INTO converters (key_hash, name) VALUES ('${hash}', 'test')`,
    );
    assert.equal((await poll())[0], 200);

    await breakIt();
    const first = await reports(async () => {
      for (let i = 0; i < 5; i++) assert.deepEqual(await poll(), limited);
    });
    assert.equal(first.events.length, 1);
    assert.equal(first.events[0].tags.outage, "d1-writes");
    assert.equal(first.events[0].tags.operation, "POST /convert");

    await fixIt();
    const working = await reports(async () => {
      assert.equal((await poll())[0], 200);
    });
    assert.deepEqual(working.events, []);

    await sql("ALTER TABLE screenshots RENAME TO elsewhere");
    const other = await reports(async () => {
      for (let i = 0; i < 3; i++)
        assert.deepEqual(await poll(), [500, "server-error", "Server error"]);
    });
    assert.equal(other.events.length, 1);
    assert.equal(other.events[0].tags.outage, undefined);
    assert(
      other.events[0].exception.values.some(
        ({ value }) => value === "no such table: screenshots",
      ),
    );
    await sql("ALTER TABLE elsewhere RENAME TO screenshots");

    await breakIt();
    const again = await reports(async () => {
      for (let i = 0; i < 3; i++) assert.deepEqual(await poll(), limited);
    });
    assert.deepEqual(again.events, [], "the same limit on the same day");
    await fixIt();
  });

  await t.test("a page that cannot be looked up is reported once", async () => {
    await sql("ALTER TABLE timelines RENAME TO elsewhere");
    const { result, events } = await reports(async () =>
      (await ask("/timeline/Zezima")).text(),
    );
    await sql("ALTER TABLE elsewhere RENAME TO timelines");
    assert.match(result, /Couldn(&#x27;|’|')t load this timeline/);
    assert.equal(events.length, 1);
    assert.equal(events[0].tags.surface, "server-function");
    assert.equal(events[0].tags.operation, "findTimelineFn");
  });

  await t.test("answers do not wait for Sentry", async () => {
    reachable = false;
    await sql("ALTER TABLE users RENAME TO elsewhere");
    const started = Date.now();
    const { result } = await reports(async () => {
      const response = await ask("/auth/login?to=/loot");
      return [
        response.status,
        response.headers.get("Location"),
        Date.now() - started,
      ];
    });
    await sql("ALTER TABLE elsewhere RENAME TO users");
    reachable = true;
    assert(result[2] < 2_000, "took " + result[2]);
    assert.equal((await ask("/storage-log")).status, 200);
  });

  for (const [name, launch] of [
    ["Firefox", () => firefox.launch()],
    ["Chrome", () => chromium.launch({ channel: "chrome" })],
  ])
    await t.test(`${name} and the server share the faults`, async (t) => {
      const browser = await launch().catch((error) => {
        // One of them has to be there, which `npx playwright-core install` does.
        if (name === "Firefox") throw error;
      });
      if (!browser) return t.skip(name + " is not installed");
      t.after(() => browser.close());
      await start();
      for (const [how, from, surface] of [
        ["click", "browser", "window"],
        ["draw", "browser", "react"],
        ["query", "browser", "query"],
        ["rejection", "browser", "window"],
        ["function", "server", "server-function"],
        ["broken", "server", "server-function"],
        ["render", "server", "ssr"],
        ["late", "server", "ssr"],
        // The browser fails these again.
        ["both", "server", "ssr"],
        ["late-both", "server", "ssr"],
        ["loader", "server", "ssr"],
        ["refusal"],
        ["offline"],
        ["nothing"],
      ]) {
        const { events } = await reports(async () => {
          const page = await browser.newPage();
          await page.goto(
            `${origin}/fault?how=${how}&token=${secret}#${secret}`,
          );
          await page.waitForLoadState("networkidle").catch(() => {});
          await sleep(300);
          if (how === "click")
            for (let i = 0; i < 3; i++)
              await page.getByRole("button", { name: "Fail" }).click();
          await sleep(1_000);
          await page.close();
        });
        const seen = events.map((event) => [event.from, event.tags.surface]);
        assert.deepEqual(seen, from ? [[from, surface]] : [], how);
        if (!from) continue;
        const { frames } = events[0].exception.values.at(-1).stacktrace;
        const part = from === "browser" ? "assets" : "bundle";
        const { line } = original(site, part, frames.at(-1));
        assert.match(line, new RegExp(`fault: ${how}$`));
      }
      await t.test("an SDK that did not load is tried again", async () => {
        const { events } = await reports(async () => {
          const page = await browser.newPage();
          let blocked = 0;
          await page.route(/sdk\.browser/, (route) =>
            blocked++ ? route.continue() : route.abort(),
          );
          await page.goto(origin + "/fault?how=nothing");
          await sleep(500);
          for (let i = 0; i < 2; i++) {
            await page.getByRole("button", { name: "Fail" }).click();
            await sleep(1_000);
          }
          await page.close();
          assert(blocked > 1, "asked for it again");
        });
        assert.equal(events.length, 1);
      });
    });

  await t.test("without reporting nothing is sent or shipped", async () => {
    await build("false");
    await start();
    const { result, events } = await reports(async () => {
      const response = await ask("/fault", { method: "POST" });
      return response.status;
    });
    assert.equal(result, 500);
    assert.deepEqual(events, []);
    assert.equal((await ask("/storage-log")).status, 200);
    const files = join(site, output, "assets");
    assert.deepEqual(globSync(files + "/**/*.map"), []);
    for (const file of globSync(files + "/**/*.js"))
      assert.doesNotMatch(readFileSync(file, "utf8"), /sentry_key/);
  });
});
