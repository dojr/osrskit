import type { Item, Snapshot, StorageInfo } from "./data";
import {
  furniture,
  houseSets,
  incompletePieces,
  inCostumeRoom,
  type LogSection,
  type MissingPiece,
} from "./house-sets.ts";
import { compareStashes, stashLabel, stashParts } from "./stash.ts";
import requirements from "./stash-requirements.json" with { type: "json" };
import notes from "./stash-notes.json" with { type: "json" };
import { stashSlots } from "./stash-sets.ts";

/** What fits in one place in a set or STASH unit. */
type Slot = {
  /** What to show for it. */
  piece: MissingPiece;
  ids: Set<string>;
  /** Notes have an ID of their own, but the same name as the item. */
  names: Set<string>;
};

/** A costume room piece takes only itself. */
const costumeSlot = (piece: MissingPiece): Slot => ({
  piece,
  ids: new Set([piece.id]),
  names: new Set([piece.name.toLowerCase()]),
});

/** The item that each note of something a STASH unit takes is for. */
const notedItems = new Map(
  Object.entries(notes).map(([note, item]) => [note, String(item)]),
);

/**
 * Every STASH unit by label, with an icon for each requirement. One icon can
 * stand for several items, which src/features/storage/stash-sets.json lists.
 */
export const stashUnits = new Map(
  Object.entries(requirements).map(([unit, wanted]) => {
    const id = "STASH #" + unit;
    const pieces = Object.entries(wanted).map(([name, icon]): MissingPiece => ({
      name,
      id: String(icon),
    }));
    const sets = stashSlots(id).map((set) =>
      set.map(({ ids, name }, i): Slot => ({
        // A single icon for a whole set does not say which part is missing.
        piece:
          set.length === pieces.length
            ? pieces[i]
            : {
                name: `${name} (${pieces[0].name.toLowerCase()})`,
                id: String(ids[0]),
              },
        ids: new Set(ids.map(String)),
        names: new Set(),
      })),
    );
    return [stashLabel(id), { pieces, sets }];
  }),
);

type Stored = Pick<Snapshot, "rows" | "storages">;

/** Everything that can be fetched, such as to go in a set or STASH unit. */
export function withinReach({ rows, storages }: Stored) {
  // Only Ultimate Ironmen have no bank. They cannot take a piece out of the
  // costume room until its whole set is in there, or anything out of a looting
  // bag without destroying it.
  const banked = storages.some(({ name }) => name === "Bank");
  const stuck = banked ? undefined : incompletePieces(rows);
  return rows.filter((item) => {
    const { category, storage, copy } = item;
    if (copy || stuck?.has(item)) return false;
    if (category === "poh") return inCostumeRoom(storage);
    return (
      // In use already, not an item, or lost unless it is fetched in time.
      !["stash", "coins", "minigames", "death"].includes(category) &&
      // May have been sold since.
      storage !== "Grand Exchange Offers" &&
      (banked || storage !== "Looting Bag")
    );
  });
}

/** The piece with where it is, if anywhere. */
function locate(piece: MissingPiece, stacks: Item[]): MissingPiece {
  if (!stacks.length) return piece;
  const name = piece.name.toLowerCase();
  const places = stacks.map(
    ({ item_name, quantity, storage, noted }) =>
      (item_name.toLowerCase() === name
        ? quantity.toLocaleString("en-US")
        : item_name +
          (quantity > 1 ? " × " + quantity.toLocaleString("en-US") : "")) +
      " in " +
      storage +
      (noted === "True" ? " (noted)" : ""),
  );
  const more = places.length - 3;
  return {
    ...piece,
    owned:
      "You have " +
      places.slice(0, 3).join(", ") +
      (more > 0
        ? ` and more in ${more} other place${more > 1 ? "s" : ""}`
        : ""),
  };
}

/** Finds what fits, with what is easiest to use first. */
function finder(items: Item[]) {
  const byId = new Map<string, Item[]>();
  const notedByName = new Map<string, Item[]>();
  const add = (map: Map<string, Item[]>, key: string, item: Item) =>
    map.set(key, [...(map.get(key) ?? []), item]);
  for (const item of items) {
    const noted = item.noted === "True";
    // Some are only known by name.
    if (item.item_id)
      add(byId, (noted && notedItems.get(item.item_id)) || item.item_id, item);
    if (noted) add(notedByName, item.item_name.toLowerCase(), item);
  }
  // Taking a piece out of the costume room breaks up a set.
  const last = ({ storage, noted }: Item) =>
    inCostumeRoom(storage) ? 2 : noted === "True" ? 1 : 0;
  return ({ ids, names }: Slot) =>
    [
      ...new Set([
        ...[...ids].flatMap((id) => byId.get(id) ?? []),
        ...[...names].flatMap((name) => notedByName.get(name) ?? []),
      ]),
    ].sort((a, b) => last(a) - last(b) || b.quantity - a.quantity);
}

/** Sections to fill or complete, and whether some want the same item. */
export type Ready = { sections: LogSection[]; contested: boolean };
/** A section with the stacks each of its missing pieces could come from. */
type Candidate = { section: LogSection; sources: Item[][] };

