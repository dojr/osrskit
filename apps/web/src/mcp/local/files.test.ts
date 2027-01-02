import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { identityFixtures } from "../../../../../packages/core/test/identity-fixtures.ts";
import type { Export } from "../../features/storage/export-file.ts";
import { AccountLoadError } from "../source.ts";
import { parseLocalConfig } from "./config.ts";
import { createLocalAccountSource } from "./files.ts";

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "osrskit-mcp-test-"));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function makeExport(
  character: string,
  updatedAt: string,
  more: Partial<Export> = {},
): Export {
  return {
    version: 1,
    character,
    containers: [
      {
        category: "carryable",
        name: "Inventory",
        observed: true,
        updatedAt,
        items: [{ id: 385, name: "Shark", noted: false, quantity: 2 }],
      },
      {
        category: "carryable",
        name: "Seed Box",
        observed: false,
        items: [],
      },
    ],
    ...more,
  };
}

function makeProfileProperties(
  entries: {
    id: string;
    hash: string;
    name?: string;
    type?: string;
    settings: string[];
  }[],
): string {
  const lines = ["#RuneLite configuration"];
  for (const { id, hash, name, type = "STANDARD", settings } of entries) {
    lines.push(`rsprofile.rsprofile.${id}.accountHash=${hash}`);
    if (name !== undefined)
      lines.push(`rsprofile.rsprofile.${id}.displayName=${name}`);
    lines.push(`rsprofile.rsprofile.${id}.type=${type}`);
    for (const setting of settings) {
      lines.push(`dudewheresmystuff.rsprofile.${id}.${setting}`);
    }
  }
  return lines.join("\n");
}

test("parseLocalConfig reads flags and env vars and isolates explicit file flags", () => {
  const fromFlags = parseLocalConfig(
    [
      "--character",
      "Iron Al",
      "--source",
      "dwms",
      "--export-file",
      "./storage.json",
      "--no-runeprofile",
    ],
    {},
  );
  assert.equal(fromFlags.character, "Iron Al");
  assert.equal(fromFlags.source, "dwms");
  assert.equal(fromFlags.runeProfile, false);
  assert.equal(fromFlags.runeliteDir, undefined);
  assert.ok(fromFlags.exportFile?.endsWith("/storage.json"));

  const fromEnv = parseLocalConfig([], {
    OSRSKIT_RUNELITE_DIR: "/tmp/rl",
    OSRSKIT_CHARACTER: "Bobs Builder",
    OSRSKIT_SOURCE: "export",
    OSRSKIT_RUNEPROFILE: "false",
    OSRSKIT_URL: "http://localhost:5174/",
    OSRSKIT_TOKEN: "osrskit_test_token",
  });
  assert.equal(fromEnv.runeliteDir, "/tmp/rl");
  assert.equal(fromEnv.character, "Bobs Builder");
  assert.equal(fromEnv.source, "export");
  assert.equal(fromEnv.runeProfile, false);
  assert.equal(fromEnv.apiUrl, "http://localhost:5174");
  assert.equal(fromEnv.apiToken, "osrskit_test_token");

  assert.throws(
    () => parseLocalConfig(["--source", "invalid"], {}),
    /Invalid source/,
  );
  assert.throws(
    () => parseLocalConfig(["--api-url", "file:///etc/passwd"], {}),
    /Invalid OSRSKit URL/,
  );
  assert.throws(
    () => parseLocalConfig([], { OSRSKIT_RUNEPROFILE: "maybe" }),
    /Invalid boolean/,
  );
});

