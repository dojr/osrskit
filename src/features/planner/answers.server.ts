import { and, eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { answers, characters, exportsTable } from "../../db/schema.ts";
import { refusal } from "../../monitoring/faults.ts";
import { nameKey } from "../storage/players.ts";
import { answersFrom, questionOf, type AnswerChange } from "./answers.ts";

/** Far more than there are items that anyone keeps. */
export const maxAnswers = 3_000;

type Database = Pick<
  DrizzleD1Database<Record<string, unknown>>,
  "select" | "insert" | "delete" | "batch"
>;
/** Whose answers they are: someone's character, by name. */
type Whose = { userId: string; character: string };

const isTheirs = ({ userId, character }: Whose) =>
  and(eq(characters.userId, userId), eq(characters.key, nameKey(character)));

/** What a player answered about a saved character, or null if they are not saved. */
export async function loadAnswers(database: Database, whose: Whose) {
  const rows = await database
    .select({ question: answers.question, answer: answers.answer })
    .from(characters)
    .innerJoin(exportsTable, eq(exportsTable.characterId, characters.id))
    .leftJoin(answers, eq(answers.characterId, characters.id))
    .where(isTheirs(whose));
  if (!rows.length) return null;
  return answersFrom(
    rows.flatMap(({ question, answer }) =>
      question !== null && answer !== null ? [{ question, answer }] : [],
    ),
  );
}

/** Saves these answers and leaves all others as they are. */
export async function storeAnswers(
  database: Database,
  whose: Whose,
  changes: AnswerChange[],
) {
  // The last one counts if a question is in there twice.
  const latest = [
    ...new Map(changes.map((change) => [questionOf(change), change.answer])),
  ];
  const given = latest.filter(([, answer]) => answer !== null);
  const forgotten = latest.filter(([, answer]) => answer === null);
  const saved = sql`(SELECT ${characters.id} FROM ${characters}
    JOIN ${exportsTable} ON ${exportsTable.characterId} = ${characters.id}
    WHERE ${isTheirs(whose)})`;
  const [, added] = await database.batch([
    database.delete(answers).where(
      sql`${answers.characterId} = ${saved} AND ${answers.question} IN
        (SELECT value FROM json_each(${JSON.stringify(forgotten.map(([question]) => question))}))`,
    ),
    database
      .insert(answers)
      .select(
        sql`SELECT ${characters.id}, json_extract(value, '$[0]'), json_extract(value, '$[1]')
          FROM ${characters}
          JOIN ${exportsTable} ON ${exportsTable.characterId} = ${characters.id}
          JOIN json_each(${JSON.stringify(given.map(([question, answer]) => [question, JSON.stringify(answer)]))})
          WHERE ${isTheirs(whose)}
            AND (SELECT count(*) FROM ${answers} WHERE ${answers.characterId} = ${characters.id})
              + ${given.length} <= ${maxAnswers}`,
      )
      .onConflictDoUpdate({
        target: [answers.characterId, answers.question],
        set: { answer: sql`excluded.answer` },
      }),
  ]);
  if (
    given.length &&
    !added.meta.changes &&
    (await loadAnswers(database, whose))
  )
    throw refusal("Too many answers");
  const after = await loadAnswers(database, whose);
  if (!after) throw refusal("Not saved");
  return after;
}
