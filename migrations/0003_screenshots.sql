-- Pictures that RuneLite took. The hash is of the PNG it saved, so that the same
-- one is only kept once. The pictures themselves are not in here.
CREATE TABLE screenshots (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  PRIMARY KEY (user_id, hash)
) STRICT, WITHOUT ROWID;

-- What a picture was taken for, which can be several things at once, such as two
-- levels. RuneLite writes the time on the player's own clock and does not say
-- where that is, so it is kept as written, as in "2026-12-02T11:46:28".
CREATE TABLE screenshot_events (
  character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
  -- Such as "level", "clue" or "death".
  kind TEXT NOT NULL,
  taken TEXT NOT NULL,
  -- Such as "Fishing", "Hard" or the item's name.
  title TEXT NOT NULL,
  user_id TEXT NOT NULL,
  hash TEXT NOT NULL,
  -- The level, how many times it was done, or how many of the item.
  number INTEGER,
  -- In coins, for drops.
  value INTEGER,
  PRIMARY KEY (character_id, kind, taken, title, hash),
  FOREIGN KEY (user_id, hash) REFERENCES screenshots (user_id, hash)
    ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX screenshot_events_by_time
ON screenshot_events (character_id, taken);
CREATE INDEX screenshot_events_by_picture ON screenshot_events (user_id, hash);
