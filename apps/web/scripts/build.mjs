// Builds the site with error reporting on, for `npm run deploy` with "production"
// and `npm run preview:sentry` with "preview". The source maps go to Sentry and not
// to the site. It uses this computer's Sentry login, and keeps nothing of it.
import { execFileSync } from "node:child_process";
import { globSync, rmSync } from "node:fs";

const org = "dj-shamblin";
const output = ".cloudflare/output/v1/workers/default";
const parts = [
  { project: "osrskit-web", files: output + "/assets" },
  { project: "osrskit-api", files: output + "/bundle" },
];

const run = (command, args, options) =>
  execFileSync(command, args, { encoding: "utf8", ...options });
const show = { stdio: "inherit" };
const sentry = (args, options) =>
  run("npx", ["--yes", "sentry@4.9.0", ...args], options);

const environment = process.argv[2];
if (environment !== "production" && environment !== "preview")
  throw Error('Say "production" or "preview"');

if (process.env.SENTRY_ENABLED === "false") {
  console.log("Building without error reporting.");
  run("npm", ["run", "build"], show);
  process.exit();
}

// The release is named after the commit, so it has to be all there is.
if (run("git", ["status", "--porcelain"]).trim())
  throw Error(
    "Commit your changes first, as reports name the commit they are of.",
  );
const release = "osrskit@" + run("git", ["rev-parse", "HEAD"]).trim();
const dist = new Date().toISOString().replace(/\D/g, "").slice(0, 14);

function dsn(project) {
  const list = ["dsn", "list", `${org}/${project}`, "--fresh", "--json"];
  const { data } = JSON.parse(sentry(list));
  const key = data.find(({ isActive }) => isActive);
  if (!key) throw Error(`${project} has no client key that is on`);
  return key.dsn;
}
const [web, api] = parts.map(({ project }) => dsn(project));

try {
  run("npm", ["run", "build"], {
    ...show,
    env: {
      ...process.env,
      SENTRY_ENABLED: "true",
      SENTRY_ENVIRONMENT: environment,
      SENTRY_RELEASE: release,
      SENTRY_DIST: dist,
      SENTRY_DSN: api,
      SENTRY_BROWSER_DSN: web,
    },
  });
  for (const { project, files } of parts) {
    const target = [`${org}/${project}`, files];
    const names = ["--release", release, "--dist", dist];
    sentry(["sourcemap", "upload", ...target, ...names, "--wait"], show);
  }
} finally {
  // Cloudflare keeps the Worker's to itself, but would serve these.
  for (const map of globSync(parts[0].files + "/**/*.map")) rmSync(map);
}
console.log(`Built ${release} (${dist}) for ${environment}.`);
