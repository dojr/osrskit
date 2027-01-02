/** A character in one kind of game, such as the main one or a league. */
export type GameProfile = {
  accountHash: string;
  displayName?: string;
  /** What RuneLite calls the kind of game. */
  type: string;
};

/** The same for every way to write a character's name, as the game sees it. */
export const nameKey = (name: string) =>
  name.trim().toLowerCase().replaceAll("_", " ");

/**
 * What an export's character is called here. They have other storages in special
 * worlds, so those are kept apart as another character, such as "Zezima
 * (Deadman)", which is what the plugin calls their folder too.
 */
export const characterName = ({
  character,
  mode,
}: {
  character?: string;
  mode?: string;
}) => (character && mode ? `${character} (${mode})` : character || undefined);

/**
 * Splits a storage export's character name from a special game mode suffix,
 * such as "Zezima (Deadman)".
 */
export function splitCharacterMode(name: string): {
  name: string;
  mode?: string;
} {
  const match = /^(.+) \(([^)]+)\)$/.exec(name.trim());
  return match ? { name: match[1], mode: match[2] } : { name: name.trim() };
}

/** The special worlds a profile is from, or nothing for the main game. */
export const profileMode = ({ type }: GameProfile) =>
  type === "STANDARD"
    ? undefined
    : type
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
