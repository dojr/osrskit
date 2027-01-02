// Finds the parts of a screenshot that say more than what it was taken for:
// RuneLite's own window around the game, whose title has the player's name, and
// the chat.

/** Four bytes for each pixel, as a canvas gives them. */
export type Pixels = {
  data: ArrayLike<number>;
  width: number;
  height: number;
};
/** In pixels, or in parts of the whole when it has to fit any size. */
export type Box = { x: number; y: number; width: number; height: number };

/** How much of the window around the game there can be. */
const mostTitle = 80;
const mostBorder = 10;
const mostPanels = 480;

/** Where the game is in the picture, without RuneLite's title and panels. */
function findGame({ data, width, height }: Pixels): Box {
  /** RuneLite's dark grey. */
  const isFrame = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    const most = Math.max(data[at], data[at + 1], data[at + 2]);
    const least = Math.min(data[at], data[at + 1], data[at + 2]);
    return most >= 20 && most <= 50 && most - least <= 9;
  };
  const row = (y: number) => {
    let count = 0;
    for (let x = 0; x < width; x += 2) count += Number(isFrame(x, y));
    return count / Math.ceil(width / 2);
  };
  let top = 0;
  // Besides the title it has a few buttons.
  while (top < mostTitle && top < height && row(top) >= 0.85) top++;
  // Nothing has a title that high, so it is just a dark picture.
  if (top === mostTitle || top === height) top = 0;
  const column = (x: number) => {
    let count = 0;
    let all = 0;
    for (let y = top; y < height; y += 2, all++) count += Number(isFrame(x, y));
    return count / all;
  };
  let left = 0;
  while (left < mostBorder && column(left) >= 0.97) left++;
  let bottom = height;
  while (height - bottom < mostBorder && row(bottom - 1) >= 0.97) bottom--;
  let right = width;
  // The panels can have anything in them, but there is a border beside them.
  if (column(width - 1) >= 0.97)
    for (let x = width - 1; x > Math.max(width / 3, width - mostPanels); x--)
      if (column(x) >= 0.97) right = x;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * How much of the names on the buttons below the chat is in each column, such as
 * "All" and "Game". It is what tells how large the chat is, as the game can be
 * stretched to any size.
 */
export const buttons =
  "0000000000000000000000000006222600800800000000000000000000000000000000000000000000042233002334004141400333200000000000000000000000000000000000082222004114008223008005003220000000000000000000000000000008222200511005002212200233400620033320000000000000000000000000422220081140023340051140051140033320080000000000000000000000000000000004222200800233400511400000000000000000000000000000000000000118110511002334003229003332000000000000000000";
const pattern = Array.from(buttons, Number);
/** At the game's own size. */
const chatSize = { width: 519, height: 165, buttons: 23 };

/** How alike two lists of numbers are, up to 1. */
function likeness(a: number[], b: number[]) {
  const mean = (list: number[]) =>
    list.reduce((sum, value) => sum + value, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [both, aa, bb] = [0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    both += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa && bb ? both / Math.sqrt(aa * bb) : 0;
}

/** Where the chat is, which is always at the bottom left of the game. */
function findChat({ data, width }: Pixels, game: Box) {
  const [least, most] = [0.5, Math.min(4, game.width / pattern.length)];
  const rows = Math.min(game.height, Math.ceil(chatSize.buttons * most));
  const columns = game.width;
  // How much white there is in each column, added up from the bottom.
  const white = new Float32Array((rows + 1) * columns);
  for (let r = 0; r < rows; r++)
    for (let x = 0; x < columns; x++) {
      const at = ((game.y + game.height - 1 - r) * width + game.x + x) * 4;
      const value = Math.min(data[at], data[at + 1], data[at + 2]);
      white[(r + 1) * columns + x] =
        white[r * columns + x] + Math.max(0, Math.min(1, (value - 110) / 80));
    }
  function at(scale: number) {
    const row = Math.min(rows, Math.round(chatSize.buttons * scale)) * columns;
    return likeness(
      pattern,
      pattern.map((_, i) => {
        const from = Math.floor(i * scale);
        const to = Math.min(columns, Math.max(from + 1, (i + 1) * scale));
        let sum = 0;
        for (let x = from; x < to; x++) sum += white[row + x];
        return sum / (to - from);
      }),
    );
  }
  let best = { scale: 0, score: 0 };
  for (let scale = least; scale <= most; scale += 0.004) {
    const score = at(scale);
    if (score > best.score) best = { scale, score };
  }
  return best;
}

/**
 * How far up private messages go, which can float above the chat in light blue.
 * Their lines all begin at its left.
 */
function withPrivate({ data, width }: Pixels, chat: Box, scale: number) {
  const [from, to] = [chat.x, chat.x + Math.round(45 * scale)];
  let top = chat.y;
  const least = Math.max(0, chat.y - Math.round(80 * scale));
  for (let y = chat.y - 1; y >= least; y--) {
    let count = 0;
    for (let x = from; x < to; x++) {
      const at = (y * width + x) * 4;
      if (data[at] < 90 && data[at + 1] > 160 && data[at + 2] > 160) count++;
    }
    if (count >= 3 * scale) top = Math.max(0, y - Math.round(6 * scale));
  }
  return { ...chat, y: top, height: chat.height + chat.y - top };
}

/** Finds both. Where the chat is can be a guess, which is then a large one. */
export function findParts(pixels: Pixels): {
  game: Box;
  chat: Box;
  sure: boolean;
} {
  const game = findGame(pixels);
  const { scale, score } = findChat(pixels, game);
  // The lowest that was right, on 1,216 screenshots of one player.
  const sure = score >= 0.38;
  const width = sure ? chatSize.width * scale : game.width * 0.65;
  const height = sure ? chatSize.height * scale : game.height * 0.4;
  const chat = {
    x: game.x,
    y: Math.max(game.y, Math.floor(game.y + game.height - height)),
    width: Math.min(game.width, Math.ceil(width)),
    height: Math.min(game.height, Math.ceil(height)),
  };
  return { game, chat: sure ? withPrivate(pixels, chat, scale) : chat, sure };
}
