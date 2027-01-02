# Character architecture planning

These are design constraints for the character work. The [current History page](history.md) keeps daily storage snapshots in the browser.

## Applications and experiments

Plan for three clients. The browser remains fully usable without an installation. [Tauri with React](adr/0008-tauri-desktop.md) is the desktop choice. React Native with Expo is the planned mobile client.

| Client | Responsibilities |
| --- | --- |
| Web | TanStack Start, browser folder access and local DuckDB-Wasm queries |
| Desktop | A Tauri window reusing React views, native RuneLite folder monitoring, optional background recording and local native DuckDB queries |
| Mobile | Expo views of synced characters, offline access to cached data and cloud analytics |

Keep GPUI for desktop and NitroUI for mobile in isolated experimental repositories. Neither experiment is a dependency of the character refactor. Compare GPUI with Tauri on the same representative workload, including idle memory and CPU while RuneLite runs, startup time and responsiveness with a large history.

### Monorepo and shared logic

Introduce npm workspaces incrementally as consumers move. The target application locations are `apps/web`, `apps/desktop`, `apps/mobile`, `apps/api` and `apps/mcp`. Create packages when they have working consumers.

- [Shared TypeScript core](adr/0009-shared-typescript-core.md) in `packages/core` owns identity, profiles, seasons, validation schemas, reconciliation and pure storage, loot, history and planner calculations. Keep file access, storage and networking in platform adapters.
- `packages/game-data` exposes independently importable datasets maintained by the existing generators. `packages/ui` shares React views between web and desktop. Expo owns its native UI.
- `apps/api` hosts the [independently deployed GraphQL Worker](adr/0010-independent-graphql-api.md). Keep the schema and typed client operations in `packages/api`. Use one evolving schema without a parallel OpenAPI specification. Prefer additive changes and deprecate fields before removing them. Check existing client operations when changing the schema.
- Migrate shared account functionality incrementally. Keep SSR and web-only server functions in the web app. Enforce ownership on the server for every transport. Preserve existing HTTP consumers such as Dink webhooks and the read-only MCP planner endpoint. Defer a public developer API.
- Give each web, desktop and mobile session its own revocation control. Show the device and last activity. Manage MCP tokens separately.
- Preserve MCP’s read-only access and explicit character selection. Given equivalent inputs, test that it produces the same per-location storage and planner results as the web app.

### Desktop boundaries

Use one desktop application for the full window and the optional tray companion. Launch at login only with explicit opt-in. Restrict native file reads to authorized sources under the folder disclosure below. Closing the window with background recording enabled keeps the reader running. Quitting the app stops it. A background reader must be able to record observations without a mounted React view.

Apply the same identity, reconciliation, sync consent and history rules across clients. When a browser and desktop app observe the same file, retries and duplicate submissions must not double-count activity. Use the same history queries and fixtures for desktop DuckDB, browser DuckDB-Wasm and cloud DuckDB. Desktop execution belongs to local history mode. It does not introduce a third mode.

### Mobile boundaries

Prioritize account sync for the first Expo release. Support public lookups and locally available features without sign-in. Use cloud analytics and cached results initially. Defer file and backup imports and embedded mobile DuckDB. Reuse shared parsers when imports arrive.

## Agreed character model

Use the [glossary](../GLOSSARY.md) for the distinction between a character and a profile. [Character identity](adr/0001-character-identity-and-progression.md) survives renames. Each profile keeps its own progression, including history, across changes of account type.

Looking up a name is temporary. Choosing **Add character** or importing identifiable personal data adds a persistent character. A player can add a name before connecting any sources. [Private character records](adr/0002-private-local-characters.md) support local use on the web without signing in. Neither adding a character nor using local features requires linking a Jagex account.

## Selection and navigation

Default to a single character and profile. Keep one selector in the app header across features, even with one character. With none, show **Add character**. Group profiles under their character, skipping the extra level for a lone main-game profile. Remember the last profile used for each character on this device.

- Each browser tab keeps its own selection while sharing underlying data updates. A new tab without an explicit target can start with the most recently used individual profile. Clearly mark temporary lookups and leave the active selection intact.
- When switching profiles, keep the page, search and applicable filters. Reset only incompatible choices. If the profile lacks data, explain how to obtain it and keep the profile selected. Never silently substitute another character.
- Offer **All characters** as a secondary view that players explicitly open. Carry it across features that can aggregate or compare profiles. Ask for one profile where required, such as in Planner. Custom groups are out of scope, including any preparatory work.
- Use one **Add character** flow. Lead with RuneLite folder discovery on desktop and sign-in on mobile. Offer name entry and supported file imports. Add future integrations only when available.
- Put profiles, renames, source associations, conflicts, sync slots, ignored and archived characters, and account storage usage in **Manage characters**. Keep switching lightweight and surface issues elsewhere when they need attention.

