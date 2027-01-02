import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { answersSchema } from "../features/planner/answers.ts";
import { grindNames } from "../features/planner/grinds.ts";
import {
  openPlanner,
  planSchema,
  setupSchema,
} from "../features/planner/planner.ts";
import type { ItemBook } from "@osrskit/game-data/item-facts";
import { items as defaultItems } from "@osrskit/game-data/items";
import {
  findStorageOptions,
  formatSavedAnswers,
  getPlannerActivities,
  getStorages,
  listStorages,
  mergeAnswers,
  searchItems,
  summarizeAccount,
  summarizeAnswersStatus,
  summarizeProfile,
  summarizeProfileStatus,
} from "./queries.ts";
import {
  AccountLoadError,
  sourcePreferences,
  type AccountSource,
} from "./source.ts";

const localReadOnlyAnnotations: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const networkOptionalReadOnlyAnnotations: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const characterArg = z
  .string()
  .min(1)
  .optional()
  .describe(
    "Character name (optional if a default character is configured or only one local character exists).",
  );

const sourceArg = z
  .enum(sourcePreferences)
  .optional()
  .describe(
    'Data source to read: "auto" (freshest), "dwms" (RuneLite Dude, Where\'s My Stuff? profile), or "export" (OSRSKit storage.json).',
  );

const useRuneProfileArg = z
  .boolean()
  .optional()
  .describe(
    "Whether to fetch RuneProfile levels, quests, and diaries for checks. Defaults to the server configuration.",
  );

const useSavedAnswersArg = z
  .boolean()
  .optional()
  .describe(
    "Whether to load saved planner answers from your OSRSKit account (when OSRSKIT_TOKEN is configured) and merge them beneath any per-call answers overrides. Defaults to true.",
  );

const itemQuerySchema = z
  .union([z.int().positive(), z.string().min(1)])
  .describe('Item ID or name (for example 4151, "Shark", or "Shark (noted)").');

function jsonResult(payload: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  if (error instanceof AccountLoadError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({
            error: error.code,
            message: error.message,
            ...(error.details ?? {}),
          }),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({
          error: "internal-error",
          message: error instanceof Error ? error.message : String(error),
        }),
      },
    ],
  };
}

async function runTool(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return jsonResult(await fn());
  } catch (error) {
    return errorResult(error);
  }
}

export type CreateMcpServerOptions = {
  items?: ItemBook;
  version?: string;
};

/**
 * Creates the transport-independent OSRSKit read-only MCP server.
 * Attach it to StdioServerTransport locally, or StreamableHTTPServerTransport later.
 */
