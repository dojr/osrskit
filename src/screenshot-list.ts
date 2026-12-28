/** What a picture was taken for, as the server lists it. */
export type ScreenshotRow = [
  taken: string,
  kind: string,
  title: string,
  hash: string,
  number: number | null,
  value: number | null,
  width: number,
  height: number,
  tier: string | null,
];
/** The last one of a list, which the next list goes on from. */
export type ScreenshotCursor = [
  taken: string,
  kind: string,
  title: string,
  hash: string,
];
export type Screenshot = {
  /** Of the picture, which is also what it is called. */
  hash: string;
  width: number;
  height: number;
  /** On the player's own clock, such as "2026-12-02T11:46:28". */
  taken: string;
  /** Everything it was taken for, such as two levels at once. */
  events: { kind: string; title: string; detail: string }[];
};

export const screenshotTabs = {
  levels: { label: "Levels", kinds: ["level"] },
  collection: { label: "Collection log", kinds: ["collection", "pet"] },
  bosses: { label: "Bosses", kinds: ["boss", "chest"] },
  clues: { label: "Clues", kinds: ["clue"] },
  drops: { label: "Drops", kinds: ["drop", "kingdom"] },
  tasks: { label: "Tasks", kinds: ["combat-task", "league-task", "diary"] },
  quests: { label: "Quests", kinds: ["quest"] },
  deaths: { label: "Deaths", kinds: ["death"] },
  // And every kind that is not listed above.
  other: { label: "Other", kinds: [] },
} satisfies Record<string, { label: string; kinds: string[] }>;
export type ScreenshotTab = keyof typeof screenshotTabs;

const tabs = new Map(
  Object.entries(screenshotTabs).flatMap(([tab, { kinds }]) =>
    kinds.map((kind) => [kind as string, tab as ScreenshotTab]),
  ),
);
export const tabOf = (kind: string): ScreenshotTab => tabs.get(kind) ?? "other";
export const inTab = ({ events }: Screenshot, tab: ScreenshotTab) =>
  events.some(({ kind }) => tabOf(kind) === tab);
/** Whether all it shows is a death, which there can be thousands of. */
export const isDeath = ({ events }: Screenshot) =>
  events.every(({ kind }) => kind === "death");

const fmt = (count: number) => count.toLocaleString("en-US");

const details: Record<string, string> = {
  collection: "Collection log",
  "league-task": "League task",
  chest: "Chest",
  quest: "Quest",
};
function describe(
  kind: string,
  title: string,
  number: number | null,
  value: number | null,
  tier: string | null,
) {
  switch (kind) {
    case "level":
      // Dink's way to say that it cannot go any higher.
      return { title, detail: number === 127 ? "200M XP" : "Level " + number };
    case "boss":
      return { title, detail: "Kill count: " + fmt(number ?? 0) };
    case "clue":
      return {
        title: title + " clue",
        detail: "Completed: " + fmt(number ?? 0),
      };
    case "drop":
      return {
        title: (number ?? 1) > 1 ? `${title} x ${fmt(number!)}` : title,
        detail: value === null ? "Drop" : fmt(value) + " GP",
      };
    case "death":
      return { title, detail: value === null ? "" : `Lost ${fmt(value)} GP` };
    case "combat-task":
      return { title, detail: tier ? tier + " combat task" : "Combat task" };
    case "diary":
      return { title, detail: tier ? tier + " diary" : "Diary" };
    default:
      return { title: title || "Screenshot", detail: details[kind] ?? "" };
  }
}

/** What to call one that is not in the account yet. */
export const describeEvent = ({
  kind,
  title,
  number,
  value,
  tier,
}: {
  kind: string;
  title: string;
  number: number | null;
  value: number | null;
  tier?: string | null;
}) => describe(kind, title, number, value, tier ?? null);

/** Puts together what the same picture was taken for. Keeps the order. */
export function toScreenshots(rows: ScreenshotRow[]) {
  const pictures = new Map<string, Screenshot>();
  for (const row of rows) {
    const [taken, kind, title, hash, number, value, width, height, tier] = row;
    const event = { kind, ...describe(kind, title, number, value, tier) };
    const picture = pictures.get(hash);
    if (picture) picture.events.push(event);
    else pictures.set(hash, { hash, width, height, taken, events: [event] });
  }
  return [...pictures.values()];
}

/** Whether every word is in what it was taken for. */
export function matchesSearch({ events }: Screenshot, search: string) {
  const text = events
    .map(({ title, detail }) => title + " " + detail)
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The month it was taken in, such as "2026-12". */
export const monthOf = ({ taken }: Screenshot) => taken.slice(0, 7);

/** Splits a list by month. Keeps the order. */
export function byMonth(pictures: Screenshot[]) {
  const months = new Map<string, Screenshot[]>();
  for (const picture of pictures) {
    const month = monthOf(picture);
    const list = months.get(month);
    if (list) list.push(picture);
    else months.set(month, [picture]);
  }
  return [...months];
}
