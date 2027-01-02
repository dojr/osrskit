import { folderCharacter } from "../screenshots/runelite-screenshots.ts";
import { nameKey } from "../storage/players.ts";
import {
  groupBy,
  type Merged,
  type Source,
  type TimelineCharacter,
  type TimelineShot,
} from "./timeline-types.ts";

/** What a folder is called here, to compare it by. */
const keyOf = (name: string) => nameKey(folderCharacter(name));

/** Everything there are screenshots of, the latest first. */
export function sourcesOf(
  shots: TimelineShot[],
  saved: { id: string; name: string; latest: string }[],
) {
  const sources = new Map<string, Source>();
  for (const { folder, taken } of shots) {
    const source = sources.get(folder);
    if (!source) sources.set(folder, { name: folder, latest: taken, count: 1 });
    else {
      source.count++;
      if (taken > source.latest) source.latest = taken;
    }
  }
  for (const { id, name, latest } of saved) {
    const folder = [...sources.values()].find(
      (source) => keyOf(source.name) === nameKey(name),
    );
    if (!folder) sources.set(name, { name, latest, count: 0, account: id });
    else {
      folder.account = id;
      if (latest > folder.latest) folder.latest = latest;
    }
  }
  return [...sources.values()].sort((a, b) => (a.latest < b.latest ? 1 : -1));
}

/** Everyone there are screenshots of, whoever played last first. */
export function charactersOf(
  sources: Source[],
  merged: Merged,
): TimelineCharacter[] {
  function belongsTo(name: string) {
    const passed = [name];
    while (true) {
      const next = merged[passed.at(-1)!];
      if (next === undefined || next === passed.at(-1)) return passed.at(-1)!;
      const before = passed.indexOf(next);
      // Those that belong to each other are one.
      if (before >= 0) return passed.slice(before).sort()[0];
      passed.push(next);
    }
  }
  return [...groupBy(sources, ({ name }) => belongsTo(name))].map(
    ([id, sources]) => ({ id, sources }),
  );
}

/**
 * Puts together what is known to be of one character, by the names of each, the
 * latest first.
 */
export function guessMerged(sources: string[], names: string[][]) {
  const merged: Merged = {};
  for (const source of sources) {
    const key = keyOf(source);
    const known = names
      .map((list) => list.map(nameKey))
      .find((list) => list.includes(key)) ?? [key];
    const [first] = sources
      .filter((other) => known.includes(keyOf(other)))
      .sort((a, b) => known.indexOf(keyOf(a)) - known.indexOf(keyOf(b)));
    if (first !== source) merged[source] = first;
  }
  return merged;
}

/** Moves a source to another character, or makes it one of its own. */
export function moveSource(merged: Merged, source: string, to = source) {
  // The rest stay together when the one they belong to leaves.
  const left = Object.keys(merged).filter(
    (other) => other !== source && merged[other] === source,
  );
  const heir = to === source ? left[0] : to;
  return {
    ...merged,
    ...Object.fromEntries(left.map((other) => [other, heir])),
    [source]: to,
  };
}
