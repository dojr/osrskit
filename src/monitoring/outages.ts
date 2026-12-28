/** Which D1 limit was reached, as reads can still work when writes do not. */
export function limitReached(error: unknown) {
  let text = "";
  for (
    let current = error, depth = 0;
    current instanceof Error && depth < 8;
    current = current.cause, depth++
  )
    // The query of the error around it can have any of these words.
    if (!current.message.startsWith("Failed query:")) text += current.message;
  if (/row write/i.test(text)) return "d1-writes";
  if (/storage|maximum db size|disk is full|sqlite_full/i.test(text))
    return "d1-storage";
  return "d1-reads";
}

/** The queries that show that there is room again. */
const recoveredBy: Record<string, RegExp> = {
  "d1-reads": /^\s*select\b/i,
  "d1-writes": /^\s*(insert|update|delete)\b/i,
  // Deleting still works when it is full.
  "d1-storage": /^\s*insert\b/i,
};

/** Remembers for every copy of the site that an outage was reported. */
type Shared = {
  /** Whether nobody else reported it yet. */
  claim: (key: string) => Promise<boolean>;
  release: (key: string) => Promise<unknown>;
};

/** Things that are failing, so that each is reported once until it works again. */
export class Outages {
  readonly #shared: Shared;
  readonly #current = new Set<string>();

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  has(key: string) {
    return this.#current.has(key);
  }

  /** Whether this is the first anyone knows of it. */
  async begin(key: string) {
    if (this.#current.has(key)) return false;
    this.#current.add(key);
    // One report too many is better than none.
    return this.#shared.claim(key).catch(() => true);
  }

  async end(key: string) {
    if (this.#current.delete(key)) await this.#shared.release(key);
  }

  /**
   * D1 itself, unless one of its limits was reached. Then it is one that does the
   * same, and calls `recovered` once a query shows that the limit is gone.
   */
  watch(database: D1Database, recovered: (key: string) => void): D1Database {
    const keys = Object.keys(recoveredBy).filter((key) => this.has(key));
    if (!keys.length) return database;
    const worked = (query: string) => {
      for (const key of keys) if (recoveredBy[key].test(query)) recovered(key);
    };
    const queries = new WeakMap<D1PreparedStatement, string>();
    const watched = (statement: D1PreparedStatement, query: string) => {
      queries.set(statement, query);
      // On the statement, as D1 only takes its own in a batch.
      const bind = statement.bind.bind(statement);
      statement.bind = (...values) => watched(bind(...values), query);
      for (const method of ["run", "all", "raw"] as const) {
        const ask = statement[method].bind(statement) as (
          ...options: unknown[]
        ) => Promise<unknown>;
        Object.assign(statement, {
          [method]: async (...options: unknown[]) => {
            const answer = await ask(...options);
            worked(query);
            return answer;
          },
        });
      }
      return statement;
    };
    return {
      prepare: (query: string) => watched(database.prepare(query), query),
      batch: async (statements: D1PreparedStatement[]) => {
        const answers = await database.batch(statements);
        for (const statement of statements)
          worked(queries.get(statement) ?? "");
        return answers;
      },
    } as D1Database;
  }
}
