import { createServerFn } from "@tanstack/react-start";
import { refusal } from "../../monitoring/faults";
import { z } from "zod";
import { isPlayerName, type Gained } from "../character/hiscores";
import {
  pictureIdSchema,
  playerNameSchema,
  sha256Schema,
} from "../../shared/schemas";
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
const namedSchema = z.object({ name: playerNameSchema });
type Shared = { text: string; cover?: string };
const sharedTimelineSchema = z.object({
  text: z.string(),
  cover: pictureIdSchema.optional(),
});
const copyAboutSchema = z.object({
  hash: sha256Schema,
  edits: z.string().max(5000),
});
const createTimelineLinkFn = createServerFn({ method: "POST" })
  .validator(
    sharedTimelineSchema.extend({
      // It can also be the name of a special world.
      name: z.string().min(1).max(40).optional(),
      minutes: z.number(),
    }),
  )
  .handler(({ data }) => createLink(data));
const publishTimelineFn = createServerFn({ method: "POST" })
  .validator(sharedTimelineSchema.extend({ name: playerNameSchema }))
  .handler(({ data }) => publish(data));
const unpublishTimelineFn = createServerFn({ method: "POST" })
  .validator(namedSchema)
  .handler(({ data }) => unpublish(data.name));
const readOwnTimelineFn = createServerFn({ method: "GET" })
  .validator(namedSchema)
  .handler(({ data }) => readOwnPage(data.name));
const startNameCheckFn = createServerFn({ method: "POST" })
  .validator(namedSchema)
  .handler(({ data }) => startCheck(data.name));
const finishNameCheckFn = createServerFn({ method: "POST" })
  .validator(namedSchema)
  .handler(({ data }) => finishCheck(data.name));
const lookupMaxedFn = createServerFn({ method: "GET" })
  .validator(namedSchema)
  .handler(({ data }) => lookUpMaxed(data.name));
const lookup99sFn = createServerFn({ method: "GET" })
  .validator(namedSchema)
  .handler(({ data }) => lookUp99s(data.name));
const listCopiesFn = createServerFn({ method: "GET" }).handler(() =>
  listCopies(),
);
const addCopyFn = createServerFn({ method: "POST" })
  .validator((data: FormData) => {
    if (!(data instanceof FormData)) throw refusal("Invalid request");
    const about = copyAboutSchema.parse({
      hash: data.get("hash"),
      edits: data.get("edits"),
    });
    const [picture, thumbnail, original] = [
      data.get("picture"),
      data.get("thumbnail"),
      data.get("original"),
    ];
    if (picture instanceof Blob && thumbnail instanceof Blob)
      return { about, files: { picture, thumbnail } };
    if (original instanceof Blob) return { about, files: { original } };
    throw refusal("Invalid request");
  })
  .handler(({ data }) => addCopy(data.about, data.files));
const findTimelineFn = createServerFn({ method: "GET" })
  .validator(z.union([z.object({ id: z.string() }), namedSchema]))
  .handler(({ data }) => findTimeline(data));

/** The page of a name, or null if there is none. */
export const findPage = async (name: string) =>
  isPlayerName(name) ? findTimelineFn({ data: { name } }) : null;
/** What a link shows, or null once it does not work anymore. */
export const findLink = (id: string) => findTimelineFn({ data: { id } });

export const readPage = (name: string) => readOwnTimelineFn({ data: { name } });
export const publishPage = (data: Shared & { name: string }) =>
  publishTimelineFn({ data });
export const takeDownPage = (name: string) =>
  unpublishTimelineFn({ data: { name } });
export const beginCheck = (name: string) =>
  startNameCheckFn({ data: { name } });
export const readWhenMaxed = async (name: string) =>
  isPlayerName(name) ? lookupMaxedFn({ data: { name } }) : null;
export const read99s = async (name: string) =>
  isPlayerName(name) ? lookup99sFn({ data: { name } }) : [];
export const endCheck = (name: string) => finishNameCheckFn({ data: { name } });

/** Creates a link, which this browser can then delete again. */
export async function shareTimeline(
  data: Shared & { name?: string; minutes: number },
) {
  const share = await createTimelineLinkFn({ data });
  keepShare({ ...share, character: data.name, timeline: true });
}

export const readCopies = () => listCopiesFn();
export const sendCopy = (form: FormData, signal: AbortSignal) =>
  addCopyFn({ data: form, signal });

export const pagePath = (name: string) =>
  "/timeline/" + encodeURIComponent(name.replaceAll(" ", "_"));
