# OSRSKit

A local RuneLite companion with a Storage Log and a searchable plugin list.

## Run locally

Use Node.js 24 and npm. Place a temporary DWMS snapshot at `data/dwms-items.csv` as described below. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5174). Keep the server local because anyone with access can see the account inventory. Run `npm run build` for the production build and TypeScript check, then `npm run preview` to preview it.

## RuneLite companion

Open [Plugins](http://localhost:5174/plugins) to search the active RuneLite profile's last exported list and filter by enabled or disabled. The plugin dashboard works without a DWMS snapshot.

The RuneLite companion lives in a separate project called `osrskit-plugin`. Use JDK 17 with `JAVA_HOME` set to your JDK directory. With the two projects in sibling folders, run these commands from the website root in a separate terminal while Vite is running.

```sh
cd ../osrskit-plugin
./gradlew build
./gradlew run
```

This launches a separate RuneLite development client with OSRSKit loaded. It does not install a plugin into your normal client. The launcher uses the regular RuneLite data directory by default. Enable OSRSKit in that client if needed. No game login is necessary for the plugin list.

Every five seconds the companion checks visible, non-developer plugins using RuneLite's enabled setting. It saves only names and on/off states to `~/.runelite/plugin-data/osrskit/plugins.json` when the list changes. The dashboard polls every five seconds. Last export means the last file update, not an online indicator. Closing RuneLite or disabling OSRSKit leaves the last export in place.

The export is local and read-only from the dashboard. No credentials or plugin setting values are exported. Anyone who can reach this local web server can read the plugin list and inventory. The companion does not sync DWMS or publish data.

## Temporary test data

The server reads `data/dwms-items.csv` on each page load. Create the `data` directory if needed and copy in a DWMS snapshot with this header.

```csv
category,storage,item_id,item_name,noted,quantity,updated
```

The local test copy is independent of the source account. To refresh it during testing, replace the file and reload the site. Delete the copy when the replacement data source is ready. The optional RuneLite item name cache goes at `.cache/runelite-items.json`. Both directories are ignored by Git. Keep these files out of public assets and commits.

The displayed timestamp is the CSV modification time. Death storage reflects the snapshot and cannot confirm current in-game safety. The GP total counts the DWMS coins tab plus coins in active death storage and coins in the bank. Bank coins are also listed as **Bank Coins** under Coins & coffers, but only once in **All locations**. Accounts without a bank, such as Ultimate Ironmen, have no such entry. Carryable copies of coin stacks are excluded to avoid duplication.

### OSRSKit export

As a test, the Storage Log can also read the companion plugin's own `storage.json`. Copy or symlink it to `data/storage.json`, then use the DWMS / Plugin button in the top bar or add `?source=osrskit` to the URL. A symlink to the plugin's file shows its latest export on each reload.

```sh
ln -s ~/.runelite/plugin-data/osrskit/storage.json data/storage.json
```

Only containers in the export are listed, plus every STASH unit. **Empty** means the plugin looked inside and found nothing, and **Nothing recorded** means it has not seen inside yet. STASH units work as they do for DWMS.

## Ships

[Ships](http://localhost:5174/ships) shows each boat's port, hitpoints, facilities, parts and cargo hold. It always reads `data/storage.json`, as DWMS does not record fittings. The cargo hold heading opens that boat in the Storage Log. Icons come from the game's own part and facility icon items, listed in `src/ship-icons.ts`.

## Design

The interface is built with [OSRS UI](https://osrsui.com) and follows its [Collection Log recipe](https://osrsui.com/recipes/collection-log). `src/components/ui`, `src/lib` and `src/styles/osrs.css` come from its shadcn registry. Add a component with `npx shadcn@latest add https://osrsui.com/r/<name>.json`. Keep local changes in `src/style.css` so components can be reinstalled.

`--osrs-px` in `src/style.css` is the size of one game pixel. Sizes are multiples of it, and it must land on whole device pixels to keep sprites and text crisp.

## Storage Log

The site opens on the [Storage Log](http://localhost:5174/storage-log). On **All**, choose **All locations** for the full log or select a category in the sidebar to see its items across every location. Locations are alphabetical, grouped by clue difficulty for STASH units. Each category tab opens its first location with something in it. Choose another location from the sidebar or mobile menu. Press `/` to search by name, ID or location within the current view. To search everything, start from **All locations** on the **All** tab. The grid shortens large stacks to K and M like the game does. Hover, focus or tap an icon for the exact quantity and storage location. You can bookmark the selected tab, location and sort.

**Sort** reorders the current view and stays selected while you browse. **Name** is the default. **Stored order** follows the CSV, which lists items as DWMS recorded them. Both work everywhere, as does **Value**. The Bank tab starts in **Bank order** instead, which is the in-game order. The plugin export also splits the bank into its tabs, main tab first, and shows Potion Storage as the game does: favourites, potions, then unfinished potions, each as its fullest dose. It adds how many full potions the doses make. Value is the whole stack, with unpriced items last. **Quantity** is available outside the House tab, and **Recently updated** on **All**. Quantity, Value and Recently updated rank everything in one list on **All locations** instead of grouping by category. On the House tab, sorting moves whole sets, **Most complete** puts sets with the fewest gaps first, and stored order follows each set's first stored piece.

Each view shows the total value of its items. For a whole category, select it on the **All** tab. Click it to switch between Grand Exchange and high alch values. The choice also applies to the Value sort and the selected item, and stays in the URL. High alch values come from the [OSRS Wiki item list](https://prices.runescape.wiki/api/v1/osrs/mapping), which covers tradeable items. Untradeable items count as nothing in both totals.

Right-click an item, or press and hold on a touch screen, to add it to **Favourites**. That tab lists each favourite wherever it is stored, with a location filter in the sidebar. Favourites that are not in the snapshot are listed as **Not stored**. They are kept per character in this browser's local storage, and `src/favourites.tsx` is the only file that knows that.

The GP total in the top right opens a list of balances. Select one to open its location.

Each active death storage location has a separate warning. A + after the amount means some items had no price. It sits beside the GP total. Hover over a warning for the risk, its full GP estimate and excluded items. Estimates use coins at face value and RuneLite guide prices by item ID or unique matching name, including noted items. The server fetches the public price lists without sending account data and caches them for an hour. If prices are unavailable, only coins can be valued.

Each location shows when DWMS last updated it, or **Not recorded** when the CSV has no time for it. On **All**, the age appears with the item you select. The footer shows when the snapshot file itself last changed.

Counts represent CSV entries, including separate stacks and currencies. STASH units are labelled by clue tier and location using [RuneLite object IDs](https://github.com/runelite/runelite/blob/master/runelite-client/src/main/java/net/runelite/client/plugins/cluescrolls/clues/emote/STASHUnit.java). They are listed under clue tier headings. Units missing from that list keep their DWMS identifier under **Other**. The CSV does not preserve empty slots or their positions. Item icons load from static.runelite.net. For name-only entries the server uses the mappings in `src/dwms-icons.ts`, then checks the optional local RuneLite cache for an unambiguous match. Minigame counters use representative sprites from DWMS. This does not change item IDs or search results.

Every storage DWMS tracks is listed, from `src/dwms-storages.ts`. Ones with nothing in the snapshot are greyed out and marked **Nothing recorded**, which can mean empty or never opened. Storages an Ultimate Ironman cannot use are left out: the bank, seed vault, potion storage, group storage and Grand Exchange. Death storage appears only while it holds something.

Boats show their name after their number. This needs `data/dwms-boats.csv`, which the snapshot script writes next to `dwms-items.csv` with the header `storage,descriptor_id,noun_id`. Without it, boats show their number only. The IDs are positions in the game's boat name table, copied from the game cache into `src/boat-names.json`.

The STASH units tab includes units with no items recorded in the snapshot. Their names appear in grey and their required items are dimmed. Select an icon for the requirement. One sprite can represent several valid alternatives. Requirements are based on [DWMS](https://github.com/Thource/dude-wheres-my-stuff) and the [OSRS Wiki STASH table](https://oldschool.runescape.wiki/w/STASH). The snapshot cannot distinguish an unbuilt unit from an empty or unrecorded one.

The House tab shows full and partial sets first, followed by loose items and then empty sets for that furniture. Complete sets have green names. Dimmed icons mark missing pieces in set order. Empty sets count toward the set total. They do not count toward the entry total. Search by set name, stored item or missing piece. Shared pieces appear once, with the variant that has the most matching items. These groups describe the snapshot and do not establish whether a set can be withdrawn in game.

Set names and piece order in `src/costume-sets.json` are adapted from the [OSRS Wiki costume room](https://oldschool.runescape.wiki/w/Costume_room) furniture tables by OSRS Wiki contributors, under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). The adapted data uses RuneLite names and groups some variants together.

Entry counts describe current stacks and currencies. DWMS does not record lifetime collection unlocks.
