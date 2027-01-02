import assert from "node:assert/strict";
import { test } from "node:test";
import {
  characterName,
  nameKey,
  profileMode,
  splitCharacterMode,
} from "../src/index.ts";
import { identityFixtures } from "./identity-fixtures.ts";

test("normalizes names and their case and underscore aliases", () => {
  const { alias, name, uppercaseAlias } = identityFixtures.named;
  assert.equal(nameKey(name), "iron al");
  assert.equal(nameKey(alias), nameKey(name));
  assert.equal(nameKey(uppercaseAlias), nameKey(name));
});

test("keeps special modes in the character label and splits them back out", () => {
  const { label, mode, name } = identityFixtures.special;
  assert.equal(characterName({ character: name, mode }), label);
  assert.deepEqual(splitCharacterMode(label), { name, mode });
  assert.deepEqual(splitCharacterMode(` ${name} `), { name });
  assert.equal(nameKey(identityFixtures.unnamed.label), "unnamed (-900)");
  assert.equal(characterName({}), undefined);
  assert.equal(characterName({ mode }), undefined);
});

test("maps standard profiles to no mode and special profiles to their label", () => {
  const { profileModes } = identityFixtures;
  const accountHash = identityFixtures.named.accountHash;
  assert.equal(
    profileMode({ accountHash, type: profileModes.standardType }),
    undefined,
  );
  assert.equal(
    profileMode({ accountHash, type: identityFixtures.special.profileType }),
    identityFixtures.special.mode,
  );
  assert.equal(
    profileMode({ accountHash, type: profileModes.specialType }),
    profileModes.specialMode,
  );
});
