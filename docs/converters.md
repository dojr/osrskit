# Screenshot converters

Pictures from Dink that Cloudflare could not convert are kept as `<user ID>/<hash>-original`, with a time in the `waiting` column of `screenshots`. They are shown like that, also in place of the thumbnail, until a converter has made the WebP files. A converter is a computer that runs the program in `converter`. Without one they stay as they are, which only takes more room and loads slower. Uploads do not wait for a converter, as the browser still has the file.

The program asks the site for up to 10 pictures a minute, or right away while there are more, and sends back what it made of them. It only makes outgoing connections. The site gives each picture to one converter for five minutes, so any number can run at once, and what one leaves when it is switched off goes to another. One that cannot be read is left for a day. Nothing is saved on the computer. Anyone with a link for Dink can send a file, so the program only opens PNG and JPEG files, and it runs without access to the rest of the computer.

Each one has its own key. `npm run converter:key -- <name>` from the repository root writes it to `converter/key` and prints the command that adds its hash to the `converters` table, where `seen` is when it last asked. To shut one out, delete its row.

```sh
npx cf d1 query <id> --sql "SELECT name, datetime(seen / 1000, 'unixepoch') AS seen FROM converters"
npx cf d1 query <id> --sql "DELETE FROM converters WHERE name = '<name>'"
npx cf d1 query <id> --sql "SELECT count(*) AS waiting FROM screenshots WHERE waiting IS NOT NULL"
```

With Docker, use a full repository checkout, make the key there and run `docker compose -f converter/compose.yaml up -d --build` from the repository root. On Debian, such as in an LXC container on Proxmox, install Node.js 24 and put the repository in `/opt/osrskit`. Run `npm ci --omit=dev --workspace osrskit-converter` there, put the key in `/etc/osrskit-converter/key`, copy `converter/osrskit-converter.service` to `/etc/systemd/system` and run `systemctl enable --now osrskit-converter`. To update it, copy the new files and install again with the key that is there. `OSRSKIT_URL` makes it use another address than the live site.

The site's queue handler is in `apps/web/src/features/screenshots/converters.server.ts`.

## Queue regression test

Run on macOS or Linux with Node.js 24 and the project's locked dependencies.

```sh
npm ci
npm run test:screenshot-queue
```

The test applies the migrations with `cf d1 migrations apply --local` and starts the Worker with `cf dev` in a temporary directory with remote bindings disabled. It polls the actual `POST /convert` route. Local D1 traces expose each statement's `meta.rows_read`. The full poll adds the converter's authentication and `seen` update to the claim. Picture downloads and uploads are separate requests.

| Completed screenshots | Idle polls | Idle claim / full poll reads | Full batch claim / full poll reads |
| --------------------: | ---------: | ---------------------------: | ---------------------------------: |
|                   100 |         16 |                        4 / 6 |                            50 / 52 |
|                10,000 |         15 |                        4 / 6 |                            50 / 52 |

Both fixtures had a future-due row. Active polls had 12 due rows and claimed the oldest 10. In both fixtures, `EXPLAIN QUERY PLAN` used the covering `screenshots_waiting` index to select candidates and the composite primary key to update them. The test caps active claims at 50 local reads and full active polls at 52, independent of completed history.

Dropping `screenshots_waiting` in a disposable run raised idle reads to 105 for the claim and 107 for the full poll at 100 completed rows, failing the regression test.

[PR #38](https://github.com/dojr/osrskit/pull/38) reported zero claim reads across 31 idle runs. With `cf` 1.4.0 and Miniflare 5.20261217.1, the current Drizzle query and the original PR #38 SQL each reported 4 local reads for an idle claim, including when the waiting index held no entries. The test uses the observed local ceiling of 4 claim reads. Hosted D1 billing was outside this local run.

Two concurrent authenticated pollers claimed 16 distinct pictures in batches of 10 and 6. Future work kept its due time. After one lease was explicitly expired, exactly one poller reclaimed that picture. SQLite triggers injected quota and transient failures into the claim. The real converter made one request per scheduled retry, waited 15 minutes for quota and 1 minute for transient errors on the test clock, and resumed polling after each failure was removed.
