import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

/** Whoever has logged in, by their Discord ID. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  scanDay: text("scan_day"),
  scans: integer("scans").notNull().default(0),
});

/** Only hashes are kept, so that nobody can log in with what is in here. */
export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: integer("expires").notNull(),
  },
  (table) => [
    index("sessions_by_user").on(table.userId),
    index("sessions_by_expiry").on(table.expires),
  ],
);

/** Personal read-only API tokens (for example for the local MCP server). */
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    created: integer("created").notNull(),
    lastUsed: integer("last_used"),
  },
  (table) => [index("api_tokens_by_user").on(table.userId)],
);

/**
 * Everyone in an account. Their name can change in the game, so all that is
 * theirs goes by the ID. The key is the name as the game compares it.
 */
export const characters = sqliteTable(
  "characters",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
  },
  (table) => [unique().on(table.userId, table.key)],
);

/**
 * What they were called before. Someone else can take a name once it is free,
 * so it only stands for them until then.
 */
export const pastNames = sqliteTable(
  "past_names",
  {
    characterId: text("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    until: integer("until").notNull(),
    name: text("name").notNull(),
  },
  (table) => [primaryKey({ columns: [table.characterId, table.key, table.until] })],
);

/** The newest storage.json of each character. */
export const exportsTable = sqliteTable("exports", {
  characterId: text("character_id")
    .primaryKey()
    .references(() => characters.id, { onDelete: "cascade" }),
  modified: integer("modified").notNull(),
  text: text("text").notNull(),
});

/** What a player told the planner about a saved character, one row for each. */
export const answers = sqliteTable(
  "answers",
  {
    characterId: text("character_id")
      .notNull()
      .references(() => exportsTable.characterId, { onDelete: "cascade" }),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
  },
  (table) => [primaryKey({ columns: [table.characterId, table.question] })],
);

/**
 * Pictures that RuneLite took. The hash is of the PNG it saved, so that the
 * same one is only kept once. The pictures themselves are not in here.
 */
export const screenshots = sqliteTable(
  "screenshots",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hash: text("hash").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    dink: integer("dink").notNull().default(0),
    uploaded: integer("uploaded").notNull().default(0),
    verdict: text("verdict"),
    scores: text("scores"),
    waiting: integer("waiting"),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.hash] }),
    index("screenshots_from_dink")
      .on(table.userId)
      .where(sql`${table.dink} = 1`),
    index("screenshots_uploaded")
      .on(table.userId)
      .where(sql`${table.uploaded} = 1`),
    index("screenshots_waiting")
      .on(table.waiting)
      .where(sql`${table.waiting} IS NOT NULL`),
  ],
);

/** What a picture was taken for, which can be several things at once. */
export const screenshotEvents = sqliteTable(
  "screenshot_events",
  {
    characterId: text("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    taken: text("taken").notNull(),
    title: text("title").notNull(),
    userId: text("user_id").notNull(),
    hash: text("hash").notNull(),
    number: integer("number"),
    value: integer("value"),
    tier: text("tier"),
  },
  (table) => [
    primaryKey({
      columns: [
        table.characterId,
        table.kind,
        table.taken,
        table.title,
        table.hash,
      ],
    }),
    foreignKey({
      columns: [table.userId, table.hash],
      foreignColumns: [screenshots.userId, screenshots.hash],
    }).onDelete("cascade"),
    index("screenshot_events_by_time").on(table.characterId, table.taken),
    index("screenshot_events_by_picture").on(table.userId, table.hash),
  ],
);

/** Where the Dink plugin sends a character's screenshots. */
export const webhooks = sqliteTable("webhooks", {
  characterId: text("character_id")
    .primaryKey()
    .references(() => characters.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  zone: text("zone").notNull(),
  account: text("account"),
  received: integer("received"),
  other: text("other"),
});

/** The computers that may convert waiting pictures. */
export const converters = sqliteTable("converters", {
  keyHash: text("key_hash").primaryKey(),
  name: text("name").notNull().unique(),
  seen: integer("seen"),
});

/** Names in the game that someone proved to be theirs via hiscores XP. */
export const verifiedNames = sqliteTable(
  "verified_names",
  {
    key: text("key").primaryKey(),
    name: text("name").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verified: integer("verified").notNull(),
  },
  (table) => [index("verified_names_by_user").on(table.userId)],
);

/** Active XP verification checks, one per account at a time. */
export const nameChecks = sqliteTable("name_checks", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  skills: text("skills").notNull(),
  xp: text("xp").notNull(),
  until: integer("until").notNull(),
  day: text("day").notNull(),
  tries: integer("tries").notNull(),
});

/** Timelines that others can see, as they were when they were shared. */
export const timelines = sqliteTable(
  "timelines",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    key: text("key")
      .unique()
      .references(() => verifiedNames.key, { onDelete: "cascade" }),
    expires: integer("expires"),
    secret: text("secret"),
    name: text("name"),
    made: integer("made").notNull(),
    shots: integer("shots").notNull(),
    days: integer("days").notNull(),
    cover: text("cover"),
    text: text("text").notNull(),
  },
  (table) => [
    index("timelines_by_user").on(table.userId),
    index("timelines_by_expiry")
      .on(table.expires)
      .where(sql`${table.expires} IS NOT NULL`),
  ],
);

/** Copies of screenshots that others may see, without what the owner hid. */
export const sharedPictures = sqliteTable(
  "shared_pictures",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    hash: text("hash").notNull(),
    edits: text("edits").notNull(),
    made: integer("made").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.hash],
      foreignColumns: [screenshots.userId, screenshots.hash],
    }).onDelete("cascade"),
    index("shared_pictures_by_picture").on(table.userId, table.hash),
  ],
);

/** Which shared pictures can be seen with a timeline. */
export const timelinePictures = sqliteTable(
  "timeline_pictures",
  {
    timelineId: text("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "cascade" }),
    pictureId: text("picture_id")
      .notNull()
      .references(() => sharedPictures.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.timelineId, table.pictureId] }),
    index("timeline_pictures_by_picture").on(table.pictureId),
  ],
);
