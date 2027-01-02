import assert from "node:assert/strict";
import { test } from "node:test";
import { createQueryClient } from "../../shared/query-client.ts";
import { createServerError } from "../../shared/server-error.ts";
import { runUploadBatch } from "./upload-batch.ts";

const { signal } = new AbortController();
const options = () => ({
  concurrency: 1,
  minTimeout: 1,
  rateLimitMs: 1,
  queryClient: createQueryClient({ trackServerErrors: true }),
});

test("runUploadBatch prepares an item once, however often it is sent", async () => {
  const prepared: string[] = [];
  const sent: string[] = [];
  const failures = [
    new Error("Too many requests"),
    new Error("Too many requests"),
    new Error("Too many requests"),
    createServerError("service-unavailable"),
  ];
  const progress = await runUploadBatch(
    ["a"],
    {
      prepare: async (item) => {
        prepared.push(item);
        return `${item}.webp`;
      },
      send: async (picture) => {
        sent.push(picture);
        const failure = failures.shift();
        if (failure) throw failure;
        return "saved";
      },
    },
    () => {},
    signal,
    options(),
  );
  assert.equal(progress.saved, 1);
  assert.deepEqual(prepared, ["a"]);
  assert.deepEqual(sent, Array(5).fill("a.webp"));
});

test("runUploadBatch gives up at once on an item that cannot be prepared", async () => {
  const prepared: string[] = [];
  const sent: string[] = [];
  const progress = await runUploadBatch(
    ["bad", "good"],
    {
      prepare: async (item) => {
        prepared.push(item);
        if (item === "bad") throw Error("Not a PNG");
        return item;
      },
      send: async (item) => {
        sent.push(item);
        return "saved";
      },
    },
    () => {},
    signal,
    options(),
  );
  assert.deepEqual(prepared, ["bad", "good"]);
  assert.deepEqual(sent, ["good"]);
  assert.equal(progress.saved, 1);
  assert.deepEqual(progress.failed, ["bad"]);
  assert.equal(progress.full, undefined);
});
