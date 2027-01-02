import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fmt, Sprite } from "../storage/storage";
import {
  itemPlans,
  type AnswerChange,
  type Answers,
  type ItemPlan,
} from "./answers";
import type { ItemQuestion, Observed, Suggested } from "./planner";
import { bagSize, inventorySize } from "./storage-rules";
import { cellsOf, Slots } from "./slots";
import { inventory, lootingBag } from "./storages";
import { UseDetails } from "./use-details";

const planNames: Record<ItemPlan, string> = {
  keep: "Keep",
  use: "Use up",
  store: "Put away",
  discard: "Get rid of",
};
type ItemAnswer = NonNullable<Answers["items"]>[string];
const rowId = (id: number) => "planner-item-" + id;
/** Goes to the question about an item that was pressed. */
function showQuestion(id: number) {
  const row = document.getElementById(rowId(id));
  row?.scrollIntoView({ block: "center" });
  row?.querySelector("button")?.focus({ preventScroll: true });
}

const goesText = (
  { goes, place }: ItemQuestion,
  answer?: ItemAnswer,
  leave?: string,
) =>
  goes === "inventory"
    ? "In your inventory"
    : goes === "bag"
      ? "In the looting bag"
      : goes === "stored"
        ? "Put away in " + place
        : goes === "left"
          ? answer?.plan === "use"
            ? "Comes along until it's used up"
            : "Left in " + leave
          : "Left behind";

const suggestion = (plan: ItemPlan, why: string) =>
  `Suggested: ${planNames[plan].toLowerCase()}, as ${why}.`;
function adviceFor({ goes, hint }: ItemQuestion, answer?: ItemAnswer) {
  if (goes === "left")
    return !answer && hint?.plan === "use"
      ? suggestion(hint.plan, hint.why)
      : undefined;
  if (answer?.plan === "store" && goes !== "stored")
    return "None of your storages take it, so it still comes along.";
  if (answer?.plan === "use" && goes !== "behind")
    return "It comes along until it's used up.";
  if (answer || !hint) return;
  return hint.plan
    ? suggestion(hint.plan, hint.why)
    : hint.why[0].toUpperCase() + hint.why.slice(1) + ".";
}

const Question = memo(function Question({
  question,
  leave,
  answer,
  change,
}: {
  question: ItemQuestion;
  /** Where everything else is left, if it is. */
  leave?: string;
  answer?: ItemAnswer;
  change: (...changes: AnswerChange[]) => void;
}) {
  const { id, name, stacks } = question;
  const [writing, setWriting] = useState(false);
  const total = stacks.reduce((sum, { quantity }) => sum + quantity, 0);
  const advice = adviceFor(question, answer);
  const say = (next: ItemAnswer | null) =>
    change({ about: "item", id, answer: next });
  return (
    <li id={rowId(id)} className="planner-question">
      <ItemSlot>
        <Sprite id={String(id)} />
      </ItemSlot>
      <div className="planner-about">
        <h3>
          {name}
          {total > 1 && <span> × {fmt(total)}</span>}
        </h3>
        <p>{goesText(question, answer, leave)}</p>
        {advice && <p>{advice}</p>}
      </div>
      <div className="planner-choices" role="group" aria-label={name}>
        {itemPlans.map((plan) => (
          <Button
            key={plan}
            size="sm"
            aria-pressed={answer?.plan === plan}
            onClick={() =>
              say(answer?.plan === plan ? null : { ...answer, plan })
            }
          >
            {planNames[plan]}
          </Button>
        ))}
      </div>
      {answer?.plan === "use" && (
        <UseDetails
          question={question}
          how={answer.how}
          setHow={(how) => {
            // Another way takes another time.
            const { how: _, hours: __, ...rest } = answer;
            say({ ...rest, ...(how && { how }) });
          }}
          hours={answer.hours}
          setHours={(hours) => {
            const { hours: _, ...rest } = answer;
            say({ ...rest, ...(hours !== undefined && { hours }) });
          }}
        />
      )}
      {answer &&
        (writing ? (
          <form
            className="planner-why"
            onSubmit={(event) => {
              event.preventDefault();
              const typed = new FormData(event.currentTarget).get("why");
              const why = typeof typed === "string" ? typed.trim() : "";
              const { why: _, ...rest } = answer;
              say({ ...rest, ...(why && { why }) });
              setWriting(false);
            }}
          >
            <Input
              name="why"
              aria-label={"Why, for " + name}
              placeholder="Why? For example: for revenants"
              defaultValue={answer.why}
              maxLength={200}
              autoComplete="off"
              autoFocus
            />
            <Button size="sm" type="submit">
              Save
            </Button>
          </form>
        ) : (
          <button
            type="button"
            className="planner-reason"
            onClick={() => setWriting(true)}
          >
            {answer.why ? `"${answer.why}"` : "Add a reason"}
          </button>
        ))}
    </li>
  );
});

