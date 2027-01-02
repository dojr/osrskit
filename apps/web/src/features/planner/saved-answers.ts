import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import pLimit from "p-limit";
import { z } from "zod";
import { requireUser } from "../account/account.server";
import { nameKey } from "../storage/players";
import { db } from "../../db";
import { getQueryClient } from "../../shared/query-client";
import {
  answerChangeSchema,
  withChanges,
  type AnswerChange,
  type Answers,
} from "./answers";
import { loadAnswers, storeAnswers } from "./answers.server";

const characterSchema = z.object({ character: z.string().min(1).max(60) });
/** Enough to answer everything that someone carries at once. */
const maxChanges = 200;

// Counted apart, so that going through many items does not stop their exports
// from being saved.
const answering = () => requireUser("answers ");
const loadAnswersFn = createServerFn({ method: "GET" })
  .validator(characterSchema)
  .handler(async ({ data: { character } }) => {
    const { id: userId } = await answering();
    return loadAnswers(db(), { userId, character });
  });
const storeAnswersFn = createServerFn({ method: "POST" })
  .validator(
    characterSchema.extend({
      changes: z.array(answerChangeSchema).min(1).max(maxChanges),
    }),
  )
  .handler(async ({ data: { character, changes } }) => {
    const { id: userId } = await answering();
    return storeAnswers(db(), { userId, character }, changes);
  });

/**
 * What the player answered about a character, or null if they are not saved to
 * the account. Only for someone who is logged in.
 */
export const answersQuery = (character: string) =>
  queryOptions({
    queryKey: ["planner-answers", nameKey(character)],
    queryFn: () => loadAnswersFn({ data: { character } }),
  });

/** Saves that are not done, as what is loaded meanwhile would lack their answers. */
let saving = 0;
const inOrder = pLimit(1);

/** Saves answers. They show right away, and go back if they could not be saved. */
export async function saveAnswers(character: string, changes: AnswerChange[]) {
  const client = getQueryClient();
  const { queryKey } = answersQuery(character);
  saving++;
  try {
    await client.cancelQueries({ queryKey });
    client.setQueryData(queryKey, (now: Answers | null | undefined) =>
      now ? withChanges(now, changes) : now,
    );
    await inOrder(() => storeAnswersFn({ data: { character, changes } }));
  } finally {
    // Another device may have changed others.
    if (!--saving) await client.invalidateQueries({ queryKey });
  }
}
