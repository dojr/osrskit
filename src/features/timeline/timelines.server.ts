import { env } from "cloudflare:workers";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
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
  const { results: unused } = await env.ACCOUNTS.prepare(
    `SELECT id FROM shared_pictures WHERE user_id = ? AND made < ?
       AND NOT EXISTS (SELECT 1 FROM timeline_pictures WHERE picture_id = id)
     LIMIT 200`,
  )
    .bind(user, Date.now() - unusedFor)
    .all<{ id: string }>();
  if (unused.length) {
    await env.SCREENSHOTS.delete(
      unused.flatMap(({ id }) => copyKeys(user, id)),
    );
    await env.ACCOUNTS.prepare(
      `DELETE FROM shared_pictures
       WHERE id IN (SELECT value FROM json_each(?))`,
    )
      .bind(JSON.stringify(unused.map(({ id }) => id)))
      .run();
  }
  const { results } = await env.ACCOUNTS.prepare(
    "SELECT id, hash, edits FROM shared_pictures WHERE user_id = ?",
  )
    .bind(user)
    .all<Copy>();
  return results;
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
  const saved = await env.ACCOUNTS.prepare(
    "SELECT 1 FROM screenshots WHERE user_id = ? AND hash = ?",
  )
    .bind(user, hash)
    .first();
  if (!saved) throw Error("Invalid request");
  const pictures = await readPictures(files);
  if (!(await takeScan(user))) throw Error("Too many today");
  const scores = await scan(
    [pictures.picture, pictures.thumbnail],
    copyQuestions,
  );
  // Not the picture's fault, so it can be tried again.
  if (!scores) throw Error("Not checked");
  if (judge(scores) !== "pass") return null;
  const id = newId();
  await storePictures(copyKeys(user, id), pictures);
  await env.ACCOUNTS.prepare(
    `INSERT INTO shared_pictures (id, user_id, hash, edits, made)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(id, user, hash, edits, Date.now())
    .run();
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
function keep({ id, user, key, link, name, text, cover }: Kept) {
  // Throws, so that nothing else can be kept here.
  const { shots } = readTimeline(text);
  const taken = shots.filter(([, kind]) => !isLookedUp({ kind }));
  const pictures = new Set(
    shots.flatMap(([, , , , , , picture]) => picture ?? []),
  );
  return [
    env.ACCOUNTS.prepare(
      `INSERT INTO timelines
         (id, user_id, key, expires, secret, name, made, shots, days, cover,
          text)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
       WHERE ?4 IS NULL OR (SELECT count(*) FROM timelines
         WHERE user_id IS ?2 AND expires IS NOT NULL) < ?12`,
    ).bind(
      id,
      user,
      key ?? null,
      link?.expires ?? null,
      link?.secret ?? null,
      name ?? null,
      Date.now(),
      taken.length,
      new Set(taken.map(([when]) => when.slice(0, 10))).size,
      cover && pictures.has(cover) ? cover : null,
      text,
      user ? maxLinks : maxAnonymous,
    ),
    env.ACCOUNTS.prepare(
      `INSERT INTO timeline_pictures (timeline_id, picture_id)
       SELECT ?1, id FROM shared_pictures
       WHERE user_id = ?2 AND id IN (SELECT value FROM json_each(?3))
         AND EXISTS (SELECT 1 FROM timelines WHERE id = ?1)`,
    ).bind(id, user, JSON.stringify([...pictures])),
  ];
}

/** Keeps a timeline that anyone with its link can see for so many minutes. */
export async function createLink({
  minutes,
  ...shared
}: Pick<Kept, "text" | "name" | "cover"> & {
  minutes: number;
}): Promise<NewShare> {
  if (!lifetimes.includes(minutes)) throw Error("Invalid request");
  const { success } = await env.SHARE_LIMIT.limit({
    key: getRequestHeader("CF-Connecting-IP") ?? "",
  });
  if (!success) throw Error("Too many links");
  const user = await sessionUser();
  const link = {
    id: newId(),
    secret: crypto.randomUUID(),
    expires: Date.now() + minutes * 60_000,
  };
  const [, { meta }] = await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare("DELETE FROM timelines WHERE expires <= ?").bind(
      Date.now(),
    ),
    ...keep({ ...shared, id: link.id, user: user?.id ?? null, link }),
  ]);
  if (!meta.changes) throw Error("Too many links");
  return link;
}

/** Deletes a link, if this is who made it. */
export async function deleteLink({ id, secret }: Omit<NewShare, "expires">) {
  await env.ACCOUNTS.prepare(
    "DELETE FROM timelines WHERE id = ? AND secret = ?",
  )
    .bind(id, secret)
    .run();
}

/** Puts a timeline at the address of a name that is proved to be theirs. */
export async function publish({
  name,
  text,
  cover,
}: Pick<Kept, "text" | "cover"> & { name: string }) {
  const { id: user } = await requireUser();
  const key = nameKey(name);
  const proved = await env.ACCOUNTS.prepare(
    "SELECT name FROM verified_names WHERE key = ? AND user_id = ?",
  )
    .bind(key, user)
    .first<{ name: string }>();
  if (!proved) throw Error("Not verified");
  await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare("DELETE FROM timelines WHERE key = ?").bind(key),
    // A new ID, so that no browser has anything left of the one before.
    ...keep({ id: newId(), user, key, name: proved.name, text, cover }),
  ]);
  return readOwnPage(name);
}

export async function unpublish(name: string) {
  const { id } = await requireUser();
  await env.ACCOUNTS.prepare(
    "DELETE FROM timelines WHERE key = ? AND user_id = ?",
  )
    .bind(nameKey(name), id)
    .run();
  return readOwnPage(name);
}

/** What there is of a page for a name, for whoever may publish it. */
export async function readOwnPage(name: string): Promise<OwnPage> {
  const { id } = await requireUser();
  const key = nameKey(name);
  const [verified, check] = await env.ACCOUNTS.batch([
    env.ACCOUNTS.prepare(
      `SELECT made FROM verified_names LEFT JOIN timelines USING (key)
       WHERE key = ? AND verified_names.user_id = ?`,
    ).bind(key, id),
    env.ACCOUNTS.prepare(
      `SELECT skills, until FROM name_checks
       WHERE user_id = ? AND key = ? AND until > ?`,
    ).bind(id, key, Date.now()),
  ]);
  const [page] = verified.results as { made: number | null }[];
  const [open] = check.results as { skills: string; until: number }[];
  return {
    verified: !!page,
    published: page?.made ?? undefined,
    check: open && { skills: JSON.parse(open.skills), until: open.until },
  };
}

// ---------- Seeing them ----------

const works = "(expires IS NULL OR expires > ?2)";

/** A timeline by its ID or whose page it is, without what is on it. */
export async function findTimeline(
  by: { id: string } | { name: string },
): Promise<FoundTimeline | null> {
  const found = await env.ACCOUNTS.prepare(
    `SELECT id, name, key IS NOT NULL AS verified, made, expires, shots, days,
       cover, (SELECT json_group_array(picture_id) FROM timeline_pictures
         WHERE timeline_id = id) AS pictures
     FROM timelines WHERE ${"id" in by ? "id" : "key"} = ?1 AND ${works}`,
  )
    .bind("id" in by ? by.id : nameKey(by.name), Date.now())
    .first<
      Omit<FoundTimeline, "pictures" | "verified"> & {
        pictures: string;
        verified: number;
      }
    >();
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
  const text = await env.ACCOUNTS.prepare(
    `SELECT text FROM timelines WHERE id = ?1 AND ${works}`,
  )
    .bind(id, Date.now())
    .first<string>("text");
  return text === null
    ? notFound()
    : new Response(text, {
        headers: { ...shared, "Content-Type": "application/json" },
      });
}

/** The copy of a picture on a timeline, or its thumbnail. */
export async function timelinePicture(id: string, file: string) {
  const [, name, small] = /^([\w-]{16})(-thumb)?\.webp$/.exec(file) ?? [];
  if (!isPictureId(name)) return notFound();
  const user = await env.ACCOUNTS.prepare(
    `SELECT shared_pictures.user_id FROM timeline_pictures
     JOIN timelines ON timelines.id = timeline_id
     JOIN shared_pictures ON shared_pictures.id = picture_id
     WHERE timeline_id = ?1 AND ${works} AND picture_id = ?3`,
  )
    .bind(id, Date.now(), name)
    .first<string>("user_id");
  const picture =
    user && (await env.SCREENSHOTS.get(copyKeys(user, name)[small ? 1 : 0]));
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
      throw Error(`The hiscores answered ${response.status}`);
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
  throw Error(`${new URL(url).hostname} answered ${response.status}`);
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
  const theirs = await env.ACCOUNTS.prepare(
    "SELECT 1 FROM characters WHERE user_id = ? AND key = ?",
  )
    .bind(id, nameKey(name))
    .first();
  if (!theirs) throw Error("Not in the account");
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
  const tries = await env.ACCOUNTS.prepare(
    "SELECT tries FROM name_checks WHERE user_id = ? AND day = ?",
  )
    .bind(id, day)
    .first<number>("tries");
  if (tries !== null && tries >= maxChecks) return { result: "too-many" };
  const player = await askHiscores(name);
  if (!player) return { result: "unknown" };
  const skills = pickSkills(player.xp);
  if (!skills) return { result: "unranked" };
  const check: NameCheck = { skills, until: Date.now() + checkFor };
  const { meta } = await env.ACCOUNTS.prepare(
    `INSERT INTO name_checks (user_id, key, skills, xp, until, day, tries)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)
     ON CONFLICT DO UPDATE SET key = ?2, skills = ?3, xp = ?4, until = ?5,
       tries = iif(day = ?6, tries, 0) + 1, day = ?6
     WHERE day <> ?6 OR tries < ?7`,
  )
    .bind(
      ...[id, nameKey(name), JSON.stringify(skills), JSON.stringify(player.xp)],
      ...[check.until, day, maxChecks],
    )
    .run();
  return meta.changes ? { result: "started", check } : { result: "too-many" };
}

/** Looks whether they did, and then has the name be theirs. */
export async function finishCheck(name: string): Promise<CheckAnswer> {
  const { id } = await requireUser();
  const key = nameKey(name);
  const check = await env.ACCOUNTS.prepare(
    `SELECT skills, xp FROM name_checks
     WHERE user_id = ? AND key = ? AND until > ?`,
  )
    .bind(id, key, Date.now())
    .first<{ skills: string; xp: string }>();
  if (!check) return { result: "late" };
  const player = await askHiscores(name);
  if (!player) return { result: "unknown" };
  const before: SkillXp = JSON.parse(check.xp);
  const gained = compareXp(JSON.parse(check.skills), before, player.xp);
  // It cannot be made up for anymore, so it takes another check.
  const over = env.ACCOUNTS.prepare(
    "UPDATE name_checks SET until = 0 WHERE user_id = ?",
  ).bind(id);
  if (gained.result === "proved")
    await env.ACCOUNTS.batch([
      // Whoever had the name before loses its page with it.
      env.ACCOUNTS.prepare(
        "DELETE FROM verified_names WHERE key = ? AND user_id <> ?",
      ).bind(key, id),
      env.ACCOUNTS.prepare(
        `INSERT INTO verified_names (key, name, user_id, verified)
         VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET
           name = excluded.name, verified = excluded.verified`,
      ).bind(key, player.name, id, Date.now()),
      over,
    ]);
  else if (gained.result !== "missing") await over.run();
  return gained;
}
