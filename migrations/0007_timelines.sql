-- Names in the game that someone proved to be theirs, by gaining XP that the
-- hiscores then showed. Names can be given up and taken by someone else, so
-- whoever proved it last has it. The key is the name as the game compares it.
CREATE TABLE verified_names (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  verified INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX verified_names_by_user ON verified_names (user_id);

-- What someone has to gain XP in to prove it. One at a time, and only so many on
-- a day, such as "2026-12-27", so that nobody can wait for others to do it.
CREATE TABLE name_checks (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  -- The skills, and the XP they had in all of them, as JSON.
  skills TEXT NOT NULL,
  xp TEXT NOT NULL,
  -- When it is too late, in milliseconds.
  until INTEGER NOT NULL,
  day TEXT NOT NULL,
  tries INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Timelines that others can see, as they were when they were shared. The text is
-- last, so that looking up the rest does not read through it.
CREATE TABLE timelines (
  -- Random, as it is all that is needed to see one.
  id TEXT PRIMARY KEY,
  -- Empty for links that were made without an account.
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  -- Set for the page of a name, which goes when someone else proves it is theirs.
  key TEXT UNIQUE REFERENCES verified_names (key) ON DELETE CASCADE,
  -- Set for links, which only work until then. The secret deletes them sooner.
  expires INTEGER,
  secret TEXT,
  -- Empty if whoever shared it did not want to say.
  name TEXT,
  made INTEGER NOT NULL,
  shots INTEGER NOT NULL,
  days INTEGER NOT NULL,
  -- The copy of a picture that chats show with the link.
  cover TEXT,
  text TEXT NOT NULL
) STRICT;
CREATE INDEX timelines_by_user ON timelines (user_id);
CREATE INDEX timelines_by_expiry ON timelines (expires)
WHERE expires IS NOT NULL;

-- Copies of screenshots that others may see, without what the owner hid in them.
-- Their browser makes them and the automatic check has passed each. The pictures
-- themselves are not in here.
CREATE TABLE shared_pictures (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  -- The screenshot's, which a copy goes with.
  hash TEXT NOT NULL,
  -- What was cut off and hidden, as JSON, to use the same copy again.
  edits TEXT NOT NULL,
  made INTEGER NOT NULL,
  FOREIGN KEY (user_id, hash) REFERENCES screenshots (user_id, hash)
    ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX shared_pictures_by_picture ON shared_pictures (user_id, hash);

-- Which of them can be seen with a timeline.
CREATE TABLE timeline_pictures (
  timeline_id TEXT NOT NULL REFERENCES timelines (id) ON DELETE CASCADE,
  picture_id TEXT NOT NULL REFERENCES shared_pictures (id) ON DELETE CASCADE,
  PRIMARY KEY (timeline_id, picture_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX timeline_pictures_by_picture ON timeline_pictures (picture_id);
