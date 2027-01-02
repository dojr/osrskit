# Tidy Up

[Tidy Up](http://localhost:5174/tidy) looks for things to do with the open export, or with [a shared one](sharing.md).

- **Split up** lists items kept in several places, those with the most value away from the biggest pile first. Doses of a potion count together. It leaves out places that hold items on purpose, such as a rune pouch, tool leprechaun, STASH unit or costume, and what the player carries.
- **Better alched** lists what High Level Alchemy brings in more for than a sale, after a nature rune each and the [Grand Exchange tax](https://oldschool.runescape.wiki/w/Grand_Exchange#Convenience_fee_and_item_sink). Items without a price are left out. The tax is worked out in `apps/web/src/features/tidy/ge-tax.ts`.
- **Not seen yet** lists the storages the plugin has not looked inside, with how to show it each one, and those it saw longest ago. The CSV cannot say what is missing, as it has no empty locations.
- **Supplies** shows how many trips the chosen supplies last, and which runs out first. The choices are kept per character in this browser, like favourites, so shared exports do not have them or this tab.

`apps/web/src/features/tidy/tidy.ts` works all of this out and `npm test` tests it. When the plugin records a new storage, check whether it belongs in `atHand` or `howTo` there.
