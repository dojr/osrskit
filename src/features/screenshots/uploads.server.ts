import { env } from "cloudflare:workers";
import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { characters, db, screenshotEvents, screenshots, users } from "../../db";
import { refusal } from "../../monitoring/faults";
import { recovered, reportOutage } from "../../monitoring/report.server";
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
    if (!scores) throw Error("The scan gave no scores");
    recovered("picture-scan");
    return scores;
  } catch (error) {
    // Such as when the free allowance is used up. Someone has to look instead.
    reportOutage("picture-scan", error, {
      surface: "handled",
      operation: "scan",
    });
    console.error("The scan failed", error);
  }
}

/** Counts a scan for today. Whether there was one left. */
export async function takeScan(user: string) {
  const day = new Date().toISOString().slice(0, 10);
  const { meta } = await db()
    .update(users)
    .set({
      scans: sql`iif(${users.scanDay} = ${day}, ${users.scans}, 0) + 1`,
      scanDay: day,
    })
    .where(
      and(
        eq(users.id, user),
        sql`(${users.scanDay} IS NOT ${day} OR ${users.scans} < ${maxScans})`,
      ),
    );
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
      throw refusal("Invalid picture");
    return convertPicture(original);
  }
  if (files.picture.size > maxPicture || files.thumbnail.size > maxThumbnail)
    throw refusal("Invalid picture");
  const [picture, thumbnail] = await Promise.all([
    bytesOf(files.picture),
    bytesOf(files.thumbnail),
  ]);
  const size = webpSize(picture);
  if (!size || !webpSize(thumbnail)) throw refusal("Invalid picture");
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
  const database = db();
  const uploaded = sql`SELECT count(*) FROM ${screenshots}
    WHERE ${screenshots.userId} = ${user} AND ${screenshots.uploaded} = 1`;
  const saved = sql`EXISTS (SELECT 1 FROM ${screenshots}
    WHERE ${screenshots.userId} = ${user} AND ${screenshots.hash} = ${hash})`;
  const [known] = await database
    .select({
      uploaded: sql<number>`(${uploaded})`,
      saved: sql<number>`${saved}`,
    })
    .from(sql`(SELECT 1)`);

  const keys = pictureKeys(user, hash);
  const statements: BatchItem<"sqlite">[] = [];
  // The same one can be of several things.
  if (!known?.saved) {
    if (known && known.uploaded >= maxUploads) throw refusal("No room");
    const pictures = await readPictures(files);
    if (!(await takeScan(user))) throw refusal("Too many today");
    const scores = await scan([pictures.picture, pictures.thumbnail]);
    const verdict = judge(scores);
    if (verdict === "reject") return "rejected";
    await storePictures(keys, pictures);
    statements.push(
      // Checked again, as others may have come in meanwhile.
      database
        .insert(screenshots)
        .select(
          sql`SELECT ${users.id}, ${hash}, ${pictures.width}, ${pictures.height},
              0, 1, ${verdict}, ${scores ? JSON.stringify(scores) : null}, NULL
            FROM ${users}
            WHERE ${users.id} = ${user} AND (${uploaded}) < ${maxUploads}`,
        )
        .onConflictDoNothing(),
    );
  }
  const [first, ...rest]: BatchItem<"sqlite">[] = [
    ...statements,
    database
      .insert(characters)
      .select(
        sql`SELECT ${crypto.randomUUID()}, ${user}, ${nameKey(character)}, ${character}
          WHERE ${saved}`,
      )
      .onConflictDoNothing(),
    database
      .insert(screenshotEvents)
      .select(
        sql`SELECT ${characters.id}, ${kind}, ${taken}, ${title},
            ${user}, ${hash}, ${number}, ${value}, NULL
          FROM ${characters}
          WHERE ${characters.userId} = ${user}
            AND ${characters.key} = ${nameKey(character)}
            AND ${saved}`,
      )
      .onConflictDoNothing(),
    database.select({ saved: sql<number>`${saved}` }).from(sql`(SELECT 1)`),
  ];
  const results = await database.batch([first, ...rest]);
  const [check] = results.at(-1) as { saved: number }[];
  if (!check?.saved) {
    // Nothing lists it, so nothing could delete it later.
    await env.SCREENSHOTS.delete(keys);
    throw refusal("No room");
  }
  return "saved";
}
