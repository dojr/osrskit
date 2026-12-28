import { findPlayer } from "../storage/players.ts";

/** A character's export in an account. Each character has only one. */
export type SavedExport = {
  character: string;
  /** When the export was made. The newest one is kept. */
  modified: number;
};

/** What has to be known of an open export to compare it with a saved one. */
type Open = { name?: string; modified: number };

/**
 * The next thing to do to have the same export here as in the account, for the
 * characters that are saved to it. The newest one wins. Nothing once they match.
 */
export function nextSync<T extends Open>(
  saved: SavedExport[],
  players: T[],
): { open: SavedExport } | { save: T } | undefined {
  for (const character of saved) {
    const player = findPlayer(players, character.character);
    if (!player || player.modified < character.modified)
      return { open: character };
    if (player.modified > character.modified) return { save: player };
  }
}

/**
 * Where to go after logging in. Only pages of this site, so that a link to log
 * in cannot lead to another one. In full, as "//example.com" is a path too.
 */
export function returnUrl(to: string | null, origin: string) {
  const url = to && URL.canParse(to, origin) ? new URL(to, origin) : undefined;
  return url?.origin === origin
    ? origin + url.pathname + url.search
    : origin + "/storage-log";
}
