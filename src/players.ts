/** What tells whose an open file is. */
export type Owned = {
  /** From the file, or typed in for one that does not say. */
  name?: string;
  /** Set when the file does not say whose it is, as with CSVs. */
  nameless?: boolean;
  text: string;
};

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

/** Whose storage.json this is, if it says so. */
export const characterOf = (text: string) => characterName(JSON.parse(text));

/** Writes whose it is in the text of a storage.json, unless it says so. */
export function withCharacter(text: string, name?: string) {
  const { mode, ...file } = JSON.parse(text);
  return name && !file.character
    ? JSON.stringify({ ...file, character: name })
    : text;
}

/** The game does not tell names apart by case, or spaces from underscores. */
const sameName = (a: string, b: string) => {
  const [first, second] = [a, b].map((name) =>
    name.trim().toLowerCase().replaceAll("_", " "),
  );
  return first === second;
};

export const findPlayer = <T extends Owned>(players: T[], name: string) =>
  players.find((player) => player.name && sameName(player.name, name));

/**
 * The player that a file's latest text is for, or nothing if it is someone new.
 * `last` is who the file was for before, if it was open already.
 */
export function ownerOf<T extends Owned>(players: T[], text: string, last?: T) {
  const name = characterOf(text);
  if (name)
    return findPlayer(players, name) ?? (last && !last.name ? last : undefined);
  return (
    last ??
    // The same file again.
    players.find(
      (player) =>
        player.nameless && player.text === withCharacter(text, player.name),
    )
  );
}

/** What to call each player, by name and with those without one last. */
export function playerLabels<T extends Owned & { modified: number }>(
  players: T[],
) {
  const named = players
    .filter(({ name }) => name)
    .sort((a, b) => a.name!.localeCompare(b.name!));
  const unnamed = players
    .filter(({ name }) => !name)
    .sort((a, b) => a.modified - b.modified);
  return [
    ...named.map((player) => ({ player, label: player.name! })),
    ...unnamed.map((player, i) => ({
      player,
      label: i ? "Unnamed " + (i + 1) : "Unnamed",
    })),
  ];
}
