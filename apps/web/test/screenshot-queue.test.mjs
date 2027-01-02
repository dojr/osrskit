import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify, stripVTControlCharacters } from "node:util";
import test from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const workspaceRoot = resolve(root, "../..");
const cf = join(workspaceRoot, "node_modules", ".bin", "cf");
const database = "00000000-0000-4000-8000-000000000001";
const keys = ["queue-test-one", "queue-test-two"];
const future = Date.UTC(2100, 0, 1);
const lease = 5 * 60 * 1000;
const batchSize = 10;

test("converter queue on local D1", { timeout: 90_000 }, async (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "osrskit-queue-"));
  let worker;
  let stopped;
  t.after(async () => {
    worker?.kill();
    await stopped;
    rmSync(fixture, { recursive: true, force: true });
  });
  for (const path of [
    "src",
    "public",
    "migrations",
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "cloudflare.config.ts",
  ]) {
    cpSync(join(root, path), join(fixture, path), { recursive: true });
  }
  symlinkSync(
    join(workspaceRoot, "node_modules"),
    join(fixture, "node_modules"),
    "dir",
  );

  // Vite's Cloudflare plugin normally proxies the AI binding to Cloudflare.
  // Keep the bindings and Vite's dependency cache inside the disposable setup.
  const vitePath = join(fixture, "vite.config.ts");
  const vite = readFileSync(vitePath, "utf8");
  assert(vite.includes("cloudflare(),"));
  assert(vite.includes("export default defineConfig({"));
  writeFileSync(
    vitePath,
    vite
      .replace("cloudflare(),", "cloudflare({ remoteBindings: false }),")
      .replace(
        "export default defineConfig({",
        'export default defineConfig({ cacheDir: ".vite-cache",',
      ),
  );

  await promisify(execFile)(
    cf,
    ["d1", "migrations", "apply", database, "--local"],
    {
      cwd: fixture,
      timeout: 20_000,
    },
  );
  worker = spawn(cf, ["dev", "--", "--host", "127.0.0.1", "--port", "0"], {
    cwd: fixture,
    stdio: ["ignore", "pipe", "pipe"],
  });
  stopped = once(worker, "close");

  let output = "";
  worker.stdout.on("data", (chunk) => {
    output += chunk;
  });
  worker.stderr.on("data", (chunk) => {
    output += chunk;
  });
  const origin = await eventually(
    () => {
      assert.equal(worker.exitCode, null, output);
      return stripVTControlCharacters(output).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    },
    () => `Local Worker did not start:\n${output}`,
    150,
  );
  const explorer = "/cdn-cgi/local/explorer/api";

  async function post(path, body) {
    const response = await fetch(origin + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const json = await response.json();
    assert(response.ok && json.success, JSON.stringify(json));
    return json.result;
  }

  async function sql(statement, params = []) {
    const [result] = await post(`${explorer}/d1/database/${database}/raw`, {
      sql: statement,
      params: params.map(String),
    });
    return result.results.rows;
  }

  async function poll(key = keys[0]) {
    const response = await fetch(origin + "/convert", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.batchSize, batchSize);
    return data.pictures;
  }

  async function costs(count) {
    const rows = await eventually(
      async () => {
        const { rows } = await post(`${explorer}/local/observability/query`, {
          sql: `SELECT trace_id,
                     json_extract(attributes, '$."db.query.text"') AS query,
                     json_extract(attributes, '$."cloudflare.d1.response.rows_read"') AS reads
              FROM spans
              WHERE kind = 'd1' AND query IS NOT NULL
                AND trace_id IN (SELECT trace_id FROM spans WHERE kind = 'http' AND name = 'POST'
                  AND json_extract(attributes, '$."url.path"') = '/convert')
              ORDER BY start_ms`,
        });
        return rows.length >= count * 2 && rows;
      },
      () => `Missing D1 spans for ${count} polls:\n${output}`,
    );
    const polls = Map.groupBy(rows, ([trace]) => trace);
    assert.equal(polls.size, count);
    return [...polls.values()].map((statements) => {
      assert.equal(statements.length, 2);
      const auth = statements.find(([, query]) =>
        /^update "converters"/i.test(query),
      );
      const claim = statements.find(([, query]) =>
        /^update "screenshots"/i.test(query),
      );
      assert(auth && claim, JSON.stringify(statements));
      assert.equal(typeof auth[2], "number");
      assert.equal(typeof claim[2], "number");
      return { query: claim[1], claim: claim[2], full: auth[2] + claim[2] };
    });
  }

  const clearTraces = () => post(`${explorer}/local/observability/clear`);
  const pictures =
    "INSERT INTO screenshots (user_id, hash, width, height, waiting)";
  const readyHashes = Array.from({ length: 12 }, (_, i) => `ready-${i + 1}`);
  await sql(
    "INSERT INTO users (id, name) VALUES ('a', 'Fixture A'), ('b', 'Fixture B')",
  );
  for (const key of keys) {
    await sql(
      "INSERT INTO converters (key_hash, name, seen) VALUES (?, ?, 0)",
      [createHash("sha256").update(key).digest("base64url"), key],
    );
  }
  await sql(`${pictures} VALUES ('a', 'future', 1, 1, ?)`, [future]);

  await t.test(
    "poll read costs stay bounded as completed history grows",
    async (t) => {
      const measurements = [];
      let previousHistory = 0;
      for (const [history, idleCount] of [
        [100, 16],
        [10_000, 15],
      ]) {
        await sql(
          `WITH RECURSIVE n(i) AS (
        SELECT CAST(? AS INTEGER) + 1 UNION ALL
        SELECT i + 1 FROM n WHERE i < CAST(? AS INTEGER)
      ) ${pictures} SELECT 'a', 'completed-' || i, 1, 1, NULL FROM n`,
          [previousHistory, history],
        );
        previousHistory = history;
        assert.deepEqual(
          await sql("SELECT count(*) FROM screenshots WHERE waiting IS NULL"),
          [[history]],
        );
        await clearTraces();
        for (let i = 0; i < idleCount; i++) assert.deepEqual(await poll(), []);
        const idle = await costs(idleCount);
        for (const { claim, full } of idle) {
          // Miniflare counts four reads even for the original PR #38 query.
          assert(claim <= 4 && full <= 6, `idle reads: ${claim} / ${full}`);
        }

        await sql(
          `${pictures} SELECT 'a', value, 1, 1, key + 1 FROM json_each(?)`,
          [JSON.stringify(readyHashes)],
        );
        await clearTraces();
        assert.deepEqual(
          (await poll()).sort(),
          readyHashes
            .slice(0, batchSize)
            .map((hash) => `a/${hash}`)
            .sort(),
        );
        const [{ query, claim, full }] = await costs(1);
        assert(claim <= 50 && full <= 52, `active reads: ${claim} / ${full}`);
        const now = Date.now();
        const plan = (
          await sql(`EXPLAIN QUERY PLAN ${query}`, [
            now + lease,
            now,
            now,
            batchSize,
          ])
        )
          .map((row) => row[3])
          .join("\n");
        assert.match(
          plan,
          /SEARCH screenshots USING (?:COVERING )?INDEX screenshots_waiting \(waiting</,
        );
        assert.doesNotMatch(plan, /SCAN screenshots|USE TEMP B-TREE/);

        const reads = {
          idleClaim: Math.max(...idle.map((poll) => poll.claim)),
          idleFull: Math.max(...idle.map((poll) => poll.full)),
          activeClaim: claim,
          activeFull: full,
        };
        measurements.push(reads);
        t.diagnostic(JSON.stringify({ history, idleCount, ...reads, plan }));
        await sql("DELETE FROM screenshots WHERE hash LIKE 'ready-%'");
      }
      assert.deepEqual(measurements[0], measurements[1]);
    },
  );

  await t.test(
    "concurrent pollers claim each eligible picture once per lease",
    async () => {
      const eligible = ["a", "b"].flatMap((user) =>
        Array.from({ length: 8 }, (_, i) => `${user}/race-${i}`),
      );
      await sql(
        `${pictures} SELECT substr(value, 1, 1), substr(value, 3), 1, 1, key + 1
      FROM json_each(?)`,
        [JSON.stringify(eligible)],
      );
      const started = Date.now();
      const claims = await Promise.all(keys.map(poll));
      const finished = Date.now();
      assert.deepEqual(
        claims.map((rows) => rows.length).sort((a, b) => a - b),
        [6, batchSize],
      );
      assert.deepEqual(claims.flat().sort(), eligible.sort());
      assert.deepEqual(await poll(), []);
      const leases = await sql(
        "SELECT waiting FROM screenshots WHERE hash LIKE 'race-%'",
      );
      assert.equal(leases.length, eligible.length);
      for (const [waiting] of leases)
        assert(waiting >= started + lease && waiting <= finished + lease);
      assert.deepEqual(
        await sql("SELECT waiting FROM screenshots WHERE hash = 'future'"),
        [[future]],
      );

      await sql(
        "UPDATE screenshots SET waiting = 1 WHERE user_id = 'a' AND hash = 'race-0'",
      );
      const recovered = await Promise.all(keys.map(poll));
      assert.deepEqual(recovered.flat(), ["a/race-0"]);
      assert.deepEqual(await poll(), []);
      assert.deepEqual(
        await sql("SELECT waiting FROM screenshots WHERE hash = 'future'"),
        [[future]],
      );
    },
  );

  for (const { error, legacy, message, delay } of [
    {
      error: "db-limit",
      legacy: "1",
      message: "D1_ERROR: daily row read limit reached",
      delay: 900_000,
    },
    {
      error: "service-unavailable",
      legacy: null,
      message: "D1_ERROR: database temporarily unavailable",
      delay: 60_000,
    },
  ]) {
    await t.test(
      `converter backs off and recovers after ${error}`,
      async (t) => {
        await sql(
          "UPDATE screenshots SET waiting = 1 WHERE user_id = 'a' AND hash = 'race-0'",
        );
        await sql(`CREATE TRIGGER test_failure BEFORE UPDATE OF waiting ON screenshots
        BEGIN SELECT RAISE(ABORT, '${message}'); END`);
        t.after(() => sql("DROP TRIGGER IF EXISTS test_failure"));

        const keyPath = join(fixture, "converter-key");
        writeFileSync(keyPath, keys[0]);
        const converter = fork(
          join(workspaceRoot, "converter", "converter.js"),
          [],
          {
            execArgv: [
              "--import",
              join(root, "test", "converter-poll-probe.mjs"),
            ],
            env: { ...process.env, OSRSKIT_URL: origin, KEY_FILE: keyPath },
            stdio: ["ignore", "pipe", "pipe", "ipc"],
          },
        );
        const exited = once(converter, "exit");
        t.after(async () => {
          converter.kill();
          await exited;
        });
        let logs = "";
        converter.stdout.on("data", (chunk) => {
          logs += chunk;
        });
        converter.stderr.on("data", (chunk) => {
          logs += chunk;
        });
        const nextSleep = async () =>
          Promise.race([
            once(converter, "message", {
              signal: AbortSignal.timeout(10_000),
            }).then(([result]) => result),
            exited.then(([code]) =>
              assert.fail(`Converter exited (${code}): ${logs}`),
            ),
          ]);
        const retry = {
          delay,
          requests: [
            { method: "POST", path: "/convert", status: 503, error, legacy },
          ],
        };
        assert.deepEqual(await nextSleep(), retry);
        assert.deepEqual(
          await sql(
            "SELECT waiting FROM screenshots WHERE user_id = 'a' AND hash = 'race-0'",
          ),
          [[1]],
        );
        const second = nextSleep();
        converter.send("resume");
        assert.deepEqual(await second, retry);

        await sql("DROP TRIGGER test_failure");
        const recovery = nextSleep();
        converter.send("resume");
        assert.deepEqual(await recovery, {
          delay: 60_000,
          requests: [
            {
              method: "POST",
              path: "/convert",
              status: 200,
              error: null,
              legacy: null,
            },
            {
              method: "GET",
              path: "/convert/a/race-0",
              status: 404,
              error: null,
              legacy: null,
            },
          ],
        });
        await eventually(
          () => logs.includes("The site answers again"),
          () => `Converter did not log recovery:\n${logs}`,
        );
        assert.equal((logs.match(/Trying again every/g) ?? []).length, 1);
        const [[waiting]] = await sql(
          "SELECT waiting FROM screenshots WHERE user_id = 'a' AND hash = 'race-0'",
        );
        assert(waiting > Date.now(), "the successful poll renewed the lease");
      },
    );
  }
});

async function eventually(check, failure, attempts = 50) {
  for (let i = 0; i < attempts; i++) {
    const value = await check();
    if (value) return value;
    await sleep(100);
  }
  assert.fail(failure());
}
