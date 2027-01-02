# Dink

The [Dink](https://github.com/pajlads/DinkPlugin) plugin sends a screenshot to a webhook when something happens in the game. **Screenshots from Dink**, in **Account**, creates a link for a character, `/dink/<token>`, and an account can have three. **Copy settings** copies settings for Dink's `::dinkimport` command, which add the link and turn on what is worth a picture. They are `dinkSettings` in `apps/web/src/features/account/dink.ts`, with the names from Dink's `DinkPluginConfig`. Players who already use Dink add the link to **Primary Webhook URLs** instead, so that the rest stays as it is. An override URL for an event replaces the primary ones, so the link has to be added there too.

Dink sends everyone who plays with the same settings to every link, so each only takes its own character. The first message goes by their name, and later ones by Dink's ID for them, which stays the same when the name changes. Leagues and other seasonal worlds are left out, as Dink does not say which one it was. Levels, collection log items, pets, quests, clues, kill counts, drops, deaths, combat tasks and diaries are kept, if they come with a picture. A drop is listed as its most valuable stack.

Dink sends PNG or JPEG files of up to 8 MB, which the `IMAGES` binding turns into the same WebP files as the others. That is two transformations for each picture, and the first 5,000 a month are free, for all accounts together. After that they fail, and the picture is kept as it came for the [converters](converters.md). Dink can add up to 300 pictures to an account, and later ones are skipped until some are deleted. That limit is in `apps/web/src/features/account/dink.ts`. Dink does not send the time, so it is when the picture arrived, in the time zone of the browser that created the link.

Dink tries again after any error, so what is left out on purpose is answered with 204. A picture is only kept once, however often it is sent. The link is all it takes to add pictures, and it cannot do anything else. **Delete** stops it from working. What it sends cannot be verified, as anyone can send whatever they like to their own link.

`apps/web/src/features/account/dink.server.ts` creates links and takes what is sent to them, `apps/web/src/features/account/dink.ts` reads it, and `apps/web/src/features/account/dink-section.tsx` is the part of the dialog. To try it without the game, send a form like Dink's.

```sh
curl http://localhost:5174/dink/<token> -F file=@screenshot.png \
  -F 'payload_json={"type":"LEVEL","playerName":"<name>","extra":{"levelledSkills":{"Magic":99}}}'
```
