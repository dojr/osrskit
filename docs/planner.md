# Planner

The planner works out what an Ultimate Ironman can carry for a goal, and what to do first to make that fit. The part described here knows the facts and checks plans. A language model will later pick gear and activities, but it never decides whether something fits.

## The page

`/planner` asks about one grind in four tabs. **Goal** has which one it is, how many hours a day they play and when they want to be done. For something to kill it also asks how many, how fast, how long trips take and when deathpiles are fine. For training it asks which level they want and how much XP they get in an hour. For what is safe it also asks whether everything else can be in a deathbank. **Gear** has what is worn and brought, and the potions, which are suggested until the player changes one. **Items** goes through everything that would still be carried, and shows what the inventory and looting bag would look like. **Routes** compares going now with using things up first. Each answer is used right away. The tab, the goal, the number of kills or the level, and the route that is shown are in the address.

It runs in the browser, with the character that is open in the Storage Log and what [RuneProfile](character.md) knows about them. No model is asked. For anyone but an Ultimate Ironman it says that it can't help yet.

`planner-page.tsx` turns the answers into a setup for `suggest`, and the tabs are in `goal-tab.tsx`, `gear-tab.tsx`, `items-tab.tsx` and `routes-tab.tsx`.

## Using it

Everything goes through `apps/web/src/features/planner/planner.ts`, whether it is for a page, an MCP server or a model. `openPlanner` takes one export, what [RuneProfile](character.md) knows and the player's answers, such as their kills an hour. It gives back four functions. What goes in and comes out can be sent as JSON.

- `observed` lists every storage as the export has it, with when it was last seen. `known` is false for one that was never looked into, which is not the same as empty.
- `suggest` takes a setup and works out a whole plan for it, with potions and a place for everything that is not in the setup. `questions` has each item that a player should say something about, where it would go and, if it is clear, what to do with it. `room` has how many slots are free for potions and food, now and once what they want to use up is gone. `prep` has how long that takes.
- `check` takes a plan and says what would happen and what is wrong with it. `changed` has the storages that would no longer be as they were observed.
- `prepared` takes questions of `suggest` that have a way to use the item up, and gives a planner that starts once that is done. What it calls observed is only expected.

```ts
const planner = openPlanner({ from: storageJson, account, answers });
const { plan, simulated } = planner.suggest({
  activity: "Tormented Demons",
  kills: 2000,
  worn: ["Arclight", "Dragon defender"],
  inventory: [{ item: "Imbued heart", quantity: 1 }],
  styles: ["melee", "magic"],
  fill: "Shark",
});
plan.steps[0].moves.pop();
planner.check(plan, { hours: 60 }).problems;
```

What was observed, what is planned and what would happen are kept apart. Nothing here changes the export, and every result says which one it started from, in `source`. Open a new planner for a newer export and check a saved plan again with it.

`planSchema`, `setupSchema` and the `answersSchema` in `answers.ts` read what comes from outside, such as from a model. A plan only names its activity. Whether that is safe, what it needs and how long it takes is looked up, so a plan that claims any of it is refused. Items go by ID or by the name they are listed with, such as "Shark (noted)". Problems have a `code` from `findingCodes`, which stay the same, and a message for the player.

A test follows every import from here and fails if one needs more than Zod. It loads the facts of every item, so a page has to import it only when it is needed. Working out a whole plan takes over 100 ms, more than a Worker on Cloudflare's free plan may use for a request.

## Answers

Some things only the player knows: what they want to do with an item, how many they kill in an hour, how long their trips are, whether a damage prayer is always on and when deathpiles are fine. `answers.ts` has what can be answered. An item can be something to `keep`, `use` up, `store` or `discard`, with a reason in the player's own words. `suggest` brings along what they keep, without putting it away, and leaves behind what they discard, also if it is in the looting bag now. `check` rejects a plan that throws away or sells something they keep. A setup can still keep something this once that they would discard. What they want to use up comes along until then, and `how` says which way if there are several. `hours` is how long that takes them, which goes before any estimate. `store` says what they want, but the planner puts away whatever has a place either way.

For a grind they can also answer what they wear and bring, which potions, which styles they use and whether it is their Slayer task. `potions` has all of them, so nothing is added to it for the styles, and every route brings the same ones. The page makes its setup from those.

Two answers are about deathpiles, on top of the limit for how long a trip can be. `deathpileHours` is how long a whole grind can take for them to be fine, whether it is safe or not. It counts every step of a plan that does the same grind, so splitting a long one up does not get around it, and a plan has to say how many kills it is for. Without an answer there is no limit, and with 0 they are turned off. `unsafeDeathpiles` also has to be on for grinds that are not safe.

Answers are kept in the [account](accounts.md), for characters that are saved to it, so that every device has them. Each is a row of its own in the `answers` table, so changing one never undoes another that was changed elsewhere. `saved-answers.ts` loads and saves them for a page, and `answers.server.ts` is the part for the database, which only needs to know whose character it is. The [local MCP server](mcp.md) can also read them live with a read-only personal token via `GET /api/planner/answers`. Answers that a version does not know are skipped.

