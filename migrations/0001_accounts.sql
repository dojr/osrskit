-- Whoever has logged in, by their Discord ID.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

-- Only hashes are kept, so that nobody can log in with what is in here.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_by_user ON sessions (user_id);
CREATE INDEX sessions_by_expiry ON sessions (expires);

-- The key allows one storage.json for each character in an account. The text is
-- last, so that listing the others does not read through it.
CREATE TABLE exports (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  character_key TEXT NOT NULL,
  character TEXT NOT NULL,
  modified INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (user_id, character_key)
) STRICT;
