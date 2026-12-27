-- Where the Dink plugin sends a character's screenshots. Each has one at most.
-- The token is kept as it is, so that the link can be copied again. All it allows
-- is to add screenshots, and only so many.
CREATE TABLE webhooks (
  character_id TEXT PRIMARY KEY REFERENCES characters (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  -- Of the player's computer, such as "Europe/Berlin", as Dink sends no times.
  zone TEXT NOT NULL,
  -- Dink's ID for the character, which stays the same when their name changes.
  -- Empty until it has sent something.
  account TEXT,
  received INTEGER,
  -- Who it was for, when it has only been for someone else so far.
  other TEXT
) STRICT, WITHOUT ROWID;

-- 1 for those that Dink sent, as there can only be so many of them.
ALTER TABLE screenshots ADD COLUMN dink INTEGER NOT NULL DEFAULT 0;
CREATE INDEX screenshots_from_dink ON screenshots (user_id) WHERE dink = 1;

-- Such as "Elite", for combat tasks and diaries. RuneLite's file names do not say.
ALTER TABLE screenshot_events ADD COLUMN tier TEXT;
