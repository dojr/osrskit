import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { items } from "../../shared/items";
import { fmt, Sprite } from "../storage/storage";
import {
  itemPlans,
  type AnswerChange,
  type Answers,
  type ItemPlan,
} from "./answers";
import type { ItemQuestion, Observed, Suggested } from "./planner";
import { bagSize, inventorySize, lootingBags } from "./storage-rules";
import { inventory, lootingBag } from "./storages";
import { UseDetails } from "./use-details";

const planNames: Record<ItemPlan, string> = {
  keep: "Keep",
  use: "Use up",
  store: "Put away",
  discard: "Get rid of",
};
type ItemAnswer = NonNullable<Answers["items"]>[string];
type Cell = {
  id: number;
  name: string;
  quantity: number;
  /** The item that is asked about, unless it is part of the setup. */
  question?: number;
};

const rowId = (id: number) => "planner-item-" + id;
/** Goes to the question about an item that was pressed. */
function showQuestion(id: number) {
  const row = document.getElementById(rowId(id));
  row?.scrollIntoView({ block: "center" });
  row?.querySelector("button")?.focus({ preventScroll: true });
}

/** What would be in a storage, with a cell for every slot that it takes. */
function cellsOf(name: string, suggested: Suggested, observed: Observed) {
  const [step] = suggested.simulated.steps;
  const content =
    step.changed.find((place) => place.name === name)?.items ??
    observed.storages.find((place) => place.name === name)?.items ??
    [];
  // Something repaired or uncharged is asked about as what it was before.
  const before = new Map(
    suggested.plan.steps[0].moves.flatMap(({ item, as }) =>
      typeof as === "number" && typeof item === "number" ? [[as, item]] : [],
    ),
  );
  const asked = new Set(suggested.questions.map(({ id }) => id));
  // More of the same can be carried as notes, which are asked about.
  const potions = new Set(suggested.potions.map(({ id }) => id));
  return content.flatMap(({ id, name, quantity }): Cell[] => {
    if (id === undefined) return [];
    const item = items.get(id);
    const was = before.get(id) ?? id;
    const question = potions.has(id)
      ? undefined
      : [item?.id ?? id, items.get(was)?.id ?? was].find((id) => asked.has(id));
    return item?.stackable
      ? [{ id, name, quantity, question }]
      : Array.from({ length: quantity }, () => ({
          id,
          name,
          quantity: 1,
          question,
        }));
  });
}

function Slots({
  title,
  cells,
  size,
  answers,
}: {
  title: string;
  cells: Cell[];
  size: number;
  answers: NonNullable<Answers["items"]>;
}) {
  return (
    <section>
      <h2 className="osrs-text-bold">
        {title}{" "}
        <b>
          {cells.length}/{size}
        </b>
      </h2>
      <div className="planner-slots">
        {cells.map(({ id, name, quantity, question }, index) => {
          const label = name + (quantity > 1 ? " × " + fmt(quantity) : "");
          const slot = (
            <ItemSlot quantity={quantity}>
              {/* The icon of the item itself, as a note's is of paper. */}
              <Sprite id={String(items.get(id)?.id ?? id)} />
            </ItemSlot>
          );
          return question === undefined ? (
            <div
              key={index}
              title={label}
              data-kind={lootingBags.includes(id) ? undefined : "setup"}
            >
              <span className="sr-only">{label}</span>
              {slot}
            </div>
          ) : (
            <button
              key={index}
              type="button"
              title={label}
              aria-label={"Show " + label}
              data-kind={answers[question] ? undefined : "open"}
              onClick={() => showQuestion(question)}
            >
              {slot}
            </button>
          );
        })}
        {Array.from(
          { length: Math.max(0, size - cells.length) },
          (_, index) => (
            <div key={"free" + index}>
              <ItemSlot />
            </div>
          ),
        )}
      </div>
    </section>
  );
}

const goesText = ({ goes, place }: ItemQuestion) =>
  goes === "inventory"
    ? "In your inventory"
    : goes === "bag"
      ? "In the looting bag"
      : goes === "stored"
        ? "Put away in " + place
        : goes === "left"
          ? "Left in the pile"
          : "Left behind";

function adviceFor({ goes, hint }: ItemQuestion, answer?: ItemAnswer) {
  if (answer?.plan === "store" && goes !== "stored")
    return "None of your storages take it, so it still comes along.";
  if (answer?.plan === "use" && goes !== "behind")
    return "It comes along until it's used up.";
  if (answer || !hint) return;
  return hint.plan
    ? `Suggested: ${planNames[hint.plan].toLowerCase()}, as ${hint.why}.`
    : hint.why[0].toUpperCase() + hint.why.slice(1) + ".";
}

const Question = memo(function Question({
  question,
  answer,
  change,
}: {
  question: ItemQuestion;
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
        <p>{goesText(question)}</p>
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
            const { how: _, ...rest } = answer;
            say({ ...rest, ...(how && { how }) });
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

/** Asks what to do with each item that is carried and not in the setup. */
export function ItemsTab({
  suggested,
  observed,
  answers,
  change,
}: {
  suggested: Suggested;
  observed: Observed;
  answers: Answers;
  change: (...changes: AnswerChange[]) => void;
}) {
  const { questions, rest, simulated } = suggested;
  const answered = answers.items ?? {};
  const accept = questions.flatMap(({ id, hint }): AnswerChange[] =>
    hint?.plan && !answered[id]
      ? [{ about: "item", id, answer: { plan: hint.plan } }]
      : [],
  );
  const todo = [
    ...rest.stored.map(
      ({ name, items }) =>
        `Put ${items.map(({ name, quantity }) => name + (quantity > 1 ? " × " + fmt(quantity) : "")).join(", ")} in ${name}.`,
    ),
    ...simulated.steps[0].notes
      .filter(({ code }) => !saidBeside.has(code))
      .map(({ message }) => message),
  ];
  return (
    <ScrollArea className="pane-scroll">
      <div className="planner-items">
        <div className="planner-grids">
          <Slots
            title="Inventory"
            cells={cellsOf(inventory, suggested, observed)}
            size={inventorySize}
            answers={answered}
          />
          <Slots
            title="Looting bag"
            cells={cellsOf(lootingBag, suggested, observed)}
            size={bagSize}
            answers={answered}
          />
          <p className="planner-key">
            <span data-kind="setup">Setup and potions</span>
            <span data-kind="open">Not answered</span>
          </p>
        </div>
        <div className="planner-questions">
          <h2 className="log-title osrs-text-bold">
            What do you want to do with these?
          </h2>
          {accept.length > 0 && (
            <div className="planner-accept">
              <span>{fmt(accept.length)} have a suggestion.</span>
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
