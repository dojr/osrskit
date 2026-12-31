import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { drizzle } from "drizzle-orm/d1";
import { d1Shim, migratedDb } from "../db/testing.ts";
import {
  generateApiToken,
  insertApiToken,
  servePlannerAnswers,
} from "../features/account/api-tokens-db.server.ts";
import { storeAnswers } from "../features/planner/answers.server.ts";
import type { Export } from "../features/storage/export-file.ts";
import { createLocalAccountSource } from "./local/files.ts";
import { createOsrsKitMcpServer } from "./server.ts";

const mainEntry = resolve(import.meta.dirname, "local", "main.ts");

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "osrskit-mcp-stdio-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function withStdioClient(
  args: string[],
  fn: (client: Client) => Promise<void>,
) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mainEntry, ...args],
    stderr: "pipe",
  });
  const client = new Client({ name: "osrskit-test-client", version: "1.0.0" });
  await client.connect(transport);
  try {
    await fn(client);
  } finally {
    await client.close();
  }
}

function parseToolJson(result: Awaited<ReturnType<Client["callTool"]>>) {
  assert.ok(Array.isArray(result.content));
  const first = result.content[0];
  assert.ok(first && first.type === "text");
  return JSON.parse(first.text) as Record<string, unknown>;
}

function sampleExport(sharkQty: number, updatedAt: string): Export {
  return {
    version: 1,
    character: "Iron Al",
    containers: [
      {
        category: "carryable",
        name: "Inventory",
        observed: true,
        updatedAt,
        items: [
          { id: 385, name: "Shark", noted: false, quantity: sharkQty },
          { id: 4151, name: "Abyssal whip", noted: false, quantity: 1 },
          { id: 11941, name: "Looting bag", noted: false, quantity: 1 },
        ],
      },
      {
        category: "carryable",
        name: "Equipment",
        observed: true,
        updatedAt,
        items: [],
      },
      {
        category: "carryable",
        name: "Seed Box",
        observed: false,
        items: [],
      },
    ],
  };
}

