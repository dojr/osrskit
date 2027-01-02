import { readdir, readFile as nodeReadFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { isPlayerName } from "../../features/character/hiscores.ts";
import { fetchRuneProfile } from "../../features/character/runeprofile-api.ts";
import { accountFacts } from "../../features/planner/account-facts.ts";
import { answersSchema } from "../../features/planner/answers.ts";
import { hasDwms, parseDwmsSaved } from "../../features/storage/dwms-saved.ts";
import {
  readExport,
  type Export,
} from "../../features/storage/export-file.ts";
import { characterName, nameKey } from "../../features/storage/players.ts";
import type { ItemBook } from "../../shared/item-facts.ts";
import { items as defaultItems } from "../../shared/items.ts";
import {
  AccountLoadError,
  latestExportSeen,
  type AccountSnapshot,
  type AccountSource,
  type AnswersLookup,
  type AvailableCharacter,
  type DataSourceKind,
  type ProfileLookup,
  type SourceFreshness,
  type SourcePreference,
} from "../source.ts";
import { defaultApiUrl, type LocalMcpConfig } from "./config.ts";

const defaultProfileCacheMs = 5 * 60_000;
const defaultAnswersCacheMs = 60_000;
const answersResponseSchema = z.object({ answers: answersSchema });

type Candidate = {
  source: DataSourceKind;
  character: string;
  mode?: string;
  ultimate?: boolean;
  export: Export;
  seen?: string;
  fileModifiedAt: string;
};

type ParseProblem = {
  source: DataSourceKind;
  label: string;
  message: string;
};

type CachedFile<T> = {
  stamp: string;
  value: T;
};

type FileReader = (path: string, encoding: "utf8") => Promise<string>;

/** Short-TTL in-memory cache with in-flight deduplication and no background timers. */
function createTtlCache<T>({
  ttlMs,
  now,
  shouldCache,
}: {
  ttlMs: number;
  now: () => number;
  shouldCache: (value: T) => boolean;
}) {
  const entries = new Map<string, { expiresAt: number; value: T }>();
  const inFlight = new Map<string, Promise<T>>();

  async function get(
    key: string,
    refresh: boolean,
    load: () => Promise<T>,
  ): Promise<T> {
    if (!refresh && ttlMs > 0) {
      const cached = entries.get(key);
      if (cached && now() < cached.expiresAt) return cached.value;
      const pending = inFlight.get(key);
      if (pending) return pending;
    }

    const request = load().then((value) => {
      if (ttlMs > 0 && shouldCache(value)) {
        entries.set(key, { expiresAt: now() + ttlMs, value });
      }
      return value;
    });

    if (!refresh) inFlight.set(key, request);
    try {
      return await request;
    } finally {
      if (inFlight.get(key) === request) inFlight.delete(key);
    }
  }

  return { get };
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function timestampMs(candidate: {
  seen?: string;
  fileModifiedAt?: string;
}): number {
  const seen = candidate.seen ? Date.parse(candidate.seen) : Number.NaN;
  if (!Number.isNaN(seen)) return seen;
  const modified = candidate.fileModifiedAt
    ? Date.parse(candidate.fileModifiedAt)
    : Number.NaN;
  return Number.isNaN(modified) ? 0 : modified;
}

/**
 * Picks the freshest candidate for a character in "auto" mode.
 * Ties prefer DWMS because it carries live deathpile timers and accountType.
 */
function pickBestCandidate(candidates: Candidate[]): Candidate {
  return [...candidates].sort((a, b) => {
    const diff = timestampMs(b) - timestampMs(a);
    if (diff !== 0) return diff;
    if (a.source === b.source) return 0;
    return a.source === "dwms" ? -1 : 1;
  })[0];
}

function toFreshness(candidate: Candidate): SourceFreshness {
  return {
    source: candidate.source,
    ...(candidate.seen !== undefined && { seen: candidate.seen }),
    fileModifiedAt: candidate.fileModifiedAt,
  };
}

async function statStamp(
  filePath: string,
): Promise<{ stamp: string; fileModifiedAt: string }> {
  const info = await stat(filePath, { bigint: true });
  return {
    stamp: `${info.ino}:${info.size}:${info.mtimeNs}`,
    fileModifiedAt: info.mtime.toISOString(),
  };
}

function deduplicateCandidates(candidates: Candidate[]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const key = `${candidate.source}:${nameKey(candidate.character)}`;
    const existing = byKey.get(key);
    if (!existing || timestampMs(candidate) > timestampMs(existing)) {
      byKey.set(key, candidate);
    }
  }
  return [...byKey.values()];
}

function groupByCharacter(candidates: Candidate[]): Map<string, Candidate[]> {
  const grouped = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const key = nameKey(candidate.character);
    const list = grouped.get(key);
    if (list) list.push(candidate);
    else grouped.set(key, [candidate]);
  }
  return grouped;
}

