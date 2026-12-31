# Character

[Character](http://localhost:5174/character) shows a player's account type, skills, quests, achievement diaries and combat achievements from [RuneProfile](https://runeprofile.com). It opens the main-game character currently selected in Storage Log, or any character looked up by name (`?character=<name>`). `src/features/character/runeprofile.ts` fetches `/v1/accounts/<name>/full` in the browser with a short in-memory cache and a **Refresh** button; `src/features/character/character.ts` parses and summarizes the response.
