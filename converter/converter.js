// Converts the screenshots that Cloudflare could not. It asks the site for them,
// so nothing has to reach this computer, and any number can run at once.

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";

const site = process.env.OSRSKIT_URL ?? "https://osrskit.diarrhea.dev";
const key = readFileSync(process.env.KEY_FILE ?? "key", "utf8").trim();
const seconds = 60;
const dbLimitSeconds = 15 * 60;

// Anyone with a link for Dink can send a file, so only these two are ever opened.
sharp.block({ operation: ["VipsForeignLoad"] });
sharp.unblock({
  operation: ["VipsForeignLoadPngBuffer", "VipsForeignLoadJpegBuffer"],
});
// They are all different.
sharp.cache(false);
/** More than an 8K screen has. */
const maxPixels = 50_000_000;

async function ask(method, path, body) {
  const response = await fetch(new URL(path, site), {
    method,
    body,
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok && response.status !== 404) {
    const error = Error(
      `The site answered ${response.status} to ${method} ${path.split("/")[1]}`,
    );
    const errorCode = response.headers.get("X-OSRSKit-Error");
    if (
      errorCode === "db-limit" ||
      (response.status === 503 &&
        response.headers.get("X-OSRSKit-DB-Limit") === "1")
    )
      error.dbLimited = true;
    throw error;
  }
  return response;
}

/** The same as `convertPicture` in src/pictures.server.ts. */
async function convert(original) {
  const picture = sharp(original, { limitInputPixels: maxPixels });
  return Promise.all([
    picture.clone().webp({ quality: 90 }).toBuffer(),
    picture
      .clone()
      .resize({ width: 480, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer(),
  ]);
}

/** Whether it is converted now. */
async function handle(picture) {
  const path = "/convert/" + picture;
  const response = await ask("GET", path);
  // It was deleted, or another computer was faster.
  if (response.status === 404) return false;
  const original = Buffer.from(await response.arrayBuffer());
  let made;
  try {
    made = await convert(original);
  } catch (error) {
    console.error(`Could not read ${picture}, so it waits a day:`, error);
    await ask("DELETE", path);
    return false;
  }
  const form = new FormData();
  form.set("picture", new Blob([made[0]]), "picture.webp");
  form.set("thumbnail", new Blob([made[1]]), "thumbnail.webp");
  return (await ask("PUT", path, form)).ok;
}

/** Converts a few. Whether there may be more. */
async function work() {
  const response = await ask("POST", "/convert");
  if (!response.ok) throw Error("The site has no converters yet");
  const { pictures, batchSize } = await response.json();
  const results = await Promise.allSettled(pictures.map(handle));
  // The site hands these out again in a few minutes.
  for (const { reason } of results) if (reason) console.error(reason);
  const done = results.filter(({ value }) => value).length;
  if (done) console.log(`Converted ${done}`);
  return pictures.length === batchSize;
}

console.log(`Converting for ${site}`);
let failing = false;
for (;;) {
  let more = false;
  let waitSeconds = seconds;
  try {
    more = await work();
    if (failing) console.log("The site answers again");
    failing = false;
  } catch (error) {
    if (error?.dbLimited) waitSeconds = dbLimitSeconds;
    // Once, as it can be away for hours.
    if (!failing)
      console.error(
        `Trying again every ${waitSeconds === dbLimitSeconds ? "15 minutes" : "minute"}:`,
        error,
      );
    failing = true;
  }
  if (!more) await sleep(waitSeconds * 1000);
}
