import assert from "node:assert/strict";
import { test } from "node:test";
import { buttons, findParts, type Pixels } from "./picture-parts.ts";

/** A picture in one color, to draw rectangles on. */
function picture(width: number, height: number, grey: number) {
  const data = new Uint8ClampedArray(width * height * 4).fill(grey);
  return {
    pixels: { data, width, height } satisfies Pixels,
    fill(x: number, y: number, w: number, h: number, color: number[]) {
      for (let j = Math.round(y); j < Math.round(y + h); j++)
        for (let i = Math.round(x); i < Math.round(x + w); i++)
          data.set([...color, 255], (j * width + i) * 4);
    },
  };
}
const game = [90, 120, 60];
function screenshot(scale: number) {
  const drawn = picture(1300, 800, 30);
  // A title above, panels on the right and a border around the game.
  drawn.fill(4, 35, 980, 761, game);
  drawn.fill(1000, 60, 200, 500, [200, 60, 60]);
  // The names on the buttons below the chat.
  Array.from(buttons, Number).forEach((count, x) =>
    drawn.fill(4 + x * scale, 796 - 18 * scale, scale, count * scale, [
      ...[235, 235, 235],
    ]),
  );
  return drawn;
}

test("finds the game in RuneLite's window", () => {
  const { pixels } = screenshot(1);
  assert.deepEqual(findParts(pixels).game, {
    ...{ x: 4, y: 35 },
    ...{ width: 980, height: 761 },
  });
});

test("finds the chat at any size", () => {
  for (const scale of [1, 1.33, 1.47]) {
    const { chat, sure } = findParts(screenshot(scale).pixels);
    assert.ok(sure, String(scale));
    assert.equal(chat.x, 4);
    assert.ok(Math.abs(chat.width - 519 * scale) < 12, `${chat.width}`);
    assert.equal(chat.y + chat.height, 796);
  }
});

test("hides private messages above the chat as well", () => {
  const drawn = screenshot(1);
  const { chat } = findParts(drawn.pixels);
  drawn.fill(12, chat.y - 40, 30, 8, [0, 255, 255]);
  const more = findParts(drawn.pixels).chat;
  assert.ok(more.y < chat.y - 40);
  assert.equal(more.y + more.height, chat.y + chat.height);
});

test("hides more where it cannot find the chat", () => {
  const { pixels } = picture(1000, 700, 120);
  const { game, chat, sure } = findParts(pixels);
  assert.ok(!sure);
  assert.deepEqual(game, { x: 0, y: 0, width: 1000, height: 700 });
  assert.deepEqual(chat, { x: 0, y: 420, width: 650, height: 280 });
});
