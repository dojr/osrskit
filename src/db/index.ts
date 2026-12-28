import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { watchDatabase } from "../monitoring/report.server";
import * as schema from "./schema";

export const db = () => drizzle(watchDatabase(env.ACCOUNTS), { schema });
export type Database = ReturnType<typeof db>;
export * from "./schema";
