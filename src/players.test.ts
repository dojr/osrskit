import assert from "node:assert/strict";
import { test } from "node:test";
import {
  characterOf,
  ownerOf,
  playerLabels,
  withCharacter,
  type Owned,
} from "./players.ts";

const file = (character?: string, items = 0) =>
  JSON.stringify({ version: 1, character, containers: [], items });
const plugin = (name: string): Owned => ({ name, text: file(name) });
const csv = (name?: string, items = 0): Owned => ({
  name,
  nameless: true,
  text: withCharacter(file(undefined, items), name),
});

test("a file with a name is that character's", () => {
  const [main, alt] = [plugin("Main"), plugin("Iron alt")];
  assert.equal(ownerOf([main, alt], file("Iron alt", 5), main), alt);
  assert.equal(ownerOf([main, alt], file("iron_Alt", 5)), alt);
  assert.equal(ownerOf([main, alt], file("Someone new"), main), undefined);
});

test("a file with a name can be who an unnamed one was", () => {
  const unnamed = csv();
  assert.equal(ownerOf([unnamed], file("Main"), unnamed), unnamed);
  assert.equal(ownerOf([unnamed], file("Main")), undefined);
});

test("a file without a name stays with who it was for", () => {
  const [main, alt] = [csv("Main"), csv("Alt")];
  assert.equal(ownerOf([main, alt], file(undefined, 9), alt), alt);
  assert.equal(ownerOf([main, alt], file(undefined, 9)), undefined);
});

test("the same file without a name is not added twice", () => {
  const [main, unnamed] = [csv("Main", 1), csv(undefined, 2)];
  assert.equal(ownerOf([main, unnamed], file(undefined, 1)), main);
  assert.equal(ownerOf([main, unnamed], file(undefined, 2)), unnamed);
});

test("a name typed in is saved in the file's text", () => {
  assert.equal(characterOf(file()), undefined);
  assert.equal(characterOf(withCharacter(file(), "Main")), "Main");
  assert.equal(withCharacter(file()), file());
});

test("keeps a character's special worlds apart", () => {
  const deadman = JSON.stringify({
    ...JSON.parse(file("Main")),
    mode: "Deadman",
  });
  assert.equal(characterOf(deadman), "Main (Deadman)");
  const [main, other] = [
    plugin("Main"),
    { name: "Main (Deadman)", text: deadman },
  ];
  assert.equal(ownerOf([main], deadman, main), undefined);
  assert.equal(ownerOf([main, other], deadman), other);
  assert.equal(ownerOf([main, other], file("Main"), other), main);
  // It says so itself, so that is not written into it again.
  assert.equal(withCharacter(deadman, "Main (Deadman)"), deadman);
});

test("lists players by name, then those without one from oldest to newest", () => {
  const labels = playerLabels([
    { ...csv(), modified: 9 },
    { ...plugin("Zezima"), modified: 1 },
    { ...csv(), modified: 3 },
    { ...plugin("alt"), modified: 2 },
  ]);
  assert.deepEqual(
    labels.map(({ label, player }) => [label, player.modified]),
    [
      ["alt", 2],
      ["Zezima", 1],
      ["Unnamed", 3],
      ["Unnamed 2", 9],
    ],
  );
});