`use-answers.ts` gives them to the page. While the character is not in an account, they are held in the browser tab, so that they are still there after logging in. Once the character is saved, they move to the account.

## Kills an hour

How long a grind takes goes by the kills an hour that the player gave. Without that it goes by an estimate, or else by the wiki. `time.from` says which.

`rate.ts` makes the estimate. It takes every weapon that is worn or brought, puts the gear on that goes best with it, and plays out fights with what that gives. It uses the best boost they have for each style, unless they chose their own potions, and the best prayer for their level. If they only use a damage prayer part of the time, half of the kills go without. The same goes for a Slayer task that is only sometimes there. Without an answer about the task it counts as off it.

It assumes that they know the fight, swap without losing time, have read the scrolls for Rigour and Augury, and keep Mark of Darkness up if they can cast it. There is no estimate if their levels are not known, or if their styles can't get around a monster's prayers.

It is not part of `openPlanner`, as it needs the wiki's calculator. A caller passes what it gives as `rates`, for the gear that the plan is about. The page loads it on its own and uses the wiki's number until then.

## Training

A grind in `grinds.ts` counts either `kills` or `xp`. The second kind trains a skill, and has XP an hour from each level and how many slots are free in the setup that those rates are for.

A plan for it has the XP to reach in `xp`, not how much to gain. What is left goes by the XP that RuneProfile has, so there is no time without that, or below the first level that the wiki has a rate for. Several steps carry on from each other. The player's own `xpAnHour` goes before the wiki's rates. The page says so if a route has fewer free slots than those rates are for, as nobody knows how much slower that is.

`prepared` counts the XP of what was used up, and the levels it gives. So prep in the same skill leaves less to train, and `prep.training` has how long is left after it. `questions` suggests to use up whatever gives XP in that skill, if nothing else is missing for it. Blood runes only do together with splitbark, so they are not suggested.

## Using things up

`uses.ts` has the ways to use an item up, each with what comes of it, the experience, how long it takes, what is still missing and what the character lacks for it. A herb is followed up to the potion, and an unfinished potion that is missing counts as what it is made of. Once a way is chosen, `room.usedUp` counts what it makes, as that takes a slot again. Something that the character can't do yet stays.

The facts are in `prep-facts.json`, which `npm run prep-facts` takes from the wiki: recipes with their ticks, seeds, bones, trips to altars, how many runes an essence makes and what shops ask for materials. Run it after `npm run item-facts`. `patches.ts` has where each kind of seed can be planted, and what that needs.

- An Ultimate Ironman works from notes, so recipes are done in batches of the slots that are free, with 15 seconds for each to use the notes on a banker. That is a guess.
- A patch takes 45 seconds, as the wiki has five to ten minutes for a run of the ten herb patches. Growing is apart from that, in `runs`. Harvests are what to expect at their Farming level with ultracompost, without disease or magic secateurs. `atLeast` is set if the wiki doesn't say how much it is.
- Making runes goes by the trips an hour in the wiki's money making guides, of which it takes the slowest for each rune. `shortcuts` in `uses.ts` has faster ways for who has what they take, such as the diary cape for nature runes. A trip has as much essence as fits in the pouches that they have and the free slots, without one for the runes. `brings` has the pouches, which take slots too. `wears` has what takes none: the Raiments of the Eye in any colours, the cape, a tiara if there is no Hat of the Eye, and a lantern with redwood logs, so that pouches don't wear out. No export has which tiara the hat is attuned to, so the tip says which ones work. Runes without a guide, such as body runes, have no time. `multiples` has from which level an essence makes several of a rune. The Raiments that they have add 10% each, and 60% together. What lanterns add is not counted, so it is `atLeast` without the full outfit.
- `missing` has what there is not enough of. What a shop has counts as no time. `gathered` in `uses.ts` has how fast some of the rest can be found. `takesFor` adds that up, and sets `open` if nobody knows how long all of it takes. Two ways that need the same material each count all of it.
- Spells, Construction and Sailing are left out, and so are the steps from a seed to a sapling.

## Routes

`compareRoutes` in `routes.ts` puts these routes next to each other, as far as they can be done. Each is a plan from `suggest`, checked like any other.

- **Go now** uses nothing up first.
- **Go now with a deathpile** leaves everything else in a pile. It is only there if the player allows unsafe deathpiles, said how long a trip is, and `check` finds nothing wrong with it, which includes their limit for the whole grind. Its trips stay under the 45 minutes that a pile can be left for.
- **Balanced** only has prep that frees a slot, needs nothing that is missing and has a known time. All of it takes at most a tenth of the grind, or an hour if it isn't known how long the grind is.
- **Full prep** has everything they want to use up and can. It is left out if Balanced has all of that.

