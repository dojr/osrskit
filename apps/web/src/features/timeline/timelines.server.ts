import { env } from "cloudflare:workers";
import { and, eq, gt, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
import {
  characters,
  db,
  nameChecks,
  screenshots,
  sharedPictures,
  timelinePictures,
  timelines,
  verifiedNames,
  type Database,
} from "../../db";
import { readSent, refusal } from "../../monitoring/faults";
import { requireUser, sessionUser } from "../account/account.server";
import {
  compareXp,
  pickSkills,
  readFound99s,
  readHiscores,
  readMaxed,
  skillsAt99,
  type SkillXp,
} from "../character/hiscores";
import { nameKey } from "../storage/players";
import { copyKeys, storePictures } from "../screenshots/pictures.server";
import { copyQuestions, judge } from "../screenshots/scan";
import {
  isPictureId,
  readTimeline,
  timelinePictureUrl,
} from "./shared-timeline";
import { isLookedUp } from "./timeline";
import { newId } from "../sharing/shares.server";
import { lifetimes, type NewShare } from "../sharing/shares";
import type {
  CheckAnswer,
  Copy,
  FoundTimeline,
  MaxedLookup,
  NameCheck,
  NewCheck,
  OwnPage,
} from "./timelines";
import {
  readPictures,
  scan,
  takeScan,
  type UploadFiles,
} from "../screenshots/uploads.server";

// ---------- Copies of pictures ----------

/** How long copies that are on no timeline are kept, to use them again. */
const unusedFor = 30 * 24 * 60 * 60_000;

/** The copies that there are already, which need not be made again. */
export async function listCopies(): Promise<Copy[]> {
  const { id: user } = await requireUser();
  const database = db();
  const unused = await database
    .select({ id: sharedPictures.id })
    .from(sharedPictures)
    .where(
      and(
        eq(sharedPictures.userId, user),
        lt(sharedPictures.made, Date.now() - unusedFor),
        sql`NOT EXISTS (SELECT 1 FROM ${timelinePictures}
          WHERE ${timelinePictures.pictureId} = ${sharedPictures.id})`,
      ),
    )
    .limit(200);
  if (unused.length) {
    await env.SCREENSHOTS.delete(
      unused.flatMap(({ id }) => copyKeys(user, id)),
    );
    await database
      .delete(sharedPictures)
      .where(
        sql`${sharedPictures.id} IN (SELECT value FROM json_each(${JSON.stringify(unused.map(({ id }) => id))}))`,
      );
  }
  return database
    .select({
      id: sharedPictures.id,
      hash: sharedPictures.hash,
      edits: sharedPictures.edits,
    })
    .from(sharedPictures)
    .where(eq(sharedPictures.userId, user));
}

/**
 * Keeps a copy of a screenshot that others may see, as the browser made it. It is
 * checked as if it was new, as it can be of anything. Says its ID, or null if the
 * check was not sure that it is fine for everyone.
 */
export async function addCopy(
  { hash, edits }: Omit<Copy, "id">,
  files: UploadFiles,
) {
  const { id: user } = await requireUser("upload:");
  const database = db();
  const [saved] = await database
    .select({ exists: sql<number>`1` })
    .from(screenshots)
    .where(and(eq(screenshots.userId, user), eq(screenshots.hash, hash)))
    .limit(1);
  if (!saved) throw refusal("Invalid request");
  const pictures = await readPictures(files);
  if (!(await takeScan(user))) throw refusal("Too many today");
  const scores = await scan(
    [pictures.picture, pictures.thumbnail],
    copyQuestions,
  );
  // Not the picture's fault, so it can be tried again.
  if (!scores) throw refusal("Not checked");
  if (judge(scores) !== "pass") return null;
  const id = newId();
  await storePictures(copyKeys(user, id), pictures);
  await database.insert(sharedPictures).values({
    id,
    userId: user,
    hash,
    edits,
    made: Date.now(),
  });
  return id;
}

// ---------- Sharing ----------

/** How many links can work at once, for one account and for all without one. */
const maxLinks = 20;
const maxAnonymous = 100;

type Kept = {
  id: string;
  user: string | null;
  key?: string;
  link?: { expires: number; secret: string };
  name?: string;
  text: string;
  cover?: string;
};
/** What adds a timeline and the copies of pictures in it. */
function keep(
  database: Database,
  { id, user, key, link, name, text, cover }: Kept,
) {
  // Throws, so that nothing else can be kept here.
  const { shots } = readSent(() => readTimeline(text));
  const taken = shots.filter(([, kind]) => !isLookedUp({ kind }));
  const pictures = new Set(
    shots.flatMap(([, , , , , , picture]) => picture ?? []),
  );
  const expires = link?.expires ?? null;
  return [
    database.insert(timelines).select(
      sql`SELECT ${id}, ${user}, ${key ?? null}, ${expires},
          ${link?.secret ?? null}, ${name ?? null}, ${Date.now()},
          ${taken.length}, ${new Set(taken.map(([when]) => when.slice(0, 10))).size},
          ${cover && pictures.has(cover) ? cover : null}, ${text}
        WHERE ${expires} IS NULL OR (SELECT count(*) FROM ${timelines}
          WHERE ${timelines.userId} IS ${user}
            AND ${timelines.expires} IS NOT NULL) < ${user ? maxLinks : maxAnonymous}`,
    ),
    database.insert(timelinePictures).select(
      sql`SELECT ${id}, ${sharedPictures.id} FROM ${sharedPictures}
        WHERE ${sharedPictures.userId} = ${user}
          AND ${sharedPictures.id} IN (SELECT value FROM json_each(${JSON.stringify([...pictures])}))
          AND EXISTS (SELECT 1 FROM ${timelines} WHERE ${timelines.id} = ${id})`,
    ),
  ] as const;
}

/** Keeps a timeline that anyone with its link can see for so many minutes. */
export async function createLink({
  minutes,
  ...shared
}: Pick<Kept, "text" | "name" | "cover"> & {
  minutes: number;
}): Promise<NewShare> {
  if (!lifetimes.includes(minutes)) throw refusal("Invalid request");
  const { success } = await env.SHARE_LIMIT.limit({
    key: getRequestHeader("CF-Connecting-IP") ?? "",
  });
  if (!success) throw refusal("Too many links");
  const user = await sessionUser();
  const link = {
    id: newId(),
    secret: crypto.randomUUID(),
    expires: Date.now() + minutes * 60_000,
  };
  const database = db();
  const [, { meta }] = await database.batch([
    database.delete(timelines).where(lte(timelines.expires, Date.now())),
    ...keep(database, {
      ...shared,
      id: link.id,
      user: user?.id ?? null,
      link,
    }),
  ]);
  if (!meta.changes) throw refusal("Too many links");
  return link;
}

/** Deletes a link, if this is who made it. */
export async function deleteLink({ id, secret }: Omit<NewShare, "expires">) {
  await db()
    .delete(timelines)
    .where(and(eq(timelines.id, id), eq(timelines.secret, secret)));
}

/** Puts a timeline at the address of a name that is proved to be theirs. */
export async function publish({
  name,
  text,
  cover,
}: Pick<Kept, "text" | "cover"> & { name: string }) {
  const { id: user } = await requireUser();
  const key = nameKey(name);
  const database = db();
  const [proved] = await database
    .select({ name: verifiedNames.name })
    .from(verifiedNames)
    .where(and(eq(verifiedNames.key, key), eq(verifiedNames.userId, user)))
    .limit(1);
  if (!proved) throw refusal("Not verified");
  await database.batch([
    database.delete(timelines).where(eq(timelines.key, key)),
    // A new ID, so that no browser has anything left of the one before.
    ...keep(database, {
      id: newId(),
      user,
      key,
      name: proved.name,
      text,
      cover,
    }),
  ]);
  return readOwnPage(name);
}

export async function unpublish(name: string) {
  const { id } = await requireUser();
  await db()
    .delete(timelines)
    .where(and(eq(timelines.key, nameKey(name)), eq(timelines.userId, id)));
  return readOwnPage(name);
}

/** What there is of a page for a name, for whoever may publish it. */
export async function readOwnPage(name: string): Promise<OwnPage> {
  const { id } = await requireUser();
  const key = nameKey(name);
  const database = db();
  const [[page], [open]] = await database.batch([
    database
      .select({ made: timelines.made })
      .from(verifiedNames)
      .leftJoin(timelines, eq(timelines.key, verifiedNames.key))
      .where(and(eq(verifiedNames.key, key), eq(verifiedNames.userId, id))),
    database
      .select({ skills: nameChecks.skills, until: nameChecks.until })
      .from(nameChecks)
      .where(
        and(
          eq(nameChecks.userId, id),
          eq(nameChecks.key, key),
          gt(nameChecks.until, Date.now()),
        ),
      ),
  ]);
  return {
    verified: !!page,
    published: page?.made ?? undefined,
    check: open && { skills: JSON.parse(open.skills), until: open.until },
  };
}

// ---------- Seeing them ----------

const works = (now: number) =>
  or(isNull(timelines.expires), gt(timelines.expires, now));

/** A timeline by its ID or whose page it is, without what is on it. */
export async function findTimeline(
  by: { id: string } | { name: string },
): Promise<FoundTimeline | null> {
  const [found] = await db()
    .select({
      id: timelines.id,
      name: timelines.name,
      verified: sql<number>`${timelines.key} IS NOT NULL`,
      made: timelines.made,
      expires: timelines.expires,
      shots: timelines.shots,
      days: timelines.days,
      cover: timelines.cover,
      pictures: sql<string>`(SELECT json_group_array(${timelinePictures.pictureId})
        FROM ${timelinePictures}
        WHERE ${timelinePictures.timelineId} = ${timelines.id})`,
    })
    .from(timelines)
    .where(
      and(
        "id" in by
          ? eq(timelines.id, by.id)
          : eq(timelines.key, nameKey(by.name)),
        works(Date.now()),
      ),
    )
    .limit(1);
  if (!found) return null;
  const pictures: string[] = JSON.parse(found.pictures);
  return {
    ...found,
    verified: !!found.verified,
    pictures,
    // It may have been deleted since. Chats need the whole address.
    cover:
      found.cover && pictures.includes(found.cover)
        ? getRequestUrl().origin + timelinePictureUrl(found.id, found.cover)
        : null,
  };
}

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
/** They never change, but they can be taken away again. */
const shared = {
  "Cache-Control": "public, max-age=300",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

/** What is on a timeline, as `src/shared-timeline.ts` writes it. */
export async function timelineText(id: string) {
  const [row] = await db()
    .select({ text: timelines.text })
    .from(timelines)
    .where(and(eq(timelines.id, id), works(Date.now())))
    .limit(1);
  return !row
    ? notFound()
    : new Response(row.text, {
        headers: { ...shared, "Content-Type": "application/json" },
      });
}

/** The copy of a picture on a timeline, or its thumbnail. */
export async function timelinePicture(id: string, file: string) {
  const [, name, small] = /^([\w-]{16})(-thumb)?\.webp$/.exec(file) ?? [];
  if (!isPictureId(name)) return notFound();
  const [row] = await db()
    .select({ userId: sharedPictures.userId })
    .from(timelinePictures)
    .innerJoin(timelines, eq(timelines.id, timelinePictures.timelineId))
    .innerJoin(
      sharedPictures,
      eq(sharedPictures.id, timelinePictures.pictureId),
    )
    .where(
      and(
        eq(timelinePictures.timelineId, id),
        works(Date.now()),
        eq(timelinePictures.pictureId, name),
      ),
    )
    .limit(1);
  const picture =
    row &&
    (await env.SCREENSHOTS.get(copyKeys(row.userId, name)[small ? 1 : 0]));
  return picture
    ? new Response(picture.body, {
        headers: {
          ...shared,
          "Content-Type": "image/webp",
          "Content-Length": String(picture.size),
        },
      })
    : notFound();
}

// ---------- Proving that a character is theirs ----------

/** How long there is to gain the XP. */
const checkFor = 30 * 60_000;
/** How many checks one account can start in a day. */
const maxChecks = 10;

/** How often to ask the hiscores, which answer 502 to about a third. */
const maxAsks = 5;

/** What a player has on the hiscores, or null if they are not on there. */
async function askHiscores(name: string) {
  const signal = AbortSignal.timeout(15_000);
  for (let asked = 1; ; asked++) {
    const response = await fetch(
      "https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?" +
        new URLSearchParams({ player: name }),
      { headers: { "User-Agent": "Mozilla/5.0 (compatible)" }, signal },
    );
    if (response.ok) return readHiscores(await response.json());
    await response.body?.cancel();
    if (response.status === 404) return null;
    if (response.status < 500 || asked === maxAsks)
      throw refusal(`The hiscores answered ${response.status}`);
    await new Promise((done) => setTimeout(done, 1_000));
  }
}

/** What another site says of a player, or null if it does not know them. */
async function askSite(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible)" },
    signal: AbortSignal.timeout(5_000),
  });
  if (response.ok) return response.json();
  await response.body?.cancel();
  if (response.status === 404) return null;
  throw refusal(`${new URL(url).hostname} answered ${response.status}`);
}