/** Whether what they all want is more than there is. */
function isContested(candidates: Candidate[]) {
  const left = new Map<Item, number>();
  return candidates.some(({ sources }) =>
    sources.some((stacks) => {
      const stack = stacks.find((item) => left.get(item) !== 0);
      if (!stack) return true;
      left.set(stack, (left.get(stack) ?? stack.quantity) - 1);
      return false;
    }),
  );
}

/** Groups what is ready in the order of the headings. */
function ready(candidates: Candidate[], headings: string[], short: string) {
  const under = (heading: string) =>
    candidates.filter(({ section }) => section.group === heading);
  return {
    sections: [...headings, short].flatMap((heading) =>
      under(heading).map(({ section }) => section),
    ),
    contested: isContested(headings.flatMap(under)),
  };
}

export const shortOf = {
  stash: "One item short",
  poh: "One piece short",
};

export type OwnedElsewhere = ReturnType<typeof ownedElsewhere>;

/** What a STASH unit or costume set lacks, and where else that is. */
export function ownedElsewhere(stored: Stored) {
  const { rows, storages } = stored;
  const reach = withinReach(stored);
  const find = finder(reach);
  // Pieces that are in the costume room already belong to a set there.
  const findPiece = finder(reach.filter(({ category }) => category !== "poh"));

  /**
   * A unit's requirements. Where it takes one of several whole sets, they are
   * about the one that the most of is owned, as a mix of them is refused.
   */
  function requirementsOf(name: string) {
    const unit = stashUnits.get(name);
    if (!unit) return;
    const best = unit.sets
      .map((slots) => {
        const sources = slots.map(find);
        const missing = sources.filter((stacks) => !stacks.length).length;
        return { slots, sources, missing };
      })
      .reduce((best, next) => (next.missing < best.missing ? next : best));
    const { slots, sources, missing } = best;
    const pieces =
      missing === slots.length
        ? unit.pieces
        : slots.map(({ piece }, i) => locate(piece, sources[i]));
    return { pieces, sources, missing };
  }

  /** The same sections, with where each missing piece is. */
  const annotate = (sections: LogSection[]) =>
    sections.map((section) => ({
      ...section,
      slots: section.slots?.map((piece) => {
        return "id" in piece
          ? locate(piece, findPiece(costumeSlot(piece)))
          : piece;
      }),
    }));

  return {
    requirementsOf,
    annotate,

    /** The STASH units that can be filled, or nearly. */
    stashes(): Ready {
      const filled = new Set(
        rows
          .filter(({ category }) => category === "stash")
          .map(({ storage }) => storage),
      );
      const seen = new Map(
        storages
          .filter(({ category }) => category === "stash")
          .map((storage): [string, StorageInfo] => [storage.name, storage]),
      );
      const candidates = [...stashUnits.keys()]
        .filter((name) => !filled.has(name))
        .sort(compareStashes)
        .flatMap((name): Candidate[] => {
          const { pieces, sources, missing } = requirementsOf(name)!;
          if (missing > 1 || sources.length === missing) return [];
          const [tier, place] = stashParts(name);
          const unbuilt = seen.get(name)?.built === false;
          const doubt = !seen.get(name)?.observed
            ? " · may be filled already"
            : unbuilt && missing
              ? " · not built yet"
              : "";
          return [
            {
              section: {
                name: place,
                items: [],
                slots: pieces,
                group: missing
                  ? shortOf.stash
                  : unbuilt
                    ? "Ready once built"
                    : "Ready to fill",
                note: tier + doubt,
              },
              sources,
            },
          ];
        });
      return ready(
        candidates,
        ["Ready to fill", "Ready once built"],
        shortOf.stash,
      );
    },

    /** The costume sets that can be completed, or nearly. */
    costumes(): Ready {
      const candidates = furniture.flatMap((location) => {
        const items = rows.filter(({ storage }) => storage === location);
        const seen = storages.some(
          ({ name, observed }) => name === location && observed,
        );
        // Without having seen inside, what is missing is not known.
        if (!seen) return [];
        return annotate(houseSets(items, location, rows)).flatMap(
          ({ slots, ...section }): Candidate[] => {
            // A piece that several sets share is only listed with one of them.
            const all = (slots ?? []).map((piece) =>
              "id" in piece
                ? (items.find(({ item_id }) => item_id === piece.id) ?? piece)
                : piece,
            );
            const gaps = all.filter((piece) => "id" in piece);
            const missing = gaps.filter(({ owned }) => !owned).length;
            if (!gaps.length || missing > 1 || all.length === missing)
              return [];
            return [
              {
                section: {
                  ...section,
                  slots: all,
                  group: missing ? shortOf.poh : "Ready to complete",
                  note: location.replace("POH ", ""),
                },
                sources: gaps.map((piece) => findPiece(costumeSlot(piece))),
              },
            ];
          },
        );
      });
      return ready(candidates, ["Ready to complete"], shortOf.poh);
    },
  };
}
