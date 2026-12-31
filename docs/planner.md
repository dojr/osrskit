# Planner

The planner will work out what an Ultimate Ironman can carry for a goal, and what to do first to make that fit. There is no page for it yet. This is the part that knows the facts and checks plans. A language model will later pick gear and activities, but it never decides whether something fits. None of it uses React or the browser, so keep it that way. `node` can run every file as it is.

`src/features/planner/planner.ts` starts from an export and does two things.

- `pack` gathers a setup from every storage and packs the rest: tradeable items in the looting bag, the rest in the inventory, and food in what is left. For an unsafe activity that includes everything in a deathbank. `packAndStore` also puts whatever is not in the setup in storages that take it: the costume room, STASH units, the pickaxe statue at the Tombs of Amascut and the LMS coffer. What is left and would take a slot is left behind if the house already has one or it is easy to replace. Worn Moon and Barrows armour is repaired to go in the bag, if there is room and enough coins. The Horn of Plenty and weapons that hold revenant ether are uncharged for it, if there is also room for the feathers or ether that come out. It also counts what is inside the rune pouch, seed box and herb sack: runes that are swapped out of the pouch need a slot, and loose seeds go in the box while it has room. A player can list items to leave behind (`drop`), sell first (`sell`) or bring anyway (`keep`). Runes that no storage has are bought first, if a shop always has them.
- `checkStep` and `checkPlan` go through a plan move by move and list everything that is wrong with it, such as an untradeable item in the bag, a piece taken out of a STASH unit without the rest, or a deathbank that an unsafe death would lose.

## Facts

These are beside it in `src/features/planner`.

- `storage-rules.ts` has what an Ultimate Ironman can do with each storage, from the OSRS Wiki.
- `grinds.ts` has a note for each grind: how to get there, what drops, what it needs, and short advice that the model reads. It is written from the wiki and corrected by players. Keep it right for any account.
- `supplies.ts` picks potions for the styles that are used and works out how long prayer lasts. The player can change what it picks.
- `damage.ts` works out what an attack does. It uses part of the [OSRS Wiki's DPS calculator](https://github.com/weirdgloop/osrs-dps-calc), which `npm run wiki-calculator` copies to `wiki-calculator.js` and `wiki-gear.json`. Do not change those two by hand. The copy only has the monsters that `grinds.ts` has a note for, so run it again after adding one.
- `tormented-demons.ts` plays out fights with a Tormented Demon to estimate kills an hour with any gear.
- `stash-sets.json` has every item that each STASH unit takes, from Dude, Where's My Stuff?.
- `account-facts.ts` takes levels, quests and diaries from a [RuneProfile](character.md) answer.

Other features use these too.

- `src/shared/item-facts.json` has what can be traded, stacked and worn, for every item. `npm run item-facts` updates it after a game update, with [item definitions from the game's files](https://chisel.weirdgloop.org/moid/) and the wiki's equipment slots. The levels to wear something are the ones in the game's files, which leave some out.
- `src/features/storage/costume-sets.json` and `costume-singles.json` have the sets and the single items that the costume room takes.
- `src/features/storage/dwms-saved.ts` reads what Dude, Where's My Stuff? has saved for every character in RuneLite's `$rsprofile--1.properties`, so that nothing has to be exported first. It also has deathpiles and how long they have left. `dwms-storages.json` has the order of the items for storages that only save quantities. Pets, bank tabs and Potion Storage are left out.

`npm test` tests all of it with invented characters. The repository is public, so keep real ones out of tests and notes.
