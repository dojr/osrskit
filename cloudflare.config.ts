import { bindings, defineConfig } from "cf/config";

export default defineConfig({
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
    },
  },
});
