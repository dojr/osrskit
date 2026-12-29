# OSRSKit

A RuneLite companion for browsing your stored items, ships, loot and progress, at [osrskit.diarrhea.dev](https://osrskit.diarrhea.dev).

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open the [Storage Log](http://localhost:5174/storage-log) or use the address Vite prints. Run `npm run build` for the production build and TypeScript check, then `npm run preview` to preview it. The development server and the preview both use Cloudflare's Workers runtime, as the live site does. Logging in needs [some setup](#accounts) first.

## Deploy

The site is a Cloudflare Worker, set up in `cloudflare.config.ts`. Sign in once with `npx cf auth login` and `npx sentry@4.9.0 auth login`, commit your changes, then run

```sh
npm run deploy
```

This builds the site and replaces the live one straight away. Merging does not deploy. The domain's DNS record and certificate belong to the Worker, so they need no setup of their own. `public/_headers` lets browsers keep the built assets, whose names change with their contents.

### Error reports

The live site reports its errors to [Sentry](https://dj-shamblin.sentry.io), to `osrskit-web` from browsers and to `osrskit-api` from the Worker, which also renders the pages. Only errors are sent: no tracing, replays, logs or cookies. Local development and `npm run build` report nothing.

`npm run deploy` runs `scripts/build.mjs`, which names the release after the commit, uploads the source maps to Sentry and removes the browser's from what is published. It gets each project's client key (DSN) with your Sentry login, and keeps neither the login nor the keys in the repository.

- **Who reports.** Each error is reported once, by the first that catches it. In `src/start.ts` that is the server's requests and functions, in `src/server.ts` pages and the Worker, and in `src/monitoring/report.browser.ts` the browser. What fails on the server and again in the browser is the server's to report. An error that was dealt with is marked with `settle`, and an answer such as "Not logged in" is thrown with `refusal`, so neither is reported.
- **What is sent.** `src/monitoring/event.ts` makes a new event of the few things that are allowed: the error's type, where it was in the code, the release and the kind of page. Messages are only kept if they are on its list, and are "Message withheld" otherwise, as they can have names or files in them. Add a message there if it helps and never has anything of a visitor in it. The Worker's own logs on Cloudflare leave out the query strings of requests, and pages ask browsers not to send theirs in the `Referer` header. The logs do have the paths, such as those of shared timelines.
- **How often.** The same error is sent once an hour by each page or copy of the Worker. Reaching one of the database's daily limits is one report a day. Other things that keep failing, such as Discord or a price list, are one report until they were fine for an hour. Each of Cloudflare's data centers counts for itself. Other database errors are still reported meanwhile.

To try it, `npm run preview:sentry` serves a production build here that reports as `preview`, which sends no email. `npm run test:sentry` builds a copy of the site that is broken on purpose and checks what it would send, without sending it. It uses Firefox, which `npx playwright-core install firefox` installs, and also Chrome if there is one.

To turn reporting off, deploy with `SENTRY_ENABLED=false npm run deploy`. That needs no Sentry login, and leaves the SDK out of the browser's files. To stop it without a deploy, turn off the client keys in both projects' settings in Sentry. Setting `SENTRY_ENABLED` to `false` in the Worker's settings on Cloudflare only stops the Worker's reports, until the next deploy. The site works the same when Sentry cannot be reached.

To go back to an earlier version, use **Deployments** on the Worker's page in the Cloudflare dashboard, or these. Neither touches the database or the secrets.

```sh
npx cf workers versions list --worker osrskit
npx cf workers deployments create --worker osrskit --strategy percentage --versions '[{"version_id":"<id>","percentage":100}]'
```

## RuneLite companion

Storage Log and Ships show the file the plugin saves. Pick the plugin on either page to choose its folder and get the path to copy, or drop the folder or a file from it anywhere on the site. Browsers ask before a page can read a chosen folder, and some call that uploading. They do not ask for a dropped one.

```text
~/.runelite/plugin-data/osrskit/<character>/storage.json
```

Enable OSRSKit in RuneLite, log in and open the storage locations you want to record. Then press **Export now** in the plugin's sidebar panel, or turn on **Export automatically** in its settings to export at most once an hour. Closing RuneLite leaves the last export in place.

The browser reads the file itself. The site's server only receives it when it is [shared](#sharing) or [saved to an account](#accounts), and otherwise only provides public price lists. Item icons load from RuneLite's site by item ID. The site never writes to the export.

- **Chrome, Edge and other Chromium browsers on a computer** follow the file. The page checks it every two seconds while it is visible, so it updates soon after the plugin saves. After reloading or reopening the site, the browser may ask before the files can be read again. Press **Refresh**, then choose **Allow on every visit** to skip that. The page remembers the chosen folder, so **Refresh** also finds new characters and CSVs in it.
- **Firefox on a computer** follows the file too, but only until the site is closed. Choose the folder again to resume. Firefox forgets chosen files on every reload, so a service worker, `public/keep-files.js`, holds on to them meanwhile. It stops about 30 seconds after the last page is closed, is not there in private windows and does not touch any requests. `src/kept-files.ts` talks to it. This relies on Firefox reading the current contents of a file that was chosen earlier, which other browsers refuse and a later version might too.
- **Safari and phones** cannot follow files. Choose the folder again to see changes, or on phones, which do not have it, the file. The same goes for browsers built into other apps that refuse file links. The page only finds out after the first pick, so it then asks once more with the ordinary picker.

The browser keeps a copy of the last export in IndexedDB, so it is still there after a reload. **Clear folder**, in **Storage folder**, deletes it. The footer shows whether the page is live and how old the export is. `src/linked-file.ts` does all of this.

### Several characters

Once several exports are open, the list in the top right swaps between their characters. In **Storage folder** beside it, **Choose folder** opens every character in a plugin's folder, and so does dropping it. Characters exported for the first time after that need **Refresh**, or in browsers other than Chromium ones, the folder chosen again. The browser keeps one export for each character, and opening another replaces it. **Clear folder** closes everyone. `src/export-folder.ts` finds the exports, no deeper than a folder for each character.

The plugin saves each character's `storage.json` in a folder with their name. Leagues, Deadman and other special worlds have their own, such as `Iron Al (Deadman)`. Their export says which one it is in `mode`, so the page lists them as another character with that name. The page follows everyone's file, not only the one shown, so the list says how old each export is. Earlier versions of the plugin saved every character to the same `osrskit/storage.json`, which the page can still follow. When such a file moves on to another character, the page keeps the last export of the one before. Someone new is shown straight away, while someone already in the list is only updated there. Files that do not say whose they are, such as a dropped CSV, are added as **Unnamed** and the page asks once there are several. `src/players.ts` decides whose a file is, and `npm test` tests it.

### Dude, Where's My Stuff?

The items CSV from [Dude, Where's My Stuff?](https://github.com/Thource/dude-wheres-my-stuff) opens the same way as `storage.json`. Right-click the character's name at the top of its sidebar panel and press **Export items to CSV**. It saves a new file each time, so the page never follows one. Choosing the `dude-wheres-my-stuff` folder opens the newest of each character, and names them after the folder it is in.

```text
~/.runelite/plugin-data/dude-wheres-my-stuff/<character>/<date>.csv
```

`src/dwms.ts` rewrites the CSV as a `storage.json` when it is opened, so the rest of the site, including sharing, only knows one format. It renames locations to match, leaves out the coins the CSV lists twice and turns minigame points back into counters, as the CSV gives them the ID of a real item. `src/dwms-stashes.json` maps its STASH unit names to object IDs. Eight names stand for several units, which are told apart by their items.

The CSV itself has no ships, character name, bank tabs, update times or empty locations. Exports made with **Combine items in Export** turned on have no locations at all, so the page asks for another one. Run `npm test` to test the conversion.

It also reads a `dwms-items.csv` synced from the plugin's saved data by a script, with the columns `category,storage,item_id,item_name,noted,quantity,updated`. That one has update times, and the script overwrites the same file, so the page follows it like `storage.json`.

### GearScape

**Copy for GearScape** in the footer copies the shown character's items from every storage, to paste in the Best Setup calculator of [GearScape](https://gearscape.net/calculators/best) under **Include**, then the RuneLite icon. `src/gearscape.ts` writes them the way the RuneLite plugin Bank Memory copies a bank, as GearScape reads that without choosing anything else. The site sends nothing to GearScape itself. Ultimate Ironmen, whose exports have no bank, cannot take a piece out of the costume room until its whole set is in there, so theirs leave out the pieces of incomplete sets.

### Plugin development

The RuneLite companion lives in a separate project called `osrskit-plugin`. Use JDK 17 with `JAVA_HOME` set to your JDK directory. With the two projects in sibling folders, run these commands from the website root in a separate terminal while Vite is running.

```sh
cd ../osrskit-plugin
./gradlew build
./gradlew run
```

This launches a separate RuneLite development client with OSRSKit loaded. It uses the regular RuneLite data directory by default.

## Sharing

**Share all** in the footer uploads a copy of the open export and creates a link to it, such as `/storage-log?share=<id>`. The link opens the Storage Log and Ships as they were then, for anyone who has it. Later exports do not change it. The character's name is removed before uploading unless the box is ticked.

**Share this location**, under the sort, does the same for the location being viewed. The browser cuts the export down to that container before uploading it, so nothing else leaves the computer. A boat's cargo hold is shared without the boat itself. The link then shows that location alone, without the tabs and sidebar. Locations with nothing in them have no button, and neither does **Bank Coins**, which is part of the bank.

Shared exports are kept in a Workers KV namespace, the `SHARES` binding in `cloudflare.config.ts`, which the first deploy creates. KV deletes them after 24 hours, or sooner if a shorter time was chosen. The choices are `lifetimes` in `src/shares.ts`. The browser that created a link keeps a secret for it in local storage, which is the only way to delete it sooner. Deleting can take a minute to reach every Cloudflare location. The server only accepts valid exports up to 1 MB, and five new links a minute from one address. Local development keeps its own shares in `.cloudflare/state`.

Discord and other chats show a preview with the link: the location, how many items it has, what they are worth and a picture of the 32 most valuable ones. The browser sums this up when it creates the link, as the server has no time to look up prices, and it is kept beside the export. The server draws the picture itself, at `/share-image/<id>`, instead of accepting one, so that links cannot be used to publish other images. Chats keep their own copy, so a preview that was already posted may outlive the link. Links from before previews have none.

The dialog shows the same preview before anything is uploaded. **Copy image** copies it as one picture, text included, to paste into a chat instead of a link. The browser draws that one itself, so nothing is sent to the server.

`src/shares.server.ts` stores the exports, `src/shares.ts` creates and opens links, and `src/share-dialog.tsx` is the dialog. `src/share-preview.ts` sums up an export and `src/item-image.ts` draws its items, for `src/share-image.server.ts` on the server and `src/share-picture.tsx` in the browser.

## Accounts

**Log in** at the top right logs in with Discord. **Account** then lists every character that is open, and **Save** beside one uploads its export. Each character has a single export in an account, which later ones replace, and an account has up to 30 characters. Special worlds such as Deadman count as another character, as they do in the list. Characters that are not saved stay in the browser, as do loot and favourites.

Logging in on another device opens the saved characters there. The newest export wins on both sides: a page that reads a newer one from its file saves it, and one that has an older one replaces it. Pages look for changes every five minutes and when they are shown again. A character that was removed on one device is not saved again by another. Logging out closes the characters that only came from the account, and **Delete account** deletes everything at once.

A character who changes their name in the game shows up as someone new. **New name** beside them asks who they were, and then their export replaces the one saved under the old name. The account lists their old names from then on. Each saved character has an ID that stays the same, and whatever else is kept for them goes by that. An old name only stands for them until the new one was first exported, as another player can take it.

Accounts are kept in a D1 database, the `ACCOUNTS` binding in `cloudflare.config.ts`, with its tables in `migrations`. It has Discord's user ID and display name, the characters with their old names and exports, and hashes of the session tokens. [Screenshots](#screenshots) and the links for [Dink](#dink) have their own tables, and their pictures are in a bucket. Discord is only asked for `identify`, and its own token is dropped after reading those two. Sessions last 90 days, in a cookie that scripts and other sites cannot use. TanStack Start refuses calls to the server from other origins by default.

`src/account.server.ts` logs in and stores, `src/account.ts` keeps the browser and the account the same, with the rules for that in `src/account-sync.ts`, and `src/account-dialog.tsx` is the dialog.

### Setup

Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under **OAuth2**, copy the client ID and secret, and add these redirects.

```text
https://osrskit.diarrhea.dev/auth/callback
http://localhost:5174/auth/callback
```

For local development, put both in `.dev.vars`, which Git ignores, and create the tables. The database is in `.cloudflare/state`. The preview has its own without tables, so accounts only work in the development server.

```sh
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
```

```sh
npm run db:local
```

For the live site, add both as secrets to the `osrskit` Worker before deploying, in the Cloudflare dashboard under **Settings**, then **Variables and Secrets**. The first deploy creates the database and the bucket for [screenshots](#screenshots). Then find its ID and create the tables. Logging in fails until that is done, while the rest of the site works.

```sh
npx cf d1 list --name osrskit-accounts
npx cf d1 migrations apply <id>
```

Run the last command again whenever `migrations` has a new file, before deploying the code that needs it.

## Screenshots

[Screenshots](http://localhost:5174/screenshots) shows the pictures that RuneLite took of a character, by month and by what they were taken for. They are the ones in the account, and all of those in RuneLite's folder if it was chosen. That works without logging in and uploads nothing. Deaths are folded under each month unless their category is open or something is searched for. It opens the character that is picked on the other pages, if they have any. A character without an export, such as one from an old league, is listed here as well.

**Add screenshots** [uploads](#uploads) those that RuneLite has taken, and [Dink](#dink) can add new ones. **Delete** on an open picture deletes it from the account, together with everything it was taken for. A character that is removed from the account keeps its screenshots and its link for Dink, and **Delete account** deletes them all.

The folder is the one that [Timeline](#timeline) uses, so choosing it on either page is enough. **Sources** changes or removes it, and says which names are of one character. A picture that is in both the folder and the account is only there once, as the one in the account. The same goes for one that Dink sent of the same thing within a minute. Pictures in the folder are read when they are near what can be seen and dropped again after, as there can be thousands. They have a number in the page's address instead of their name, which the server would see. The site never changes or deletes anything in the folder.

The account's pictures are WebP files in a private R2 bucket, the `SCREENSHOTS` binding in `cloudflare.config.ts`. Each is there twice, as `<user ID>/<hash>.webp` and as a thumbnail 480 pixels wide, `<user ID>/<hash>-thumb.webp`. The hash is the SHA-256 of the file that RuneLite saved or Dink sent. For uploads, the browser says what it is. `/screenshot/<hash>.webp` looks up whose session the browser has and only looks under that user, so a link to a picture does not work for anyone else. Browsers keep what they loaded for as long as the session cookie is the same.

What each was taken for is in the `screenshot_events` table, with RuneLite's time as it was written, which is on the clock of the computer that took it. One picture can have several, such as two levels at once. Those from Dink also have the tier of combat tasks and diaries, and what a death lost, which RuneLite's file names do not say. The list is loaded 2,000 at a time, the latest first, and searched in the browser. Each part shows as soon as it is there and is asked for again if the connection drops, so one that fails leaves the others in place.

`src/screenshots.server.ts` stores and serves them, `src/screenshot-list.ts` sorts them into categories, and `src/routes/screenshots.tsx` is the page. `withFolder` in the list and `findSame` in `src/timeline.ts` put the folder's between the account's. The development server has a bucket of its own in `.cloudflare/state`.

### Uploads

**Add screenshots** lists what is in RuneLite's `screenshots` folder, without uploading anything. It asks for the folder if the page does not have it open. RuneLite names each file by what it was taken for, which is all that tells its folder from others. `src/runelite-screenshots.ts` reads those names, as written by its `ScreenshotPlugin`, and leaves out anything else, including other players' deaths. Someone who changed their name has a folder for each, so several can be ticked for one character.

It starts with those most worth keeping: pets, 99s, 126 combat, fire and infernal capes and the quiver, the largest quests, and drops and collection log items worth 1M or more. Drops go by what RuneLite wrote and collection log items by the guide price. RuneLite does not write what a death lost or a combat task's tier, so those are picked by hand under their own tabs. What is in the account already is left out.

An account has room for 100 uploads, apart from what Dink adds. The browser makes the WebP files, and one that cannot sends the PNG for the `IMAGES` binding to convert instead.

Before anything is stored, Cloudflare's [Clef-flash](https://developers.cloudflare.com/workers-ai/models/clef-flash/) model looks at the picture and its thumbnail through the `AI` binding. It answers the questions in `src/scan.ts` with probabilities, and `judge` there makes one of three things of them.

| Verdict  | When                                                                                                    | What happens                        |
| -------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `pass`   | The game at least 0.85, pasted at most 0.35, match at least 0.7, and photo, nudity and gore at most 0.2 | Stored                              |
| `reject` | The game at most 0.25, or photo or nudity at least 0.7                                                  | Not stored, and the browser says so |
| `review` | Anything else, and whenever the model could not answer                                                  | Stored                              |

Whoever uploaded them sees all of them. Others never do. A [timeline that was shared](#sharing-a-timeline) shows copies of some, which are checked on their own. The verdict and scores are in the `screenshots` table. Pictures from Dink have no verdict, as only their owner sees them.

The limits are from a test on 428 pictures, set on one half and tried on the other. There, all 98 screenshots passed, and one of 108 others did, from Realm of the Mad God. All of the screenshots were from one player's computers, so other layouts may be sent to review more often. It cannot tell whose screenshot it is or whether it was edited, and offensive chat, real nudity and gore were not tested.

A check costs about $0.00007, and the free allowance is about 1,500 a day for all accounts together. One account can have 200 a day. Without any left, the rest are stored as `review`. The model always runs at Cloudflare, so the development server needs `cf auth login` for it and uses the same allowance.

`src/upload-dialog.tsx` is the window, `src/upload-shots.ts` makes and sends the pictures, and `src/uploads.server.ts` checks and stores them.

### Dink

The [Dink](https://github.com/pajlads/DinkPlugin) plugin sends a screenshot to a webhook when something happens in the game. **Screenshots from Dink**, in **Account**, creates a link for a character, `/dink/<token>`, and an account can have three. **Copy settings** copies settings for Dink's `::dinkimport` command, which add the link and turn on what is worth a picture. They are `dinkSettings` in `src/dink.ts`, with the names from Dink's `DinkPluginConfig`. Players who already use Dink add the link to **Primary Webhook URLs** instead, so that the rest stays as it is. An override URL for an event replaces the primary ones, so the link has to be added there too.

Dink sends everyone who plays with the same settings to every link, so each only takes its own character. The first message goes by their name, and later ones by Dink's ID for them, which stays the same when the name changes. Leagues and other seasonal worlds are left out, as Dink does not say which one it was. Levels, collection log items, pets, quests, clues, kill counts, drops, deaths, combat tasks and diaries are kept, if they come with a picture. A drop is listed as its most valuable stack.

Dink sends PNG or JPEG files of up to 8 MB, which the `IMAGES` binding turns into the same WebP files as the others. That is two transformations for each picture, and the first 5,000 a month are free, for all accounts together. After that they fail, and the picture is kept as it came for the [converters](#converters). Dink can add up to 300 pictures to an account, and later ones are skipped until some are deleted. That limit is in `src/dink.ts`. Dink does not send the time, so it is when the picture arrived, in the time zone of the browser that created the link.

Dink tries again after any error, so what is left out on purpose is answered with 204. A picture is only kept once, however often it is sent. The link is all it takes to add pictures, and it cannot do anything else. **Delete** stops it from working. What it sends cannot be verified, as anyone can send whatever they like to their own link.

`src/dink.server.ts` creates links and takes what is sent to them, `src/dink.ts` reads it, and `src/dink-section.tsx` is the part of the dialog. To try it without the game, send a form like Dink's.

```sh
curl http://localhost:5174/dink/<token> -F file=@screenshot.png \
  -F 'payload_json={"type":"LEVEL","playerName":"<name>","extra":{"levelledSkills":{"Magic":99}}}'
```

### Converters

Pictures from Dink that Cloudflare could not convert are kept as `<user ID>/<hash>-original`, with a time in the `waiting` column of `screenshots`. They are shown like that, also in place of the thumbnail, until a converter has made the WebP files. A converter is a computer that runs the program in `converter`. Without one they stay as they are, which only takes more room and loads slower. Uploads do not wait for a converter, as the browser still has the file.

The program asks the site for up to 10 pictures a minute, or right away while there are more, and sends back what it made of them. It only makes outgoing connections. The site gives each picture to one converter for five minutes, so any number can run at once, and what one leaves when it is switched off goes to another. One that cannot be read is left for a day. Nothing is saved on the computer. Anyone with a link for Dink can send a file, so the program only opens PNG and JPEG files, and it runs without access to the rest of the computer.

Each one has its own key. `npm run key -- <name>` in `converter` writes it to the file `key` and prints the command that adds its hash to the `converters` table, where `seen` is when it last asked. To shut one out, delete its row.

```sh
npx cf d1 query <id> --sql "SELECT name, datetime(seen / 1000, 'unixepoch') AS seen FROM converters"
npx cf d1 query <id> --sql "DELETE FROM converters WHERE name = '<name>'"
npx cf d1 query <id> --sql "SELECT count(*) AS waiting FROM screenshots WHERE waiting IS NOT NULL"
```

With Docker, copy the folder to the computer, make the key there and run `docker compose up -d --build`. On Debian, such as in an LXC container on Proxmox, install Node.js 24 and put the folder in `/opt/osrskit-converter`. Run `npm ci --omit=dev` there, put the key in `/etc/osrskit-converter/key`, copy `osrskit-converter.service` to `/etc/systemd/system` and run `systemctl enable --now osrskit-converter`. To update it, copy the new files and do the same again with the key that is there. `OSRSKIT_URL` makes it use another address than the live site.

The site's queue handler is in `src/features/screenshots/converters.server.ts`.

#### Queue regression test

Run on macOS or Linux with Node.js 24 and the project's locked dependencies.

```sh
npm ci
npm --prefix converter ci
npm run test:screenshot-queue
```

The test applies the migrations with `cf d1 migrations apply --local` and starts the Worker with `cf dev` in a temporary directory with remote bindings disabled. It polls the actual `POST /convert` route. Local D1 traces expose each statement's `meta.rows_read`. The full poll adds the converter's authentication and `seen` update to the claim. Picture downloads and uploads are separate requests.

| Completed screenshots | Idle polls | Idle claim / full poll reads | Full batch claim / full poll reads |
| --------------------: | ---------: | ---------------------------: | ---------------------------------: |
|                   100 |         16 |                        4 / 6 |                            50 / 52 |
|                10,000 |         15 |                        4 / 6 |                            50 / 52 |

Both fixtures had a future-due row. Active polls had 12 due rows and claimed the oldest 10. In both fixtures, `EXPLAIN QUERY PLAN` used the covering `screenshots_waiting` index to select candidates and the composite primary key to update them. The test caps active claims at 50 local reads and full active polls at 52, independent of completed history.

Dropping `screenshots_waiting` in a disposable run raised idle reads to 105 for the claim and 107 for the full poll at 100 completed rows, failing the regression test.

[PR #38](https://github.com/dojr/osrskit/pull/38) reported zero claim reads across 31 idle runs. With `cf` 1.4.0 and Miniflare 5.20261217.1, the current Drizzle query and the original PR #38 SQL each reported 4 local reads for an idle claim, including when the waiting index held no entries. The test uses the observed local ceiling of 4 claim reads. Hosted D1 billing was outside this local run.

Two concurrent authenticated pollers claimed 16 distinct pictures in batches of 10 and 6. Future work kept its due time. After one lease was explicitly expired, exactly one poller reclaimed that picture. SQLite triggers injected quota and transient failures into the claim. The real converter made one request per scheduled retry, waited 15 minutes for quota and 1 minute for transient errors on the test clock, and resumed polling after each failure was removed.

## Ships

[Ships](http://localhost:5174/ships) shows each boat's port, hitpoints, facilities, parts and cargo hold. The cargo hold heading opens that boat in the Storage Log. Icons come from the game's own part and facility icon items, listed in `src/ship-icons.ts`.

## Character

[Character](http://localhost:5174/character) shows a player's account type, skills, quests, achievement diaries and combat achievements from [RuneProfile](https://runeprofile.com). It opens the main-game character currently selected in Storage Log, or any character looked up by name (`?character=<name>`). `src/runeprofile.ts` fetches `/v1/accounts/<name>/full` in the browser with a short in-memory cache and a **Refresh** button; `src/character.ts` parses and summarizes the response.

## Loot

[Loot](http://localhost:5174/loot) shows what every boss, monster, clue and chest gave you. Drop your RuneLite loot anywhere on the site, or pick it with **Loot files**, which can also copy the path to each. It takes any of these, together or one at a time. It opens the character that is picked on the other pages, if it has loot under that name, and picking one here changes it there too.

- `~/.runelite/loots` from the [Loot Logger](https://runelite.net/plugin-hub/show/loot-logger) plugin has every kill with its date and drops.
- `~/.runelite/profiles2/$rsprofile--1.properties` has the totals of RuneLite's own Loot Tracker, and your character names. It also has other plugins' data. The page only keeps the loot and names.
- `~/.runelite` has both. The page only looks in those two folders.

Files are read in the browser and the loot is kept there, in IndexedDB. Nothing is sent to the server, which only provides public price and item name lists. The page does not follow these files as it does the export. Drop newer files to update it, or folders from other computers to add them. Loot Logger does not sync between computers. Kills that are already saved are not counted again, so the same files can be dropped any number of times.

Loot Logger records what Loot Tracker sends it, so the two are never added together. Each source shows the higher count, and the higher quantity of each item. Kills that only Loot Tracker counted have no dates and are left out of the chart and **Latest loot**. Values use current prices, not the price on the day.

Loot Tracker starts again from zero when it is reset, or for a source without loot for a year. The page keeps the highest total for each time it started, and adds up those that followed each other. Totals that overlap, such as from two computers, may have counted the same loot, so the page takes the most it can add up without any overlap.

**Download backup** in **Loot files** saves all loot in the browser as one JSON file, for every character. **Add backup** adds one to what is already there, as does dropping it anywhere on the site. Use it to move to another browser, or to keep loot that RuneLite no longer has. The file has every kill and each Loot Tracker total rather than the combined numbers, so backups and RuneLite's files can be added in any order, any number of times. It also has character names and account hashes, and the login name if Loot Logger used one for its folder, as old versions did.

`src/file-drop.tsx` tells dropped loot from an export. `src/loot-data.ts` reads and combines the files, `src/loot-backup.ts` writes and reads backups, `src/loot-store.ts` saves them, `src/loot-state.ts` holds what the page shows and `src/loot-sources.ts` sorts sources into tabs. New bosses need adding to the list there, or they are listed under **Monsters**. Run `npm test` to test how files are read and combined.

## Timeline

[Timeline](http://localhost:5174/timeline) shows a character's progress from their screenshots. It goes by what each was taken for, and has two sources. Whoever is logged in gets the ones in their account, as on [Screenshots](#screenshots). Anyone can choose RuneLite's folder, which works without logging in and uploads nothing.

It is a map with a stop for each month. The mark on a stop lists what happened in it by day.

The folder is the same as for [Uploads](#uploads) and its names are read the same way. All the timeline knows is what there is a screenshot of. A level without one is missing. Two weeks or more without any are shown as a gap.

Items have their icon and their value beside them, and are bold from 1M. The value is in the colors that RuneLite's Ground Items plugin starts with: above 20K, 100K, 1M and 10M. They are darker on the map to be readable. Drops have what RuneLite wrote, which is what they were worth at the time, and everything else has today's guide price. Untradeable items have neither. The stops say what level skills ended the month at, with the skillcape beside those that got to 99. The month of the last 99 of all has a max cape on the path with **Maxed!** beside it, which shoots confetti when it is clicked. No screenshot is named after that, so it goes by the 99s, with Sailing from when it came out. When some have no screenshot but at least 18 do, the server looks the character up, only if they are in the account. [RuneProfile](https://runeprofile.com) knows when someone maxed if they had its plugin then, and the page puts it on the 99 of that day, or on its own if there is none. The [hiscores](https://secure.runescape.com/m=hiscore_oldschool/overall) only know whether every skill is at 99 by now, so then it is put on the last 99. If one is not, nothing is shown. For everyone else, or when neither knows them, the page asks once. The answer is kept in the browser with the names and is in a shared timeline as well. **Ask again if I maxed** under **Sources** corrects it. Other 99s without a screenshot come from [Wise Old Man](https://wiseoldman.net), also only for characters in the account. It looks at their XP every now and then, so those have the time that it was in below them and count as no day played. Ones that it does not know to within a month are left out. The stops only have the icons of a month's best items. Pets and fire capes come first, then the most valuable, and rare untradeables count as about 3M. Which those are is in `src/timeline.ts`. Pointing at one, or at a photo, says what it is, its value and when it was, and clicking it shows its picture.

What is in both sources counts once, and so does what both RuneLite and [Dink](#dink) sent. Dink's arrive a little later, so the same level, quest or pet within a minute is taken as one. The same goes for a death and a collection log item, if only one of the two says what it is worth, which is how to tell Dink's.

**Sources** says which names are of the character, as RuneLite has a folder for each name. Old names that the account knows are ticked at first. If a level goes down along the way, the page warns that there may be two characters in it.

The names in the folder, and which belong together, are kept in the browser's IndexedDB until **Remove folder**. Chromium also keeps access to the folder, so the page finds new screenshots by itself, after asking again if the browser wants that. In other browsers the timeline stays, but the folder has to be chosen again to see its pictures. Nothing from the account is kept there, apart from the names of what was ticked by hand.

`src/timeline.ts` works everything out, `src/timeline-state.ts` holds and keeps the folder, `src/timeline-sources.tsx` says whose the screenshots are for this page and Screenshots, `src/screenshots.ts` loads the account's, and `src/routes/timeline.tsx` is the page. The map is in `src/timeline-map.tsx`, inside `src/timeline-journey.tsx`. Run `npm test` to test how it is read and counted.

### Sharing a timeline

**Share**, above the map, has two ways to let others see the map as it is at that moment. Later screenshots do not change it.

- **A link for now** works for up to 24 hours, such as `/timeline/link/<id>`, and needs no account. The page says that it is not verified, as anyone can write any name in their files.
- **A page that stays** is at the character's name, such as `/timeline/Zezima`. It needs an account and a proof that the character is theirs. It changes when they press **Update page** and is gone when they press **Take down**.

What was shared is what each screenshot was taken for, with what the items were worth then. The browser builds the map from that again. Folder names and old names are left out.

Pictures are only shown if **Show my pictures** is ticked, and then only those on the map that are in the account. Others get copies, never the screenshots themselves. The browser makes them and covers the chat, with private messages above it, and leaves out the title bar and RuneLite's side panel, as those show names. Press a picture in the dialog to change that, to drag boxes over anything else or to leave it out. **Use for all** does the same to every picture, apart from the boxes. The browser keeps these choices in its local storage.

`src/picture-parts.ts` finds the chat by the row of buttons below it, at any size. It found it in 1,214 of 1,216 screenshots from one player. For the others it covers where the chat should be, so look through the pictures before sharing. Names can also be elsewhere, such as above players.

The server [checks](#uploads) each copy like an upload, which counts towards the 200 a day, and only keeps those that pass. The question about pasted pictures is worded differently for them in `src/scan.ts`, as the covers were mistaken for one in 8 of 119 screenshots. With that wording all 119 passed, all 45 with a photo or program pasted in were still caught, and 2 of 168 pictures of other things passed, both of other games. Copies are used again until something about them changes. They are at `<user ID>/shared/` in the bucket and in the `shared_pictures` table, and are deleted with their screenshot. Those over 30 days old that no timeline shows are deleted when their owner opens the dialog.

To prove that a character is theirs, someone has to gain XP in two skills that the site picks, at most 2,000 in each and none in any other, and log out. The server compares the game's [hiscores](https://secure.runescape.com/m=hiscore_oldschool/overall) from before and after. Only someone who can play the character can do that, and nothing that a browser or plugin sends is trusted. There are 30 minutes for it, and one account can start ten checks a day, so that waiting for another player to happen to do the same gets nobody far. Characters have to be ranked in two of the skills in `src/hiscores.ts`, and those of special worlds cannot be proved.

Names can change hands in the game. Whoever proved one last has it, and the page of whoever had it before is deleted.

Timelines are in the `ACCOUNTS` database and links in there are deleted once they expired, when the next one is made. An account can have 20 links at once, and everyone without one 100 together. To take a page down for someone, delete its row in `timelines`, or in `verified_names` to also have them prove it again.

`src/timelines.server.ts` stores and checks, `src/shared-timeline.ts` is what a shared timeline is written as, `src/timeline-share.tsx` is the dialog, `src/choose-pictures.tsx` the pictures in it, `src/picture-copy.ts` makes the copies and `src/shared-timeline-page.tsx` the page that others see.

## FAQ

[FAQ](http://localhost:5174/faq) explains the site to players, including how browsers differ, and marks the row for the visitor's own browser. It and Credits are linked at the bottom of every page, in `src/shell.tsx`, and the other pages beside the logo. The logo, `src/logo.tsx`, has its own copy of `public/vault.svg` to open the lid. Update `src/routes/faq.tsx` when any of that changes.

## Design

The interface is built with [OSRS UI](https://osrsui.com) and follows its [Collection Log recipe](https://osrsui.com/recipes/collection-log). `src/components/ui`, `src/lib` and `src/styles/osrs.css` come from its shadcn registry. Add a component with `npx shadcn@latest add https://osrsui.com/r/<name>.json`. Keep local changes in `src/style.css` so components can be reinstalled.

`vite.config.ts` leaves out what the site does not use from OSRS UI. Sprites that nothing refers to are dropped, and so are the fonts embedded in `osrs.css`. The three fonts in use are files in `src/fonts` instead, so the browser can load them beside the stylesheet. To use another of its fonts, add the file there and an `@font-face` to `src/style.css`.

`--osrs-px` in `src/style.css` is the size of one game pixel. Sizes are multiples of it, and it must land on whole device pixels to keep sprites and text crisp.

## Storage Log

The site opens on the [Storage Log](http://localhost:5174/storage-log). On **All**, choose **All locations** for the full log or select a category in the sidebar to see its items across every location. Locations are alphabetical, grouped by clue difficulty for STASH units. Each category tab opens its first location with something in it. Choose another location from the sidebar or mobile menu. Press `/` to search by name, ID or location within the current view. To search everything, start from **All locations** on the **All** tab. The grid shortens large stacks to K and M like the game does. Hover, focus or tap an icon for the exact quantity and storage location. You can bookmark the selected tab, location and sort.

**Sort** reorders the current view and stays selected while you browse. **Name** is the default. **Stored order** follows the order of items in the plugin export. Both work everywhere, as does **Value**. The Bank tab starts in **Bank order** instead, which is the in-game order. The plugin export also splits the bank into its tabs, main tab first, and shows Potion Storage as the game does: favourites, potions, then unfinished potions, each as its fullest dose. It adds how many full potions the doses make. Value is the whole stack, with unpriced items last. **Quantity** is available outside the House tab, and **Recently updated** on **All**. Quantity, Value and Recently updated rank everything in one list on **All locations** instead of grouping by category. On the House tab, sorting moves whole sets, **Most complete** puts sets with the fewest gaps first, and stored order follows each set's first stored piece.

Each view shows the total value of its items. For a whole category, select it on the **All** tab. Click it to switch between Grand Exchange and high alch values. The choice also applies to the Value sort and the selected item, and stays in the URL. High alch values come from the OSRS Wiki's lists of [item IDs](https://oldschool.runescape.wiki/w/Module:GEIDs/data.json) and [high alch values](https://oldschool.runescape.wiki/w/Module:GEHighAlchs/data.json), which cover tradeable items. Untradeable items count as nothing in both totals.

Right-click an item, or press and hold on a touch screen, to add it to **Favourites**. That tab lists every favourite item under **All favorite items**, wherever it is stored. Stacks of the same item are combined, and selecting one shows how many are in each location. Coins in Death's Coffer stay separate and are greyed out because they cannot be withdrawn. Items that are not in the snapshot are listed as **Not stored**. Right-click a category or location in the sidebar to add all of it, which gives it its own entry in the Favourites sidebar. They are kept per character in this browser's local storage, and `src/favourites.tsx` is the only file that knows that.

The GP total beside the pages opens a list of balances. Select one to open its location. The total includes coins and coffers, active death storage coins and bank coins. Bank coins also appear as **Bank Coins** under Coins & coffers and count once in **All locations**. Accounts without a bank have no such entry. Carryable copies of coin stacks are excluded to avoid duplication.

Death storage reflects the last export and cannot confirm current in-game safety. Each active death storage location has a separate warning. A + after the amount means some items had no price. It sits beside the GP total. Hover over a warning for the risk, its full GP estimate and excluded items. Estimates use coins at face value and RuneLite guide prices by item ID or unique matching name, including noted items. The server passes on the public price lists, which Cloudflare and the browser each keep for an hour, and the browser looks the items up in them. Items are shown before their prices arrive. If prices are unavailable, only coins can be valued. The footer says so, and the page tries again every minute.

The log lists exported containers and all STASH units. **Empty** means the plugin looked inside and found nothing. **Nothing recorded** means the plugin has yet to see inside. Each location shows its last update time when available. **Imported** marks records that the plugin has yet to confirm in game. On **All**, the age appears with the selected item. The footer shows when the plugin saved the export.

Entry counts describe current stacks and currencies. Item icons load from static.runelite.net. Items the game only names, such as herbs in a herb sack, are matched by name against the public price lists. Counters and other entries without an item ID use representative icons from `src/storage-icons.ts`. These icons do not affect search results.

STASH units are grouped by clue tier and labelled by location using [RuneLite object IDs](https://github.com/runelite/runelite/blob/master/runelite-client/src/main/java/net/runelite/client/plugins/cluescrolls/clues/emote/STASHUnit.java). Unrecognised units appear under **Other**. Units without recorded items have grey names and dimmed requirements. Select an icon to see the requirement. One sprite can represent several valid alternatives. Requirements and counter icons are based on [Thource's storage reference](https://github.com/Thource/dude-wheres-my-stuff) and the [OSRS Wiki STASH table](https://oldschool.runescape.wiki/w/STASH).

The House tab shows full and partial sets first, followed by loose items and then empty sets for that furniture. Complete sets have green names. Dimmed icons mark missing pieces in set order. Empty sets count toward the set total. They do not count toward the entry total. Search by set name, stored item or missing piece. Shared pieces appear once, with the variant that has the most matching items. These groups describe the snapshot and do not establish whether a set can be withdrawn in game.

Set names and piece order in `src/costume-sets.json` are adapted from the [OSRS Wiki costume room](https://oldschool.runescape.wiki/w/Costume_room) furniture tables by OSRS Wiki contributors, under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). The adapted data uses RuneLite names and groups some variants together.

## Credits

Created using intellectual property belonging to Jagex Limited under the terms of [Jagex's Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy). This content is not endorsed by or affiliated with Jagex.

The policy requires that wording in plain sight, so `src/shell.tsx` shows it on every page. The [Credits](http://localhost:5174/credits) page names everyone whose work the site uses, including [OSRS UI](https://osrsui.com) by [Austin Robinson](https://github.com/austinmrobinson). `public/licenses.txt` has the licenses of copied and adapted code and data, so add to both when you use something new. `npm run build` lists the bundled packages' licenses in `package-licenses.txt`.
