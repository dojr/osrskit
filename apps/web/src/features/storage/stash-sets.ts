/**
 * What each STASH unit takes, with everything that is as good as it. From the
 * data of Dude, Where's My Stuff?, without what the clue only needs to be
 * carried, such as a sled. Variants that RuneLite's emote clues and the OSRS
 * Wiki's STASH page both list are added to it, and what a unit refuses, such as
 * broken Barrows equipment, is taken out.
 */
import data from "./stash-sets.json" with { type: "json" };

type Piece = {
  name: string;
  /**
   * One of these. It is an item, or several that only count together, such as
   * the parts of a Barrows set, each with the IDs it can have.
   */
  any: (number | number[][])[];
  /** Goes in with the rest, which are also enough without it. */
  optional?: boolean;
  /** What each part of each set is called, where the clue does not say. */
  names?: string[][];
};
const sets = data as Record<string, Piece[]>;

/** The ID in the name of a STASH unit, as in storage.json. */
const unitId = (place: string) => /^STASH #(\d+)$/.exec(place)?.[1] ?? "";

export const stashUnits = Object.keys(sets).map((id) => "STASH #" + id);
export const isStashUnit = (place: string) =>
  Object.hasOwn(sets, unitId(place));
export const stashPieces = (place: string) =>
  (sets[unitId(place)] ?? []).flatMap(({ name, optional }) =>
    optional ? [] : [name],
  );

/** What fits in one place of a STASH unit. */
export type StashSlot = { ids: number[]; name?: string };

/**
 * The ways to fill a unit, each as its places. There are several where it takes
 * one of several whole sets, and a mix of them is refused.
 */
export function stashSlots(place: string): StashSlot[][] {
  const pieces = (sets[unitId(place)] ?? []).filter(
    ({ optional }) => !optional,
  );
  const whole = pieces.length === 1 ? pieces[0] : undefined;
  if (whole?.any.every((option) => typeof option !== "number"))
    return whole.any.map((set, i) =>
      set.map((ids, j) => ({ ids, name: whole.names?.[i]?.[j] })),
    );
  return [
    pieces.map(({ any }) => ({
      ids: any.filter((option) => typeof option === "number"),
    })),
  ];
}

/** Which of these items fill a STASH unit, if they are enough for it. */
export function fillStash(place: string, items: number[]) {
  const pieces = sets[unitId(place)];
  if (!pieces) return;
  const left = [...items];
  const used: number[] = [];
  for (const { any, optional } of pieces) {
    const found = any
      .map((option) =>
        typeof option === "number"
          ? left.includes(option)
            ? [option]
            : undefined
          : option.map((ids) => ids.find((id) => left.includes(id))),
      )
      .find((ids): ids is number[] => !!ids && !ids.includes(undefined));
    if (!found && optional) continue;
    if (!found) return;
    for (const id of found) left.splice(left.indexOf(id), 1);
    used.push(...found);
  }
  return used;
}
