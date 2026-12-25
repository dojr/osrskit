import assert from "node:assert/strict";
import { test } from "node:test";
import { pickedExports } from "./export-folder.ts";

const dwms = "ID,Name,Quantity,Storage Category,Storage Type\n";
/** A file as a folder input gives it. */
function file(path: string, lastModified = 0, text = "{}") {
  const made = new File([text], path.split("/").at(-1)!, { lastModified });
  return Object.defineProperty(made, "webkitRelativePath", { value: path });
}
const find = async (...files: File[]) =>
  (await pickedExports(files)).map(({ file, character }) =>
    character
      ? [file.webkitRelativePath, character]
      : [file.webkitRelativePath],
  );

test("finds every character's storage.json", async () => {
  assert.deepEqual(
    await find(
      file("osrskit/.DS_Store"),
      file("osrskit/Main/storage.json"),
      file("osrskit/Main (Deadman)/storage.json"),
    ),
    [["osrskit/Main/storage.json"], ["osrskit/Main (Deadman)/storage.json"]],
  );
  assert.deepEqual(await find(file("Main/storage.json")), [
    ["Main/storage.json"],
  ]);
});

test("finds the newest CSV of each character, named after their folder", async () => {
  assert.deepEqual(
    await find(
      file("dude-wheres-my-stuff/Main/20261201T101500.csv", 1, dwms),
      file("dude-wheres-my-stuff/Main/20261224T101500.csv", 3, dwms),
      file("dude-wheres-my-stuff/Main/notes.csv", 9, "Something,Else\n"),
      file("dude-wheres-my-stuff/Alt/20261202T101500.csv", 2, dwms),
    ),
    [
      ["dude-wheres-my-stuff/Main/20261224T101500.csv", "Main"],
      ["dude-wheres-my-stuff/Alt/20261202T101500.csv", "Alt"],
    ],
  );
});

test("does not name a CSV after any other folder", async () => {
  assert.deepEqual(await find(file("Downloads/old/items.csv", 1, dwms)), [
    ["Downloads/old/items.csv"],
  ]);
});

test("ignores other files, and folders further down", async () => {
  assert.deepEqual(
    await find(
      file("stuff/a/b/storage.json"),
      file("stuff/a/b/storage.csv", 1, dwms),
      file("stuff/a/other.json"),
      file("stuff/budget.csv", 1, "Month,Rent\n"),
    ),
    [],
  );
  assert.deepEqual(await find(), []);
});
