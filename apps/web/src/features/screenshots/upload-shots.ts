import { patiently } from "../../shared/query-client";
import type { Shot } from "./runelite-screenshots";
import { sendUpload } from "./screenshots";
import { runUploadBatch, type UploadBatchProgress } from "./upload-batch";
import type { UploadAbout } from "./uploads";

export { patiently };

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

export type UploadProgress = UploadBatchProgress<Shot>;

/** Adds pictures to a character, and says after each how it is going. */
export async function uploadShots(
  character: string,
  shots: Shot[],
  onProgress: (progress: UploadProgress) => void,
  signal: AbortSignal,
) {
  return runUploadBatch(
    shots,
    {
      prepare: async (shot) => {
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
        return form;
      },
      send: (form) => sendUpload({ data: form, signal }),
    },
    onProgress,
    signal,
  );
}
