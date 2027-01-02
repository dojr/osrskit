import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ianaTimeZoneSchema,
  optionalAlchParam,
  optionalNonEmptyParam,
  optionalStringParam,
  pictureIdSchema,
  playerNameSchema,
  screenshotCursorSchema,
  sha256Schema,
  sharedExportSchema,
} from "./schemas.ts";

test("playerNameSchema validates OSRS main-game player names", () => {
  for (const name of ["Zezima", "Iron Man", "a_b-c", "123456789012"])
    assert.ok(playerNameSchema.safeParse(name).success, name);
  for (const name of ["", "Zezima (Deadman)", "1234567890123", " a", "a/b"])
    assert.ok(!playerNameSchema.safeParse(name).success, name);
});

test("sha256Schema validates 64-char lowercase hex hashes", () => {
  assert.ok(sha256Schema.safeParse("a".repeat(64)).success);
  assert.ok(sha256Schema.safeParse("0123456789abcdef".repeat(4)).success);
  assert.ok(!sha256Schema.safeParse("A".repeat(64)).success);
  assert.ok(!sha256Schema.safeParse("a".repeat(63)).success);
  assert.ok(!sha256Schema.safeParse("g".repeat(64)).success);
});

test("ianaTimeZoneSchema validates IANA timezones", () => {
  assert.ok(ianaTimeZoneSchema.safeParse("UTC").success);
  assert.ok(ianaTimeZoneSchema.safeParse("America/New_York").success);
  assert.ok(!ianaTimeZoneSchema.safeParse("Not/A_Zone").success);
  assert.ok(!ianaTimeZoneSchema.safeParse("").success);
});

test("pictureIdSchema validates 16-char URL-safe picture IDs", () => {
  assert.ok(pictureIdSchema.safeParse("abcDEF01234567_-").success);
  assert.ok(!pictureIdSchema.safeParse("short").success);
  assert.ok(!pictureIdSchema.safeParse("abcDEF01234567/!").success);
});

test("sharedExportSchema and screenshotCursorSchema validate structured payloads", () => {
  assert.ok(
    sharedExportSchema.safeParse({ text: "{}", modified: 1700000000000 })
      .success,
  );
  assert.ok(!sharedExportSchema.safeParse({ text: "{}", modified: 0 }).success);
  assert.ok(
    !sharedExportSchema.safeParse({ text: "{}", modified: 1.5 }).success,
  );

  assert.ok(screenshotCursorSchema.safeParse(["a", "b", "c", "d"]).success);
  assert.ok(!screenshotCursorSchema.safeParse(["a", "b", "c"]).success);
  assert.ok(!screenshotCursorSchema.safeParse(["a", "b", "c", 4]).success);
});

test("optional search param helpers safely fall back to undefined", () => {
  assert.equal(optionalStringParam.parse("hello"), "hello");
  assert.equal(optionalStringParam.parse(""), "");
  assert.equal(optionalStringParam.parse(123), undefined);

  assert.equal(optionalNonEmptyParam.parse("hello"), "hello");
  assert.equal(optionalNonEmptyParam.parse(""), undefined);
  assert.equal(optionalNonEmptyParam.parse(null), undefined);

  assert.equal(optionalAlchParam.parse("alch"), "alch");
  assert.equal(optionalAlchParam.parse("ge"), undefined);
  assert.equal(optionalAlchParam.parse(42), undefined);
});