## Discovery and matching

On desktop, make choosing the RuneLite folder once the default way to discover characters across features. Look only for supported files and extract only the relevant fields. Support third-party plugins independently of the OSRSKit plugin or its availability on Plugin Hub. Keep discovery local unless the player explicitly enables syncing.

Follow [reversible character matching](adr/0003-reversible-character-matching.md) for both local and account records.

- Add the RuneLite account hash to future private OSRSKit exports. Accept older exports without it. Exclude the hash from public shares and telemetry. It helps match records and never authorizes access.
- Automatically associate a fresh observation with an unambiguous current name and compatible profile when no stronger evidence conflicts. Check dates and name history for older imports. Ask before assigning records with conflicting identifiers, several candidates or evidence of name reuse.
- When newer, reliable evidence identifies the same character under a new name, update the name, retain dated previous names and preserve all progress. Offer a quiet way to review the rename. An older import cannot roll it back.
- Give unidentified imports separate unnamed entries usable immediately. Allow naming, reassignment, manual merges and splits. Retain enough information to undo those decisions.
- Give each independent progression reset its own profile. Keep uncertain seasons separate until resolved. Retain archived seasons for analytics and hide them from the default selector.

## RuneLite folder access

Before reading the folder, show an explicit list of every location the importer will inspect, the plugins and data involved, what is retained and what could leave the device. Distinguish listing files, reading names and opening contents. For example, explain that reading a shared RuneLite settings file exposes unrelated settings to the parser even though OSRSKit extracts only supported fields. The list must cover automatic refreshes too.

The planned desktop import includes these sources where present. Keep the disclosure in step with the actual readers as support expands.

| Location under `.runelite` | Use |
| --- | --- |
| `profiles2/$rsprofile--1.properties` | RuneLite names, account hashes and modes, Loot Tracker totals and Dude, Where’s My Stuff? saved storage, account type and deathpile timers |
| `loots/` | Loot Logger character folders, dated kills and drops |
| `screenshots/` | Character folders, screenshot names and event dates for Screenshots and Timeline, with image contents loaded for viewing as needed |
| `plugin-data/dude-wheres-my-stuff/` | Character folders and exported storage CSVs |
| `plugin-data/osrskit/` | Current and legacy storage JSON exports |

Prefer automatically saved plugin data. Keep manual exports, individual files and backups available. Where supported, remember folder access and follow changes while the site is active. Discover new characters and sources, process changed files incrementally and avoid repeatedly scanning entire screenshot collections. Provide one global refresh action and support reselecting the folder when needed.

## Combining observations

Follow [feature-specific reconciliation](adr/0004-reconcile-observations-by-feature.md). A new provider of existing information should only need discovery, reading, validation and mapping into the observations its features already understand.

- For each independent storage location, use the freshest reliable observation. Distinguish known contents, confirmed empty, unknown and unsupported. Only the first two can replace known contents. Preserve observation times so a move between locations observed at different times can be identified as a possible overlap.
- Reconcile overlapping loot counts, deduplicate screenshots and events, use fresh reliable skill observations, respect quest coverage and preserve explicit planner answers.
- Retain the source and relevant inputs for corrections within defined limits. Keep unrelated RuneLite settings out of storage. Default to automatic selection, with advanced controls to disable a source or prefer one for a category.
- If access expires or a service fails, show the last permitted observation with its age and status. Keep temporary failure distinct from disconnection, deletion, confirmed empty and logout. Honor account privacy on logout.

## History and analytics

The target design [retains meaningful observations](adr/0005-preserve-history-observations.md) throughout the day. Keep the existing daily view and derive it from those observations. Keep daily resolution for imported daily records without inferring intraday changes. A difference between two observations cannot establish everything that happened between them.

### Recording and retention

- Record meaningful changes without duplicating identical reads. Preserve source, observation time, character and profile associations, quantities, recorded prices and missing values. Keep enough input to recompute results after a correction.
- Keep meaningful local history indefinitely by default, subject to available space. Compress and deduplicate before considering lower resolution. Set cloud quotas after measuring representative workloads. Never silently discard records.
- Record events received from explicitly enabled cloud sources in cloud history even when no client is open. Local folder recording requires an active reader.
- Start with storage. Extend the same history capability to loot, skills, quests, collection progress, combat achievements, boss counts, deaths, screenshot events and trading as sources permit. Each dataset defines meaningful changes. Full-resolution images stay separate.

### Analysis and portability

