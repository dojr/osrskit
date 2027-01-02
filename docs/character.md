# Character

[Character](http://localhost:5174/character) shows a player's account type, skills, quests, achievement diaries and combat achievements from [RuneProfile](https://runeprofile.com). It opens the main-game character currently selected in Storage Log, or any character looked up by name (`?character=<name>`). `apps/web/src/features/character/runeprofile.ts` fetches `/v1/accounts/<name>/full` in the browser with a short in-memory cache and a **Refresh** button; `apps/web/src/features/character/character.ts` parses and summarizes the response.

The Collection Log tile on that page opens the Collection Log.

## Collection Log

[Collection Log](http://localhost:5174/collection-log) follows the one in game, using the same profile: the same tabs and pages, complete ones in green, kill counts, and missing items dimmed. The search covers every tab, and **Show** can leave out what was already obtained. The tab, page and filter are kept in the address. When the same character's storage export is open, selecting an item also says where it is stored now.

RuneProfile only knows the items after the Collection Log was opened in game with its plugin on. Until then pages say **Not synced yet** and their items are grey, as they may not be missing. The page is in `apps/web/src/features/character/collection-log-view.tsx`, and `character.ts` searches it.
