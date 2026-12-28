// Makes the copies of screenshots that others see. What is private in them is cut
// off or painted over in the browser, so it never leaves in a copy.
import { useSyncExternalStore } from "react";
import {
  isServiceUnavailable,
  recordServerError,
  throwIfServiceUnavailable,
} from "../../shared/server-error";
import { findParts, type Box } from "./picture-parts";
import { savedPicture } from "./screenshots";
import { patiently, encodePictures } from "./upload-shots";
import { readCopies, sendCopy } from "../timeline/timelines";

/** What is hidden unless someone wants it to be seen. */
export const hideable = {
  chat: "Chat",
  title: "Title bar",
  panel: "Side panel",
} as const;
export type Hideable = keyof typeof hideable;

/** What someone chose for a picture. */
export type Choice = {
  /** Whether it is not shown at all. */
  out?: boolean;
  /** What is not hidden. */
  shown?: Hideable[];
  /** What else is hidden, in parts of the whole picture. */
  boxes?: Box[];
};

// ---------- What was chosen in this browser ----------

type Kept = {
  /** Whether pictures are shown at all. */
  on: boolean;
  /** By the picture's hash. */
  choices: Record<string, Choice>;
};
const storageKey = "osrskit:timeline-pictures";
const nothing: Kept = { on: false, choices: {} };
let kept: Kept | undefined;
const listeners = new Set<() => void>();
function read(): Kept {
  if (!kept)
    try {
      kept = { ...nothing, ...JSON.parse(localStorage.getItem(storageKey)!) };
    } catch {
      kept = nothing;
    }
  return kept!;
}
function write(change: Partial<Kept>) {
  kept = { ...read(), ...change };
  try {
    localStorage.setItem(storageKey, JSON.stringify(kept));
  } catch {
    // It is still kept until the page is closed.
  }
  listeners.forEach((listener) => listener());
}
export const useKept = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    read,
    () => nothing,
  );
export const showPictures = (on: boolean) => write({ on });
/** Changes what was chosen for some pictures. */
export function choose(hashes: string[], change: Partial<Choice>) {
  const { choices } = read();
  write({
    choices: {
      ...choices,
      ...Object.fromEntries(
        hashes.map((hash) => [hash, { ...choices[hash], ...change }]),
      ),
    },
  });
}

// ---------- Making them ----------

export type Parts = ReturnType<typeof findParts> & {
  width: number;
  height: number;
};
/** What is cut off and painted over, in pixels. */
export type Edits = { crop: Box; covers: Box[] };

const found = new Map<string, Parts>();
export async function readBitmap(hash: string) {
  return createImageBitmap(await savedPicture(hash));
}
/** Finds what can be hidden in a picture. */
export async function partsOf(hash: string) {
  const known = found.get(hash);
  if (known) return known;
  const bitmap = await readBitmap(hash);
  const { width, height } = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d", {
    willReadFrequently: true,
  })!;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const parts = {
    ...findParts(context.getImageData(0, 0, width, height)),
    width,
    height,
  };
  found.set(hash, parts);
  return parts;
}

export function editsOf(
  { game, chat, width, height }: Parts,
  { shown = [], boxes = [] }: Choice = {},
): Edits {
  const top = shown.includes("title") ? 0 : game.y;
  const right = shown.includes("panel") ? width : game.x + game.width;
  return {
    crop: {
      x: game.x,
      y: top,
      width: right - game.x,
      height: game.y + game.height - top,
    },
    covers: [
      ...(shown.includes("chat") ? [] : [chat]),
      ...boxes.map((box) => ({
        x: Math.floor(box.x * width),
        y: Math.floor(box.y * height),
        width: Math.ceil(box.width * width),
        height: Math.ceil(box.height * height),
      })),
    ],
  };
}

/** Draws what others see on a canvas, at most this wide. */
export function drawCopy(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  bitmap: ImageBitmap,
  { crop, covers }: Edits,
  most = crop.width,
) {
  const scale = Math.min(1, most / crop.width);
  canvas.width = Math.round(crop.width * scale);
  canvas.height = Math.round(crop.height * scale);
  const context = canvas.getContext("2d") as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    bitmap,
    ...([crop.x, crop.y, crop.width, crop.height] as const),
    ...([0, 0, canvas.width, canvas.height] as const),
  );
  // Painted over and not blurred, as blurred text can be made out again.
  context.fillStyle = "#241d16";
  for (const { x, y, width, height } of covers) {
    const [left, top] = [
      Math.floor((x - crop.x) * scale),
      Math.floor((y - crop.y) * scale),
    ];
    context.fillRect(
      left,
      top,
      Math.ceil((x + width - crop.x) * scale) - left,
      Math.ceil((y + height - crop.y) * scale) - top,
    );
  }
}

const keyOf = (hash: string, edits: string) => hash + edits;
/** The IDs of the copies there are, or null for those that did not pass. */
const known = new Map<string, string | null>();

async function makeCopy(hash: string, choice: Choice, signal: AbortSignal) {
  const edits = editsOf(await partsOf(hash), choice);
  const text = JSON.stringify(edits);
  const key = keyOf(hash, text);
  const before = known.get(key);
  if (before !== undefined) return before;
  const canvas = new OffscreenCanvas(1, 1);
  const bitmap = await readBitmap(hash);
  drawCopy(canvas, bitmap, edits);
  bitmap.close();
  const form = new FormData();
  form.set("hash", hash);
  form.set("edits", text);
  const files = (await encodePictures(canvas)) ?? {
    original: await canvas.convertToBlob({ type: "image/png" }),
  };
  for (const [name, blob] of Object.entries(files)) form.set(name, blob);
  const id = await patiently(() => sendCopy(form, signal), signal);
  known.set(key, id);
  return id;
}

export type Copies = {
  /** By the screenshots' hashes. */
  ids: Map<string, string>;
  /** Those that the check was not sure about. */
  held: string[];
  /** Those that could not be checked now, such as when there were too many. */
  later: string[];
};
/** Has the pictures checked as others will see them. `progress` counts them. */
export async function makeCopies(
  hashes: string[],
  progress: (done: number) => void,
  signal: AbortSignal,
): Promise<Copies> {
  const { choices } = read();
  const copies: Copies = { ids: new Map(), held: [], later: [] };
  const waiting = hashes.filter((hash) => !choices[hash]?.out);
  if (!waiting.length) return copies;
  throwIfServiceUnavailable();
  for (const { id, hash, edits } of await readCopies())
    known.set(keyOf(hash, edits), id);
  let done = 0;
  let full = false;
  let unavailable = false;
  async function work() {
    for (
      let hash;
      !signal.aborted && !unavailable && (hash = waiting.shift());
    ) {
      try {
        if (full) throw Error("Too many today");
        const id = await makeCopy(hash, choices[hash] ?? {}, signal);
        if (id) copies.ids.set(hash, id);
        else copies.held.push(hash);
      } catch (error) {
        const info = recordServerError(error);
        if ((info && !info.retryable) || isServiceUnavailable()) {
          unavailable = true;
          return;
        }
        full ||= error instanceof Error && error.message === "Too many today";
        copies.later.push(hash);
      }
      progress(++done);
    }
  }
  // Each spends most of its time waiting for the check.
  await Promise.all([work(), work(), work()]);
  if (unavailable) throwIfServiceUnavailable();
  return copies;
}
