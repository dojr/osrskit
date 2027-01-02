import { z } from "zod";
import { nonEmptyStringSchema } from "../../shared/schemas.ts";
import { storageIcons } from "./storage-icons.ts";
import { characterName } from "./players.ts";
import { stashLabel } from "./stash.ts";
import type { Item, StorageInfo } from "./data";
import type { Place } from "./favourites";

const boatSchema = z.object({
  slot: z.int(),
  name: z.string().optional(),
  type: z.string().optional(),
  port: z.string().optional(),
  capsized: z.boolean(),
  hp: z.number(),
  maxHp: z.number(),
  hull: z.string().optional(),
  keel: z.string().optional(),
  sail: z.string().optional(),
  steering: z.string().optional(),
  trim: z.string().optional(),
  flag: z.string().optional(),
  brazier: z.string().optional(),
  facilities: z.array(z.object({ slot: z.int(), name: z.string() })),
});
/** A boat's fittings, by name. Parts it does not have are left out. */
export type Boat = z.infer<typeof boatSchema>;

export const exportSchema = z.object({
  version: z.literal(1),
  /** Whose storage this is. */
  character: z.string().optional(),
  /** The special worlds it is from, such as "Deadman". Not set for the main game. */
  mode: z.string().optional(),
  containers: z.array(
    z.object({
      category: nonEmptyStringSchema,
      name: nonEmptyStringSchema,
      /** False until the plugin has seen inside the container. */
      observed: z.boolean(),
      updatedAt: z.string().optional(),
      imported: z.boolean().optional(),
      items: z.array(
        z.object({
          id: z.int(),
          name: nonEmptyStringSchema,
          noted: z.boolean(),
          quantity: z.int(),
          tab: z.int().optional(),
          potion: z
            .object({ id: z.int(), name: z.string(), favourite: z.boolean() })
            .optional(),
        }),
      ),
      boat: boatSchema.optional(),
      stash: z.object({ built: z.boolean() }).optional(),
      deathbank: z.object({ type: z.string(), locked: z.boolean() }).optional(),
      /** Only in what is read from Dude, Where's My Stuff?, not from the plugin. */
      deathpile: z
        .object({
          /** Of being logged in until it is gone, as of when it was saved. */
          minutesLeft: z.number().optional(),
        })
        .optional(),
    }),
  ),
});
/** The parts of the companion plugin's storage.json (version 1) shown here. */
export type Export = z.infer<typeof exportSchema>;

export function formatTimestamp(iso: string) {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

/** What a container is called on the site. */
function storageName({
  name,
  boat,
}: Pick<Export["containers"][number], "name" | "boat">) {
  // Boats are exported under their own name. Unnamed ones keep the numbered one.
  const numbered = boat && "Sailing Boat " + boat.slot;
  return numbered && name !== numbered
    ? numbered + " · " + name
    : stashLabel(name);
}

/** A copy of an export's text to share, without what was not asked for. */
export function shareableExport(
  text: string,
  { named, place }: { named: boolean; place?: Place },
) {
  const { character, mode, containers, ...rest }: Export = JSON.parse(text);
  return JSON.stringify({
    ...rest,
    ...(named && { character, mode }),
    containers: place
      ? containers
          .filter(
            (container) =>
              container.category === place.category &&
              storageName(container) === place.name,
          )
          // Only the cargo hold was asked for, not the boat and where it is.
          .map(({ boat, ...container }) => ({
            ...container,
            name: storageName({ name: container.name, boat }),
          }))
      : containers,
  });
}

/** Reads and validates the plugin's storage.json (version 1) as raw Export data. */
export function readExport(text: string): Export {
  const parsed: unknown = JSON.parse(text);
  return exportSchema.parse(parsed);
}

/** Reads the plugin's storage.json. Throws if the text is anything else. */
export function parseExport(text: string) {
  const from = readExport(text);
  const { character, mode, containers } = from;
  const rows: Item[] = [];
  const storages: StorageInfo[] = [];
  const boats: (Boat & { storage: StorageInfo })[] = [];
  for (const container of containers) {
    const { category, observed, updatedAt, imported, items, boat, stash } =
      container;
    const storage = storageName(container);
    const updated = updatedAt ? formatTimestamp(updatedAt) : "";
    const info: StorageInfo = {
      category,
      name: storage,
      observed,
      updated,
      imported,
      built: stash?.built,
    };
    storages.push(info);
    if (boat) boats.push({ ...boat, storage: info });
    for (const item of items)
      rows.push({
        category,
        storage,
        // Points and other counters have no item, which is exported as 0.
        item_id: item.id > 0 ? String(item.id) : "",
        item_name: item.name,
        iconId: item.id > 0 ? undefined : storageIcons.get(item.name),
        noted: item.noted ? "True" : "False",
        quantity: item.quantity,
        tab: item.tab,
        potion: item.potion,
        updated,
      });
  }
  return {
    /** The export itself, for what works with more than its rows. */
    from,
    character: characterName({ character, mode }),
    rows,
    storages,
    boats,
  };
}
