import { useEffect, useRef } from "react";
import {
  iconData,
  iconPixels,
  padding,
  paintItems,
} from "../../shared/item-image";
import { quantityText, type Preview } from "./share-preview";

async function loadIcon(id: number) {
  const response = await fetch(
    `https://static.runelite.net/cache/item/icon/${id}.png`,
  );
  if (!response.ok) return;
  const parts = iconData(new Uint8Array(await response.arrayBuffer()));
  if (!parts) return;
  const data = new Blob(parts)
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return iconPixels(new Uint8Array(await new Response(data).arrayBuffer()));
}

const icons = new Map<number, Uint8Array>();
/** Loads the icons that are not there yet. One that fails is left out. */
const loadIcons = ({ items }: Preview) =>
  Promise.all(
    items.map(async ({ icon }) => {
      if (icons.has(icon)) return;
      const pixels = await loadIcon(icon).catch(() => undefined);
      if (pixels) icons.set(icon, pixels);
    }),
  );

/** Draws the items with this many canvas pixels to a game pixel. */
function draw(
  canvas: HTMLCanvasElement,
  { items }: Preview,
  scale: number,
  header?: number,
) {
  const { width, height, pixels } = paintItems(
    items.map(({ icon, quantity }) => ({
      icon: icons.get(icon),
      quantity: quantityText(quantity),
    })),
    header,
  );
  const image = new ImageData(width, height);
  for (let from = 0, to = 0; from < pixels.length; from += 3, to += 4) {
    image.data.set(pixels.subarray(from, from + 3), to);
    image.data[to + 3] = 255;
  }
  const small = document.createElement("canvas");
  small.width = width;
  small.height = height;
  small.getContext("2d")!.putImageData(image, 0, 0);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  context.scale(scale, scale);
  context.drawImage(small, 0, 0);
  return { context, width };
}

/** What chats show with a link to this. */
export function SharePicture({ preview }: { preview: Preview }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let current = true;
    const show = () => {
      if (!current || !canvas.current) return;
      const scale = Math.ceil(devicePixelRatio);
      const { width } = draw(canvas.current, preview, scale);
      canvas.current.style.width = width + "px";
    };
    show();
    void loadIcons(preview).then(show);
    return () => {
      current = false;
    };
  }, [preview]);
  return (
    <figure className="share-picture">
      <figcaption>
        <b className="osrs-text-bold">{preview.title}</b>
        {preview.description}
      </figcaption>
      {preview.items.length > 0 && <canvas ref={canvas} aria-hidden />}
    </figure>
  );
}

/** A preview that can also have lines of facts, each with its name and value. */
export type Picture = Preview & { facts?: [name: string, value: string][] };

const lineHeight = 14;
const titleGap = 3;
const titleFont = '16px "RuneScape Bold 12"';
const textFont = '16px "RuneScape Plain 12"';

/** The same as one image, with the text in it. */
export async function drawPicture(preview: Picture) {
  await Promise.all([
    loadIcons(preview),
    document.fonts.load(titleFont),
    document.fonts.load(textFont),
  ]);
  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d")!;
  const { width } = paintItems([]);
  const wrap = (text: string, font: string) => {
    measure.font = font;
    const lines: string[] = [];
    for (const word of text.split(" ")) {
      const longer = lines.length ? lines.at(-1) + " " + word : word;
      if (measure.measureText(longer).width <= width - 2 * padding)
        lines.splice(-1, 1, longer);
      else lines.push(word);
    }
    return lines;
  };
  const { facts = [] } = preview;
  const titles = wrap(preview.title, titleFont);
  const texts = wrap(preview.description, textFont);
  const lines = [
    ...titles.map((text) => ({ text, font: titleFont, color: "#ff981f" })),
    ...texts.map((text) => ({ text, font: textFont, color: "#ffffff" })),
  ];
  const factsTop = lines.length * lineHeight + (facts.length && titleGap);
  const { context } = draw(
    canvas,
    preview,
    3,
    factsTop + facts.length * lineHeight + titleGap + 6,
  );
  /** `align` is 0 for the left side, 0.5 for the middle and 1 for the right. */
  function write(text: string, color: string, y: number, align: number) {
    // On whole game pixels, which keeps the letters sharp.
    const room = width - 2 * padding - context.measureText(text).width;
    const x = padding + Math.round(room * align);
    context.fillStyle = "#000000";
    context.fillText(text, x + 1, y + 1);
    context.fillStyle = color;
    context.fillText(text, x, y);
  }
  const top = padding + 10;
  lines.forEach(({ text, font, color }, i) => {
    context.font = font;
    const gap = i < titles.length ? 0 : titleGap;
    write(text, color, top + i * lineHeight + gap, 0.5);
  });
  context.font = textFont;
  facts.forEach(([name, value], i) => {
    const y = top + factsTop + i * lineHeight + titleGap;
    write(name, "#ff981f", y, 0);
    write(value, "#ffff00", y, 1);
  });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("Nothing drawn"))),
      "image/png",
    ),
  );
}

/** Copies the picture, without anything leaving the browser. */
export const copyPicture = (preview: Picture) =>
  navigator.clipboard.write([
    // Safari only allows copying during the click, so it gets a promise.
    new ClipboardItem({ "image/png": drawPicture(preview) }),
  ]);
