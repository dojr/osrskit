-- Everyone in an account. Their name can change in the game, so all that is
-- theirs goes by the ID. The key is the name as the game compares it.
CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (user_id, key)
) STRICT;

-- What they were called before. Someone else can take a name once it is free, so
-- it only stands for them until then.
CREATE TABLE past_names (
  character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  until INTEGER NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (character_id, key, until)
) STRICT, WITHOUT ROWID;

INSERT INTO characters (id, user_id, key, name)
SELECT lower(hex(randomblob(16))), user_id, character_key, character FROM exports;

-- The newest storage.json of each character.
CREATE TABLE character_exports (
  character_id TEXT PRIMARY KEY REFERENCES characters (id) ON DELETE CASCADE,
  modified INTEGER NOT NULL,
  text TEXT NOT NULL
) STRICT;
INSERT INTO character_exports (character_id, modified, text)
SELECT characters.id, exports.modified, exports.text FROM exports
JOIN characters ON characters.user_id = exports.user_id
  AND characters.key = exports.character_key;
DROP TABLE exports;
ALTER TABLE character_exports RENAME TO exports;