test("real stdio MCP server lists tools, queries storage, plans, and sees live file edits", async () => {
  await withTempDir(async (dir) => {
    const exportPath = join(dir, "storage.json");
    await writeFile(
      exportPath,
      JSON.stringify(sampleExport(2, "2026-12-10T10:00:00.000Z")),
    );

    await withStdioClient(
      ["--export-file", exportPath, "--no-runeprofile"],
      async (client) => {
        const { tools } = await client.listTools();
        const toolNames = tools.map((t) => t.name).sort();
        assert.deepEqual(toolNames, [
          "find_storage_options",
          "get_account_summary",
          "get_character_profile",
          "get_planner_activities",
          "get_planner_answers",
          "get_storage",
          "list_storage",
          "planner_check",
          "planner_observed",
          "planner_suggest",
          "search_items",
        ]);

        // Every tool must be read-only and never accept arbitrary filesystem paths.
        for (const tool of tools) {
          assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
          assert.equal(tool.annotations?.destructiveHint, false, tool.name);
          const props = Object.keys(
            (tool.inputSchema as { properties?: Record<string, unknown> })
              .properties ?? {},
          );
          for (const forbidden of [
            "path",
            "file",
            "filePath",
            "dir",
            "command",
            "token",
            "apiToken",
            "apiUrl",
          ]) {
            assert.ok(
              !props.includes(forbidden),
              `${tool.name} must not accept "${forbidden}"`,
            );
          }
        }

        const summaryRes = await client.callTool({
          name: "get_account_summary",
          arguments: {},
        });
        assert.ok(!summaryRes.isError);
        const summary = parseToolJson(summaryRes);
        assert.equal(summary.state, "observed");
        assert.equal(
          (summary.snapshot as { character: string }).character,
          "Iron Al",
        );
        assert.equal(
          (summary.summary as { unobservedLocations: number })
            .unobservedLocations,
          1,
        );

        const storageRes = await client.callTool({
          name: "get_storage",
          arguments: { locations: ["Inventory", "Seed Box"] },
        });
        const storage = parseToolJson(storageRes);
        const storages = storage.storages as {
          name: string;
          known: boolean;
          items: { name: string; quantity: number }[];
        }[];
        assert.equal(storages[0].items[0].quantity, 2);
        assert.equal(storages[1].known, false);

        // Update storage.json on disk while the stdio server is still running.
        await writeFile(
          exportPath,
          JSON.stringify(sampleExport(7, "2026-12-10T11:30:00.000Z")),
        );

        const searchRes = await client.callTool({
          name: "search_items",
          arguments: { queries: ["Shark"] },
        });
        const searched = parseToolJson(searchRes);
        assert.equal(
          (searched.snapshot as { seen: string }).seen,
          "2026-12-10T11:30:00.000Z",
        );
        assert.equal(
          (searched.results as { totalQuantity: number }[])[0].totalQuantity,
          7,
        );
        assert.deepEqual(searched.unobservedLocations, ["Seed Box"]);

        // Planner suggest + check over real stdio JSON-RPC.
        const suggestRes = await client.callTool({
          name: "planner_suggest",
          arguments: {
            setup: {
              activity: "Tormented Demons",
              kills: 55,
              worn: ["Abyssal whip"],
              inventory: [],
            },
          },
        });
        assert.ok(!suggestRes.isError);
        const suggested = parseToolJson(suggestRes);
        assert.equal(suggested.state, "suggested");
        assert.equal(
          (suggested.profile as { checked: boolean; status: string }).status,
          "disabled",
        );
        const simulated = suggested.simulated as {
          ok: boolean;
          hours: number;
          notes: { code: string }[];
        };
        assert.equal(simulated.ok, true);
        assert.equal(simulated.hours, 1);
        assert.deepEqual(
          simulated.notes.map((n) => n.code),
          ["no-account"],
        );

        const checkRes = await client.callTool({
          name: "planner_check",
          arguments: { plan: suggested.plan, limits: { hours: 0.5 } },
        });
        assert.ok(!checkRes.isError);
        const checked = parseToolJson(checkRes);
        assert.equal(checked.state, "simulated");
        assert.equal((checked.simulated as { ok: boolean }).ok, false);
        assert.deepEqual(
          (
            (checked.simulated as { problems: { code: string }[] }).problems
          ).map((p) => p.code),
          ["too-long"],
        );

        // Observed state remains untouched after planning and simulation.
        const observedRes = await client.callTool({
          name: "planner_observed",
          arguments: {},
        });
        const observed = parseToolJson(observedRes);
        assert.equal(observed.state, "observed");
        const equipment = (
          (observed.observed as { storages: { name: string; items: unknown[] }[] })
            .storages
        ).find((s) => s.name === "Equipment");
        assert.deepEqual(equipment?.items, []);
      },
    );
  });
});

test("stdio server returns structured tool errors for missing, invalid, and ambiguous character files", async () => {
  await withTempDir(async (dir) => {
    // 1. Missing explicit export file
    await withStdioClient(
      ["--export-file", join(dir, "does-not-exist.json"), "--no-runeprofile"],
      async (client) => {
        const res = await client.callTool({
          name: "get_account_summary",
          arguments: {},
        });
        assert.equal(res.isError, true);
        assert.equal(parseToolJson(res).error, "file-missing");
      },
    );

    // 2. Invalid JSON export file
    const badFile = join(dir, "bad.json");
    await writeFile(badFile, "{broken");
    await withStdioClient(
      ["--export-file", badFile, "--no-runeprofile"],
      async (client) => {
        const res = await client.callTool({
          name: "list_storage",
          arguments: {},
        });
        assert.equal(res.isError, true);
        assert.equal(parseToolJson(res).error, "invalid-data");
      },
    );

    // 3. Multiple characters require explicit selection, then succeed when passed
    const rlDir = join(dir, "runelite");
    await mkdir(join(rlDir, "plugin-data", "osrskit", "Iron Al"), {
      recursive: true,
    });
    await mkdir(join(rlDir, "plugin-data", "osrskit", "Bobs Builder"), {
      recursive: true,
    });
    await writeFile(
      join(rlDir, "plugin-data", "osrskit", "Iron Al", "storage.json"),
      JSON.stringify(sampleExport(1, "2026-12-10T10:00:00.000Z")),
    );
    await writeFile(
      join(rlDir, "plugin-data", "osrskit", "Bobs Builder", "storage.json"),
      JSON.stringify({
        ...sampleExport(4, "2026-12-10T10:00:00.000Z"),
        character: "Bobs Builder",
      }),
    );

    await withStdioClient(
      ["--runelite-dir", rlDir, "--no-runeprofile"],
      async (client) => {
        const ambiguous = await client.callTool({
          name: "get_account_summary",
          arguments: {},
        });
        assert.equal(ambiguous.isError, true);
        assert.equal(parseToolJson(ambiguous).error, "character-required");

        const explicit = await client.callTool({
          name: "get_account_summary",
          arguments: { character: "Bobs Builder" },
        });
        assert.ok(!explicit.isError);
        assert.equal(
          (parseToolJson(explicit).snapshot as { character: string }).character,
          "Bobs Builder",
        );
      },
    );
  });
});