/** When RuneProfile's plugin saw someone max, as again after Sailing came out. */
async function askRuneProfile(name: string) {
  const answer = await askSite(
    `https://api.runeprofile.com/v1/accounts/${encodeURIComponent(name)}/activities?activityTypes=maxed`,
  );
  return answer ? readMaxed(answer) : [];
}

/** Only whoever is in their account can be looked up. */
async function requireTheirs(name: string) {
  const { id } = await requireUser();
  const [theirs] = await db()
    .select({ exists: sql<number>`1` })
    .from(characters)
    .where(and(eq(characters.userId, id), eq(characters.key, nameKey(name))))
    .limit(1);
  if (!theirs) throw refusal("Not in the account");
}

/**
 * When a character in the account maxed. If only the hiscores know them, it is
 * which skills are at 99 by now, and null if those do not either.
 */
export async function lookUpMaxed(name: string): Promise<MaxedLookup> {
  await requireTheirs(name);
  const when = await askRuneProfile(name).catch(() => []);
  if (when.length) return { when };
  const player = await askHiscores(name);
  return player && { at99: skillsAt99(player.xp) };
}

/** Around when a character in the account got their 99s, as Wise Old Man saw it. */
export async function lookUp99s(name: string) {
  await requireTheirs(name);
  const answer = await askSite(
    `https://api.wiseoldman.net/v2/players/${encodeURIComponent(name)}/achievements`,
  );
  return answer ? readFound99s(answer) : [];
}