export function createOsrsKitMcpServer(
  accountSource: AccountSource,
  { items = defaultItems, version = "1.0.0" }: CreateMcpServerOptions = {},
): McpServer {
  const server = new McpServer(
    { name: "osrskit", version },
    {
      instructions:
        "Read-only OSRSKit account query and UIM inventory planning server. " +
        "Observed storage state, proposed plans, and simulated outcomes are always kept separate. " +
        "A location with known: false was never observed and is not empty.",
    },
  );

  server.registerTool(
    "get_account_summary",
    {
      title: "Get account summary",
      description:
        "Returns the selected character, data source, exact freshness timestamps, observed vs unobserved location counts, active deathbanks/deathpiles, and available characters.",
      inputSchema: {
        character: characterArg,
        source: sourceArg,
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({ character, source }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        return summarizeAccount(snapshot);
      }),
  );

  server.registerTool(
    "list_storage",
    {
      title: "List storage locations",
      description:
        "Lists every storage location with observation status (known: false vs empty), exact updated timestamps, item counts for observed locations, and deathpile timers.",
      inputSchema: {
        character: characterArg,
        source: sourceArg,
        categories: z
          .array(z.string().min(1))
          .optional()
          .describe(
            'Optional category filter (for example ["carryable", "death", "poh", "stash"]).',
          ),
        knownOnly: z
          .boolean()
          .optional()
          .describe("When true, omit unobserved (known: false) locations."),
        nonEmptyOnly: z
          .boolean()
          .optional()
          .describe("When true, return only observed locations that contain items."),
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({ character, source, categories, knownOnly, nonEmptyOnly }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        return listStorages(snapshot, { categories, knownOnly, nonEmptyOnly });
      }),
  );

  server.registerTool(
    "get_storage",
    {
      title: "Get storage locations",
      description:
        "Fetches the observed contents of one or more specific storage locations in a single batch call (for example Inventory, Equipment, Looting Bag, Rune Pouch, Seed Box, Herb Sack).",
      inputSchema: {
        locations: z
          .array(z.string().min(1))
          .min(1)
          .describe("One or more storage location names to inspect."),
        character: characterArg,
        source: sourceArg,
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({ locations, character, source }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        return getStorages(snapshot, { locations }, items);
      }),
  );

  server.registerTool(
    "search_items",
    {
      title: "Search items across storages",
      description:
        "Batch-searches one or more item names or IDs across observed storages, aggregates quantities per item and location, and reports any unobserved locations in scope.",
      inputSchema: {
        queries: z
          .array(itemQuerySchema)
          .min(1)
          .describe("One or more item names, substrings, or numeric item IDs."),
        match: z
          .enum(["contains", "exact"])
          .optional()
          .describe('String matching mode: "contains" (default) or "exact".'),
        locations: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional subset of storage locations to search."),
        categories: z
          .array(z.string().min(1))
          .optional()
          .describe("Optional subset of storage categories to search."),
        includeNoted: z
          .boolean()
          .optional()
          .describe("Include noted variants when searching (default true)."),
        character: characterArg,
        source: sourceArg,
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({
      queries,
      match,
      locations,
      categories,
      includeNoted,
      character,
      source,
    }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        return searchItems(
          snapshot,
          { queries, match, locations, categories, includeNoted },
          items,
        );
      }),
  );

  server.registerTool(
    "find_storage_options",
    {
      title: "Find UIM storage options",
      description:
        "Looks up authoritative UIM storage options for one or more items: looting bag eligibility, tradeable form conversions, immediate placements (homesFor), POH costume room, STASH units, carried containers, tool stores, and cargo hold rules.",
      inputSchema: {
        items: z
          .array(itemQuerySchema)
          .min(1)
          .describe("One or more item IDs or names to check storage rules for."),
        character: characterArg,
        source: sourceArg,
        useRuneProfile: useRuneProfileArg,
      },
      annotations: networkOptionalReadOnlyAnnotations,
    },
    async ({ items: itemRefs, character, source, useRuneProfile }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const profile = await accountSource.loadProfile({
          character: snapshot.export.character ?? snapshot.meta.character,
          mode: snapshot.meta.mode,
          useRuneProfile,
        });
        return {
          ...findStorageOptions(
            snapshot,
            {
              items: itemRefs,
              account: profile.checked ? profile.accountFacts : undefined,
            },
            items,
          ),
          profile: summarizeProfileStatus(profile),
        };
      }),
  );

  server.registerTool(
    "get_character_profile",
    {
      title: "Get character profile",
      description:
        "Fetches optional RuneProfile skills, quests, achievement diaries, combat achievements, and planner AccountFacts for a main-game character, clearly reporting freshness or unavailability.",
      inputSchema: {
        character: characterArg,
        source: sourceArg,
        questState: z
          .enum(["finished", "in_progress", "not_started", "all"])
          .optional()
          .describe(
            'Which quests to include in the quest list (default "finished"; counts for all states are always included).',
          ),
        refresh: z
          .boolean()
          .optional()
          .describe("When true, bypass the short RuneProfile cache and fetch fresh data."),
      },
      annotations: networkOptionalReadOnlyAnnotations,
    },
    async ({ character, source, questState, refresh }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const profile = await accountSource.loadProfile({
          character: snapshot.export.character ?? snapshot.meta.character,
          mode: snapshot.meta.mode,
          useRuneProfile: accountSource.runeProfileEnabled,
          refresh,
        });
        return {
          snapshot: snapshot.meta,
          profile: summarizeProfile(profile, { questState }),
        };
      }),
  );

  server.registerTool(
    "get_planner_activities",
    {
      title: "Get planner activities",
      description:
        "Returns supported UIM planner activities with safety flags, requirements, kill or XP rates, travel options, spells, gear setups, wiki advice, and player questions.",
      inputSchema: {
        activity: z
          .enum(grindNames)
          .optional()
          .describe("Optional activity name; omit to list all supported activities."),
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({ activity }) => runTool(async () => getPlannerActivities(activity)),
  );

  server.registerTool(
    "get_planner_answers",
    {
      title: "Get saved planner answers",
      description:
        "Loads the player's saved planner answers (item keep/use/store/discard decisions, activity settings, and deathpile limits) from their OSRSKit account when OSRSKIT_TOKEN is configured.",
      inputSchema: {
        character: characterArg,
        source: sourceArg,
        refresh: z
          .boolean()
          .optional()
          .describe(
            "When true, bypass the short saved-answers cache and fetch fresh data from OSRSKit.",
          ),
      },
      annotations: networkOptionalReadOnlyAnnotations,
    },
    async ({ character, source, refresh }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const lookup = await accountSource.loadAnswers({
          character: snapshot.meta.character,
          refresh,
        });
        return {
          snapshot: snapshot.meta,
          savedAnswers: formatSavedAnswers(lookup, items),
        };
      }),
  );

  server.registerTool(
    "planner_observed",
    {
      title: "Planner observed state",
      description:
        "Returns the canonical observed storage snapshot from openPlanner().observed() with exact timestamps and known flags, separate from any planned or simulated state.",
      inputSchema: {
        character: characterArg,
        source: sourceArg,
      },
      annotations: localReadOnlyAnnotations,
    },
    async ({ character, source }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const planner = openPlanner({ from: snapshot.export, items });
        return {
          state: "observed" as const,
          snapshot: snapshot.meta,
          observed: planner.observed(),
          activities: [...grindNames],
        };
      }),
  );

  server.registerTool(
    "planner_suggest",
    {
      title: "Suggest a UIM plan",
      description:
        "Uses openPlanner().suggest(setup) to work out a complete plan (moves, potions, food fill, storage placements) and simulate it without altering observed state. Automatically merges saved planner answers from OSRSKit when OSRSKIT_TOKEN is configured.",
      inputSchema: {
        setup: setupSchema,
        answers: answersSchema
          .optional()
          .describe(
            "Optional temporary per-call answers overrides (kills/hr, XP/hr for training, trip minutes, prayer usage, unsafeDeathpiles, deathpileHours, and per-item plans). Merged on top of saved account answers.",
          ),
        character: characterArg,
        source: sourceArg,
        useRuneProfile: useRuneProfileArg,
        useSavedAnswers: useSavedAnswersArg,
      },
      annotations: networkOptionalReadOnlyAnnotations,
    },
    async ({
      setup,
      answers,
      character,
      source,
      useRuneProfile,
      useSavedAnswers,
    }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const [profile, answersLookup] = await Promise.all([
          accountSource.loadProfile({
            character: snapshot.export.character ?? snapshot.meta.character,
            mode: snapshot.meta.mode,
            useRuneProfile,
          }),
          accountSource.loadAnswers({
            character: snapshot.meta.character,
            useSavedAnswers,
          }),
        ]);
        const effectiveAnswers = mergeAnswers(
          answersLookup.loaded ? answersLookup.answers : undefined,
          answers,
        );
        const planner = openPlanner({
          from: snapshot.export,
          account: profile.checked ? profile.accountFacts : undefined,
          answers: effectiveAnswers,
          items,
        });
        const suggested = planner.suggest(setup);
        return {
          state: "suggested" as const,
          snapshot: snapshot.meta,
          profile: summarizeProfileStatus(profile),
          savedAnswers: summarizeAnswersStatus(
            answersLookup,
            answers !== undefined,
          ),
          ...suggested,
        };
      }),
  );

  server.registerTool(
    "planner_check",
    {
      title: "Check a proposed UIM plan",
      description:
        "Simulates a proposed multi-step plan via openPlanner().check(plan, limits) and returns structured findings, slot counts, duration, and changed storages without altering observed state. Automatically merges saved planner answers from OSRSKit when OSRSKIT_TOKEN is configured.",
      inputSchema: {
        plan: planSchema,
        limits: z
          .strictObject({
            hours: z
              .number()
              .positive()
              .optional()
              .describe("Maximum total hours allowed for the plan."),
          })
          .optional(),
        answers: answersSchema
          .optional()
          .describe(
            "Optional temporary per-call answers overrides (kills/hr, XP/hr for training, trip minutes, prayer usage, unsafeDeathpiles, deathpileHours, and per-item plans). Merged on top of saved account answers.",
          ),
        character: characterArg,
        source: sourceArg,
        useRuneProfile: useRuneProfileArg,
        useSavedAnswers: useSavedAnswersArg,
      },
      annotations: networkOptionalReadOnlyAnnotations,
    },
    async ({
      plan,
      limits,
      answers,
      character,
      source,
      useRuneProfile,
      useSavedAnswers,
    }) =>
      runTool(async () => {
        const snapshot = await accountSource.loadAccount({ character, source });
        const [profile, answersLookup] = await Promise.all([
          accountSource.loadProfile({
            character: snapshot.export.character ?? snapshot.meta.character,
            mode: snapshot.meta.mode,
            useRuneProfile,
          }),
          accountSource.loadAnswers({
            character: snapshot.meta.character,
            useSavedAnswers,
          }),
        ]);
        const effectiveAnswers = mergeAnswers(
          answersLookup.loaded ? answersLookup.answers : undefined,
          answers,
        );
        const planner = openPlanner({
          from: snapshot.export,
          account: profile.checked ? profile.accountFacts : undefined,
          answers: effectiveAnswers,
          items,
        });
        const simulated = planner.check(plan, limits);
        return {
          state: "simulated" as const,
          snapshot: snapshot.meta,
          profile: summarizeProfileStatus(profile),
          savedAnswers: summarizeAnswersStatus(
            answersLookup,
            answers !== undefined,
          ),
          simulated,
        };
      }),
  );

  return server;
}
