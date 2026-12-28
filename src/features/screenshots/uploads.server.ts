import { env } from "cloudflare:workers";
import { requireUser } from "../account/account.server";
import { nameKey } from "../storage/players";
import {
  convertPicture,
  isPicture,
  pictureKeys,
  storePictures,
} from "./pictures.server";
import { judge, readScores, scanModel, scanQuestions } from "./scan";
import {
  maxOriginal,
  maxPicture,
  maxThumbnail,
  maxUploads,
  webpSize,
  type UploadAbout,
  type UploadResult,
} from "./uploads";

/**
 * How many pictures are checked for one account in a day. The free allowance is
 * for all accounts together.
 */
const maxScans = 200;

/** Asks the model about a picture. Nothing if it could not answer. */
export async function scan(pictures: Uint8Array[], questions = scanQuestions) {
  try {
    // It is not in Cloudflare's types yet.
    const run = env.AI.run.bind(env.AI) as unknown as (
      model: string,
      input: object,
    ) => Promise<unknown>;
    const scores = readScores(
      await run(scanModel, {
        model: "clef-flash",
        images: pictures.map((bytes) => ({
          content_type: "image/webp",
          base64: Buffer.from(bytes).toString("base64"),
        })),
        ...questions,
      }),
    );
    if (!scores) console.error("The scan gave no scores");
    return scores;
  } catch (error) {
    // Such as when the free allowance is used up. Someone has to look instead.
    console.error("The scan failed", error);
  }
}

/** Counts a scan for today. Whether there was one left. */
export async function takeScan(user: string) {
  const day = new Date().toISOString().slice(0, 10);
  const { meta } = await env.ACCOUNTS.prepare(
    `UPDATE users SET scans = iif(scan_day = ?2, scans, 0) + 1, scan_day = ?2
     WHERE id = ?1 AND (scan_day IS NOT ?2 OR scans < ?3)`,
  )
    .bind(user, day, maxScans)
    .run();
  return meta.changes > 0;
}

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

/** What is kept, from what the browser made or else from the file itself. */
export async function readPictures(files: UploadFiles) {
  if ("original" in files) {
    const { original } = files;
    if (
      original.size > maxOriginal ||
      !isPicture(await bytesOf(original.slice(0, 8)))
    )
      throw Error("Invalid picture");
    return convertPicture(original);
  }
  if (files.picture.size > maxPicture || files.thumbnail.size > maxThumbnail)
    throw Error("Invalid picture");
  const [picture, thumbnail] = await Promise.all([
    bytesOf(files.picture),
    bytesOf(files.thumbnail),
  ]);
  const size = webpSize(picture);
  if (!size || !webpSize(thumbnail)) throw Error("Invalid picture");
  return { ...size, picture, thumbnail };
}

export type UploadFiles =
  | { picture: Blob; thumbnail: Blob }
  /** From browsers that cannot make WebP files. */
  | { original: Blob };

/** Keeps a picture from someone's computer, unless it is not of the game. */
export async function addUpload(
  about: UploadAbout,
  files: UploadFiles,
): Promise<UploadResult> {
  // On its own, so that the rest of the site goes on working meanwhile.
  const { id: user } = await requireUser("upload:");
  const { character, hash, kind, taken, title, number, value } = about;
  const uploaded =
    "SELECT count(*) FROM screenshots WHERE user_id = ?1 AND uploaded = 1";
  const known = await env.ACCOUNTS.prepare(
    `SELECT (${uploaded}) AS uploaded, EXISTS
       (SELECT 1 FROM screenshots WHERE user_id = ?1 AND hash = ?2) AS saved`,
  )
    .bind(user, hash)
    .first<{ uploaded: number; saved: number }>();

  const keys = pictureKeys(user, hash);
  const statements = [];
  // The same one can be of several things.
  if (!known?.saved) {
    if (known && known.uploaded >= maxUploads) throw Error("No room");
    const pictures = await readPictures(files);
    if (!(await takeScan(user))) throw Error("Too many today");
    const scores = await scan([pictures.picture, pictures.thumbnail]);
    const verdict = judge(scores);
    if (verdict === "reject") return "rejected";
    await storePictures(keys, pictures);
    statements.push(
      // Checked again, as others may have come in meanwhile.
      env.ACCOUNTS.prepare(
        `INSERT INTO screenshots
           (user_id, hash, width, height, uploaded, verdict, scores)
         SELECT id, ?2, ?3, ?4, 1, ?5, ?6 FROM users
         WHERE id = ?1 AND (${uploaded}) < ?7 ON CONFLICT DO NOTHING`,
      ).bind(
        user,
        hash,
        pictures.width,
        pictures.height,
        verdict,
        scores ? JSON.stringify(scores) : null,
        maxUploads,
      ),
    );
  }
  const saved =
    "EXISTS (SELECT 1 FROM screenshots WHERE user_id = ?1 AND hash = ?2)";
  const results = await env.ACCOUNTS.batch([
    ...statements,
    env.ACCOUNTS.prepare(
      `INSERT INTO characters (id, user_id, key, name)
       SELECT ?3, ?1, ?4, ?5 WHERE ${saved} ON CONFLICT DO NOTHING`,
    ).bind(user, hash, crypto.randomUUID(), nameKey(character), character),
    env.ACCOUNTS.prepare(
      `INSERT INTO screenshot_events
         (character_id, kind, taken, title, user_id, hash, number, value)
       SELECT id, ?3, ?4, ?5, ?1, ?2, ?6, ?7 FROM characters
       WHERE user_id = ?1 AND key = ?8 AND ${saved} ON CONFLICT DO NOTHING`,
    ).bind(user, hash, kind, taken, title, number, value, nameKey(character)),
    env.ACCOUNTS.prepare(`SELECT ${saved} AS saved`).bind(user, hash),
  ]);
  if (!(results.at(-1)!.results as { saved: number }[])[0].saved) {
    // Nothing lists it, so nothing could delete it later.
    await env.SCREENSHOTS.delete(keys);
    throw Error("No room");
  }
  return "saved";
}
