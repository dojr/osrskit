/** What tells whose an open file is. */
export type Owned = {
  /** From the file, or typed in for one that does not say. */
  name?: string;
  /** Set when the file does not say whose it is, as with CSVs. */
  nameless?: boolean;
  text: string;
};

/** Whose storage.json this is, if it says so. */
export const characterOf = (text: string): string | undefined =>
  JSON.parse(text).character || undefined;

/** Writes whose it is in the text of a storage.json that does not say. */
export const withCharacter = (text: string, name?: string) =>
  name ? JSON.stringify({ ...JSON.parse(text), character: name }) : text;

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