test("loads DWMS saved data including deathpiles, timers, ultimate flag, and unobserved storage", async () => {
  await withTempDir(async (dir) => {
    const profilePath = join(dir, "$rsprofile--1.properties");
    const seen = Date.parse("2026-12-10T12:00:00.000Z");
    await writeFile(
      profilePath,
      makeProfileProperties([
        {
          id: "abc_1",
          hash: "101",
          name: "Iron Al",
          settings: [
            "accountType=2",
            "minutesPlayed=1000",
            `carryable.inventory=${seen};385x2`,
            "carryable.seedbox=-1;",
            `death.deathbank.d1=${seen};4151x1;d1;false;-1;HESPORI`,
            "death.deathpile.p1=385x1;p1;3089,3468,0;true;1045;-1",
          ],
        },
      ]),
    );

    const source = createLocalAccountSource({
      profileFile: profilePath,
      source: "auto",
      runeProfile: false,
    });
    const snapshot = await source.loadAccount();
    assert.equal(snapshot.meta.source, "dwms");
    assert.equal(snapshot.meta.character, "Iron Al");
    assert.equal(snapshot.meta.ultimate, true);
    assert.equal(snapshot.meta.seen, "2026-12-10T12:00:00.000Z");
    assert.ok(snapshot.meta.fileModifiedAt);

    const seedBox = snapshot.export.containers.find(
      (c) => c.name === "Seed Box",
    );
    assert.equal(seedBox?.observed, false);

    const pile = snapshot.export.containers.find((c) =>
      c.name.startsWith("Deathpile"),
    );
    assert.equal(pile?.deathpile?.minutesLeft, 45);
  });
});

test("selects and reads shared identities from real local DWMS files", async () => {
  await withTempDir(async (dir) => {
    const profilesDir = join(dir, "profiles2");
    await mkdir(profilesDir, { recursive: true });
    const seen = Date.parse("2026-12-10T12:00:00.000Z");
    const { named, profileModes, special, unnamed } = identityFixtures;
    await writeFile(
      join(profilesDir, "$rsprofile--1.properties"),
      makeProfileProperties([
        {
          id: "standard",
          hash: named.accountHash,
          name: named.name,
          type: profileModes.standardType,
          settings: [`carryable.inventory=${seen};385x2`],
        },
        {
          id: "special",
          hash: special.accountHash,
          name: special.name,
          type: special.profileType,
          settings: [`carryable.inventory=${seen};4151x1`],
        },
        {
          id: "unnamed",
          hash: unnamed.accountHash,
          settings: [`carryable.inventory=${seen};995x50`],
        },
      ]),
    );

    const source = createLocalAccountSource({
      runeliteDir: dir,
      source: "dwms",
      runeProfile: false,
    });

    const main = await source.loadAccount({ character: named.alias });
    assert.equal(main.meta.character, named.name);
    assert.equal(main.meta.mode, undefined);
    assert.deepEqual(
      main.export.containers[0].items.map(({ id, quantity }) => [id, quantity]),
      [[385, 2]],
    );

    const deadman = await source.loadAccount({ character: special.alias });
    assert.equal(deadman.meta.character, special.label);
    assert.equal(deadman.meta.mode, special.mode);
    assert.deepEqual(
      deadman.export.containers[0].items.map(({ id, quantity }) => [id, quantity]),
      [[4151, 1]],
    );

    const noName = await source.loadAccount({ character: unnamed.label });
    assert.equal(noName.meta.character, unnamed.label);
    assert.deepEqual(
      noName.export.containers[0].items.map(({ id, quantity }) => [id, quantity]),
      [[995, 50]],
    );
  });
});

