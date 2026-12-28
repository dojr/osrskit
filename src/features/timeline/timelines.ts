import { createServerFn } from "@tanstack/react-start";
import { isPlayerName, type Gained } from "../character/hiscores";
import { isPictureId } from "./shared-timeline";
import { keepShare } from "../sharing/shares";
import {
  addCopy,
  createLink,
  findTimeline,
  finishCheck,
  listCopies,
  lookUp99s,
  lookUpMaxed,
  publish,
  readOwnPage,
  startCheck,
  unpublish,
} from "./timelines.server";

/** What is known of a timeline that others can see, besides what is on it. */
export type FoundTimeline = {
  id: string;
  name: string | null;
  /** Whether this is the page of someone who proved that the name is theirs. */
  verified: boolean;
  made: number;
  /** Only of links. */
  expires: number | null;
  shots: number;
  days: number;
  /** The IDs of those that can be seen. */
  pictures: string[];
  /** The address of the picture that chats show. */
  cover: string | null;
};
export type NameCheck = { skills: string[]; until: number };
export type OwnPage = {
  verified: boolean;
  /** When it was published, if it is. */
  published?: number;
  /** What is left to do to prove that the name is theirs, once that was begun. */
  check?: NameCheck;
};
export type NewCheck =
  | { result: "started"; check: NameCheck }
  | { result: "unknown" | "unranked" | "too-many" };
export type CheckAnswer = Gained | { result: "unknown" | "late" };
/** When someone maxed, or else the skills that are at 99 by now. */
export type MaxedLookup = { when: string[] } | { at99: string[] } | null;
/** A picture as others may see it. */
export type Copy = {
  id: string;
  /** The screenshot's. */
  hash: string;
  /** What was cut off and hidden, to find it by. */
  edits: string;
};

// What the server is sent can be anything, whatever its type says.
function named(data: { name: string }) {
  if (typeof data?.name !== "string" || !isPlayerName(data.name))
    throw Error("Invalid request");
  return { name: data.name };
}
type Shared = { text: string; cover?: string };
function sharing<T extends Shared>(data: T) {
  if (
    typeof data?.text !== "string" ||
    (data.cover !== undefined && !isPictureId(data.cover))
  )
    throw Error("Invalid request");
  return data;
}
const makeLink = createServerFn({ method: "POST" })
  .validator((data: Shared & { name?: string; minutes: number }) => {
    // It can also be the name of a special world.
    if (
      data?.name !== undefined &&
      (typeof data.name !== "string" || !data.name || data.name.length > 40)
    )
      throw Error("Invalid request");
    return sharing(data);
  })
  .handler(({ data }) => createLink(data));
const put = createServerFn({ method: "POST" })
  .validator((data: Shared & { name: string }) => ({
    ...sharing(data),
    ...named(data),
  }))
  .handler(({ data }) => publish(data));
const take = createServerFn({ method: "POST" })
  .validator(named)
  .handler(({ data }) => unpublish(data.name));
const own = createServerFn({ method: "GET" })
  .validator(named)
  .handler(({ data }) => readOwnPage(data.name));
const start = createServerFn({ method: "POST" })
  .validator(named)
  .handler(({ data }) => startCheck(data.name));
const finish = createServerFn({ method: "POST" })
  .validator(named)
  .handler(({ data }) => finishCheck(data.name));
const maxed = createServerFn({ method: "GET" })
  .validator(named)
  .handler(({ data }) => lookUpMaxed(data.name));
const nines = createServerFn({ method: "GET" })
  .validator(named)
  .handler(({ data }) => lookUp99s(data.name));
const copies = createServerFn({ method: "GET" }).handler(() => listCopies());
const add = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) throw Error("Invalid request");
    const [hash, edits, picture, thumbnail, original] = [
      ...["hash", "edits", "picture", "thumbnail", "original"],
    ].map((name) => data.get(name));
    if (
      typeof hash !== "string" ||
      !/^[0-9a-f]{64}$/.test(hash) ||
      typeof edits !== "string" ||
      edits.length > 5000
    )
      throw Error("Invalid request");
    const about = { hash, edits };
    if (picture instanceof Blob && thumbnail instanceof Blob)
      return { about, files: { picture, thumbnail } };
    if (original instanceof Blob) return { about, files: { original } };
    throw Error("Invalid request");
  })
  .handler(({ data }) => addCopy(data.about, data.files));
const find = createServerFn({ method: "GET" })
  .validator((data: { id: string } | { name: string }) => {
    if (data && "id" in data && typeof data.id === "string")
      return { id: data.id };
    return named(data as { name: string });
  })
  .handler(({ data }) => findTimeline(data));

/** The page of a name, or null if there is none. */
export const findPage = async (name: string) =>
  isPlayerName(name) ? find({ data: { name } }) : null;
/** What a link shows, or null once it does not work anymore. */
export const findLink = (id: string) => find({ data: { id } });

export const readPage = (name: string) => own({ data: { name } });
export const publishPage = (data: Shared & { name: string }) => put({ data });
export const takeDownPage = (name: string) => take({ data: { name } });
export const beginCheck = (name: string) => start({ data: { name } });
export const readWhenMaxed = async (name: string) =>
  isPlayerName(name) ? maxed({ data: { name } }) : null;
export const read99s = async (name: string) =>
  isPlayerName(name) ? nines({ data: { name } }) : [];
export const endCheck = (name: string) => finish({ data: { name } });

/** Creates a link, which this browser can then delete again. */
export async function shareTimeline(
  data: Shared & { name?: string; minutes: number },
) {
  const share = await makeLink({ data });
  keepShare({ ...share, character: data.name, timeline: true });
}

export const readCopies = () => copies();
export const sendCopy = (form: FormData, signal: AbortSignal) =>
  add({ data: form, signal });

export const pagePath = (name: string) =>
  "/timeline/" + encodeURIComponent(name.replaceAll(" ", "_"));
