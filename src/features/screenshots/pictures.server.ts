import { env } from "cloudflare:workers";

/** Where a picture is as it came, until it is converted. */
export const originalKey = (user: string, hash: string) =>
  `${user}/${hash}-original`;
/**
 * Where a picture can be kept, which is under whoever it belongs to. The picture
 * and its thumbnail are the first two.
 */
export const pictureKeys = (user: string, hash: string) => [
  `${user}/${hash}.webp`,
  `${user}/${hash}-thumb.webp`,
  originalKey(user, hash),
];

/** Where a copy that others may see is, and its thumbnail. */
export const copyKeys = (user: string, id: string) => [
  `${user}/shared/${id}.webp`,
  `${user}/shared/${id}-thumb.webp`,
];

/** Turns a PNG or JPEG into the picture and thumbnail that are kept. */
export async function convertPicture(file: Blob) {
  const [info, ...pictures] = await Promise.all([
    env.IMAGES.info(file.stream()),
    env.IMAGES.input(file.stream()).output({
      format: "image/webp",
      quality: 90,
    }),
    env.IMAGES.input(file.stream())
      .transform({ width: 480, fit: "scale-down" })
      .output({ format: "image/webp", quality: 80 }),
  ]);
  if (!("width" in info)) throw Error("The picture has no size");
  const [picture, thumbnail] = await Promise.all(
    pictures.map(
      async (made) => new Uint8Array(await made.response().arrayBuffer()),
    ),
  );
  return { width: info.width, height: info.height, picture, thumbnail };
}

/** Whether it starts like a PNG or JPEG, as all that the game's plugins make. */
export const isPicture = (bytes: Uint8Array) =>
  [
    [0x89, 0x50, 0x4e, 0x47],
    [0xff, 0xd8, 0xff],
  ].some((start) => start.every((byte, i) => bytes[i] === byte));

export const storePictures = (
  keys: string[],
  { picture, thumbnail }: { picture: Uint8Array; thumbnail: Uint8Array },
) =>
  Promise.all(
    [picture, thumbnail].map((bytes, i) => env.SCREENSHOTS.put(keys[i], bytes)),
  );
