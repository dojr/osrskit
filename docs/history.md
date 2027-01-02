# History

[History](http://localhost:5174/history) shows a character's wealth over time, what they gained, lost and moved between two days, and when and where they last had an item. The site keeps one snapshot per character for each day, from the last export of that day. It records every open character, not only the one shown, whenever an export is opened, followed or reopened. Shared exports are never recorded, and unnamed ones only once they are named. Neither are characters that are only open from an [account](accounts.md), as logging out is meant to remove them from the browser.

- The day is the player's own, by the export's `updatedAt`, which is when the storage last changed. CSVs do not have it, so theirs is the date of the file.
- Totals use the prices of the day they were recorded, and each item keeps its price. Without prices there is no total. It is filled in once there are some, up to a week after the export is from. Otherwise the chart has a gap.
- A storage that only one of the two days has is listed on its own, not as gains or losses. That is the case when the bank is opened for the first time, and between exports of different plugins. Items that left one storage and turned up in another have moved, even if one of them is new.

Snapshots are in an IndexedDB database of their own, `osrskit-history`, as they cannot be made again. **Clear folder** leaves them alone. Only **Backup**, then **Delete history** on the page removes them, for one character at a time. Each day is complete by itself and takes about 15 KB compressed for a large account, so years of them fit. **Download backup** and **Add backup** work as they do for [loot](loot.md): a file has every character, can be dropped anywhere on the site, and can be added in any order, any number of times.

`apps/web/src/features/history/history.ts` sums up and compares days, `history-state.ts` records them, `history-store.ts` saves them and `history-backup.ts` compresses them, and writes and reads backups. `apps/web/src/features/storage/linked-file-store.ts` hands over what is read. Run `npm test` to test which export a day keeps, what counts as a change and how backups are merged.
