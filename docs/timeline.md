# Timeline

[Timeline](http://localhost:5174/timeline) shows a character's progress from their screenshots. It goes by what each was taken for, and has two sources. Whoever is logged in gets the ones in their account, as on [Screenshots](screenshots.md). Anyone can choose RuneLite's folder, which works without logging in and uploads nothing.

It is a map with a stop for each month. The mark on a stop lists what happened in it by day.

The folder is the same as for [Uploads](screenshots.md#uploads) and its names are read the same way. All the timeline knows is what there is a screenshot of. A level without one is missing. Two weeks or more without any are shown as a gap.

Items have their icon and their value beside them, and are bold from 1M.

The value is in the colors that RuneLite's Ground Items plugin starts with: above 20K, 100K, 1M and 10M. They are darker on the map to be readable. Drops have what RuneLite wrote, which is what they were worth at the time, and everything else has today's guide price. Untradeable items have neither.

The stops say what level skills ended the month at, with the skillcape beside those that got to 99. The month of the last 99 of all has a max cape on the path with **Maxed!** beside it, which shoots confetti when it is clicked. No screenshot is named after that, so it goes by the 99s, with Sailing from when it came out.

When some 99s have no screenshot but at least 18 do, the server looks the character up, only if they are in the account. [RuneProfile](https://runeprofile.com) knows when someone maxed if they had its plugin then, and the page puts it on the 99 of that day, or on its own if there is none. The [hiscores](https://secure.runescape.com/m=hiscore_oldschool/overall) only know whether every skill is at 99 by now, so then it is put on the last 99. If one is not, nothing is shown. For everyone else, or when neither knows them, the page asks once. The answer is kept in the browser with the names and is in a shared timeline as well. **Ask again if I maxed** under **Sources** corrects it.

Other 99s without a screenshot come from [Wise Old Man](https://wiseoldman.net), also only for characters in the account. It looks at their XP every now and then, so those have the time that it was in below them and count as no day played. Ones that it does not know to within a month are left out.

The stops only have the icons of a month's best items. Pets and fire capes come first, then the most valuable, and rare untradeables count as about 3M. Which those are is in `apps/web/src/features/timeline/timeline-highlights.ts`. Pointing at one, or at a photo, says what it is, its value and when it was, and clicking it shows its picture.

What is in both sources counts once, and so does what both RuneLite and [Dink](dink.md) sent. Dink's arrive a little later, so the same level, quest or pet within a minute is taken as one. The same goes for a death and a collection log item, if only one of the two says what it is worth, which is how to tell Dink's.

**Sources** says which names are of the character, as RuneLite has a folder for each name. Old names that the account knows are ticked at first. If a level goes down along the way, the page warns that there may be two characters in it.

The names in the folder, and which belong together, are kept in the browser's IndexedDB until **Remove folder**. Chromium also keeps access to the folder, so the page finds new screenshots by itself, after asking again if the browser wants that. In other browsers the timeline stays, but the folder has to be chosen again to see its pictures. Nothing from the account is kept there, apart from the names of what was ticked by hand.

`apps/web/src/features/timeline/timeline.ts` works everything out, `apps/web/src/features/timeline/timeline-state.ts` holds and keeps the folder, `apps/web/src/features/timeline/timeline-sources.tsx` says whose the screenshots are for this page and Screenshots, `apps/web/src/features/screenshots/screenshots.ts` loads the account's, and `apps/web/src/routes/timeline.tsx` is the page. The map is in `apps/web/src/features/timeline/timeline-map.tsx`, inside `apps/web/src/features/timeline/timeline-journey.tsx`. Run `npm test` to test how it is read and counted.

## Sharing a timeline

**Share**, above the map, has two ways to let others see the map as it is at that moment. Later screenshots do not change it.

- **A link for now** works for up to 24 hours, such as `/timeline/link/<id>`, and needs no account. The page says that it is not verified, as anyone can write any name in their files.
- **A page that stays** is at the character's name, such as `/timeline/Zezima`. It needs an account and a proof that the character is theirs. It changes when they press **Update page** and is gone when they press **Take down**.

What was shared is what each screenshot was taken for, with what the items were worth then. The browser builds the map from that again. Folder names and old names are left out.

Pictures are only shown if **Show my pictures** is ticked, and then only those on the map that are in the account. Others get copies, never the screenshots themselves. The browser makes them and covers the chat, with private messages above it, and leaves out the title bar and RuneLite's side panel, as those show names. Press a picture in the dialog to change that, to drag boxes over anything else or to leave it out. **Use for all** does the same to every picture, apart from the boxes. The browser keeps these choices in its local storage.

`apps/web/src/features/screenshots/picture-parts.ts` finds the chat by the row of buttons below it, at any size. It found it in 1,214 of 1,216 screenshots from one player. For the others it covers where the chat should be, so look through the pictures before sharing. Names can also be elsewhere, such as above players.

The server [checks](screenshots.md#uploads) each copy like an upload, which counts towards the 200 a day, and only keeps those that pass. The question about pasted pictures is worded differently for them in `apps/web/src/features/screenshots/scan.ts`, as the covers were mistaken for one in 8 of 119 screenshots. With that wording all 119 passed, all 45 with a photo or program pasted in were still caught, and 2 of 168 pictures of other things passed, both of other games. Copies are used again until something about them changes. They are at `<user ID>/shared/` in the bucket and in the `shared_pictures` table, and are deleted with their screenshot. Those over 30 days old that no timeline shows are deleted when their owner opens the dialog.

To prove that a character is theirs, someone has to gain XP in two skills that the site picks, at most 2,000 in each and none in any other, and log out. The server compares the game's [hiscores](https://secure.runescape.com/m=hiscore_oldschool/overall) from before and after. Only someone who can play the character can do that, and nothing that a browser or plugin sends is trusted. There are 30 minutes for it, and one account can start ten checks a day, so that waiting for another player to happen to do the same gets nobody far. Characters have to be ranked in two of the skills in `apps/web/src/features/character/hiscores.ts`, and those of special worlds cannot be proved.

Names can change hands in the game. Whoever proved one last has it, and the page of whoever had it before is deleted.

Timelines are in the `ACCOUNTS` database and links in there are deleted once they expired, when the next one is made. An account can have 20 links at once, and everyone without one 100 together. To take a page down for someone, delete its row in `timelines`, or in `verified_names` to also have them prove it again.

`apps/web/src/features/timeline/timelines.server.ts` stores and checks, `apps/web/src/features/timeline/shared-timeline.ts` is what a shared timeline is written as, `apps/web/src/features/timeline/timeline-share.tsx` is the dialog, `apps/web/src/features/screenshots/choose-pictures.tsx` the pictures in it, `apps/web/src/features/screenshots/picture-copy.ts` makes the copies and `apps/web/src/features/timeline/shared-timeline-page.tsx` the page that others see.
