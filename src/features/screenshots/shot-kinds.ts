// What a screenshot can be of. Each kind is listed once here, so that the compiler
// finds any that is misspelled elsewhere.

/** What RuneLite's own can be of, which are those that can be uploaded. */
export const uploadKinds = [
  "level",
  "quest",
  "death",
  "pet",
  "collection",
  "combat-task",
  "league-task",
  "boss",
  "chest",
  "clue",
  "drop",
  "kingdom",
  "manual",
  "other",
] as const;
export type UploadKind = (typeof uploadKinds)[number];

const shotKinds = [
  ...uploadKinds,
  // Only Dink sends these.
  "diary",
  // Only on the timeline, which works them out.
  "maxed",
  "about-99",
] as const;
export type ShotKind = (typeof shotKinds)[number];

const isOneOf = <T extends string>(kinds: readonly T[], kind: string) =>
  kinds.some((known) => known === kind);
export const isUploadKind = (kind: string): kind is UploadKind =>
  isOneOf(uploadKinds, kind);
const isShotKind = (kind: string): kind is ShotKind => isOneOf(shotKinds, kind);

/** The kind of one that was saved. A later version may have added others. */
export const readKind = (kind: string): ShotKind =>
  isShotKind(kind) ? kind : "other";
