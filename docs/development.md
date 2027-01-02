# Development

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

The root commands run the web workspace in `apps/web`. If you previously ran the site from the repository root, move your local `.dev.vars` into `apps/web`. Local bindings use `apps/web/.cloudflare/state`. Run `npm run db:local` to initialize a fresh local database. The root MCP command still resolves relative file arguments from the repository root.

Open the [Storage Log](http://localhost:5174/storage-log) or use the address Vite prints. Run `npm run build` for the production build and TypeScript check, then `npm run preview` to preview it. The development server and the preview both use Cloudflare's Workers runtime, as the live site does. Logging in needs [some setup](accounts.md#setup) first.

## Checks

| Command                         | What it does                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm run check`                 | Builds, typechecks, lints and runs the unit tests                                                        |
| `npm run test:screenshot-queue` | Tests the [screenshot converter queue](converters.md#queue-regression-test) with a local database        |
| `npm run test:sentry`           | Tests [error reports](error-reports.md) in Firefox, which `npx playwright-core install firefox` installs |

GitHub runs all three on every pull request.

## Plugin development

The RuneLite companion lives in a separate project called `osrskit-plugin`. Use JDK 17 with `JAVA_HOME` set to your JDK directory. With the two repositories in sibling folders, run these commands from this repository root in a separate terminal while Vite is running.

```sh
cd ../osrskit-plugin
./gradlew build
./gradlew run
```

This launches a separate RuneLite development client with OSRSKit loaded. It uses the regular RuneLite data directory by default.

## Design

The interface is built with [OSRS UI](https://osrsui.com) and follows its [Collection Log recipe](https://osrsui.com/recipes/collection-log). `apps/web/src/components/ui`, `apps/web/src/lib` and `apps/web/src/styles/osrs.css` come from its shadcn registry. From `apps/web`, add a component with `npx shadcn@latest add https://osrsui.com/r/<name>.json`. Keep local changes in `apps/web/src/style.css` so components can be reinstalled.

`apps/web/vite.config.ts` leaves out what the site does not use from OSRS UI. Sprites that nothing refers to are dropped, and so are the fonts embedded in `osrs.css`. The three fonts in use are files in `apps/web/src/fonts` instead, so the browser can load them beside the stylesheet. To use another of its fonts, add the file there and an `@font-face` to `apps/web/src/style.css`.

`--osrs-px` in `apps/web/src/style.css` is the size of one game pixel. Sizes are multiples of it, and it must land on whole device pixels to keep sprites and text crisp.

## FAQ page

[FAQ](http://localhost:5174/faq) explains the site to players, including how browsers differ, and marks the row for the visitor's own browser. It and Credits are linked at the bottom of every page, in `apps/web/src/shared/shell.tsx`, and the other pages beside the logo. The logo, `apps/web/src/shared/logo.tsx`, has its own copy of `apps/web/public/vault.svg` to open the lid. Update `apps/web/src/routes/faq.tsx` when any of that changes.

## Credits and licenses

Created using intellectual property belonging to Jagex Limited under the terms of [Jagex's Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy). This content is not endorsed by or affiliated with Jagex.

The policy requires that wording in plain sight, so `apps/web/src/shared/shell.tsx` shows it on every page. The [Credits](http://localhost:5174/credits) page names everyone whose work the site uses, including [OSRS UI](https://osrsui.com) by [Austin Robinson](https://github.com/austinmrobinson). `apps/web/public/licenses.txt` has the licenses of copied and adapted code and data, so add to both when you use something new. `npm run build` lists the bundled packages' licenses in `package-licenses.txt`.
