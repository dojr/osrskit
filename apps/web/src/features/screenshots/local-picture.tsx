import { useEffect, useRef } from "react";
import type { TimelineShot } from "../timeline/timeline";

/** The part of a picture to draw. */
type Part = { x: number; y: number; width: number; height: number };
/**
 * The middle of the game, without most of its panels and chat, which are along
 * the right and the bottom. A copy has no window around it and no chat, so that
 * takes more care.
 */
export function gameView(
  width: number,
  height: number,
  shape: number,
  copy = false,
): Part {
  const across = Math.min(
    width * (copy ? 0.8 : 0.74),
    height * (copy ? 0.64 : 0.78) * shape,
  );
  const down = across / shape;
  const within = (at: number, most: number) => Math.max(0, Math.min(at, most));
  return {
    x: within(width * 0.42 - across / 2, width - across),
    y: within(height * (copy ? 0.34 : 0.46) - down / 2, height - down),
    width: across,
    height: down,
  };
}

/** Reads a picture, all of it or only the game in this shape. */
async function readPicture(shot: TimelineShot, width: number, shape?: number) {
  if (!shot.read) throw Error("Not here");
  const options = {
    resizeWidth: width,
    resizeQuality: "medium",
  } satisfies ImageBitmapOptions;
  const file = await shot.read(width <= 480);
  if (!shape) return createImageBitmap(file, options);
  const whole = await createImageBitmap(file);
  const part = gameView(whole.width, whole.height, shape, shot.copy);
  try {
    return await createImageBitmap(
      whole,
      Math.round(part.x),
      Math.round(part.y),
      Math.round(part.width),
      Math.round(part.height),
      options,
    );
  } finally {
    whole.close();
  }
}

function drawOn(canvas: HTMLCanvasElement, bitmap: ImageBitmap) {
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
}

/** Only a few at a time, as each is decoded in full first. */
const drawing: Promise<unknown>[] = [];
let turn = 0;

/** A picture, drawn while it is near what can be seen. */
export function LocalPicture({
  shot,
  shape,
}: {
  shot: TimelineShot;
  /** Its width by its height, to only show the game. */
  shape?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    let near = false;
    const observer = new IntersectionObserver(
      (entries) => {
        near = entries.at(-1)!.isIntersecting;
        // There can be thousands, which would take gigabytes of memory.
        if (!near) return void (canvas.width = canvas.height = 1);
        const line = turn++ % 3;
        drawing[line] = (drawing[line] ?? Promise.resolve())
          .then(async () => {
            if (!near) return;
            const bitmap = await readPicture(shot, 480, shape);
            if (near) drawOn(canvas, bitmap);
            bitmap.close();
          })
          // It stays dark. Adding it says what is wrong.
          .catch(() => {});
      },
      {
        root: canvas.closest("[data-slot=scroll-area-viewport]"),
        rootMargin: "600px 0px",
      },
    );
    observer.observe(canvas);
    return () => {
      near = false;
      observer.disconnect();
    };
  }, [shot, shape]);
  return <canvas ref={ref} width={4} height={3} />;
}

export type OpenPicture = { src: string; width: number; height: number };
/** The last few that were opened, to go back and forth between them. */
const opened = new Map<TimelineShot, Promise<OpenPicture>>();
/** Reads one in the folder in full. */
export function openPicture(shot: TimelineShot) {
  const found =
    opened.get(shot) ??
    (async () => {
      if (!shot.read) throw Error("Not here");
      const image = new Image();
      image.src = URL.createObjectURL(await shot.read());
      try {
        await image.decode();
      } catch (error) {
        URL.revokeObjectURL(image.src);
        throw error;
      }
      const { src, naturalWidth: width, naturalHeight: height } = image;
      return { src, width, height };
    })();
  // The one that was asked for last is at the end.
  opened.delete(shot);
  opened.set(shot, found);
  found.catch(() => opened.delete(shot));
  for (const [old, picture] of [...opened].slice(0, -6)) {
    opened.delete(old);
    picture.then(
      ({ src }) => URL.revokeObjectURL(src),
      () => {},
    );
  }
  return found;
}
