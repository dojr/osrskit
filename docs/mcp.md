# Local MCP server

OSRSKit includes a local-first, read-only [Model Context Protocol](https://modelcontextprotocol.io) server over `stdio`. It lets an AI assistant inspect your RuneLite storage and run the [UIM planner](planner.md) without manual exports or uploading account data.

## Safety and data sources

- **Read-only:** never writes to RuneLite files, never runs shell commands, and never uploads exports.
- **No path arguments:** filesystem paths are configured only at startup (CLI flags or environment variables), never via tool arguments.
- **Stat-validated file cache:** parsed RuneLite files are cached in memory by file metadata (`ino`, `size`, `mtimeNs`) so repeated tool calls skip re-parsing unchanged files while picking up any new export or profile save immediately without restarting the server.
- **Short RuneProfile cache:** optional RuneProfile responses are cached in memory for 5 minutes with concurrent request deduplication (transient errors and rate limits are never cached; pass `refresh: true` to `get_character_profile` to force a fresh check).
- **Live saved planner answers:** when `OSRSKIT_TOKEN` is configured with a read-only token from your OSRSKit **Account** dialog, the server loads your saved `/planner` answers from `GET /api/planner/answers` (cached for 1 minute with in-flight deduplication; pass `refresh: true` to `get_planner_answers` to bypass cache) and merges them beneath any temporary per-call `answers` overrides on `planner_suggest` and `planner_check`.
- **Explicit character selection:** if more than one character is present locally, pass `--character` / `OSRSKIT_CHARACTER` or supply the `character` tool argument. Legacy top-level `plugin-data/osrskit/storage.json` is not read silently.
- **Observed vs planned vs simulated:** observed storage (`known: false` is kept distinct from empty), proposed plans, and simulated results are always returned separately with exact timestamps.

By default it reads from `~/.runelite`:

1. `~/.runelite/profiles2/$rsprofile--1.properties` — Dude, Where's My Stuff? saved data (including deathpiles and timers, updated automatically without exporting).
2. `~/.runelite/plugin-data/osrskit/<character>/storage.json` — OSRSKit plugin exports (including boats, bank tabs, and potion storage).

In the default `auto` source mode, it picks whichever source has the newer container timestamp for the selected character (breaking ties in favour of DWMS) and reports any other available source in the metadata. Levels, quests, and diaries are optionally fetched from [RuneProfile](character.md) for main-game characters; disable with `--no-runeprofile` or `OSRSKIT_RUNEPROFILE=false`.

## Tools

| Tool                     | Purpose                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `get_account_summary`    | Selected character, data source, freshness bounds, observed/unobserved counts, deathbanks & piles |
| `list_storage`           | List storage locations with `known` status, timestamps, and item counts for observed locations    |
| `get_storage`            | Batch-inspect one or more specific storage locations                                              |
| `search_items`           | Batch-search items by name or ID across storages, with totals and unobserved locations in scope   |
| `find_storage_options`   | Look up UIM storage rules, looting bag/repair forms, and immediate `homesFor` placements          |
| `get_character_profile`  | Optional RuneProfile skills, quests, diaries, combat achievements, and `AccountFacts`             |
| `get_planner_activities` | Supported planner activities with requirements, kill rates, wiki advice, and player questions     |
| `get_planner_answers`    | Load saved `/planner` answers from your OSRSKit account (with resolved item names)                |
| `planner_observed`       | Canonical `openPlanner().observed()` snapshot                                                     |
| `planner_suggest`        | Generate and simulate a full UIM plan from a setup via `openPlanner().suggest()`                  |
| `planner_check`          | Simulate and validate a proposed multi-step plan via `openPlanner().check()`                      |

## Run locally

Requires Node.js 24 and `npm ci` in the repository root.

```sh
node apps/web/src/mcp/local/main.ts --character "Iron Al"
```

### Startup options

| Flag                     | Environment variable   | Default       | Purpose                                             |
| ------------------------ | ---------------------- | ------------- | --------------------------------------------------- |
| `-c, --character <name>` | `OSRSKIT_CHARACTER`    | —             | Default character name (e.g. `Iron Al`)             |
| `-s, --source <mode>`    | `OSRSKIT_SOURCE`       | `auto`        | `auto`, `dwms`, or `export`                         |
| `--runelite-dir <path>`  | `OSRSKIT_RUNELITE_DIR` | `~/.runelite` | RuneLite data directory                             |
| `--profile-file <path>`  | `OSRSKIT_PROFILE_FILE` | —             | Explicit `$rsprofile--1.properties` path (isolated) |
| `--export-file <path>`   | `OSRSKIT_EXPORT_FILE`  | —                           | Explicit `storage.json` path (isolated)                         |
| `--api-url <url>`        | `OSRSKIT_URL`          | `https://osrskit.diarrhea.dev` | OSRSKit base URL for loading saved planner answers           |
| `--api-token <token>`    | `OSRSKIT_TOKEN`        | —                           | Read-only personal API token (prefer setting via env var)       |
| `--no-runeprofile`       | `OSRSKIT_RUNEPROFILE`  | `true`                      | Disable RuneProfile lookups (`false` / `0`)                     |

> Invoke `node /absolute/path/to/osrskit/apps/web/src/mcp/local/main.ts` directly in MCP client configs rather than `npm run mcp`, because `npm` prints a banner to `stdout` unless `--silent` is passed.

## Test with MCP Inspector

```sh
npx @modelcontextprotocol/inspector node apps/web/src/mcp/local/main.ts --character "Iron Al"
```

To test offline against a single exported file without touching `~/.runelite`:

```sh
npx @modelcontextprotocol/inspector node apps/web/src/mcp/local/main.ts --export-file /path/to/storage.json --no-runeprofile
```

## Configure an MCP client

Example `mcpServers` entry with a default character:

```json
{
  "mcpServers": {
    "osrskit": {
      "command": "node",
      "args": [
        "/absolute/path/to/osrskit/apps/web/src/mcp/local/main.ts",
        "--character",
        "Iron Al"
      ]
    }
  }
}
```

Or using environment variables:

```json
{
  "mcpServers": {
    "osrskit": {
      "command": "node",
      "args": ["/absolute/path/to/osrskit/apps/web/src/mcp/local/main.ts"],
      "env": {
        "OSRSKIT_CHARACTER": "Iron Al",
        "OSRSKIT_SOURCE": "auto",
        "OSRSKIT_TOKEN": "osrskit_..."
      }
    }
  }
}
```

## Architecture

- `apps/web/src/mcp/source.ts` defines the transport-independent `AccountSource` boundary.
- `apps/web/src/mcp/queries.ts` implements pure storage, item search, storage-option, profile, and activity queries.
- `apps/web/src/mcp/server.ts` registers MCP tools on `McpServer` without assuming `stdio`, so the same tool layer can later be exposed over Streamable HTTP.
- `apps/web/src/mcp/local/` holds the read-only RuneLite file loader, startup config parser, and `stdio` entry point, decoupled from TanStack Start, Vite, React, and Cloudflare Workers.
