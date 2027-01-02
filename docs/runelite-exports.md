# RuneLite exports

Storage Log and Ships show the file the plugin saves. Pick the plugin on either page to choose its folder and get the path to copy, or drop the folder or a file from it anywhere on the site. Browsers ask before a page can read a chosen folder, and some call that uploading. They do not ask for a dropped one.

```text
~/.runelite/plugin-data/osrskit/<character>/storage.json
```

Enable OSRSKit in RuneLite, log in and open the storage locations you want to record. Then press **Export now** in the plugin's sidebar panel, or turn on **Export automatically** in its settings to export at most once an hour. Closing RuneLite leaves the last export in place.

The browser reads the file itself. The site's server only receives it when it is [shared](sharing.md) or [saved to an account](accounts.md), and otherwise only provides public price lists. Item icons load from RuneLite's site by item ID. The site never writes to the export.

- **Chrome, Edge and other Chromium browsers on a computer** follow the file. The page checks it every two seconds while it is visible, so it updates soon after the plugin saves. After reloading or reopening the site, the browser may ask before the files can be read again. Press **Refresh**, then choose **Allow on every visit** to skip that. The page remembers the chosen folder, so **Refresh** also finds new characters and CSVs in it.
- **Firefox on a computer** follows the file too, but only until the site is closed. Choose the folder again to resume. Firefox forgets chosen files on every reload, so a service worker, `apps/web/public/keep-files.js`, holds on to them meanwhile. It stops about 30 seconds after the last page is closed, is not there in private windows and does not touch any requests. `apps/web/src/features/storage/kept-files.ts` talks to it. This relies on Firefox reading the current contents of a file that was chosen earlier, which other browsers refuse and a later version might too.
- **Safari and phones** cannot follow files. Choose the folder again to see changes, or on phones, which do not have it, the file. The same goes for browsers built into other apps that refuse file links. The page only finds out after the first pick, so it then asks once more with the ordinary picker.

The browser keeps a copy of the last export in IndexedDB, so it is still there after a reload. **Clear folder**, in **Storage folder**, deletes it, but keeps the [history](history.md). The footer shows whether the page is live and how old the export is. `apps/web/src/features/storage/linked-file.ts` and the `linked-file-*.ts` files beside it do all of this.

## Several characters

Once several exports are open, the list in the top right swaps between their characters. In **Storage folder** beside it, **Choose folder** opens every character in a plugin's folder, and so does dropping it. Characters exported for the first time after that need **Refresh**, or in browsers other than Chromium ones, the folder chosen again. The browser keeps one export for each character, and opening another replaces it. **Clear folder** closes everyone. `apps/web/src/features/storage/export-folder.ts` finds the exports, no deeper than a folder for each character.

**All characters**, at the top of that list, opens a page that shows them together: what each one has and their share of the total, and one search for who has an item, how many and where. Select a place to open it in that character's Storage Log. Characters in special worlds are listed apart and do not count toward the total. The search and whether values are by high alch are kept in the address. Only this page reads everyone's export, so the others stay as quick with several open. `apps/web/src/features/storage/everyone.ts` adds them up.

The plugin saves each character's `storage.json` in a folder with their name. Leagues, Deadman and other special worlds have their own, such as `Iron Al (Deadman)`. Their export says which one it is in `mode`, so the page lists them as another character with that name. The page follows everyone's file, not only the one shown, so the list says how old each export is. Earlier versions of the plugin saved every character to the same `osrskit/storage.json`, which the page can still follow. When such a file moves on to another character, the page keeps the last export of the one before. Someone new is shown straight away, while someone already in the list is only updated there. Files that do not say whose they are, such as a dropped CSV, are added as **Unnamed** and the page asks once there are several. `apps/web/src/features/storage/players.ts` decides whose a file is, and `npm test` tests it.

## Dude, Where's My Stuff?

The items CSV from [Dude, Where's My Stuff?](https://github.com/Thource/dude-wheres-my-stuff) opens the same way as `storage.json`. Right-click the character's name at the top of its sidebar panel and press **Export items to CSV**. It saves a new file each time, so the page never follows one. Choosing the `dude-wheres-my-stuff` folder opens the newest of each character, and names them after the folder it is in.

```text
~/.runelite/plugin-data/dude-wheres-my-stuff/<character>/<date>.csv
```

`apps/web/src/features/storage/dwms.ts` rewrites the CSV as a `storage.json` when it is opened, so the rest of the site, including sharing, only knows one format. It renames locations to match, leaves out the coins the CSV lists twice and turns minigame points back into counters, as the CSV gives them the ID of a real item. `apps/web/src/features/storage/dwms-stashes.json` maps its STASH unit names to object IDs. Eight names stand for several units, which are told apart by their items.

The CSV itself has no ships, character name, bank tabs, update times or empty locations. Exports made with **Combine items in Export** turned on have no locations at all, so the page asks for another one. Run `npm test` to test the conversion.

It also reads a `dwms-items.csv` synced from the plugin's saved data by a script, with the columns `category,storage,item_id,item_name,noted,quantity,updated`. That one has update times, and the script overwrites the same file, so the page follows it like `storage.json`.
