# Deployment

The site is a Cloudflare Worker, set up in `apps/web/cloudflare.config.ts`. Sign in once with `npx cf auth login` and `npx sentry@4.9.0 auth login`, commit your changes, then run

```sh
npm run deploy
```

This builds the site and replaces the live one straight away. Merging does not deploy. The domain's DNS record and certificate belong to the Worker, so they need no setup of their own. `apps/web/public/_headers` lets browsers keep the built assets, whose names change with their contents.

Logging in needs [secrets and database tables](accounts.md#setup). Deploying also turns on [error reports](error-reports.md).

## Go back to an earlier version

To go back to an earlier version, use **Deployments** on the Worker's page in the Cloudflare dashboard, or these. Neither touches the database or the secrets.

```sh
npx cf workers versions list --worker osrskit
npx cf workers deployments create --worker osrskit --strategy percentage --versions '[{"version_id":"<id>","percentage":100}]'
```
