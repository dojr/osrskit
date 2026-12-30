# Loot

[Loot](http://localhost:5174/loot) shows what every boss, monster, clue and chest gave you. Drop your RuneLite loot anywhere on the site, or pick it with **Loot files**, which can also copy the path to each. It takes any of these, together or one at a time. It opens the character that is picked on the other pages, if it has loot under that name, and picking one here changes it there too.

- `~/.runelite/loots` from the [Loot Logger](https://runelite.net/plugin-hub/show/loot-logger) plugin has every kill with its date and drops.
- `~/.runelite/profiles2/$rsprofile--1.properties` has the totals of RuneLite's own Loot Tracker, and your character names. It also has other plugins' data. The page only keeps the loot and names.
- `~/.runelite` has both. The page only looks in those two folders.

Files are read in the browser and the loot is kept there, in IndexedDB. Nothing is sent to the server, which only provides public price and item name lists. The page does not follow these files as it does the export. Drop newer files to update it, or folders from other computers to add them. Loot Logger does not sync between computers. Kills that are already saved are not counted again, so the same files can be dropped any number of times.

Loot Logger records what Loot Tracker sends it, so the two are never added together. Each source shows the higher count, and the higher quantity of each item. Kills that only Loot Tracker counted have no dates and are left out of the chart and **Latest loot**. Values use current prices, not the price on the day.

Loot Tracker starts again from zero when it is reset, or for a source without loot for a year. The page keeps the highest total for each time it started, and adds up those that followed each other. Totals that overlap, such as from two computers, may have counted the same loot, so the page takes the most it can add up without any overlap.

**Download backup** in **Loot files** saves all loot in the browser as one JSON file, for every character. **Add backup** adds one to what is already there, as does dropping it anywhere on the site. Use it to move to another browser, or to keep loot that RuneLite no longer has. The file has every kill and each Loot Tracker total rather than the combined numbers, so backups and RuneLite's files can be added in any order, any number of times. It also has character names and account hashes, and the login name if Loot Logger used one for its folder, as old versions did.

`src/shared/file-drop.tsx` tells dropped loot from an export. `src/features/loot/loot-data.ts` reads and combines the files, `src/features/loot/loot-backup.ts` writes and reads backups, `src/features/loot/loot-store.ts` saves them, `src/features/loot/loot-state.ts` holds what the page shows and `src/features/loot/loot-sources.ts` sorts sources into tabs. New bosses need adding to the list there, or they are listed under **Monsters**. Run `npm test` to test how files are read and combined.
