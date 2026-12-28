import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSync, returnUrl } from "./account-sync.ts";

const saved = (character: string, modified: number) => ({
  character,
  modified,
});
const open = (name: string | undefined, modified: number) => ({
  name,
  modified,
});

test("opens saved characters that are not here, or are older here", () => {
  const main = saved("Main", 5);
  assert.deepEqual(nextSync([main], []), { open: main });
  assert.deepEqual(nextSync([main], [open("Main", 4)]), { open: main });
});

test("saves newer exports, however the name is written", () => {
  const player = open("iron_Alt", 6);
  assert.deepEqual(nextSync([saved("Iron alt", 5)], [player]), {
    save: player,
  });
});

test("leaves characters alone that match or were never saved", () => {
  assert.equal(
    nextSync(
      [saved("Main", 5)],
      [open("Main", 5), open("Alt", 9), open(undefined, 9)],
    ),
    undefined,
  );
});

test("keeps a character's special worlds apart", () => {
  const main = saved("Main", 5);
  assert.deepEqual(nextSync([main], [open("Main (Deadman)", 9)]), {
    open: main,
  });
});

test("only goes back to this site after logging in", () => {
  const origin = "https://osrskit.example";
  const home = origin + "/storage-log";
  assert.equal(
    returnUrl("/ships?share=a#x", origin),
    origin + "/ships?share=a",
  );
  for (const to of [
    null,
    "",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/",
    "javascript:alert(1)",
    "https://osrskit.example@evil.example/",
  ])
    assert.equal(returnUrl(to, origin), home, String(to));
  // Its path starts with two slashes, which is another site on its own.
  assert.equal(
    returnUrl("/.//evil.example", origin),
    origin + "//evil.example",
  );
});
