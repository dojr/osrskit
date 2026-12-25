import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "osrskit",
    entrypoint: "@tanstack/react-start/server-entry",
    compatibilityDate: "2026-12-17",
    domains: ["osrskit.diarrhea.dev"],
    workersDev: false,
    observability: { enabled: true },
  },
});
