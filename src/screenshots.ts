import { createServerFn } from "@tanstack/react-start";
import {
  toScreenshots,
  type ScreenshotCursor,
  type ScreenshotRow,
} from "./screenshot-list";
import {
  listCharacters,
  listScreenshots,
  removeScreenshot,
} from "./screenshots.server";

export type ScreenshotCharacter = { id: string; name: string };

const fetchCharacters = createServerFn({ method: "GET" }).handler(() =>
  listCharacters(),
);
// What the server is sent can be anything, whatever its type says.
const isText = (value: unknown) => typeof value === "string";
const fetchPage = createServerFn({ method: "GET" })
  .validator((data: { character: string; after?: ScreenshotCursor }) => {
    const { character, after } = data ?? {};
    if (
      !isText(character) ||
      (after !== undefined &&
        !(Array.isArray(after) && after.length === 4 && after.every(isText)))
    )
      throw Error("Invalid request");
    return { character, after };
  })
  .handler(({ data }) => listScreenshots(data.character, data.after));
const remove = createServerFn({ method: "POST" })
  .validator((data: { hash: string }) => {
    if (!isText(data?.hash) || !/^[0-9a-f]{64}$/.test(data.hash))
      throw Error("Invalid request");
    return data;
  })
  .handler(({ data }) => removeScreenshot(data.hash));

/** Everyone who has screenshots, the latest first. */
export const loadCharacters = () => fetchCharacters();

/** All of a character's screenshots, the latest first. */
export async function loadScreenshots(character: string) {
  const rows: ScreenshotRow[] = [];
  let after: ScreenshotCursor | undefined;
  while (true) {
    const { list, pageSize } = await fetchPage({ data: { character, after } });
    const page: ScreenshotRow[] = JSON.parse(list);
    rows.push(...page);
    if (page.length < pageSize) return toScreenshots(rows);
    const [taken, kind, title, hash] = page[page.length - 1];
    after = [taken, kind, title, hash];
  }
}

/** Deletes a picture from the account. */
export const deleteScreenshot = (hash: string) => remove({ data: { hash } });

export const pictureUrl = (hash: string) => `/screenshot/${hash}.webp`;
export const thumbnailUrl = (hash: string) => `/screenshot/${hash}-thumb.webp`;
