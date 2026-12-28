import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { readRuneProfile, splitCharacterMode, type Profile } from "./character";
import { isPlayerName } from "./hiscores";
import { showPlayer, useLinkedFile } from "../storage/linked-file";
import { findPlayer, nameKey } from "../storage/players";
import { getQueryClient } from "../../shared/query-client";

const apiBase = "https://api.runeprofile.com/v1/accounts/";
const cacheMs = 5 * 60_000;

export const runeProfileUrl = (username: string) =>
  `https://runeprofile.com/${encodeURIComponent(username)}`;

export type ProfileResult =
  | { status: "ready"; profile: Profile }
  | { status: "not-found" }
  | { status: "rate-limited" }
  | { status: "error" };

type CachedProfileResult =
  | { status: "ready"; profile: Profile }
  | { status: "not-found" };

class RuneProfileError extends Error {
  constructor(public readonly status: "rate-limited" | "error") {
    super(status);
  }
}

const runeProfileKey = (name: string) =>
  ["runeprofile", nameKey(name)] as const;

async function fetchRuneProfile(
  name: string,
  signal?: AbortSignal,
): Promise<CachedProfileResult> {
  const timeout = AbortSignal.timeout(10_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(
      `${apiBase}${encodeURIComponent(name.trim())}/full`,
      { signal: combined },
    );
  } catch {
    throw new RuneProfileError("error");
  }
  if (response.status === 404) return { status: "not-found" };
  if (response.status === 429) throw new RuneProfileError("rate-limited");
  if (!response.ok) throw new RuneProfileError("error");
  try {
    const profile = readRuneProfile(await response.json());
    return { status: "ready", profile };
  } catch {
    throw new RuneProfileError("error");
  }
}

/** Fetches a character's full profile from RuneProfile, caching brief repeats. */
export async function loadRuneProfile(
  name: string,
  { refresh }: { refresh?: boolean } = {},
): Promise<ProfileResult> {
  try {
    return await getQueryClient().fetchQuery({
      queryKey: runeProfileKey(name),
      queryFn: ({ signal }) => fetchRuneProfile(name, signal),
      staleTime: refresh ? 0 : cacheMs,
      retry: false,
    });
  } catch (error) {
    if (error instanceof RuneProfileError) return { status: error.status };
    return { status: "error" };
  }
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
  const query = useQuery({
    queryKey: runeProfileKey(valid ?? ""),
    queryFn: ({ signal }) => fetchRuneProfile(valid!, signal),
    enabled: !!valid,
    staleTime: cacheMs,
    retry: false,
  });

  const state: ProfileState = useMemo(() => {
    if (!valid) return { status: "idle" };
    if (query.isPending) return { status: "loading" };
    if (query.isError) {
      if (query.isFetching) return { status: "loading" };
      return {
        status:
          query.error instanceof RuneProfileError
            ? query.error.status
            : "error",
      };
    }
    if (query.data.status === "ready") {
      return {
        status: "ready",
        profile: query.data.profile,
        refreshing: query.isFetching,
      };
    }
    return query.isFetching ? { status: "loading" } : { status: "not-found" };
  }, [valid, query.isPending, query.isError, query.isFetching, query.error, query.data]);

  const { refetch } = query;
  const refresh = useCallback(() => {
    if (!valid) return;
    void refetch();
  }, [valid, refetch]);

  return { state, refresh };
}

/**
 * Picks which character to look up on RuneProfile: the one in the URL, or else
 * the character currently open in Storage Log.
 */
export function useProfileCharacter(requested?: string) {
  const { players, player, opening, data } = useLinkedFile(
    useShallow((s) => ({
      players: s.players,
      player: s.player,
      opening: s.status,
      data: s.data,
    })),
  );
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
