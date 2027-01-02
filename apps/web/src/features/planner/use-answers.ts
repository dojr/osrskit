import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { serverErrorNotice } from "../../shared/server-error";
import { useAccount } from "../account/account";
import { nameKey } from "../storage/players";
import {
  answerChangeSchema,
  questionOf,
  withChanges,
  type AnswerChange,
  type Answers,
} from "./answers";
import { answersQuery, saveAnswers } from "./saved-answers";

/**
 * Answers that are not in an account yet. They stay for as long as the tab is
 * open, so that they are still there after logging in at Discord.
 */
const heldKey = (character: string) => "planner-answers/" + nameKey(character);
function readHeld(character: string): AnswerChange[] {
  try {
    const text = sessionStorage.getItem(heldKey(character));
    return z.array(answerChangeSchema).parse(JSON.parse(text ?? "[]"));
  } catch {
    // Storage can be blocked, or have what an older version wrote.
    return [];
  }
}
function writeHeld(character: string, held: AnswerChange[]) {
  try {
    if (held.length)
      sessionStorage.setItem(heldKey(character), JSON.stringify(held));
    else sessionStorage.removeItem(heldKey(character));
  } catch {
    // They are still there until the page is left.
  }
}

export type AnswersState = {
  /** Undefined until they are loaded. */
  answers?: Answers;
  /** Whether they are saved to the account, or only here for now. */
  saved: boolean;
  loggedIn: boolean;
  change: (...changes: AnswerChange[]) => void;
  /** Why the last ones could not be loaded or saved. */
  problem?: string;
  /** Set when loading them failed, to try again. */
  retry?: () => void;
};

/** A character's answers, from the account if they are saved to it. */
export function useAnswers(character = ""): AnswersState {
  const { account } = useAccount();
  const inAccount =
    !!character &&
    !!account?.characters.some(
      (saved) => nameKey(saved.character) === nameKey(character),
    );
  const query = useQuery({ ...answersQuery(character), enabled: inAccount });
  const [held, setHeld] = useState(() => readHeld(character));
  const [problem, setProblem] = useState<string>();
  // Null if another device removed the character meanwhile.
  const saved = inAccount && query.data !== null;

  const save = async (changes: AnswerChange[]) => {
    setProblem(undefined);
    try {
      await saveAnswers(character, changes);
      return true;
    } catch (error) {
      setProblem(
        serverErrorNotice(error, "Couldn't save your answer. Try again."),
      );
      return false;
    }
  };
  const hold = (changes: AnswerChange[]) => {
    setHeld(changes);
    writeHeld(character, changes);
  };

  // Once the character is in the account, what was answered before goes along.
  const moving = useRef(false);
  const ready = saved && !!query.data;
  useEffect(() => {
    if (!ready || !held.length || moving.current) return;
    moving.current = true;
    void save(held).then((done) => {
      // Otherwise it is tried again the next time that the page is opened.
      if (done) hold([]);
    });
  });

  return {
    answers:
      account === undefined || (saved && !query.data)
        ? undefined
        : withChanges(saved && query.data ? query.data : {}, held),
    saved,
    loggedIn: !!account,
    problem:
      saved && query.isError
        ? serverErrorNotice(query.error, "Couldn't load your answers.")
        : problem,
    retry:
      saved && query.isError && !query.data
        ? () => void query.refetch()
        : undefined,
    change: (...changes) => {
      if (saved && !held.length) return void save(changes);
      const latest = new Map(
        [...held, ...changes].map((change) => [questionOf(change), change]),
      );
      const all = [...latest.values()];
      hold(all);
      // Those that could not be moved to the account yet go along with it.
      if (saved)
        void save(all).then((done) => {
          if (done) hold([]);
        });
    },
  };
}
