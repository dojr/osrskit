import { dirname, relative, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Drops the fonts embedded in osrs.css, as they hold up the first paint and two
 * are never used. src/style.css loads the others as files, which leaves osrs.css
 * as it comes from the registry.
 */
const dropEmbeddedFonts = (): Plugin => ({
  name: "drop-embedded-fonts",
  // After Tailwind has put the imported stylesheets into one.
  enforce: "pre",
  transform: {
    filter: { id: /\/src\/style\.css$/ },
    handler(css) {
      // Builds are minified by now, which takes the quotes away.
      const rest = css.replace(
        /@font-face\s*\{[^}]*url\(["']?data:font[^}]*\}/g,
        "",
      );
      if (rest.includes("data:font"))
        this.error("osrs.css still embeds a font");
      return rest;
    },
  },
});

/** How the browser reports errors, which scripts/build.mjs turns on. */
const sentry = process.env.SENTRY_ENABLED === "true" && {
  dsn: process.env.SENTRY_BROWSER_DSN,
  environment: process.env.SENTRY_ENVIRONMENT,
  release: process.env.SENTRY_RELEASE,
  dist: process.env.SENTRY_DIST,
};

/** Names a file as in the repository, without the folder that is in. */
const sourceName = (source: string, map: string) =>
  relative(import.meta.dirname, resolve(dirname(map), source))
    // Worktrees and tests can have their packages elsewhere.
    .replace(/^.*(?=\bnode_modules\/)/, "")
    .replace(/^(\.\.\/)+.*\//, "");

export default defineConfig({
  define: {
    __SENTRY__: JSON.stringify(sentry || null),
    // Only in the Worker's files, as nothing else mentions it.
    __SENTRY_DSN__: JSON.stringify((sentry && process.env.SENTRY_DSN) || ""),
  },
  plugins: [
    cloudflare(),
    tailwindcss(),
    dropEmbeddedFonts(),
    tanstackStart(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  resolve: { tsconfigPaths: true },
  server: { port: 5174 },
  build: {
    // For scripts/build.mjs, which sends them to Sentry and takes them out.
    sourcemap: sentry ? "hidden" : undefined,
    // The Credits page links to it.
    license: { fileName: "package-licenses.txt" },
    // Small ones too, so that they can be preloaded.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    // Leaves out OSRS UI's sprites that are not used, which is most of them.
    rolldownOptions: {
      treeshake: { manualPureFunctions: ["createSprite"] },
      output: { sourcemapPathTransform: sourceName },
    },
  },
});
