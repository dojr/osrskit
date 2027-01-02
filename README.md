# OSRSKit

A companion site for Old School RuneScape players who use RuneLite. Search everything your character has stored, check your boats, add up your loot, follow your wealth and look back at your progress.

**[Open OSRSKit](https://osrskit.diarrhea.dev)** or read the [FAQ](https://osrskit.diarrhea.dev/faq).

## Features

- **Storage Log** - search your bank, house, boats, STASH units and other storage in one place, with values, or across all your characters. See what you can fill or complete with items kept elsewhere.
- **Ships** - see each boat's port, hitpoints, facilities, parts and cargo.
- **Tidy Up** - find split up stacks, items better alched, storages not seen yet and how long supplies last.
- **History** - your wealth over time, what changed between two days and when you last had an item.
- **Loot** - see what every boss, monster, clue and chest gave you.
- **Timeline** - follow your progress month by month on a map made from your screenshots.
- **Screenshots** - browse RuneLite's screenshots by month and by what they were taken for.
- **Character** - view skills, quests, diaries and combat achievements from [RuneProfile](https://runeprofile.com).
- **Collection Log** - browse and search what you have and what is missing, and where you keep it.

You can share your storage or timeline with a link. Logging in with Discord is optional, and lets you save characters and screenshots to use on other devices.

## Use it

1. Turn on the OSRSKit plugin in RuneLite and log in to your character.
2. Open your bank and any other storage you want to see.
3. Press **Export now** in the plugin's sidebar panel, then **Open export folder**.
4. Drag `storage.json` from that folder onto [the site](https://osrskit.diarrhea.dev).

CSV exports from [Dude, Where's My Stuff?](https://github.com/Thource/dude-wheres-my-stuff) work too. In Chrome, Edge and Firefox on a computer, the page updates by itself after each plugin export.

## Privacy

Your browser reads your exports, loot and screenshots itself. They stay on your computer unless you share them, save them to an account or upload them. If you set up the Dink plugin, it also sends new screenshots to your account. The Character and Collection Log pages look your character's name up on RuneProfile.

## Run locally

You need Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Then open [localhost:5174](http://localhost:5174). Logging in locally needs [some setup](docs/accounts.md#setup). Run `npm run check` before opening a pull request.

The site is built with React, TanStack Start and TypeScript, and runs on Cloudflare Workers.

## Documentation

**Features**

- [RuneLite exports](docs/runelite-exports.md) - how files are read and followed, several characters, and CSVs
- [Storage Log and Ships](docs/storage-log.md) - sorting, values, sets, STASH units and GearScape
- [Tidy Up](docs/tidy-up.md) - split up stacks, alching, unseen storages and supplies
- [History](docs/history.md) - daily snapshots, comparing days, and backups
- [Loot](docs/loot.md) - sources, how counts are combined, stats, and backups
- [Timeline](docs/timeline.md) - how it is worked out, sharing, and proving a character is yours
- [Screenshots](docs/screenshots.md) - storage, uploads and automatic checks
- [Dink](docs/dink.md) - receiving screenshots from the game
- [Character and Collection Log](docs/character.md) - RuneProfile lookups
- [Planner](docs/planner.md) - what an Ultimate Ironman can carry, and what they want to do with it
- [MCP server](docs/mcp.md) - local read-only stdio MCP server for RuneLite storage and planning
- [Sharing](docs/sharing.md) - links to an export and their previews
- [Accounts](docs/accounts.md) - Discord login, syncing and setup

**Development and hosting**

- [Development](docs/development.md) - checks, the plugin, design and credits
- [Deployment](docs/deployment.md) - releasing and going back to an earlier version
- [Error reports](docs/error-reports.md) - what is sent to Sentry and how to turn it off
- [Screenshot converters](docs/converters.md) - running one and testing the queue

## Credits

The interface uses [OSRS UI](https://osrsui.com) by [Austin Robinson](https://github.com/austinmrobinson). The [Credits page](https://osrskit.diarrhea.dev/credits) names everyone else whose work the site uses.

Created using intellectual property belonging to Jagex Limited under the terms of [Jagex's Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy). This content is not endorsed by or affiliated with Jagex.

## License

The code is under the [GNU General Public License, version 3](LICENSE) or later. That does not cover the game's artwork and names, which belong to Jagex, or what [`apps/web/public/licenses.txt`](apps/web/public/licenses.txt) lists under other licenses, such as the lists adapted from the OSRS Wiki.
