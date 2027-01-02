import { ItemSlot } from "@/components/ui/item-slot";
import { items } from "@osrskit/game-data/items";
import { fmt, Sprite } from "../storage/storage";
import type { Answers } from "./answers";
import type { Observed, Suggested } from "./planner";
import { lootingBags } from "./storage-rules";

type Cell = {
  id: number;
  name: string;
  quantity: number;
  /** The item that is asked about, unless it is part of the setup. */
  question?: number;
};

/** What would be in a storage, with a cell for every slot that it takes. */
export function cellsOf(
  name: string,
  suggested: Suggested,
  observed: Observed,
) {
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

/** A grid as in the game. */
export function Slots({
  title,
  cells,
  size,
  answers,
  onShow,
}: {
  title: string;
  cells: Cell[];
  size: number;
  /** To mark what still has to be answered. */
  answers?: NonNullable<Answers["items"]>;
  /** Goes to the question about an item. */
  onShow?: (question: number) => void;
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
          return question === undefined || !onShow ? (
            <div
              key={index}
              title={label}
              data-kind={
                question !== undefined || lootingBags.includes(id)
                  ? undefined
                  : "setup"
              }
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
              data-kind={answers?.[question] ? undefined : "open"}
              onClick={() => onShow(question)}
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