test("ignores legacy top-level osrskit/storage.json and requires explicit character when multiple exist", async () => {
  await withTempDir(async (dir) => {
    const osrsKitDir = join(dir, "plugin-data", "osrskit");
    await mkdir(join(osrsKitDir, "Iron Al"), { recursive: true });
    await mkdir(join(osrsKitDir, "Iron Al (Deadman)"), { recursive: true });

    // Legacy top-level file must not be silently read.
    await writeFile(
      join(osrsKitDir, "storage.json"),
      JSON.stringify(makeExport("Legacy Char", "2026-12-30T00:00:00.000Z")),
    );
    await writeFile(
      join(osrsKitDir, "Iron Al", "storage.json"),
      JSON.stringify(makeExport("Iron Al", "2026-12-11T10:00:00.000Z")),
    );
    await writeFile(
      join(osrsKitDir, "Iron Al (Deadman)", "storage.json"),
      JSON.stringify(
        makeExport("Iron Al", "2026-12-12T10:00:00.000Z", { mode: "Deadman" }),
      ),
    );

    const source = createLocalAccountSource({
      runeliteDir: dir,
      source: "auto",
      runeProfile: false,
    });

    await assert.rejects(
      () => source.loadAccount(),
      (error: unknown) => {
        assert.ok(error instanceof AccountLoadError);
        assert.equal(error.code, "character-required");
        assert.ok(error.details);
        const names = (
          error.details.availableCharacters as { character: string }[]
        ).map((c) => c.character);
        assert.deepEqual(names, ["Iron Al", "Iron Al (Deadman)"]);
        return true;
      },
    );

    // Matches case-insensitively and handles underscores like OSRS names.
    const main = await source.loadAccount({ character: "iron_al" });
    assert.equal(main.meta.character, "Iron Al");
    assert.equal(main.meta.mode, undefined);

    const dmm = await source.loadAccount({ character: "Iron Al (Deadman)" });
    assert.equal(dmm.meta.character, "Iron Al (Deadman)");
    assert.equal(dmm.meta.mode, "Deadman");

    await assert.rejects(
      () => source.loadAccount({ character: "Legacy Char" }),
      (error: unknown) =>
        error instanceof AccountLoadError &&
        error.code === "character-not-found",
    );
  });
});

test("auto source chooses fresher snapshot between DWMS and export and allows explicit override", async () => {
  await withTempDir(async (dir) => {
    const profilesDir = join(dir, "profiles2");
    const exportDir = join(dir, "plugin-data", "osrskit", "Iron Al");
    await mkdir(profilesDir, { recursive: true });
    await mkdir(exportDir, { recursive: true });

    const older = Date.parse("2026-12-01T10:00:00.000Z");
    const newer = "2026-12-05T10:00:00.000Z";
    await writeFile(
      join(profilesDir, "$rsprofile--1.properties"),
      makeProfileProperties([
        {
          id: "p1",
          hash: "1",
          name: "Iron Al",
          settings: ["accountType=2", `carryable.inventory=${older};385x1`],
        },
      ]),
    );
    await writeFile(
      join(exportDir, "storage.json"),
      JSON.stringify(makeExport("Iron Al", newer)),
    );

    const source = createLocalAccountSource({
      runeliteDir: dir,
      character: "Iron Al",
      source: "auto",
      runeProfile: false,
    });

    const autoSnapshot = await source.loadAccount();
    assert.equal(autoSnapshot.meta.source, "export");
    assert.equal(autoSnapshot.meta.seen, newer);
    assert.deepEqual(
      autoSnapshot.meta.otherSources.map((s) => s.source),
      ["dwms"],
    );

    const dwmsSnapshot = await source.loadAccount({ source: "dwms" });
    assert.equal(dwmsSnapshot.meta.source, "dwms");
    assert.equal(dwmsSnapshot.meta.seen, "2026-12-01T10:00:00.000Z");
    assert.deepEqual(
      dwmsSnapshot.meta.otherSources.map((s) => s.source),
      ["export"],
    );

    // Asking for an unavailable source returns source-unavailable with availableSources.
    await rm(join(profilesDir, "$rsprofile--1.properties"));
    await assert.rejects(
      () => source.loadAccount({ source: "dwms" }),
      (error: unknown) => {
        assert.ok(error instanceof AccountLoadError);
        assert.equal(error.code, "source-unavailable");
        assert.ok(error.details);
        const available = error.details.availableSources as {
          source: string;
        }[];
        assert.deepEqual(
          available.map((s) => s.source),
          ["export"],
        );
        return true;
      },
    );
  });
});

