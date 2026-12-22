import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
// The descriptor and noun columns of the game's sailing_boat_name_options table
// (DBTableID 187, rows 8546 and 8547), in order. New options are added by updates.
import { descriptors, nouns } from "./boat-names.json";

/** Boat names by storage. The file is optional and unknown names are left out. */
export async function boatNames() {
  const names: Record<string, string> = {};
  let rows: Record<string, string>[];
  try {
    rows = parse(await readFile("data/dwms-boats.csv", "utf8"), {
      columns: true,
      bom: true,
      skip_empty_lines: true,
    });
  } catch {
    return names;
  }
  for (const { storage, descriptor_id, noun_id } of rows) {
    // IDs are positions counted from 1.
    const descriptor = descriptors[Number(descriptor_id) - 1];
    const noun = nouns[Number(noun_id) - 1];
    if (descriptor && noun) names[storage] = descriptor + " " + noun;
  }
  return names;
}
