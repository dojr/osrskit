# OSRS Storage Log

A local TanStack Start app for browsing an Old School RuneScape storage snapshot in the Item Vault and Storage Log views.

## Run locally

Use Node.js 24 and npm. Place a temporary DWMS snapshot at `data/dwms-items.csv` as described below. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5174). Keep the server local because anyone with access can see the account inventory. Run `npm run build` for the production build and TypeScript check, then `npm run preview` to preview it.

## Temporary test data

The server reads `data/dwms-items.csv` on each page load. Create the `data` directory if needed and copy in a DWMS snapshot with this header.

```csv
category,storage,item_id,item_name,noted,quantity,updated
```

The local test copy is independent of the source account. To refresh it during testing, replace the file and reload the site. Delete the copy when the replacement data source is ready. The optional RuneLite item name cache goes at `.cache/runelite-items.json`. Both directories are ignored by Git. Keep these files out of public assets and commits.

The displayed timestamp is the CSV modification time. Death storage reflects the snapshot and cannot confirm current in-game safety. The GP total counts the DWMS coins tab plus coins in active death storage. Carryable copies of coin stacks are excluded to avoid duplication.

## Browse storage

Choose a category to see its contents grouped by location. Select a location in the sidebar (or the location menu on small screens) to focus on one container. Choose **All locations** to return. Choose **Death storage** to inspect deathbanks and deathpiles. Each balance under the GP total opens its corresponding location.

Each active death storage location has a separate warning. A + after the amount means some items had no price. Hover over a warning for its full GP estimate and excluded items. Estimates use coins at face value and RuneLite guide prices by item ID or unique matching name, including noted items. The server fetches the public price list without sending account data and caches it for an hour. If prices are unavailable, only coins can be valued.

Press `/` to search across all storages by item name, ID or location. Narrow results by category, location or note status. Click a result heading to see the entire container. Clearing the search returns to the previous browsing location. The grid and list show the same entries, with quantities per stack.

Counts represent CSV entries, including separate stacks and currencies. Only locations present in the file appear. STASH identifiers come directly from DWMS. The CSV does not preserve empty slots or their positions. Item icons load from static.runelite.net. Where DWMS records only a name, the server can use an unambiguous match in the optional local RuneLite cache for the icon. This does not change item IDs or search results.

## Storage Log

Open **Storage Log** from the vault or visit [the log](http://localhost:5174/storage-log). **All A-Z** lists every recorded location and item alphabetically. Choose a category and location to narrow the grid, then search within that selection by name, ID or location. Hover, focus or tap an icon for the exact quantity and storage location. You can bookmark the selected tab and location.

The log reflects the same DWMS snapshot as the vault. Entry counts describe current stacks and currencies. DWMS does not record lifetime collection unlocks.
