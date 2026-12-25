import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [cloudflare(), tailwindcss(), tanstackStart(), react()],
  resolve: { tsconfigPaths: true },
  server: { port: 5174 },
  // The Credits page links to it.
  build: { license: { fileName: "package-licenses.txt" } },
});