function summarizeAvailable(
  grouped: Map<string, Candidate[]>,
): AvailableCharacter[] {
  return [...grouped.values()]
    .map((list) => {
      const primary = pickBestCandidate(list);
      return {
        character: primary.character,
        ...(primary.mode !== undefined && { mode: primary.mode }),
        sources: [...list]
          .sort((a, b) => a.source.localeCompare(b.source))
          .map(toFreshness),
      };
    })
    .sort((a, b) => a.character.localeCompare(b.character));
}

export type LocalAccountSourceOptions = {
  items?: ItemBook;
  fetch?: typeof globalThis.fetch;
  readFile?: FileReader;
  profileCacheMs?: number;
  answersCacheMs?: number;
  now?: () => number;
};

/**
 * Creates a read-only local AccountSource backed by RuneLite files on disk.
 *
 * Parsed RuneLite files are cached by `(ino, size, mtimeNs)` so repeated tool
 * calls avoid re-reading and re-parsing unchanged files while picking up any
 * file update immediately. RuneProfile and saved planner answers use short TTL
 * caches with in-flight deduplication and do not cache transient errors.
 */
export function createLocalAccountSource(
  config: Omit<LocalMcpConfig, "help" | "apiUrl"> & { apiUrl?: string },
  {
    items = defaultItems,
    fetch: fetchFn = globalThis.fetch,
    readFile = nodeReadFile,
    profileCacheMs = defaultProfileCacheMs,
    answersCacheMs = defaultAnswersCacheMs,
    now = Date.now,
  }: LocalAccountSourceOptions = {},
): AccountSource {
  const apiUrl = (config.apiUrl ?? defaultApiUrl).replace(/\/+$/, "");
  const dwmsCache = new Map<string, CachedFile<Candidate[]>>();
  const exportCache = new Map<string, CachedFile<Candidate>>();
  const profileCache = createTtlCache<ProfileLookup>({
    ttlMs: profileCacheMs,
    now,
    shouldCache: (lookup) =>
      lookup.status === "loaded" || lookup.status === "not-found",
  });
  const answersCache = createTtlCache<AnswersLookup>({
    ttlMs: answersCacheMs,
    now,
    shouldCache: (lookup) =>
      lookup.status === "loaded" || lookup.status === "not-saved",
  });

  async function readDwmsFile(
    filePath: string,
    { explicit }: { explicit: boolean },
  ): Promise<Candidate[]> {
    let stamp: string;
    let fileModifiedAt: string;
    try {
      ({ stamp, fileModifiedAt } = await statStamp(filePath));
    } catch (error) {
      dwmsCache.delete(filePath);
      if (isNotFoundError(error)) {
        if (explicit) {
          throw new AccountLoadError(
            "file-missing",
            "The configured RuneLite profile file was not found.",
          );
        }
        return [];
      }
      throw new AccountLoadError(
        "invalid-data",
        `Could not read RuneLite profile file: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const cached = dwmsCache.get(filePath);
    if (cached && cached.stamp === stamp) {
      return cached.value;
    }

    let text: string;
    try {
      text = await readFile(filePath, "utf8");
    } catch (error) {
      dwmsCache.delete(filePath);
      if (isNotFoundError(error)) {
        if (explicit) {
          throw new AccountLoadError(
            "file-missing",
            "The configured RuneLite profile file was not found.",
          );
        }
        return [];
      }
      throw new AccountLoadError(
        "invalid-data",
        `Could not read RuneLite profile file: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (!hasDwms(text)) {
      dwmsCache.delete(filePath);
      if (explicit) {
        throw new AccountLoadError(
          "invalid-data",
          "The configured RuneLite profile file does not contain any Dude, Where's My Stuff? data.",
        );
      }
      return [];
    }

    const saved = parseDwmsSaved(text, items);
    const candidates: Candidate[] = [];
    for (const entry of saved) {
      const label = characterName({
        character: entry.export.character,
        mode: entry.export.mode,
      });
      if (!label && entry.export.containers.length === 0) continue;
      const resolvedName = label ?? `Unnamed (${entry.accountHash})`;
      const normalizedExport: Export = entry.export.character
        ? entry.export
        : { ...entry.export, character: resolvedName };
      candidates.push({
        source: "dwms",
        character: resolvedName,
        ...(entry.export.mode !== undefined && { mode: entry.export.mode }),
        ...(entry.ultimate !== undefined && { ultimate: entry.ultimate }),
        export: normalizedExport,
        seen: latestExportSeen(normalizedExport),
        fileModifiedAt,
      });
    }
    dwmsCache.set(filePath, { stamp, value: candidates });
    return candidates;
  }

  async function readSingleExportFile(
    filePath: string,
    {
      explicit,
      folderCharacter,
    }: { explicit: boolean; folderCharacter?: string },
  ): Promise<Candidate | undefined> {
    const cacheKey = `${filePath}\0${folderCharacter ?? ""}`;
    let stamp: string;
    let fileModifiedAt: string;
    try {
      ({ stamp, fileModifiedAt } = await statStamp(filePath));
    } catch (error) {
      exportCache.delete(cacheKey);
      if (isNotFoundError(error)) {
        if (explicit) {
          throw new AccountLoadError(
            "file-missing",
            "The configured storage.json export file was not found.",
          );
        }
        return undefined;
      }
      throw new AccountLoadError(
        "invalid-data",
        `Could not read storage.json: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const cached = exportCache.get(cacheKey);
    if (cached && cached.stamp === stamp) {
      return cached.value;
    }

    let text: string;
    try {
      text = await readFile(filePath, "utf8");
    } catch (error) {
      exportCache.delete(cacheKey);
      if (isNotFoundError(error)) {
        if (explicit) {
          throw new AccountLoadError(
            "file-missing",
            "The configured storage.json export file was not found.",
          );
        }
        return undefined;
      }
      throw new AccountLoadError(
        "invalid-data",
        `Could not read storage.json: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    let parsed: Export;
    try {
      parsed = readExport(text);
    } catch (error) {
      exportCache.delete(cacheKey);
      throw new AccountLoadError(
        "invalid-data",
        `Invalid OSRSKit storage.json export: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const label =
      characterName({ character: parsed.character, mode: parsed.mode }) ??
      folderCharacter ??
      "Unnamed";
    const normalizedExport: Export = parsed.character
      ? parsed
      : { ...parsed, character: label };

    const candidate: Candidate = {
      source: "export",
      character: label,
      ...(parsed.mode !== undefined && { mode: parsed.mode }),
      export: normalizedExport,
      seen: latestExportSeen(normalizedExport),
      fileModifiedAt,
    };
    exportCache.set(cacheKey, { stamp, value: candidate });
    return candidate;
  }

  /**
   * Reads per-character OSRSKit plugin exports from `<runeliteDir>/plugin-data/osrskit/<character>/storage.json`.
   * Does not silently fall back to legacy top-level `osrskit/storage.json`.
   */
  async function readOsrsKitExportsDir(
    exportsDir: string,
  ): Promise<{ candidates: Candidate[]; problems: ParseProblem[] }> {
    let entries;
    try {
      entries = await readdir(exportsDir, { withFileTypes: true });
    } catch (error) {
      if (isNotFoundError(error)) return { candidates: [], problems: [] };
      throw new AccountLoadError(
        "invalid-data",
        `Could not list OSRSKit export folder: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const candidates: Candidate[] = [];
    const problems: ParseProblem[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const filePath = join(exportsDir, entry.name, "storage.json");
      try {
        const candidate = await readSingleExportFile(filePath, {
          explicit: false,
          folderCharacter: entry.name,
        });
        if (candidate) candidates.push(candidate);
      } catch (error) {
        if (error instanceof AccountLoadError) {
          problems.push({
            source: "export",
            label: entry.name,
            message: error.message,
          });
        } else {
          throw error;
        }
      }
    }

    return { candidates, problems };
  }

  async function loadAccount(options?: {
    character?: string;
    source?: SourcePreference;
  }): Promise<AccountSnapshot> {
    const requestedSource = options?.source ?? config.source;
    const requestedCharacter = options?.character?.trim() || config.character;

    const candidates: Candidate[] = [];
    const problems: ParseProblem[] = [];

    const wantsDwms =
      requestedSource === "auto" || requestedSource === "dwms";
    const wantsExport =
      requestedSource === "auto" || requestedSource === "export";

    const profilePath =
      config.profileFile ??
      (config.runeliteDir
        ? join(config.runeliteDir, "profiles2", "$rsprofile--1.properties")
        : undefined);

    // When scanning a RuneLite directory, read both sources so we can report
    // exact availableSources if the caller asks for an unavailable source.
    if (profilePath && (wantsDwms || config.runeliteDir !== undefined)) {
      candidates.push(
        ...(await readDwmsFile(profilePath, {
          explicit: config.profileFile !== undefined && wantsDwms,
        })),
      );
    }

    if (config.exportFile && wantsExport) {
      const single = await readSingleExportFile(config.exportFile, {
        explicit: true,
      });
      if (single) candidates.push(single);
    }
    if (config.runeliteDir) {
      const exportsDir = join(config.runeliteDir, "plugin-data", "osrskit");
      const scanned = await readOsrsKitExportsDir(exportsDir);
      candidates.push(...scanned.candidates);
      problems.push(...scanned.problems);
    }

    const deduped = deduplicateCandidates(candidates);
    const grouped = groupByCharacter(deduped);
    const availableCharacters = summarizeAvailable(grouped);

    // If a specific character was requested and its export file failed to parse,
    // surface that parse error directly when no valid source satisfied the request.
    if (requestedCharacter) {
      const requestedKey = nameKey(requestedCharacter);
      const matchingProblem = problems.find(
        (problem) => nameKey(problem.label) === requestedKey,
      );
      const matched = grouped.get(requestedKey);
      if (!matched) {
        if (matchingProblem) {
          throw new AccountLoadError("invalid-data", matchingProblem.message);
        }
        if (availableCharacters.length === 0) {
          throw new AccountLoadError(
            "no-data-found",
            "No local RuneLite storage data was found for the configured location.",
            { source: requestedSource },
          );
        }
        throw new AccountLoadError(
          "character-not-found",
          `Character "${requestedCharacter}" was not found. Available characters: ${availableCharacters.map((c) => c.character).join(", ")}.`,
          { availableCharacters },
        );
      }

      const selected = selectSourceForCharacter(
        matched,
        requestedSource,
        matchingProblem,
      );
      return buildSnapshot(selected, matched, availableCharacters);
    }

    if (availableCharacters.length === 0) {
      if (problems.length > 0) {
        throw new AccountLoadError("invalid-data", problems[0].message);
      }
      throw new AccountLoadError(
        "no-data-found",
        "No local RuneLite storage data was found. Ensure Dude, Where's My Stuff? or the OSRSKit plugin has saved data, or configure --export-file / --profile-file / --runelite-dir.",
        { source: requestedSource },
      );
    }

    if (availableCharacters.length > 1) {
      throw new AccountLoadError(
        "character-required",
        `Multiple characters are available (${availableCharacters.map((c) => c.character).join(", ")}). Pass the "character" argument or set --character / OSRSKIT_CHARACTER.`,
        { availableCharacters },
      );
    }

    const [onlyGroup] = [...grouped.values()];
    const selected = selectSourceForCharacter(onlyGroup, requestedSource);
    return buildSnapshot(selected, onlyGroup, availableCharacters);
  }

  async function fetchProfileLookup(character: string): Promise<ProfileLookup> {
    const result = await fetchRuneProfile(character, { fetch: fetchFn });
    switch (result.status) {
      case "ready":
        return {
          status: "loaded",
          checked: true,
          username: result.profile.username,
          updatedAt: result.profile.updatedAt,
          profile: result.profile,
          accountFacts: accountFacts(result.profile),
        };
      case "not-found":
        return {
          status: "not-found",
          checked: false,
          message: `No RuneProfile page was found for "${character}".`,
        };
      case "rate-limited":
        return {
          status: "rate-limited",
          checked: false,
          message: "RuneProfile rate-limited the request; try again shortly.",
        };
      case "error":
        return {
          status: "error",
          checked: false,
          message: "Could not reach RuneProfile right now.",
        };
    }
  }

  async function loadProfile({
    character,
    mode,
    useRuneProfile,
    refresh = false,
  }: {
    character: string;
    mode?: string;
    useRuneProfile?: boolean;
    refresh?: boolean;
  }): Promise<ProfileLookup> {
    const enabled = useRuneProfile ?? config.runeProfile;
    if (!enabled) {
      return {
        status: "disabled",
        checked: false,
        message: "RuneProfile lookup is disabled.",
      };
    }
    if (mode) {
      return {
        status: "skipped-mode",
        checked: false,
        message: `RuneProfile only tracks main-game characters, not ${mode}.`,
      };
    }
    if (!isPlayerName(character)) {
      return {
        status: "invalid-name",
        checked: false,
        message: `"${character}" is not a valid main-game RuneScape character name.`,
      };
    }

    return profileCache.get(nameKey(character), refresh, () =>
      fetchProfileLookup(character),
    );
  }

  async function fetchAnswersLookup(
    character: string,
    token: string,
  ): Promise<AnswersLookup> {
    let response: Response;
    try {
      const endpoint = `${apiUrl}/api/planner/answers?character=${encodeURIComponent(character)}`;
      response = await fetchFn(endpoint, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return {
        status: "error",
        loaded: false,
        message: "Could not reach OSRSKit to load saved planner answers.",
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        status: "unauthorized",
        loaded: false,
        message:
          "The configured OSRSKIT_TOKEN was rejected. Create a new read-only token in your OSRSKit Account dialog.",
      };
    }
    if (response.status === 404) {
      return {
        status: "not-saved",
        loaded: false,
        message: `"${character}" is not saved in your OSRSKit account, so no saved planner answers were found.`,
      };
    }
    if (response.status === 429) {
      return {
        status: "rate-limited",
        loaded: false,
        message: "OSRSKit rate-limited the request; try again shortly.",
      };
    }
    if (!response.ok) {
      return {
        status: "error",
        loaded: false,
        message: `OSRSKit returned HTTP ${response.status} while loading saved planner answers.`,
      };
    }

    try {
      const body: unknown = await response.json();
      const parsed = answersResponseSchema.parse(body);
      return {
        status: "loaded",
        loaded: true,
        character,
        answers: parsed.answers,
        fetchedAt: new Date(now()).toISOString(),
      };
    } catch {
      return {
        status: "error",
        loaded: false,
        message: "OSRSKit returned an unexpected saved-answers payload.",
      };
    }
  }

  async function loadAnswers({
    character,
    useSavedAnswers,
    refresh = false,
  }: {
    character: string;
    useSavedAnswers?: boolean;
    refresh?: boolean;
  }): Promise<AnswersLookup> {
    if (useSavedAnswers === false) {
      return {
        status: "disabled",
        loaded: false,
        message: "Saved planner answers were skipped for this call.",
      };
    }
    const token = config.apiToken;
    if (!token) {
      return {
        status: "unconfigured",
        loaded: false,
        message:
          "No OSRSKIT_TOKEN is configured, so saved planner answers were not loaded.",
      };
    }

    return answersCache.get(nameKey(character), refresh, () =>
      fetchAnswersLookup(character, token),
    );
  }

  return {
    loadAccount,
    loadProfile,
    loadAnswers,
    runeProfileEnabled: config.runeProfile,
    savedAnswersEnabled: config.apiToken !== undefined,
  };
}

function selectSourceForCharacter(
  candidates: Candidate[],
  requestedSource: SourcePreference,
  matchingProblem?: ParseProblem,
): Candidate {
  if (requestedSource === "auto") {
    return pickBestCandidate(candidates);
  }
  const exact = candidates.find(
    (candidate) => candidate.source === requestedSource,
  );
  if (!exact) {
    if (matchingProblem && matchingProblem.source === requestedSource) {
      throw new AccountLoadError("invalid-data", matchingProblem.message);
    }
    throw new AccountLoadError(
      "source-unavailable",
      `Source "${requestedSource}" is not available for "${candidates[0].character}". Available sources: ${candidates.map((c) => c.source).join(", ")}.`,
      { availableSources: candidates.map(toFreshness) },
    );
  }
  return exact;
}

function buildSnapshot(
  selected: Candidate,
  allForCharacter: Candidate[],
  availableCharacters: AvailableCharacter[],
): AccountSnapshot {
  const otherSources = allForCharacter
    .filter((candidate) => candidate.source !== selected.source)
    .map(toFreshness);
  return {
    meta: {
      source: selected.source,
      character: selected.character,
      ...(selected.mode !== undefined && { mode: selected.mode }),
      ...(selected.ultimate !== undefined && { ultimate: selected.ultimate }),
      ...(selected.seen !== undefined && { seen: selected.seen }),
      fileModifiedAt: selected.fileModifiedAt,
      otherSources,
    },
    export: selected.export,
    availableCharacters,
  };
}
