import { z } from "zod";

/** Maximum number of read-only personal API tokens per account. */
export const maxApiTokens = 5;

export const apiTokenNameSchema = z.string().trim().min(1).max(40);

export type ApiToken = {
  id: string;
  name: string;
  created: number;
  lastUsed: number | null;
};
