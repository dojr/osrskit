import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ItemSlot } from "@/components/ui/item-slot";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import type { WornSlot } from "@osrskit/game-data/item-facts";
import { items } from "@osrskit/game-data/items";
import { fmt, Sprite } from "../storage/storage";
import type { ActivityAnswer } from "./answers";
import type { Grind } from "./grinds";
import { NumberField } from "./number-field";
import { inventorySize } from "./storage-rules";

export type OwnedItem = {
  id: number;
  name: string;
  quantity: number;
  slot?: WornSlot;
  /** Names of the storages it is in. */
  places: string[];
};

/** As the game lays them out, in three columns. */
const layout: (WornSlot | undefined)[] = [
  undefined,
  "head",
  undefined,
  "cape",
  "neck",
  "ammo",
  "weapon",
  "body",
  "shield",
  undefined,
  "legs",
  undefined,
  "hands",
  "feet",
  "ring",
];
const slotNames: Record<WornSlot, string> = {
  head: "Head",
  cape: "Cape",
  neck: "Neck",
  ammo: "Ammo",
  weapon: "Weapon",
  body: "Body",
  shield: "Shield",
  legs: "Legs",
  hands: "Hands",
  feet: "Feet",
  ring: "Ring",
};
const nameOf = (id: number) => items.get(id)?.name ?? "Item " + id;

type Brought = NonNullable<ActivityAnswer["bring"]>;

