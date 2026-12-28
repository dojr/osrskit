import type { Shot } from "./runelite-screenshots";
import { sendUpload } from "./screenshots";
import type { UploadAbout } from "./uploads";

const isPng = async (file: File) => {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return [0x89, 0x50, 0x4e, 0x47].every((byte, i) => start[i] === byte);
};

/** Draws a picture, at most as wide as asked for. */
function draw(bitmap: Drawn, maxWidth = bitmap.width) {
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = new OffscreenCanvas(
    Math.round(bitmap.width * scale),
    Math.max(1, Math.round(bitmap.height * scale)),
  );
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

type Drawn = ImageBitmap | OffscreenCanvas;
/** The picture and thumbnail that are kept, or nothing if this browser cannot. */
export async function encodePictures(drawn: Drawn) {
  const [picture, thumbnail] = await Promise.all([
    draw(drawn).convertToBlob({ type: "image/webp", quality: 0.9 }),
    draw(drawn, 480).convertToBlob({ type: "image/webp", quality: 0.8 }),
  ]);
  // Browsers make a PNG instead of what they do not know.
  return picture.type === "image/webp" ? { picture, thumbnail } : undefined;
}
async function makePictures(file: File): Promise<Record<string, Blob>> {
  const bitmap = await createImageBitmap(file);
  try {
    return (await encodePictures(bitmap)) ?? { original: file };
  } finally {
    bitmap.close();
  }
}

async function hashOf(file: File) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "";
/** Waits, unless it is stopped meanwhile. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), done()), {
      once: true,
    });
  });

/** Asks for something until it works, unless it never will. */
export async function patiently<T>(
  request: () => Promise<T>,
  signal: AbortSignal,
) {
  for (let failed = 0; ;)
    try {
      return await request();
    } catch (error) {
      if (signal.aborted) throw error;
      // It is only so many a minute, so the rest wait for the next one.
      if (messageOf(error) === "Too many requests") await pause(10_000, signal);
      else if (
        /^(No room|Too many today|Invalid|Not logged in)/.test(
          messageOf(error),
        ) ||
        ++failed > 2
      )
        throw error;
      else await pause(failed * 2000, signal);
      if (signal.aborted) throw error;
    }
}

export type UploadProgress = {
  saved: number;
  /** Those that are not of the game, as far as the check can tell. */
  rejected: Shot[];
  failed: Shot[];
  /** Why none of the others can be added either. */
  full?: "No room" | "Too many today";
};

/** Adds pictures to a character, and says after each how it is going. */
export async function uploadShots(
  character: string,
  shots: Shot[],
  onProgress: (progress: UploadProgress) => void,
  signal: AbortSignal,
) {
  let progress: UploadProgress = { saved: 0, rejected: [], failed: [] };
  const report = (change: Partial<UploadProgress>) =>
    onProgress((progress = { ...progress, ...change }));
  const waiting = [...shots];
  async function work() {
    for (
      let shot;
      !signal.aborted && !progress.full && (shot = waiting.shift());
    )
      try {
        const file = await shot.read();
        if (!(await isPng(file))) throw Error("Not a PNG");
        const { kind, title, number, value, taken } = shot;
        const about: UploadAbout = {
          character,
          hash: await hashOf(file),
          kind,
          title,
          number,
          value,
          taken,
        };
        const form = new FormData();
        form.set("about", JSON.stringify(about));
        for (const [name, blob] of Object.entries(await makePictures(file)))
          form.set(name, blob);
        const result = await patiently(
          () => sendUpload({ data: form, signal }),
          signal,
        );
        if (result === "saved") report({ saved: progress.saved + 1 });
        else report({ rejected: [...progress.rejected, shot] });
      } catch (error) {
        if (signal.aborted) return;
        const message = messageOf(error);
        report({
          failed: [...progress.failed, shot],
          full:
            message === "No room" || message === "Too many today"
              ? message
              : progress.full,
        });
      }
  }
  // Each spends most of its time waiting for the check.
  await Promise.all([work(), work(), work()]);
  return progress;
}