- Keep character selection and current inventory views usable without loading DuckDB. Use DuckDB for analytical workloads, including intraday comparisons and cross-character reporting. Default combined wealth and progression to main-game profiles. Allow explicit comparisons across seasons and archives.
- Separate the value of quantity changes from price movement. Preserve recorded valuations when offering a current-price comparison. Flag missing prices, incomplete coverage, stale locations and possible double counting. Show an incomplete estimate when useful and an unknown total when the evidence is insufficient. Newly observed locations alone imply no profit.
- Prioritize a lossless, portable backup. Later support Parquet and CSV exports for independent analysis.

### Local and cloud execution

[History mode](https://github.com/dojr/osrskit/issues/84) determines where the app records and queries history. A character can draw on several sources while all historical views use one active store. The choice applies across characters, starting with storage history. Saving the latest export, uploading screenshots and signing in leave local history private.

- [Browser local history](https://github.com/dojr/osrskit/issues/86) stays in IndexedDB. Load DuckDB-Wasm on demand in a Web Worker and support offline queries after setup.
- [Cloud history](https://github.com/dojr/osrskit/issues/87) requires opt-in. D1 tracks ownership and metadata, private R2 objects hold records, and native DuckDB runs behind authenticated HTTP endpoints. All clients request bounded results. The hosting choice for native DuckDB still needs measurements.
- [Switching stores](https://github.com/dojr/osrskit/issues/85) uses a portable, versioned whole-history backup. Preview and verify the transfer before switching. Require explicit consent to replace existing history. Keep the original recoverable and inactive after a successful switch.

Share query inputs, results and fixtures for wealth over time, day comparisons and last known item locations. Check both engines against the existing rules for daily updates, missing prices, newly recorded locations and moved items. Keep engine dependencies outside the shared domain logic.

Scope results to the active store, account when applicable, selected character and progression being viewed. Discard late results when that context changes. A cloud outage must leave cloud writes visibly pending or failed. Never redirect them to local history or combine results across stores.

## Accounts and synchronization

Signing in makes account data available. Uploading local data requires explicit opt-in for each selected character. Newly discovered characters always start locally, even with unused slots.

### Sync slots and resource limits

- Start with three active characters per OSRSKit account, enforced by a configurable server limit. All profiles of one character share a slot. Local characters are uncapped. Apply the same limit to existing accounts without grandfathering.
- Allow rotation without a cooldown. Archiving frees the slot and makes cloud records read-only. Retained data still counts toward storage quotas. Stopping sync preserves local data.
- Limit history storage, screenshot storage, upload rates and volume, and expensive queries independently. Measure usage before setting the remaining thresholds.

### Screenshots and Timeline

- Allow 100 manually chosen cloud gallery images per OSRSKit account across all characters. Local images and automatic Timeline highlights consume no gallery slots.
- Automatically select up to two highlights per character across profiles for each calendar month, going back as far as available screenshots reach. Each month stands alone. Players cannot pick, pin or replace Timeline pictures. Cloud uploads still require explicit consent.
- [Keep Timeline events independently of pictures](adr/0007-timeline-events-and-pictures.md). Sync all authorized progression metadata for mobile and web even when no picture is retained. Use optimized Timeline images and reuse a higher-quality private gallery image when available.
- Removing a gallery image preserves its automatic Timeline highlight. Offer **Delete everywhere** to remove all OSRSKit copies of that picture. Preserve the progression event unless separately deleted.
- Treat Dink as an event source. Eligible pictures compete automatically for Timeline highlights. Retire its separate permanent 300-image allowance. A temporary inbox for saving pictures to the manual gallery remains optional.

### Live updates and recovery

Use [GraphQL subscriptions and targeted refetches](adr/0011-subscriptions-and-refetch.md) between OSRSKit clients and the API. RuneLite plugins need no connection to OSRSKit for this to work.

- After a successful write, notify authorized subscribers of the affected scope and data categories. Use TanStack Query to mark matching queries stale and refresh active views. Include dependent summaries and the character list when membership changes.
- Load current data on startup. Refresh active views on foregrounding and after establishing or restoring a subscription so a change during connection setup cannot be missed. Invalidate inactive cached results for their next use. Retain manual refresh when live updates are unavailable.
- Paginate large collections and refetch only requested analytics results. Defer a dedicated incremental sync protocol. Keep offline write retries and conflict checks independent of notification delivery.
- Close subscriptions on logout, revocation or account change. Ignore late notifications and query responses from the old session.

### Device behavior

- Offer identity, current storage, planner answers and durable preferences such as favourites and custom labels as the recommended sync settings. Allow category choices. Screenshots and cloud history require separate opt-ins. Loot records follow history mode with their own opt-in.
- Sync confirmed source associations, dated renames, profile assignments and manual corrections for synced characters. Keep paths, file handles, permissions, active selection, tabs and filters on the device.
- Let multiple devices contribute without a primary device. [Reconcile observations independently](adr/0006-sync-independent-observations.md) with sufficient source and device provenance to recognize duplicates. Combine unrelated planner edits and ask about concurrent changes to the same answer. Low-impact preferences can use the latest write.
- Keep a durable account-scoped queue for authorized offline changes. Show pending uploads, retry automatically and deduplicate retries. Pending cloud writes stay outside local history. Mobile can cache permitted current data and requested analytics with freshness indicators and queue supported edits offline.
- On deliberate logout with pending changes, offer to sync first, discard pending account changes, or cancel. If a session expires, isolate pending changes until the same account signs in again. On logout or account change, clear account-derived data and access, including cached answers and remote-only characters. Preserve independent local records and prevent late responses or pending uploads from crossing accounts.

## Removing and archiving

Ignoring a character excludes it from automatic discovery until explicitly reversed. Disconnecting a source stops collection. Removing data from a device affects that device. Stopping sync ends future transfers. Archiving hides a character from ordinary selection. None of these actions implicitly deletes history. Keep history-only characters and archived profiles available in History and comparisons while records remain.

When stopping sync with pending writes, offer to finish syncing, discard pending uploads while preserving independent local data, or cancel. Disable background retries when sync stops.

Character deletion removes only the explicitly selected scope. Account deletion removes all account-owned data. Explain which records, devices and stores are affected and offer a backup before confirmation. Once confirmed, deletion is permanent with no recovery period.

## Privacy, backups and recovery

- Keep sharing independent of sync. Support temporary snapshots without sign-in where practical. Require explicit publication and appropriate ownership verification for persistent public pages.
- Integrate privacy controls into account and character management. Show RuneLite access, local and cloud data, usage, sessions, pending uploads, active shares the user can manage, backups and deletion controls.
- Offer a versioned, portable backup of characters, profiles, source associations, name history, storage observations, historical datasets, loot, planner answers, preferences, favourites and Timeline events. Let the user include screenshots. Exclude credentials, authentication tokens, webhook secrets and filesystem permissions.
- Support ordinary backups and later optional password encryption. Explain that lost passwords cannot be recovered. Desktop scheduled local backups require explicit opt-in, with a chosen destination and retention schedule.
- Preview matching and new characters, conflicts and date ranges before restoring. Apply the same identity rules across devices. Preserve unresolved records separately. Merge and deduplicate compatible ordinary imports. Switching history stores still requires a verified whole-history transfer with explicit approval before replacing destination history.
- Track the history configuration revision for synced accounts. When a device discovers its choice is stale, pause affected writes, isolate pending observations and explain recovery options. Never silently merge stores, redirect pending saves or upload local history.

## Delivery and cutover

Start with npm workspaces and extract shared logic through working consumers before building the registry. The [glossary](../GLOSSARY.md) defines the terms used across clients. The first end-to-end milestone is local. Choose one RuneLite folder, discover multiple characters from third-party plugins, associate sources, switch profiles across pages and reload with the selection and data intact. Prove that flow without login, network sync or the OSRSKit plugin.

Use a clean pre-launch cutover for the local stores and account schema. No backfill of current browser data or D1 accounts, dual writes or grandfathering is required. Reimport from original files. Explain the loss of app-only records before cutover. Use a clean database baseline for the new API, preserve the existing migration files and test on disposable local bindings. Retiring deployed storage is a separate operation. This one-time reset does not weaken backup, recovery or privacy guarantees for the new model.

### Roadmap

Each stream has a parent issue. Sequence by dependencies. Desktop and mobile can scaffold in parallel once workspaces exist. Neither blocks the first local milestone.

| Stream | First outcome | Depends on |
| --- | --- | --- |
| Foundations | Working npm workspaces, shared core and game data | Documentation |
| Identity | Persistent characters and separate profiles | Foundations |
| Discovery | One folder supplies storage, loot and screenshot events | Identity |
| Navigation | One selector across features with contextual empty states | Identity and discovery |
| Analytics | Local observation history and equivalent DuckDB results | Identity and discovery, API for cloud |
| GraphQL | Independent Worker with account-scoped queries and sessions | Local milestone |
| Sync | Authorized writes, subscriptions and recovery | GraphQL |
| Media | Timeline events and separate gallery and highlight quotas | Discovery and sync |
| Privacy | Portable backups, deletion and recovery controls | Local model, sync for account operations |
| Desktop | Tauri shell, then authorized background recording | Foundations, discovery for recording |
| Mobile | Expo shell, then synced views and offline access | Foundations, sync for account views |

Build consent, isolation and deletion checks into each affected feature from the start. Keep each implementation issue independently mergeable with a concrete outcome, dependencies, exclusions and failure tests. Expand later issues as earlier ones land. Use temporary switches only for a specific comparison or safety need. Leave a general flag system and experimental UI work outside this roadmap.