/** Items to bring, with how many of each. */
function BringList({
  list,
  onChange,
}: {
  list: Brought;
  onChange: (next: Brought) => void;
}) {
  return (
    <ul className="planner-bring">
      {list.map(({ id, quantity }) => (
        <li key={id}>
          <ItemSlot>
            <Sprite id={String(id)} />
          </ItemSlot>
          <span>{nameOf(id)}</span>
          <NumberField
            label={"How many: " + nameOf(id)}
            value={quantity}
            min={1}
            whole
            onChange={(quantity = 1) =>
              onChange(
                list.map((other) =>
                  other.id === id ? { id, quantity } : other,
                ),
              )
            }
          />
          <Button
            size="sm"
            aria-label={"Don't bring " + nameOf(id)}
            onClick={() => onChange(list.filter((other) => other.id !== id))}
          >
            Remove
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** What is worn and brought for the grind. */
export function GearTab({
  grind,
  worn,
  bring,
  custom,
  potions,
  customPotions,
  styled,
  food,
  owned,
  setOwn,
}: {
  grind: Grind;
  worn: number[];
  bring: Brought;
  /** Whether it was picked here, rather than being what is worn now. */
  custom: boolean;
  potions: Brought;
  /** Whether they were changed here, rather than going by the styles. */
  customPotions: boolean;
  /** Whether they said which styles they use. */
  styled: boolean;
  /** Slots that all of this leaves for food. Below zero if it doesn't fit. */
  food: number;
  owned: Map<number, OwnedItem>;
  setOwn: (changes: Partial<ActivityAnswer>) => void;
}) {
  const [picking, setPicking] = useState<WornSlot | "bring">();
  const inSlot = (slot: WornSlot) =>
    worn.find((id) => items.get(id)?.slot === slot);
  const weapon = inSlot("weapon");
  const twoHanded = weapon !== undefined && items.get(weapon)?.twoHanded;

  function wear(slot: WornSlot, id?: number) {
    const rest = worn.filter((other) => {
      const item = items.get(other);
      if (item?.slot === slot) return false;
      if (id === undefined) return true;
      // A weapon for two hands and a shield take each other's place.
      if (slot === "shield") return !item?.twoHanded;
      return !(items.get(id)?.twoHanded && item?.slot === "shield");
    });
    setOwn({ worn: id === undefined ? rest : [...rest, id] });
  }
  const setBring = (next: Brought) =>
    setOwn({ bring: next.length ? next : undefined });
  const setPotions = (next: Brought) =>
    setOwn({ potions: next.map(({ id, quantity }) => ({ id, quantity })) });

  return (
    <ScrollArea className="pane-scroll">
      <div className="planner-gear">
        <section>
          <h2 className="log-title osrs-text-bold">Worn</h2>
          <div className="planner-worn">
            {layout.map((slot, index) => {
              if (!slot) return <span key={index} />;
              const id = inSlot(slot);
              const label =
                slotNames[slot] +
                ": " +
                (id !== undefined
                  ? nameOf(id)
                  : slot === "shield" && twoHanded
                    ? "Taken by your weapon"
                    : "Nothing");
              return (
                <button
                  key={slot}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => setPicking(slot)}
                >
                  <ItemSlot>
                    {id === undefined ? (
                      <span className="planner-slot-name">
                        {slotNames[slot]}
                      </span>
                    ) : (
                      <Sprite id={String(id)} />
                    )}
                  </ItemSlot>
                </button>
              );
            })}
          </div>
          <p className="planner-note">
            {custom
              ? "Press a slot to change it."
              : "This is what you're wearing now. Press a slot to change it."}
          </p>
          {custom && (
            <Button size="sm" onClick={() => setOwn({ worn: undefined })}>
              Use what I'm wearing
            </Button>
          )}
        </section>
        <section>
          <h2 className="log-title osrs-text-bold">Also bring</h2>
          {bring.length ? (
            <BringList list={bring} onChange={setBring} />
          ) : (
            <p className="planner-note">
              {grind.counts === "kills"
                ? "Weapons to switch to, a heart, runes or anything else you need."
                : "Tools, pouches, runes or anything else you need."}
            </p>
          )}
          <Button
            size="sm"
            disabled={bring.length >= inventorySize}
            onClick={() => setPicking("bring")}
          >
            Add an item
          </Button>
          {grind.counts === "kills" && (
            <>
              <h2 className="log-title osrs-text-bold">Potions</h2>
              {potions.length > 0 && (
                <BringList list={potions} onChange={setPotions} />
              )}
              <p className="planner-note">
                {potions.length > 0
                  ? (customPotions
                      ? "These are your own amounts."
                      : "Suggested for the styles you picked. Change them if you need more or less.") +
                    (food > 0
                      ? ` They leave ${food} ${food === 1 ? "slot" : "slots"} for food.`
                      : food === 0
                        ? " They leave no slots for food."
                        : ` There ${food === -1 ? "is 1 slot" : `are ${-food} slots`} too few.`)
                  : customPotions
                    ? "You're not bringing any potions."
                    : styled
                      ? "There's no room for potions, or you have none for your styles."
                      : "Pick your styles under 1. Goal to get potions suggested."}
              </p>
              {customPotions && (
                <Button
                  size="sm"
                  onClick={() => setOwn({ potions: undefined })}
                >
                  Use suggested potions
                </Button>
              )}
            </>
          )}
        </section>
      </div>
      <ItemPicker
        slot={picking}
        close={() => setPicking(undefined)}
        owned={[...owned.values()].filter(({ id, slot }) =>
          picking === "bring"
            ? ![...bring, ...(customPotions ? potions : [])].some(
                (other) => other.id === id,
              )
            : slot === picking,
        )}
        pick={(id) => {
          if (picking === "bring")
            setBring([...bring, { id: id!, quantity: 1 }]);
          else if (picking) wear(picking, id);
          setPicking(undefined);
        }}
      />
    </ScrollArea>
  );
}

/** Enough to fill a screen, as someone can own thousands of kinds. */
const listedAtOnce = 100;

function ItemPicker({
  slot,
  close,
  owned,
  pick,
}: {
  /** Nothing when it is closed. */
  slot?: WornSlot | "bring";
  close: () => void;
  owned: OwnedItem[];
  pick: (id?: number) => void;
}) {
  // Stays while it closes, so that the title does not change under it.
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = owned
    .filter(({ name }) => name.toLowerCase().includes(term))
    .toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <Dialog
      open={slot !== undefined}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onOpenChangeComplete={() => setQuery("")}
    >
      <DialogContent
        className="planner-picker"
        title={
          slot && slot !== "bring" ? slotNames[slot] : "Pick an item to bring"
        }
      >
        <SearchField
          size="sm"
          aria-label="Search your items"
          placeholder="Search your items"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ScrollArea className="planner-picker-list">
          <div className="osrs-list">
            {slot !== "bring" && !term && (
              <button
                type="button"
                className="osrs-list-item"
                onClick={() => pick()}
              >
                Nothing
              </button>
            )}
            {matches
              .slice(0, listedAtOnce)
              .map(({ id, name, quantity, places }) => (
                <button
                  key={id}
                  type="button"
                  className="osrs-list-item"
                  onClick={() => pick(id)}
                >
                  <ItemSlot>
                    <Sprite id={String(id)} />
                  </ItemSlot>
                  <span>
                    {name}
                    {quantity > 1 && " × " + fmt(quantity)}
                    <small>{places.join(", ")}</small>
                  </span>
                </button>
              ))}
          </div>
          {!matches.length && (
            <p className="planner-note">
              {term
                ? "You don't have anything like that."
                : "You don't have anything for this slot."}
            </p>
          )}
          {matches.length > listedAtOnce && (
            <p className="planner-note">
              Search to see the other {fmt(matches.length - listedAtOnce)}.
            </p>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
