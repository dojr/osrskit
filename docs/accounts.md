# Accounts

**Log in** at the top right logs in with Discord. **Account** then lists every character that is open, and **Save** beside one uploads its export. Each character has a single export in an account, which later ones replace, and an account has up to 30 characters. Special worlds such as Deadman count as another character, as they do in the list. Characters that are not saved stay in the browser, as do loot and favourites.

Logging in on another device opens the saved characters there. The newest export wins on both sides: a page that reads a newer one from its file saves it, and one that has an older one replaces it. Pages look for changes every five minutes and when they are shown again. A character that was removed on one device is not saved again by another. Logging out closes the characters that only came from the account, and **Delete account** deletes everything at once.

A character who changes their name in the game shows up as someone new. **New name** beside them asks who they were, and then their export replaces the one saved under the old name. The account lists their old names from then on. Each saved character has an ID that stays the same, and whatever else is kept for them goes by that. An old name only stands for them until the new one was first exported, as another player can take it.

What a player tells the [planner](planner.md#answers) about a character is kept with their export. It moves along with a new name, and **Remove** deletes it. **Local MCP access**, in **Account**, creates up to five read-only personal API tokens so the [local MCP server](mcp.md) can read saved planner answers from `GET /api/planner/answers?character=<name>`. Only the SHA-256 hash of each token is kept in the database, each secret is shown once, and revoking one stops it right away.

Accounts are kept in a D1 database, the `ACCOUNTS` binding in `apps/web/cloudflare.config.ts`, with its tables in `apps/web/migrations`. It has Discord's user ID and display name, the characters with their old names, exports and answers for the planner, and hashes of the session tokens and personal API tokens. [Screenshots](screenshots.md) and the links for [Dink](dink.md) have their own tables, and their pictures are in a bucket. Discord is only asked for `identify`, and its own token is dropped after reading those two. Sessions last 90 days, in a cookie that scripts and other sites cannot use. TanStack Start refuses calls to the server from other origins by default.

`apps/web/src/features/account/account.server.ts` logs in and stores, `apps/web/src/features/account/account.ts` keeps the browser and the account the same, with the rules for that in `apps/web/src/features/account/account-sync.ts`, and `apps/web/src/features/account/account-dialog.tsx` is the dialog.

## Setup

Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under **OAuth2**, copy the client ID and secret, and add these redirects.

```text
https://osrskit.diarrhea.dev/auth/callback
http://localhost:5174/auth/callback
```

For local development, put both in `apps/web/.dev.vars`, which Git ignores, and create the tables. The database is in `apps/web/.cloudflare/state`. The preview has its own without tables, so accounts only work in the development server.

```sh
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
```

```sh
npm run db:local
```

For the live site, add both as secrets to the `osrskit` Worker before deploying, in the Cloudflare dashboard under **Settings**, then **Variables and Secrets**. The first deploy creates the database and the bucket for [screenshots](screenshots.md). Then find its ID and create the tables. Logging in fails until that is done, while the rest of the site works.

```sh
cd apps/web
npx cf d1 list --name osrskit-accounts
npx cf d1 migrations apply <id>
```

Run the last command again whenever `apps/web/migrations` has a new file, before deploying the code that needs it.
