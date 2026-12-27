/** What a PNG or JPEG says it is, or nothing if it is neither. */
export function pictureSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = (type: string, width: number, height: number) =>
    width && height ? { type, width, height } : undefined;
  if (bytes.length >= 24 && view.getUint32(0) === 0x89504e47)
    return found("image/png", view.getUint32(16), view.getUint32(20));
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) return;
  // Each part of a JPEG says how long it is, and one of them has the size.
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff;) {
    const part = bytes[at + 1];
    // There can be more of these before a part.
    if (part === 0xff) {
      at++;
      continue;
    }
    if (part >= 0xc0 && part <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(part))
      return found(
        "image/jpeg",
        view.getUint16(at + 7),
        view.getUint16(at + 5),
      );
    at += 2 + view.getUint16(at + 2);
  }
}
