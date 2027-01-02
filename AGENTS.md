# OSRSKit

Use Node 24 and npm. Before changing accounts, uploads, deployment or Sentry, read its page in `docs/`, which the README lists. Put feature details there and keep the README short. The production target is Cloudflare Workers with the Vite plugin. Use local bindings for checks. Deployment is a separate operation.

## Issue implementation

When leading an issue, Codex defines the scope, architecture and acceptance criteria. Unless the user directs otherwise, delegate implementation and testing to GPT-6 Luna through OpenCode (`openrouter/openai/gpt-6-luna`). Send review findings back to Luna for fixes. Codex reviews the diff, independently verifies the result and manages the PR. If Luna is unavailable, ask before switching models.

## Follow the data

- Trace routes through their loaders, query options, server functions and raw HTTP consumers. Keep shareable navigation in Router search state. Keep server data, retries and cache invalidation in TanStack Query. Zustand and IndexedDB hold browser-owned state such as linked files.
- Keep request state isolated during SSR. Reuse the browser QueryClient. A Worker may serve unrelated users in the same isolate.
- Classify failures in `apps/web/src/shared/server-error.ts`. Check `apps/web/src/start.ts` and `apps/web/src/shared/query-client.ts` before introducing error state. Test both isolated failures and service outages, including image probes and uploads if affected.
- Validate untrusted inputs at the server boundary and enforce resource ownership there. Use the Drizzle schema in `apps/web/src/db` and additive D1 migrations. Keep local exports private unless the user explicitly shares them.
- Preserve the Sentry allowlist. Keep file names, player data, URLs and credentials out of reports. Check the converter protocol when changing screenshot storage or queue behavior.

## Verify

Run `npm ci` on a clean checkout, then `npm run check`. The build generates routes and binding types before typechecking and linting. Run `npm run test:screenshot-queue` for local D1 and converter changes. For reporting or SSR changes install Firefox with `npx playwright-core install firefox` and run `npm run test:sentry`. Test file handling in the browser, including navigation while work is pending.

## TypeScript checks

Keep strict mode on. The app enables override and switch fallthrough checks. Fleet's new-project settings for indexed access, optional properties, implicit returns and unsafe values still require migration here. Keep the generated route tree out of lint. The promise rules allow Node test registration and React event attributes. Check any new asynchronous callback for how failures reach the user or error reporting.
