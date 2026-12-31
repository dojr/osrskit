-- Personal read-only API tokens, such as for the local MCP server.
-- Only the SHA-256 hash is kept so the database never holds working tokens.
CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  last_used INTEGER
) STRICT;
CREATE INDEX api_tokens_by_user ON api_tokens (user_id);