/** Picks what someone has to gain XP in to prove that a character is theirs. */
export async function startCheck(name: string): Promise<NewCheck> {
  const { id } = await requireUser();
  const day = new Date().toISOString().slice(0, 10);
  const database = db();
  const [existing] = await database
    .select({ tries: nameChecks.tries })
    .from(nameChecks)
    .where(and(eq(nameChecks.userId, id), eq(nameChecks.day, day)))
    .limit(1);
  if (existing && existing.tries >= maxChecks) return { result: "too-many" };
  const player = await askHiscores(name);
  if (!player) return { result: "unknown" };
  const skills = pickSkills(player.xp);
  if (!skills) return { result: "unranked" };
  const check: NameCheck = { skills, until: Date.now() + checkFor };
  const key = nameKey(name);
  const skillsJson = JSON.stringify(skills);
  const xpJson = JSON.stringify(player.xp);
  const { meta } = await database
    .insert(nameChecks)
    .values({
      userId: id,
      key,
      skills: skillsJson,
      xp: xpJson,
      until: check.until,
      day,
      tries: 1,
    })
    .onConflictDoUpdate({
      target: nameChecks.userId,
      set: {
        key,
        skills: skillsJson,
        xp: xpJson,
        until: check.until,
        tries: sql`iif(${nameChecks.day} = ${day}, ${nameChecks.tries}, 0) + 1`,
        day,
      },
      setWhere: or(ne(nameChecks.day, day), lt(nameChecks.tries, maxChecks)),
    });
  return meta.changes ? { result: "started", check } : { result: "too-many" };
}

