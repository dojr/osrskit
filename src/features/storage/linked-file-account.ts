import { readSnapshot } from "./data";
import { forgetPlayer, type Player, type Saved } from "./linked-file-db";
import { onlyOnline } from "./linked-file-io";
import {
  closed,
  getShown,
  keep,
  latestPlayer,
  listed,
  pick,
  runtime,
  show,
  update,
  useLinkedFile,
} from "./linked-file-store";
import { characterOf, findPlayer } from "./players";
import { getKnownLookups } from "../../shared/prices";

/** Everyone who is open, once those from the last visit are. */
export async function openPlayers(): Promise<readonly Player[]> {
  await runtime.loading;
  return runtime.players;
}

/**
 * Opens an export from the account, in place of the older one that may be open
 * for its character. A file that is followed still is.
 */
export async function openOnline({
  text,
  modified,
}: Pick<Saved, "text" | "modified">) {
  await runtime.loading;
  // Throws if it is from a version that this page does not know yet.
  readSnapshot(text, modified, getKnownLookups());
  const name = characterOf(text);
  const owner = name ? findPlayer(runtime.players, name) : undefined;
  const player = keep(
    {
      text,
      modified,
      online: true,
      handle: owner?.handle,
      file: owner?.file,
      seen: owner?.seen,
    },
    owner,
  );
  const { link, status } = useLinkedFile.getState();
  if (player.id === runtime.shownId)
    show(player, onlyOnline(player) ? "once" : link);
  else if (!runtime.shownId && status === "closed") {
    runtime.session++;
    pick(player, "once");
  } else update({ players: listed() });
}

/** Closes what is only here from the account, but for these characters. */
export async function closeOnline(
  saved: string[] = [],
  onShowPlayer?: (id: string) => Promise<void>,
) {
  await runtime.loading;
  const closing = runtime.players.filter(
    (player) =>
      onlyOnline(player) &&
      !saved.some((name) => findPlayer([player], name) !== undefined),
  );
  if (!closing.length) return;
  const closingIds = new Set(closing.map((player) => player.id));
  runtime.players = runtime.players.filter(
    (player) => !closingIds.has(player.id),
  );
  await Promise.all(closing.map(forgetPlayer));
  const shown = getShown();
  if (!shown || !closingIds.has(shown.id)) return update({ players: listed() });
  runtime.session++;
  runtime.shownId = undefined;
  const next = latestPlayer();
  if (next && onShowPlayer) await onShowPlayer(next.id);
  else update(closed);
}
