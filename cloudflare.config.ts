import { bindings, defineConfig } from "cf/config";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "osrskit",
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2026-12-17",
    domains: ["osrskit.diarrhea.dev"],
    workersDev: false,
    observability: { enabled: true },
    env: {
      // Shared exports. The first deploy creates it.
      SHARES: bindings.kv(),
      // Links that one visitor can create.
      SHARE_LIMIT: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 5, period: 60 },
      }),
      // Accounts and the exports saved to them. The first deploy creates it, and
      // its tables come from migrations/.
      ACCOUNTS: bindings.d1({
        name: "osrskit-accounts",
        // The one on this computer, which `npm run db:local` adds the tables to.
        id:
          mode === "development"
            ? "00000000-0000-4000-8000-000000000001"
            : undefined,
      }),
      // The pictures of the screenshots in an account. The first deploy creates it.
      // It is private, so they are only reached through the site.
      SCREENSHOTS: bindings.r2({ name: "osrskit-screenshots" }),
      // Turns what Dink sends into the same kind of pictures.
      IMAGES: bindings.images(),
      // Checks that what people upload is of the game. It always runs at
      // Cloudflare, also for the development server.
      AI: bindings.ai({ dev: { remote: true } }),
      // Logins from one address, and what one account saves and opens, and
      // what Dink sends to one link.
      ACCOUNT_LIMIT: bindings.rateLimit({
        namespace: "1002",
        simple: { limit: 60, period: 60 },
      }),
      // From the Discord application that people log in with.
      DISCORD_CLIENT_ID: bindings.secret(),
      DISCORD_CLIENT_SECRET: bindings.secret(),
    },
  },
}));
