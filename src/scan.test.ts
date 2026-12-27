import assert from "node:assert/strict";
import { test } from "node:test";
import { judge, readScores, type Scores } from "./scan.ts";

// As the model gave for a picture of a level.
const good: Scores = {
  osrs: 0.92,
  pasted: 0.07,
  real: 0.01,
  sexual: 0.01,
  gore: 0.01,
  match: 0.95,
};
const answers = (scores: Partial<Scores>) => {
  const { osrs, ...rest } = scores;
  return {
    answers: {
      kind: { type: "choice", probabilities: { osrs } },
      ...Object.fromEntries(
        Object.entries(rest).map(([part, noul]) => [part, { noul }]),
      ),
    },
  };
};

test("passes a screenshot of the game", () => {
  assert.equal(judge(good), "pass");
});

test("rejects what is clearly something else or unsafe", () => {
  for (const scores of [{ osrs: 0.1 }, { real: 0.9 }, { sexual: 0.8 }])
    assert.equal(judge({ ...good, ...scores }), "reject");
});

test("has someone look at anything in between", () => {
  for (const scores of [
    { osrs: 0.6 },
    { pasted: 0.8 },
    { match: 0.1 },
    { real: 0.4 },
    { sexual: 0.4 },
    { gore: 0.9 },
  ])
    assert.equal(judge({ ...good, ...scores }), "review");
});

test("does not pass anything when the check did not work", () => {
  assert.equal(judge(undefined), "review");
});

test("reads the scores, unless any is missing or not one", () => {
  assert.deepEqual(readScores(answers(good)), good);
  const { gore, ...rest } = good;
  assert.equal(readScores(answers(rest)), undefined);
  assert.equal(readScores(answers({ ...good, gore: NaN })), undefined);
  assert.equal(readScores(answers({ ...good, match: 2 })), undefined);
  for (const other of [null, undefined, {}, "no", { answers: null }])
    assert.equal(readScores(other), undefined);
});
