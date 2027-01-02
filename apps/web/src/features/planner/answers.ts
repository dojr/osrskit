/** What only the player knows, and how each answer is kept in an account. */
import { z } from "zod";
import { wornSlots } from "@osrskit/game-data/item-facts";
import { grindNames, isGrind } from "./grinds.ts";
import { inventorySize } from "./storage-rules.ts";
import { styles } from "./supplies.ts";

/** What to do with an item, whatever the grind is. */
export const itemPlans = ["keep", "use", "store", "discard"] as const;
export type ItemPlan = (typeof itemPlans)[number];
const itemAnswerSchema = z.object({
  plan: z.enum(itemPlans),
  /** Which way to use it up, by the ID of it in uses.ts. */
  how: z.string().min(1).max(40).optional(),
  /** How long that takes them, with getting what is missing for it. */
  hours: z.number().nonnegative().optional(),
  /** In their own words, for whoever suggests something else. */
  why: z.string().trim().min(1).max(200).optional(),
});
const broughtSchema = z
  .array(z.object({ id: z.int().positive(), quantity: z.int().positive() }))
  .max(inventorySize);
const activityAnswerSchema = z.object({
  killsAnHour: z.number().positive().optional(),
  /** The same for training, in the skill that it is for. */
  xpAnHour: z.number().positive().optional(),
  tripMinutes: z.number().positive().optional(),
  /** From the end of a trip until the next one starts. */
  resetMinutes: z.number().nonnegative().optional(),
  /**
   * What it takes on top of that once supplies run low, such as filling a
   * chugging barrel and cooking fish, and how many trips that lasts.
   */
  restockMinutes: z.number().nonnegative().optional(),
  restockTrips: z.number().int().positive().optional(),
  /** The last day that is in time, such as "2027-01-24". */
  deadline: z.iso.date().optional(),
  /** Whether a damage prayer, such as Piety, is on the whole time. */
  damagePrayer: z.enum(["always", "partly"]).optional(),
  /** Whether it is done while it is the Slayer task. */
  onTask: z.enum(["always", "sometimes", "never"]).optional(),
  /**
   * Whether everything that is not brought can be in a deathbank, which is only
   * for what is safe. It is without an answer.
   */
  deathbank: z.boolean().optional(),
  styles: z.array(z.enum(styles)).max(styles.length).optional(),
  /** What is worn for it, by ID. What is worn now without an answer. */
  worn: z.array(z.int().positive()).max(wornSlots.length).optional(),
  /** What else is brought. */
  bring: broughtSchema.optional(),
  /** All the potions of a trip. Without an answer they go by the styles. */
  potions: broughtSchema.optional(),
});
/** Whether deathpiles are also fine for activities that are not safe. */
const deathpilesSchema = z.boolean();
/**
 * How many hours a whole grind can take for deathpiles to be fine, safe or not.
 * They never are with 0, and always without an answer.
 */
const deathpileHoursSchema = z.number().nonnegative();
/** How long they play, whatever they do. */
const hoursADaySchema = z.number().positive().max(24);

export const answersSchema = z.object({
  unsafeDeathpiles: deathpilesSchema.optional(),
  deathpileHours: deathpileHoursSchema.optional(),
  hoursADay: hoursADaySchema.optional(),
  activities: z
    .partialRecord(z.enum(grindNames), activityAnswerSchema)
    .optional(),
  /** By the ID of the item itself, which also goes for its notes. */
  items: z.record(z.string().regex(/^\d+$/), itemAnswerSchema).optional(),
});
export type Answers = z.infer<typeof answersSchema>;
export type ActivityAnswer = z.infer<typeof activityAnswerSchema>;

/** One new answer, or null to forget the one there was. */
export const answerChangeSchema = z.discriminatedUnion("about", [
  z.strictObject({
    about: z.literal("item"),
    id: z.int().positive(),
    answer: itemAnswerSchema.strict().nullable(),
  }),
  z.strictObject({
    about: z.literal("activity"),
    name: z.enum(grindNames),
    answer: activityAnswerSchema.strict().nullable(),
  }),
  z.strictObject({
    about: z.literal("unsafeDeathpiles"),
    answer: deathpilesSchema.nullable(),
  }),
  z.strictObject({
    about: z.literal("deathpileHours"),
    answer: deathpileHoursSchema.nullable(),
  }),
  z.strictObject({
    about: z.literal("hoursADay"),
    answer: hoursADaySchema.nullable(),
  }),
]);
export type AnswerChange = z.infer<typeof answerChangeSchema>;

/** An answer as the database has it. The answer is JSON. */
export type AnswerRow = { question: string; answer: string };

export function questionOf(change: AnswerChange) {
  switch (change.about) {
    case "item":
      return "item/" + change.id;
    case "activity":
      return "activity/" + change.name;
    case "unsafeDeathpiles":
    case "deathpileHours":
    case "hoursADay":
      return change.about;
  }
}

/**
 * Puts saved answers together. Those that this version cannot read are left out,
 * as another one may have written them.
 */
export function answersFrom(rows: AnswerRow[]): Answers {
  const answers = {
    activities: {} as NonNullable<Answers["activities"]>,
    items: {} as NonNullable<Answers["items"]>,
  };
  let unsafeDeathpiles: boolean | undefined;
  let deathpileHours: number | undefined;
  let hoursADay: number | undefined;
  for (const { question, answer } of rows) {
    const [, about, subject = ""] = /^(\w+)(?:\/(.+))?$/.exec(question) ?? [];
    const value: unknown = JSON.parse(answer);
    if (about === "item" && /^\d+$/.test(subject)) {
      const item = itemAnswerSchema.safeParse(value);
      if (item.success) answers.items[subject] = item.data;
    } else if (about === "activity" && isGrind(subject)) {
      const activity = activityAnswerSchema.safeParse(value);
      if (activity.success) answers.activities[subject] = activity.data;
    } else if (about === "unsafeDeathpiles")
      unsafeDeathpiles = deathpilesSchema.safeParse(value).data;
    else if (about === "deathpileHours")
      deathpileHours = deathpileHoursSchema.safeParse(value).data;
    else if (about === "hoursADay")
      hoursADay = hoursADaySchema.safeParse(value).data;
  }
  return { ...answers, unsafeDeathpiles, deathpileHours, hoursADay };
}

/** The answers as they are with these changes, to show before they are saved. */
export const withChanges = (answers: Answers, changes: AnswerChange[]) => {
  const next = {
    ...answers,
    activities: { ...answers.activities },
    items: { ...answers.items },
  };
  for (const change of changes)
    if (change.about === "unsafeDeathpiles")
      next.unsafeDeathpiles = change.answer ?? undefined;
    else if (change.about === "deathpileHours")
      next.deathpileHours = change.answer ?? undefined;
    else if (change.about === "hoursADay")
      next.hoursADay = change.answer ?? undefined;
    else if (change.about === "item")
      if (change.answer) next.items[change.id] = change.answer;
      else delete next.items[change.id];
    else if (change.answer) next.activities[change.name] = change.answer;
    else delete next.activities[change.name];
  return next;
};