test("supplies RuneProfile AccountFacts to openPlanner and surfaces quest checks", async () => {
  await withTempDir(async (dir) => {
    const exportPath = join(dir, "storage.json");
    await writeFile(
      exportPath,
      JSON.stringify(sampleExport(2, "2026-12-10T10:00:00.000Z")),
    );

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          username: "Iron Al",
          updatedAt: "2026-12-10 09:00:00.000000",
          accountType: { key: "ultimate_ironman" },
          skills: [
            { name: "Attack", level: 99, xp: 13_034_431 },
            { name: "Defence", level: 99, xp: 13_034_431 },
            { name: "Slayer", level: 95, xp: 9_000_000 },
          ],
          quests: [
            {
              name: "While Guthix Sleeps",
              state: "not_started",
              points: 5,
              type: "members",
            },
          ],
          achievementDiaries: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const source = createLocalAccountSource(
      { exportFile: exportPath, source: "auto", runeProfile: true },
      { fetch: mockFetch },
    );
    const server = createOsrsKitMcpServer(source);
    const client = new Client({ name: "in-memory-test", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const profileRes = await client.callTool({
        name: "get_character_profile",
        arguments: { questState: "all" },
      });
      assert.ok(!profileRes.isError);
      const profileBody = parseToolJson(profileRes);
      const profile = profileBody.profile as {
        checked: boolean;
        username: string;
        quests: { counts: { notStarted: number } };
      };
      assert.equal(profile.checked, true);
      assert.equal(profile.username, "Iron Al");
      assert.equal(profile.quests.counts.notStarted, 1);

      const checkRes = await client.callTool({
        name: "planner_check",
        arguments: {
          plan: { steps: [{ moves: [], activity: "Tormented Demons" }] },
        },
      });
      assert.ok(!checkRes.isError);
      const checked = parseToolJson(checkRes);
      assert.equal((checked.profile as { checked: boolean }).checked, true);
      const simulated = checked.simulated as {
        ok: boolean;
        notes: { code: string }[];
        steps: { problems: { code: string }[] }[];
      };
      assert.equal(simulated.ok, false);
      assert.deepEqual(simulated.notes, []);
      assert.deepEqual(
        simulated.steps[0].problems.map((p) => p.code),
        ["quest"],
      );
    } finally {
      await client.close();
      await server.close();
    }
  });
});

test("loads live saved planner answers from D1 via Bearer token and merges per-call overrides", async () => {
  await withTempDir(async (dir) => {
    const exportPath = join(dir, "storage.json");
    await writeFile(
      exportPath,
      JSON.stringify(sampleExport(2, "2026-12-10T10:00:00.000Z")),
    );

    const sqlite = migratedDb();
    sqlite.exec(`
      INSERT INTO users (id, name) VALUES ('u1', 'Alice');
      INSERT INTO characters (id, user_id, key, name) VALUES ('c1', 'u1', 'iron al', 'Iron Al');
      INSERT INTO exports (character_id, modified, text) VALUES ('c1', 1, '{}');`);
    const database = drizzle(d1Shim(sqlite));
    const token = generateApiToken();
    await insertApiToken(database, {
      userId: "u1",
      name: "Local MCP",
      token,
    });
    await storeAnswers(database, { userId: "u1", character: "Iron Al" }, [
      { about: "item", id: 4151, answer: { plan: "keep", why: "Best melee" } },
      {
        about: "activity",
        name: "Tormented Demons",
        answer: { killsAnHour: 40 },
      },
    ]);

    // Route fetch directly into the real servePlannerAnswers handler backed by SQLite.
    const liveFetch: typeof fetch = async (input, init) =>
      servePlannerAnswers(new Request(input, init), {
        database,
        checkLimit: async () => true,
      });

    const source = createLocalAccountSource(
      {
        exportFile: exportPath,
        source: "auto",
        runeProfile: false,
        apiUrl: "https://osrskit.test",
        apiToken: token,
      },
      { fetch: liveFetch },
    );
    const server = createOsrsKitMcpServer(source);
    const client = new Client({ name: "saved-answers-test", version: "1.0.0" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const answersRes = await client.callTool({
        name: "get_planner_answers",
        arguments: {},
      });
      assert.ok(!answersRes.isError);
      const answersBody = parseToolJson(answersRes);
      const saved = answersBody.savedAnswers as {
        loaded: boolean;
        items: { id: number; name: string; plan: string; why?: string }[];
      };
      assert.equal(saved.loaded, true);
      assert.deepEqual(saved.items, [
        { id: 4151, name: "Abyssal whip", plan: "keep", why: "Best melee" },
      ]);

      // planner_check enforces saved keep decision and uses saved 40 kills/hr rate.
      const dropCheckRes = await client.callTool({
        name: "planner_check",
        arguments: {
          plan: {
            steps: [
              {
                moves: [
                  {
                    item: "Abyssal whip",
                    quantity: 1,
                    from: "Inventory",
                    to: "Nowhere",
                  },
                ],
                activity: "Tormented Demons",
                kills: 40,
              },
            ],
          },
        },
      });
      assert.ok(!dropCheckRes.isError);
      const dropChecked = parseToolJson(dropCheckRes);
      assert.equal(
        (dropChecked.savedAnswers as { loaded: boolean }).loaded,
        true,
      );
      const sim = dropChecked.simulated as {
        ok: boolean;
        hours: number;
        steps: {
          problems: { code: string }[];
          time?: { killsAnHour: number; from: string };
        }[];
      };
      assert.equal(sim.ok, false);
      assert.equal(sim.hours, 1);
      assert.equal(sim.steps[0].time?.killsAnHour, 40);
      assert.equal(sim.steps[0].time?.from, "player");
      assert.ok(sim.steps[0].problems.some((p) => p.code === "player-keeps"));

      // Temporary per-call override changes kills/hr while still keeping saved item rules.
      const overrideRes = await client.callTool({
        name: "planner_check",
        arguments: {
          plan: {
            steps: [{ moves: [], activity: "Tormented Demons", kills: 50 }],
          },
          answers: { activities: { "Tormented Demons": { killsAnHour: 50 } } },
        },
      });
      assert.ok(!overrideRes.isError);
      const overridden = parseToolJson(overrideRes);
      assert.equal(
        (
          overridden.savedAnswers as {
            loaded: boolean;
            hasOverrides: boolean;
          }
        ).hasOverrides,
        true,
      );
      assert.equal((overridden.simulated as { hours: number }).hours, 1);

      // useSavedAnswers: false skips saved answers and falls back to wiki rate (55/hr).
      const skippedRes = await client.callTool({
        name: "planner_check",
        arguments: {
          plan: {
            steps: [{ moves: [], activity: "Tormented Demons", kills: 55 }],
          },
          useSavedAnswers: false,
        },
      });
      assert.ok(!skippedRes.isError);
      const skipped = parseToolJson(skippedRes);
      assert.equal(
        (skipped.savedAnswers as { status: string }).status,
        "disabled",
      );
      assert.equal((skipped.simulated as { hours: number }).hours, 1);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