/** Said beside the item already. */
const saidBeside = new Set(["easy-to-replace", "spare", "thrown-away"]);

/** What there is to do before the first trip. */
export function todoFor({ rest, simulated }: Suggested) {
  return [
    ...rest.stored.map(
      ({ name, items }) =>
        `Put ${items.map(({ name, quantity }) => name + (quantity > 1 ? " × " + fmt(quantity) : "")).join(", ")} in ${name}.`,
    ),
    ...simulated.steps[0].notes
      .filter(({ code }) => !saidBeside.has(code))
      .map(({ message }) => message),
  ];
}

/** Asks what to do with each item that is carried and not in the setup. */
export function ItemsTab({
  suggested,
  observed,
  leave,
  answers,
  change,
}: {
  suggested: Suggested;
  observed: Observed;
  /** Where everything else is left, if it is. */
  leave?: string;
  answers: Answers;
  change: (...changes: AnswerChange[]) => void;
}) {
  const { questions } = suggested;
  const answered = answers.items ?? {};
  const accept = questions.flatMap(({ id, hint, goes }): AnswerChange[] =>
    hint?.plan && !answered[id] && (goes !== "left" || hint.plan === "use")
      ? [{ about: "item", id, answer: { plan: hint.plan } }]
      : [],
  );
  const todo = todoFor(suggested);
  return (
    <ScrollArea className="pane-scroll">
      <div className="planner-items">
        <div className="planner-grids">
          <Slots
            title="Inventory"
            cells={cellsOf(inventory, suggested, observed)}
            size={inventorySize}
            answers={answered}
            onShow={showQuestion}
          />
          <Slots
            title="Looting bag"
            cells={cellsOf(lootingBag, suggested, observed)}
            size={bagSize}
            answers={answered}
            onShow={showQuestion}
          />
          <p className="planner-key">
            <span data-kind="setup">Setup and potions</span>
            {!leave && <span data-kind="open">Not answered</span>}
          </p>
        </div>
        <div className="planner-questions">
          <h2 className="log-title osrs-text-bold">
            What do you want to do with these?
          </h2>
          {leave && questions.length > 0 && (
            <p className="planner-note">
              They stay in a deathbank, so only choose what to use up first.
            </p>
          )}
          {accept.length > 0 && (
            <div className="planner-accept">
              <span>
                {accept.length === 1 ? "1 has" : fmt(accept.length) + " have"} a
                suggestion.
              </span>
              <Button size="sm" onClick={() => change(...accept)}>
                Use all suggestions
              </Button>
            </div>
          )}
          {questions.length ? (
            <ul>
              {questions.map((question) => (
                <Question
                  key={question.id}
                  question={question}
                  leave={leave}
                  answer={answered[question.id]}
                  change={change}
                />
              ))}
            </ul>
          ) : (
            <p className="planner-note">
              You aren't carrying anything besides your setup.
            </p>
          )}
          {todo.length > 0 && (
            <section>
              <h2 className="log-title osrs-text-bold">Before you go</h2>
              <ul className="planner-todo">
                {todo.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
