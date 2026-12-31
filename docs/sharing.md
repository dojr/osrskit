# Sharing

**Share all** in the footer uploads a copy of the open export and creates a link to it, such as `/storage-log?share=<id>`. The link opens the Storage Log, Ships and Tidy Up as they were then, for anyone who has it. Later exports do not change it. The character's name is removed before uploading unless the box is ticked.

**Share this location**, under the sort, does the same for the location being viewed. The browser cuts the export down to that container before uploading it, so nothing else leaves the computer. A boat's cargo hold is shared without the boat itself. The link then shows that location alone, without the tabs and sidebar. Locations with nothing in them have no button, and neither does **Bank Coins**, which is part of the bank.

Shared exports are kept in a Workers KV namespace, the `SHARES` binding in `cloudflare.config.ts`, which the first deploy creates. KV deletes them after 24 hours, or sooner if a shorter time was chosen. The choices are `lifetimes` in `src/features/sharing/shares.ts`. The browser that created a link keeps a secret for it in local storage, which is the only way to delete it sooner. Deleting can take a minute to reach every Cloudflare location. The server only accepts valid exports up to 1 MB, and five new links a minute from one address. Local development keeps its own shares in `.cloudflare/state`.

Discord and other chats show a preview with the link: the location, how many items it has, what they are worth and a picture of the 32 most valuable ones. The browser sums this up when it creates the link, as the server has no time to look up prices, and it is kept beside the export. The server draws the picture itself, at `/share-image/<id>`, instead of accepting one, so that links cannot be used to publish other images. Chats keep their own copy, so a preview that was already posted may outlive the link. Links from before previews have none.

The dialog shows the same preview before anything is uploaded. **Copy image** copies it as one picture, text included, to paste into a chat instead of a link. The browser draws that one itself, so nothing is sent to the server.

`src/features/sharing/shares.server.ts` stores the exports, `src/features/sharing/shares.ts` creates and opens links, and `src/features/sharing/share-dialog.tsx` is the dialog. `src/features/sharing/share-preview.ts` sums up an export and `src/shared/item-image.ts` draws its items, for `src/features/sharing/share-image.server.ts` on the server and `src/features/sharing/share-picture.tsx` in the browser.