test("re-reads updated files on every call without stale caching and reports missing/invalid files", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "storage.json");
    const source = createLocalAccountSource({
      exportFile: filePath,
      source: "auto",
      runeProfile: false,
    });

    await assert.rejects(
      () => source.loadAccount(),
      (error: unknown) =>
        error instanceof AccountLoadError && error.code === "file-missing",
    );

    await writeFile(filePath, "{not valid json");
    await assert.rejects(
      () => source.loadAccount(),
      (error: unknown) =>
        error instanceof AccountLoadError && error.code === "invalid-data",
    );

    await writeFile(
      filePath,
      JSON.stringify(makeExport("Iron Al", "2026-12-01T00:00:00.000Z")),
    );
    const first = await source.loadAccount();
    assert.equal(first.export.containers[0].items[0].quantity, 2);

    const updated = makeExport("Iron Al", "2026-12-02T00:00:00.000Z");
    updated.containers[0].items[0].quantity = 9;
    await writeFile(filePath, JSON.stringify(updated));

    const second = await source.loadAccount();
    assert.equal(second.meta.seen, "2026-12-02T00:00:00.000Z");
    assert.equal(second.export.containers[0].items[0].quantity, 9);
  });
});

test("loadProfile surfaces disabled, skipped-mode, not-found, rate-limited, error, and loaded states", async () => {
  let called = 0;
  const mockFetch = (status: number, body?: unknown): typeof fetch =>
    async () => {
      called += 1;
      return new Response(
        body === undefined ? null : JSON.stringify(body),
        {
          status,
          headers: { "content-type": "application/json" },
        },
      );
    };

  const disabledSource = createLocalAccountSource(
    { source: "auto", runeProfile: false },
    { fetch: mockFetch(200, {}) },
  );
  const disabled = await disabledSource.loadProfile({ character: "Iron Al" });
  assert.equal(disabled.status, "disabled");
  assert.equal(disabled.checked, false);
  assert.equal(called, 0);

  const skippedModeSource = createLocalAccountSource(
    { source: "auto", runeProfile: true },
    { fetch: mockFetch(200, {}) },
  );
  const skipped = await skippedModeSource.loadProfile({
    character: "Iron Al",
    mode: "Deadman",
  });
  assert.equal(skipped.status, "skipped-mode");
  assert.equal(skipped.checked, false);
  assert.equal(called, 0);

  const notFoundSource = createLocalAccountSource(
    { source: "auto", runeProfile: true },
    { fetch: mockFetch(404) },
  );
  assert.equal(
    (await notFoundSource.loadProfile({ character: "Iron Al" })).status,
    "not-found",
  );

  const limitedSource = createLocalAccountSource(
    { source: "auto", runeProfile: true },
    { fetch: mockFetch(429) },
  );
  assert.equal(
    (await limitedSource.loadProfile({ character: "Iron Al" })).status,
    "rate-limited",
  );

  const readySource = createLocalAccountSource(
    { source: "auto", runeProfile: true },
    {
      fetch: mockFetch(200, {
        username: "Iron Al",
        updatedAt: "2026-12-20 15:30:00.000000",
        accountType: { key: "ultimate_ironman" },
        skills: [{ name: "Slayer", level: 95, xp: 9_000_000 }],
        quests: [
          {
            name: "While Guthix Sleeps",
            state: "finished",
            points: 5,
            type: "members",
          },
        ],
        achievementDiaries: [
          {
            area: "Lumbridge & Draynor",
            tiers: [{ tier: "elite", completed: 6, total: 6 }],
          },
        ],
      }),
    },
  );
  const loaded = await readySource.loadProfile({ character: "Iron Al" });
  assert.equal(loaded.checked, true);
  assert.equal(loaded.status, "loaded");
  assert.equal(loaded.updatedAt, "2026-12-20T15:30:00Z");
  assert.equal(loaded.accountFacts.ultimate, true);
  assert.equal(loaded.accountFacts.levels.Slayer, 95);
  assert.deepEqual(loaded.accountFacts.quests, ["While Guthix Sleeps"]);
  assert.deepEqual(loaded.accountFacts.diaries["Lumbridge & Draynor"], [
    "elite",
  ]);
});

