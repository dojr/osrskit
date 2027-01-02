/** Skills in the order the game numbers them for what an item takes to wear. */
export const skills = [
  "Attack",
  "Defence",
  "Strength",
  "Hitpoints",
  "Ranged",
  "Prayer",
  "Magic",
  "Cooking",
  "Woodcutting",
  "Fletching",
  "Fishing",
  "Firemaking",
  "Crafting",
  "Smithing",
  "Mining",
  "Herblore",
  "Agility",
  "Thieving",
  "Slayer",
  "Farming",
  "Runecraft",
  "Hunter",
  "Construction",
  "Sailing",
] as const;
export type Skill = (typeof skills)[number];

/** Where something is worn. */
export const wornSlots = [
  "head",
  "cape",
  "neck",
  "ammo",
  "weapon",
  "body",
  "shield",
  "legs",
  "hands",
  "feet",
  "ring",
] as const;
export type WornSlot = (typeof wornSlots)[number];

/** What src/shared/item-facts.json has, written by scripts/update-item-facts.ts. */
export type ItemData = {
  updated: string;
  /** IDs of notes, each with the item it is for. */
  notes: [note: number, item: number][];
  /** Flags are "t" for tradeable and "s" for stackable. A slot can be "2h". */
  items: Record<
    string,
    [
      name: string,
      flags?: string,
      slot?: string,
      needs?: [skill: number, level: number][],
    ]
  >;
};

export type ItemFacts = {
  /** Of the item itself, also when it was looked up by its note. */
  id: number;
  name: string;
  noted: boolean;
  tradeable: boolean;
  /** Whether any number of them share a slot, as notes do. */
  stackable: boolean;
  /** Not set for things that cannot be worn, or that nobody wrote down. */
  slot?: WornSlot;
  twoHanded: boolean;
  /**
   * Levels to wear it. Only those the game's files list, so none here does not
   * mean that there are none.
   */
  needs: { skill: Skill; level: number }[];
};

export type ItemBook = {
  updated: string;
  get: (id: number) => ItemFacts | undefined;
  /** The ID of an item's note, if it can be noted. */
  noteOf: (id: number) => number | undefined;
  /**
   * The item with this name. Several can share one, such as the coins that only
   * a quest has. The first that can be traded is the one people mean.
   */
  find: (name: string) => ItemFacts | undefined;
};

export function itemBook({ updated, notes, items }: ItemData): ItemBook {
  const noted = new Map(notes);
  const noteIds = new Map(notes.map(([note, item]) => [item, note]));
  let names: Map<string, number> | undefined;
  function get(id: number): ItemFacts | undefined {
    const base = noted.get(id) ?? id;
    const item = items[base];
    if (!item) return;
    const [name, flags = "", slot, needs = []] = item;
    return {
      id: base,
      name,
      noted: noted.has(id),
      tradeable: flags.includes("t"),
      stackable: noted.has(id) || flags.includes("s"),
      slot: slot ? (slot === "2h" ? "weapon" : (slot as WornSlot)) : undefined,
      twoHanded: slot === "2h",
      needs: needs.map(([skill, level]) => ({ skill: skills[skill], level })),
    };
  }
  return {
    updated,
    get,
    noteOf: (id) => noteIds.get(id),
    find(name) {
      if (!names) {
        names = new Map();
        for (const tradeable of [true, false])
          for (const [id, [itemName, flags = ""]] of Object.entries(items)) {
            const key = itemName.toLowerCase();
            if (flags.includes("t") === tradeable && !names.has(key))
              names.set(key, Number(id));
          }
      }
      const id = names.get(name.toLowerCase());
      return id === undefined ? undefined : get(id);
    },
  };
}
