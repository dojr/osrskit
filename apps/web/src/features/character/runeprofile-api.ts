import { readRuneProfile, type Profile } from "./character.ts";

const apiBase = "https://api.runeprofile.com/v1/accounts/";

export const runeProfileUrl = (username: string) =>
  `https://runeprofile.com/${encodeURIComponent(username)}`;

export type ProfileResult =
  | { status: "ready"; profile: Profile }
  | { status: "not-found" }
  | { status: "rate-limited" }
  | { status: "error" };

/** Fetches a character's full profile from RuneProfile without browser/React dependencies. */
export async function fetchRuneProfile(
  name: string,
  {
    signal,
    fetch: fetchFn = globalThis.fetch,
  }: { signal?: AbortSignal; fetch?: typeof globalThis.fetch } = {},
): Promise<ProfileResult> {
  const timeout = AbortSignal.timeout(10_000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetchFn(
      `${apiBase}${encodeURIComponent(name.trim())}/full`,
      { signal: combined },
    );
  } catch {
    return { status: "error" };
  }
  if (response.status === 404) return { status: "not-found" };
  if (response.status === 429) return { status: "rate-limited" };
  if (!response.ok) return { status: "error" };
  try {
    const body: unknown = await response.json();
    const profile = readRuneProfile(body);
    return { status: "ready", profile };
  } catch {
    return { status: "error" };
  }
}