Every route of a safe grind starts with everything else in a deathbank, as that is how long grinds are done. `deathbankFor` gives the one at Hespori for `leave`, or why there is none: it needs 65 Farming, dying would lose what is in a deathbank already, or the player said no with `deathbank` in the answers. What is used up first comes along, and what it makes is carried from then on. So prep has the slots that are free with only those items, what they need, such as pouches, and the setup.

`waiting` has what they want to use up that no route has, because no way is chosen or the character can't do it yet.

The time of a route is its prep, the grind and the time between trips. That last one takes `resetMinutes` from the answers for each, or 5 minutes, which is a guess. Every `restockTrips` trips it takes `restockMinutes` more, such as to fill a chugging barrel and cook fish. Without both of those answers no restock is counted. Trips are only counted if the player said how long theirs are, as monsters drop supplies too and potions alone would make them look far too short. Their answer is about how it is now. A route that brings more prayer potions gets trips that are longer by as much as the potions last longer.

`schedule.ts` turns that into the day that a route is done. The time goes by `hoursADay` from the answers, or 2 hours, with today as the first day. Seeds of the same kind of patch wait for each other to grow, so the prep takes at least that many days, however few hours the planting is. The player's `deadline` for a grind is the last day that is in time. If a route is late, `deadline.hoursADay` is what would be enough. `compareRoutes` only does this if the caller says what day it is, as that depends on where the player is.

`short` has the potions that all trips together need more of than there are. How long the prep takes is at least that much if `unknown` has anything in it.

## Inside

- `item-hints.ts` has what can be suggested for an item that is still carried. It only has what is clear for any account, such as planting seeds, which it asks `uses.ts` about. For the rest only the player knows.
- `pack.ts` gathers a setup from every storage and packs the rest: tradeable items in the looting bag, the rest in the inventory, and food in what is left. For an unsafe activity that includes everything in a deathbank. It also puts whatever is not in the setup in storages that take it: the costume room, STASH units, the pickaxe statue at the Tombs of Amascut and the LMS coffer. What is left and would take a slot is left behind if the house already has one or it is easy to replace. Worn Moon and Barrows armour is repaired to go in the bag, if there is room and enough coins. The Horn of Plenty and weapons that hold revenant ether are uncharged for it, if there is also room for the feathers or ether that come out. It also counts what is inside the rune pouch, seed box and herb sack: runes that are swapped out of the pouch need a slot, and loose seeds go in the box while it has room. A player can list items to leave behind (`drop`), sell first (`sell`) or bring anyway (`keep`). Runes that no storage has are bought first, if a shop always has them.
- `check.ts` goes through a step move by move and lists everything that is wrong with it, such as an untradeable item in the bag, a piece taken out of a STASH unit without the rest, or a deathbank that an unsafe death would lose.
- `storages.ts` is what both of them move items around in.

## Facts

These are beside it in `apps/web/src/features/planner`.

- `storage-rules.ts` has what an Ultimate Ironman can do with each storage, from the OSRS Wiki.
- `grinds.ts` has a note for each grind: how to get there, what drops, what it needs, and short advice that the model reads. It is written from the wiki and corrected by players. Keep it right for any account.
- `supplies.ts` picks potions for the styles that are used and works out how long prayer lasts. The player can change what it picks.
- `damage.ts` works out what an attack does. It uses part of the [OSRS Wiki's DPS calculator](https://github.com/weirdgloop/osrs-dps-calc), which `npm run wiki-calculator` copies to `wiki-calculator.js` and `wiki-gear.json`. Do not change those two by hand. The copy only has the monsters that `grinds.ts` has a note for, so run it again after adding one.
- `tormented-demons.ts` plays out fights with a Tormented Demon, for `rate.ts`.
- `account-facts.ts` takes levels, quests and diaries from a [RuneProfile](character.md) answer.

Other features use these too.

- `packages/game-data/src/items.ts` looks items up in `item-facts.json`, which has what can be traded, stacked and worn, for every item. `npm run item-facts` updates it after a game update, with [item definitions from the game's files](https://chisel.weirdgloop.org/moid/) and the wiki's equipment slots. The levels to wear something are the ones in the game's files, which leave some out.
  `@osrskit/game-data/items` includes the full dataset; `@osrskit/game-data/item-facts` has only the reader, types and skills.
- `apps/web/src/features/storage/stash-sets.json` has every item that each STASH unit takes.
- `apps/web/src/features/storage/costume-sets.json` and `costume-singles.json` have the sets and the single items that the costume room takes.
- `apps/web/src/features/storage/dwms-saved.ts` reads what Dude, Where's My Stuff? has saved for every character in RuneLite's `$rsprofile--1.properties`, so that nothing has to be exported first. It also has deathpiles and how long they have left. `dwms-storages.json` has the order of the items for storages that only save quantities. Pets, bank tabs and Potion Storage are left out.

`npm test` tests all of it with invented characters. The repository is public, so keep real ones out of tests and notes.
