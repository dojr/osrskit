# Screenshots

[Screenshots](http://localhost:5174/screenshots) shows the pictures that RuneLite took of a character, by month and by what they were taken for. They are the ones in the account, and all of those in RuneLite's folder if it was chosen. That works without logging in and uploads nothing. Deaths are folded under each month unless their category is open or something is searched for. It opens the character that is picked on the other pages, if they have any. A character without an export, such as one from an old league, is listed here as well.

**Add screenshots** [uploads](#uploads) those that RuneLite has taken, and [Dink](dink.md) can add new ones. **Delete** on an open picture deletes it from the account, together with everything it was taken for. A character that is removed from the account keeps its screenshots and its link for Dink, and **Delete account** deletes them all.

The folder is the one that [Timeline](timeline.md) uses, so choosing it on either page is enough. **Sources** changes or removes it, and says which names are of one character. A picture that is in both the folder and the account is only there once, as the one in the account. The same goes for one that Dink sent of the same thing within a minute. Pictures in the folder are read when they are near what can be seen and dropped again after, as there can be thousands. They have a number in the page's address instead of their name, which the server would see. The site never changes or deletes anything in the folder.

The account's pictures are WebP files in a private R2 bucket, the `SCREENSHOTS` binding in `apps/web/cloudflare.config.ts`. Each is there twice, as `<user ID>/<hash>.webp` and as a thumbnail 480 pixels wide, `<user ID>/<hash>-thumb.webp`. The hash is the SHA-256 of the file that RuneLite saved or Dink sent. For uploads, the browser says what it is. `/screenshot/<hash>.webp` looks up whose session the browser has and only looks under that user, so a link to a picture does not work for anyone else. Browsers keep what they loaded for as long as the session cookie is the same.

What each was taken for is in the `screenshot_events` table, with RuneLite's time as it was written, which is on the clock of the computer that took it. One picture can have several, such as two levels at once. Those from Dink also have the tier of combat tasks and diaries, and what a death lost, which RuneLite's file names do not say. The list is loaded 2,000 at a time, the latest first, and searched in the browser. Each part shows as soon as it is there and is asked for again if the connection drops, so one that fails leaves the others in place.

`apps/web/src/features/screenshots/screenshots.server.ts` stores and serves them, `apps/web/src/features/screenshots/screenshot-list.ts` sorts them into categories, and `apps/web/src/routes/screenshots.tsx` is the page. `withFolder` in the list and `findSame` in `apps/web/src/features/timeline/timeline-events.ts` put the folder's between the account's. The development server has a bucket of its own in `apps/web/.cloudflare/state`.

## Uploads

**Add screenshots** lists what is in RuneLite's `screenshots` folder, without uploading anything. It asks for the folder if the page does not have it open. RuneLite names each file by what it was taken for, which is all that tells its folder from others. `apps/web/src/features/screenshots/runelite-screenshots.ts` reads those names, as written by its `ScreenshotPlugin`, and leaves out anything else, including other players' deaths. Someone who changed their name has a folder for each, so several can be ticked for one character.

It starts with those most worth keeping: pets, 99s, 126 combat, fire and infernal capes and the quiver, the largest quests, and drops and collection log items worth 1M or more. Drops go by what RuneLite wrote and collection log items by the guide price. RuneLite does not write what a death lost or a combat task's tier, so those are picked by hand under their own tabs. What is in the account already is left out.

An account has room for 100 uploads, apart from what Dink adds. The browser makes the WebP files, and one that cannot sends the PNG for the `IMAGES` binding to convert instead.

Before anything is stored, Cloudflare's [Clef-flash](https://developers.cloudflare.com/workers-ai/models/clef-flash/) model looks at the picture and its thumbnail through the `AI` binding. It answers the questions in `apps/web/src/features/screenshots/scan.ts` with probabilities, and `judge` there makes one of three things of them.

| Verdict  | When                                                                                                    | What happens                        |
| -------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `pass`   | The game at least 0.85, pasted at most 0.35, match at least 0.7, and photo, nudity and gore at most 0.2 | Stored                              |
| `reject` | The game at most 0.25, or photo or nudity at least 0.7                                                  | Not stored, and the browser says so |
| `review` | Anything else, and whenever the model could not answer                                                  | Stored                              |

Whoever uploaded them sees all of them. Others never do. A [timeline that was shared](timeline.md#sharing-a-timeline) shows copies of some, which are checked on their own. The verdict and scores are in the `screenshots` table. Pictures from Dink have no verdict, as only their owner sees them.

The limits are from a test on 428 pictures, set on one half and tried on the other. There, all 98 screenshots passed, and one of 108 others did, from Realm of the Mad God. All of the screenshots were from one player's computers, so other layouts may be sent to review more often. It cannot tell whose screenshot it is or whether it was edited, and offensive chat, real nudity and gore were not tested.

A check costs about $0.00007, and the free allowance is about 1,500 a day for all accounts together. One account can have 200 a day. Without any left, the rest are stored as `review`. The model always runs at Cloudflare, so the development server needs `cf auth login` for it and uses the same allowance.

`apps/web/src/features/screenshots/upload-dialog.tsx` is the window, `apps/web/src/features/screenshots/upload-shots.ts` makes and sends the pictures, and `apps/web/src/features/screenshots/uploads.server.ts` checks and stores them.
