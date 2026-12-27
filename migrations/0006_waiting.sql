-- For pictures that are still as they came, as Cloudflare could not convert them.
-- From when one of the converters may have it, in milliseconds. That moves ahead
-- while one is busy with it. Empty for those that are done.
ALTER TABLE screenshots ADD COLUMN waiting INTEGER;
CREATE INDEX screenshots_waiting ON screenshots (waiting)
WHERE waiting IS NOT NULL;

-- The computers that may convert them. Each has its own key, of which only the
-- hash is kept.
CREATE TABLE converters (
  key_hash TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  -- When it last asked for something.
  seen INTEGER
) STRICT, WITHOUT ROWID;