/** Looks whether they did, and then has the name be theirs. */
export async function finishCheck(name: string): Promise<CheckAnswer> {
  const { id } = await requireUser();
  const key = nameKey(name);
  const database = db();
  const [check] = await database
    .select({ skills: nameChecks.skills, xp: nameChecks.xp })
    .from(nameChecks)
    .where(
      and(
        eq(nameChecks.userId, id),
        eq(nameChecks.key, key),
        gt(nameChecks.until, Date.now()),
      ),
    )
    .limit(1);
  if (!check) return { result: "late" };
  const player = await askHiscores(name);
  if (!player) return { result: "unknown" };
  const before: SkillXp = JSON.parse(check.xp);
  const gained = compareXp(JSON.parse(check.skills), before, player.xp);
  // It cannot be made up for anymore, so it takes another check.
  const over = database
    .update(nameChecks)
    .set({ until: 0 })
    .where(eq(nameChecks.userId, id));
  if (gained.result === "proved")
    await database.batch([
      // Whoever had the name before loses its page with it.
      database
        .delete(verifiedNames)
        .where(and(eq(verifiedNames.key, key), ne(verifiedNames.userId, id))),
      database
        .insert(verifiedNames)
        .values({ key, name: player.name, userId: id, verified: Date.now() })
        .onConflictDoUpdate({
          target: verifiedNames.key,
          set: {
            name: sql`excluded.name`,
            verified: sql`excluded.verified`,
          },
        }),
      over,
    ]);
  else if (gained.result !== "missing") await over;
  return gained;
}
