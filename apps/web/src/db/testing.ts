import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** Opens an in-memory SQLite DB with all D1 migrations applied. */
export function migratedDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const files = readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
  }
  return sqlite;
}

/** Minimal D1Database shim backed by node:sqlite for testing Drizzle D1 queries. */
export function d1Shim(sqlite: DatabaseSync) {
  function makeStatement(query: string, params: unknown[] = []) {
    const execRun = () => {
      const stmt = sqlite.prepare(query);
      const res = stmt.run(...(params as never[]));
      return {
        success: true,
        results: [],
        meta: { changes: Number(res.changes) },
      };
    };
    const execAll = () => {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...(params as never[]));
      return { success: true, results: rows, meta: { changes: 0 } };
    };
    const execRaw = () => {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...(params as never[]));
      return rows.map((row) => Object.values(row as Record<string, unknown>));
    };
    return {
      bind: (...bound: unknown[]) => makeStatement(query, bound),
      run: async () => execRun(),
      all: async () => execAll(),
      raw: async () => execRaw(),
      _exec: () => {
        const stmt = sqlite.prepare(query);
        if (stmt.columns().length > 0) {
          const rows = stmt.all(...(params as never[]));
          return {
            success: true,
            results: rows,
            meta: { changes: rows.length },
          };
        }
        return execRun();
      },
    };
  }
  return {
    prepare: (query: string) => makeStatement(query),
    batch: async (stmts: ReturnType<typeof makeStatement>[]) =>
      stmts.map((s) => s._exec()),
  } as unknown as D1Database;
}
