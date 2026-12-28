import { useCallback, useEffect, useMemo, useState } from "react";
import { readRuneProfile, splitCharacterMode, type Profile } from "./character";
import { isPlayerName } from "./hiscores";
import { showPlayer, useLinkedFile } from "../storage/linked-file";
import { findPlayer, nameKey } from "../storage/players";

const apiBase = "https://api.runeprofile.com/v1/accounts/";
const cacheMs = 5 * 60_000;

export const runeProfileUrl = (username: string) =>
  `https://runeprofile.com/${encodeURIComponent(username)}`;

export type ProfileResult =
  | { status: "ready"; profile: Profile }
  | { status: "not-found" }
  | { status: "rate-limited" }
  | { status: "error" };

type Cached = { result: ProfileResult; at: number };
const cache = new Map<string, Cached>();
const inflight = new Map<string, Promise<ProfileResult>>();

/** Fetches a character's full profile from RuneProfile, caching brief repeats. */
export async function loadRuneProfile(
  name: string,
  { refresh }: { refresh?: boolean } = {},
): Promise<ProfileResult> {
  const key = nameKey(name);
  if (!refresh) {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < cacheMs) return cached.result;
    const pending = inflight.get(key);
    if (pending) return pending;
  }
  const request = (async (): Promise<ProfileResult> => {
    try {
      const response = await fetch(
        `${apiBase}${encodeURIComponent(name.trim())}/full`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (response.status === 404) {
        const result: ProfileResult = { status: "not-found" };
        cache.set(key, { result, at: Date.now() });
        return result;
      }
      if (response.status === 429) return { status: "rate-limited" };
      if (!response.ok) return { status: "error" };
      const profile = readRuneProfile(await response.json());
      const result: ProfileResult = { status: "ready", profile };
      cache.set(key, { result, at: Date.now() });
      return result;
    } catch {
      return { status: "error" };
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, request);
  return request;
}

export type ProfileState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; profile: Profile; refreshing: boolean }
  | { status: "not-found" }
  | { status: "rate-limited" }
  | { status: "error" };

/** Loads and tracks a RuneProfile account for the given character name. */
export function useRuneProfile(name?: string) {
  const valid = name && isPlayerName(name) ? name.trim() : undefined;
  const cached = valid ? cache.get(nameKey(valid)) : undefined;
  const fresh =
    cached && Date.now() - cached.at < cacheMs ? cached.result : undefined;

  const [state, setState] = useState<ProfileState>(() => {
    if (!valid) return { status: "idle" };
    if (fresh) {
      return fresh.status === "ready"
        ? { status: "ready", profile: fresh.profile, refreshing: false }
        : fresh;
    }
    return { status: "loading" };
  });

  const load = useCallback(
    async (target: string, refresh: boolean, alive: () => boolean) => {
      if (refresh) {
        setState((prev) =>
          prev.status === "ready"
            ? { ...prev, refreshing: true }
            : { status: "loading" },
        );
      } else {
        setState({ status: "loading" });
      }
      const result = await loadRuneProfile(target, { refresh });
      if (!alive()) return;
      setState(
        result.status === "ready"
          ? { status: "ready", profile: result.profile, refreshing: false }
          : result,
      );
    },
    [],
  );

  useEffect(() => {
    if (!valid) {
      setState({ status: "idle" });
      return;
    }
    const entry = cache.get(nameKey(valid));
    if (entry && Date.now() - entry.at < cacheMs) {
      setState(
        entry.result.status === "ready"
          ? {
              status: "ready",
              profile: entry.result.profile,
              refreshing: false,
            }
          : entry.result,
      );
      return;
    }
    let active = true;
    void load(valid, false, () => active);
    return () => {
      active = false;
    };
  }, [valid, load]);

  const refresh = useCallback(() => {
    if (!valid) return;
    void load(valid, true, () => true);
  }, [valid, load]);

  return { state, refresh };
}

/**
 * Picks which character to look up on RuneProfile: the one in the URL, or else
 * the character currently open in Storage Log.
 */
export function useProfileCharacter(requested?: string) {
  const { players, player, status: opening, data } = useLinkedFile();
  const activePlayer = players.find(({ id }) => id === player);
  const openCharacters = useMemo(() => {
    const seen = new Set<string>();
    const list: { id: string; name: string }[] = [];
    for (const item of players) {
      if (!item.name) continue;
      const { name, mode } = splitCharacterMode(item.name);
      if (mode || !isPlayerName(name)) continue;
      const key = nameKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ id: item.id, name });
    }
    return list;
  }, [players]);

  const waiting =
    !requested && (opening === "starting" || opening === "reopening");

  const active = requested
    ? splitCharacterMode(requested)
    : activePlayer?.name
      ? splitCharacterMode(activePlayer.name)
      : undefined;

  const lookupName =
    active && !active.mode && isPlayerName(active.name)
      ? active.name
      : undefined;

  /** Syncs the open storage character if the picked name matches one. */
  const syncStorage = useCallback(
    (name: string) => {
      const open = findPlayer(players, name);
      if (open) void showPlayer(open.id);
    },
    [players],
  );

  // Storage rows only belong to the shown RuneProfile character when names match.
  const storageRows = useMemo(() => {
    if (!lookupName || !data?.character) return [];
    const open = splitCharacterMode(data.character);
    if (open.mode || nameKey(open.name) !== nameKey(lookupName)) return [];
    return data.rows;
  }, [lookupName, data]);

  return {
    waiting,
    active,
    lookupName,
    openCharacters,
    syncStorage,
    storageRows,
  };
}