test("caches parsed RuneLite files until stat changes and invalidates immediately on edits", async () => {
  await withTempDir(async (dir) => {
    const profilesDir = join(dir, "profiles2");
    const exportDir = join(dir, "plugin-data", "osrskit", "Iron Al");
    await mkdir(profilesDir, { recursive: true });
    await mkdir(exportDir, { recursive: true });

    const profilePath = join(profilesDir, "$rsprofile--1.properties");
    const exportPath = join(exportDir, "storage.json");

    const seen1 = Date.parse("2026-12-01T10:00:00.000Z");
    await writeFile(
      profilePath,
      makeProfileProperties([
        {
          id: "p1",
          hash: "1",
          name: "Iron Al",
          settings: ["accountType=2", `carryable.inventory=${seen1};385x1`],
        },
      ]),
    );
    await writeFile(
      exportPath,
      JSON.stringify(makeExport("Iron Al", "2026-12-02T10:00:00.000Z")),
    );

    const readCounts = new Map<string, number>();
    const countingReadFile = async (path: string, encoding: "utf8") => {
      readCounts.set(path, (readCounts.get(path) ?? 0) + 1);
      return readFile(path, encoding);
    };

    const source = createLocalAccountSource(
      {
        runeliteDir: dir,
        character: "Iron Al",
        source: "auto",
        runeProfile: false,
      },
      { readFile: countingReadFile },
    );

    await source.loadAccount();
    await source.loadAccount();
    await source.loadAccount({ source: "dwms" });
    assert.equal(readCounts.get(profilePath), 1);
    assert.equal(readCounts.get(exportPath), 1);

    // Updating only storage.json re-reads storage.json without re-reading the profile file.
    const updatedExport = makeExport("Iron Al", "2026-12-03T10:00:00.000Z");
    updatedExport.containers[0].items[0].quantity = 12;
    await writeFile(exportPath, JSON.stringify(updatedExport));

    const refreshed = await source.loadAccount();
    assert.equal(refreshed.export.containers[0].items[0].quantity, 12);
    assert.equal(readCounts.get(profilePath), 1);
    assert.equal(readCounts.get(exportPath), 2);
  });
});

