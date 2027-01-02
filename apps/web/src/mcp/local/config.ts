import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { sourcePreferences, type SourcePreference } from "../source.ts";

export const defaultApiUrl = "https://osrskit.diarrhea.dev";

export type LocalMcpConfig = {
  /** RuneLite data directory (defaults to ~/.runelite unless explicit file flags override it). */
  runeliteDir?: string;
  /** Explicit path to a single OSRSKit storage.json file. */
  exportFile?: string;
  /** Explicit path to RuneLite's $rsprofile--1.properties file. */
  profileFile?: string;
  /** Explicit default character name (e.g. "Iron Al" or "Iron Al (Deadman)"). */
  character?: string;
  /** Preferred source when both DWMS and OSRSKit exports exist. */
  source: SourcePreference;
  /** Whether optional RuneProfile lookups are enabled. */
  runeProfile: boolean;
  /** Base URL of the OSRSKit instance for loading saved planner answers. */
  apiUrl: string;
  /** Optional read-only personal API token for loading saved planner answers. */
  apiToken?: string;
  /** True when --help / -h was passed. */
  help: boolean;
};

function isSourcePreference(value: string): value is SourcePreference {
  return (sourcePreferences as readonly string[]).includes(value);
}

function parseBoolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "" || normalized === "true" || normalized === "1")
    return true;
  if (normalized === "false" || normalized === "0" || normalized === "no")
    return false;
  throw new Error(
    `Invalid boolean value for OSRSKIT_RUNEPROFILE: "${value}". Use "true" or "false".`,
  );
}

function cleanString(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseApiUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid OSRSKit URL "${raw}". Expected an http(s) URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid OSRSKit URL "${raw}". Expected an http: or https: URL.`,
    );
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

/**
 * Parses local MCP server configuration from CLI flags and environment variables.
 * Filesystem paths are accepted only here at startup, never from MCP tool arguments.
 */
export function parseLocalConfig(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): LocalMcpConfig {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      "runelite-dir": { type: "string" },
      "export-file": { type: "string" },
      "profile-file": { type: "string" },
      character: { type: "string", short: "c" },
      source: { type: "string", short: "s" },
      "no-runeprofile": { type: "boolean" },
      "api-url": { type: "string" },
      "api-token": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  const explicitRuneliteDir =
    cleanString(values["runelite-dir"]) ?? cleanString(env.OSRSKIT_RUNELITE_DIR);
  const exportFile =
    cleanString(values["export-file"]) ?? cleanString(env.OSRSKIT_EXPORT_FILE);
  const profileFile =
    cleanString(values["profile-file"]) ?? cleanString(env.OSRSKIT_PROFILE_FILE);
  const character =
    cleanString(values.character) ?? cleanString(env.OSRSKIT_CHARACTER);
  const apiToken =
    cleanString(values["api-token"]) ?? cleanString(env.OSRSKIT_TOKEN);
  const rawApiUrl =
    cleanString(values["api-url"]) ??
    cleanString(env.OSRSKIT_URL) ??
    defaultApiUrl;
  const apiUrl = parseApiUrl(rawApiUrl);

  const rawSource =
    cleanString(values.source) ?? cleanString(env.OSRSKIT_SOURCE) ?? "auto";
  if (!isSourcePreference(rawSource)) {
    throw new Error(
      `Invalid source "${rawSource}". Expected one of: ${sourcePreferences.join(", ")}.`,
    );
  }

  const runeProfile = values["no-runeprofile"]
    ? false
    : parseBoolEnv(env.OSRSKIT_RUNEPROFILE, true);

  // Only default to ~/.runelite when no explicit file path was given, so
  // --export-file or --profile-file stays isolated from the user's home dir.
  const runeliteDir =
    explicitRuneliteDir !== undefined
      ? resolve(explicitRuneliteDir)
      : exportFile || profileFile
        ? undefined
        : join(homedir(), ".runelite");

  return {
    ...(runeliteDir !== undefined && { runeliteDir }),
    ...(exportFile !== undefined && { exportFile: resolve(exportFile) }),
    ...(profileFile !== undefined && { profileFile: resolve(profileFile) }),
    ...(character !== undefined && { character }),
    source: rawSource,
    runeProfile,
    apiUrl,
    ...(apiToken !== undefined && { apiToken }),
    help: Boolean(values.help),
  };
}

export const localConfigUsage = `OSRSKit local read-only MCP server (stdio)

Usage:
  node apps/web/src/mcp/local/main.ts [options]

Options:
  -c, --character <name>       Default character name (env: OSRSKIT_CHARACTER)
  -s, --source <mode>          Source preference: auto | dwms | export (env: OSRSKIT_SOURCE)
      --runelite-dir <path>    RuneLite data directory, default ~/.runelite (env: OSRSKIT_RUNELITE_DIR)
      --profile-file <path>    Explicit $rsprofile--1.properties path (env: OSRSKIT_PROFILE_FILE)
      --export-file <path>     Explicit storage.json path (env: OSRSKIT_EXPORT_FILE)
      --api-url <url>          OSRSKit base URL for saved answers (env: OSRSKIT_URL)
      --api-token <token>      Read-only API token (prefer env: OSRSKIT_TOKEN)
      --no-runeprofile         Disable RuneProfile API lookups (env: OSRSKIT_RUNEPROFILE=false)
  -h, --help                   Show this help message
`;
