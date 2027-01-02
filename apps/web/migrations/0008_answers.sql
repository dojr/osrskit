-- What a player told the planner about a character, such as which items to keep.
-- Each answer is its own row, so that two devices can change different ones at the
-- same time. They belong to the saved export, so they go when that is removed.
CREATE TABLE answers (
  character_id TEXT NOT NULL REFERENCES exports (character_id) ON DELETE CASCADE,
  -- Such as "item/4151" or "activity/Tormented Demons".
  question TEXT NOT NULL,
  -- As JSON.
  answer TEXT NOT NULL,
  PRIMARY KEY (character_id, question)
) STRICT, WITHOUT ROWID;
