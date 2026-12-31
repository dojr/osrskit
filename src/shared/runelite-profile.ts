/**
 * Reads what a plugin keeps for each character in RuneLite's own profile file,
 * $rsprofile--1.properties.
 */

/** A character in one kind of game, such as the main one or a league. */
export type GameProfile = {
  accountHash: string;
  displayName?: string;
  /** What RuneLite calls the kind of game. */
  type: string;
};

/** Undoes the escapes in a Java properties file. */
const unescape = (text: string) =>
  text.replace(/\\(?:u([0-9a-f]{4})|(.))/gi, (_, code, char) =>
    code ? String.fromCharCode(parseInt(code, 16)) : char,
  );

/** The special worlds a profile is from, or nothing for the main game. */
export const profileMode = ({ type }: GameProfile) =>
  type === "STANDARD"
    ? undefined
    : type
        .toLowerCase()
        .replaceAll("_", " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());

/**
 * Finds the characters and what one plugin saved for them. The file also holds
 * other plugins' settings, so every other line is ignored.
 */
export function readProfileFile(text: string, plugin: string) {
  const found = new Map<string, Record<string, string>>();
  const saved: { profile: string; key: string; value: string }[] = [];
  const names = `${plugin}.rsprofile.`;
  for (const line of text.split(/\r?\n/)) {
    const profile =
      /^rsprofile\.rsprofile\.([\w-]+)\.(displayName|type|accountHash)=(.*)$/.exec(
        line,
      );
    if (profile) {
      const [, id, field, value] = profile;
      found.set(id, { ...found.get(id), [field]: unescape(value) });
      continue;
    }
    if (!line.startsWith(names)) continue;
    const setting = /^([\w-]+)\.((?:\\.|[^=\\])*)=(.*)$/.exec(
      line.slice(names.length),
    );
    if (setting)
      saved.push({
        profile: setting[1],
        key: unescape(setting[2]),
        value: unescape(setting[3]),
      });
  }
  const profiles = new Map<string, GameProfile>();
  /** Character names by account hash. */
  const characters = new Map<string, string>();
  for (const [id, { accountHash, displayName, type }] of found) {
    if (!accountHash) continue;
    const profile = { accountHash, displayName, type: type ?? "STANDARD" };
    profiles.set(id, profile);
    if (!displayName) continue;
    // Other game modes can still have a name from before it was changed.
    if (type === "STANDARD" || !characters.has(accountHash))
      characters.set(accountHash, displayName);
  }
  return { profiles, characters, saved };
}