test("caches RuneProfile lookups with TTL, deduplicates concurrent calls, skips transient errors, and supports refresh", async () => {
  let clock = 1_000_000;
  let fetchCount = 0;
  let nextStatus = 200;
  let slayerLevel = 95;

  const mockFetch: typeof fetch = async () => {
    fetchCount += 1;
    if (nextStatus !== 200) {
      return new Response(null, { status: nextStatus });
    }
    return new Response(
      JSON.stringify({
        username: "Iron Al",
        updatedAt: "2026-12-20 15:30:00.000000",
        accountType: { key: "ultimate_ironman" },
        skills: [{ name: "Slayer", level: slayerLevel, xp: 9_000_000 }],
        quests: [],
        achievementDiaries: [],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const source = createLocalAccountSource(
    { source: "auto", runeProfile: true },
    { fetch: mockFetch, profileCacheMs: 60_000, now: () => clock },
  );

  // Concurrent calls for the same character (different casing/underscore) share one request.
  const [a, b] = await Promise.all([
    source.loadProfile({ character: "Iron Al" }),
    source.loadProfile({ character: "iron_al" }),
  ]);
  assert.equal(fetchCount, 1);
  assert.equal(a.checked, true);
  assert.equal(b.checked, true);

  // Subsequent call within TTL hits cache.
  clock += 30_000;
  const cached = await source.loadProfile({ character: "Iron Al" });
  assert.equal(fetchCount, 1);
  assert.equal(cached.checked, true);
  assert.equal(cached.accountFacts.levels.Slayer, 95);

  // refresh: true bypasses the cache and updates it.
  slayerLevel = 96;
  const refreshed = await source.loadProfile({
    character: "Iron Al",
    refresh: true,
  });
  assert.equal(fetchCount, 2);
  assert.equal(refreshed.checked, true);
  assert.equal(refreshed.accountFacts.levels.Slayer, 96);

  // After TTL expires, transient 429 is not cached so the next call retries.
  clock += 60_001;
  nextStatus = 429;
  const limited = await source.loadProfile({ character: "Iron Al" });
  assert.equal(limited.status, "rate-limited");
  assert.equal(fetchCount, 3);

  nextStatus = 200;
  slayerLevel = 97;
  const recovered = await source.loadProfile({ character: "Iron Al" });
  assert.equal(recovered.checked, true);
  assert.equal(recovered.accountFacts.levels.Slayer, 97);
  assert.equal(fetchCount, 4);
});

test("loadAnswers fetches with Bearer token, caches with TTL, deduplicates, and handles errors", async () => {
  let clock = 2_000_000;
  let fetchCount = 0;
  let nextStatus = 200;
  let deathpileHours = 3;
  let lastAuth: string | null = null;
  let lastUrl = "";

  const mockFetch: typeof fetch = async (input, init) => {
    fetchCount += 1;
    lastUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    lastAuth = new Headers(init?.headers).get("Authorization");
    if (nextStatus !== 200) {
      return new Response(null, { status: nextStatus });
    }
    return new Response(
      JSON.stringify({
        character: "Iron Al",
        answers: {
          deathpileHours,
          items: { "4151": { plan: "keep", why: "Best melee" } },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  // Unconfigured when no token is set
  const unconfigured = createLocalAccountSource(
    { source: "auto", runeProfile: false },
    { fetch: mockFetch },
  );
  assert.equal(unconfigured.savedAnswersEnabled, false);
  assert.equal(
    (await unconfigured.loadAnswers({ character: "Iron Al" })).status,
    "unconfigured",
  );
  assert.equal(fetchCount, 0);

  const source = createLocalAccountSource(
    {
      source: "auto",
      runeProfile: false,
      apiUrl: "http://localhost:5174",
      apiToken: "osrskit_secret",
    },
    { fetch: mockFetch, answersCacheMs: 30_000, now: () => clock },
  );
  assert.equal(source.savedAnswersEnabled, true);

  // Disabled per call makes no fetch
  assert.equal(
    (
      await source.loadAnswers({
        character: "Iron Al",
        useSavedAnswers: false,
      })
    ).status,
    "disabled",
  );
  assert.equal(fetchCount, 0);

  // Concurrent requests share one fetch
  const [a, b] = await Promise.all([
    source.loadAnswers({ character: "Iron Al" }),
    source.loadAnswers({ character: "iron_al" }),
  ]);
  assert.equal(fetchCount, 1);
  assert.equal(lastAuth, "Bearer osrskit_secret");
  assert.equal(
    lastUrl,
    "http://localhost:5174/api/planner/answers?character=Iron%20Al",
  );
  assert.equal(a.loaded, true);
  assert.equal(b.loaded, true);
  assert.equal(a.answers.deathpileHours, 3);

  // Cached within TTL
  clock += 15_000;
  const cached = await source.loadAnswers({ character: "Iron Al" });
  assert.equal(fetchCount, 1);
  assert.equal(cached.loaded, true);

  // refresh: true bypasses cache
  deathpileHours = 1;
  const refreshed = await source.loadAnswers({
    character: "Iron Al",
    refresh: true,
  });
  assert.equal(fetchCount, 2);
  assert.equal(refreshed.loaded, true);
  assert.equal(refreshed.answers.deathpileHours, 1);

  // Unauthorized (401) is not cached
  clock += 31_000;
  nextStatus = 401;
  assert.equal(
    (await source.loadAnswers({ character: "Iron Al" })).status,
    "unauthorized",
  );
  nextStatus = 404;
  assert.equal(
    (await source.loadAnswers({ character: "Iron Al" })).status,
    "not-saved",
  );
  assert.equal(fetchCount, 4);
});
