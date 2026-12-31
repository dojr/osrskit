import { env } from "cloudflare:workers";
import { db } from "../../db";
import { describe, requireUser } from "./account.server";
import {
  deleteApiTokenById,
  generateApiToken,
  insertApiToken,
  servePlannerAnswers,
} from "./api-tokens-db.server";

/** Creates a read-only personal API token and returns the raw secret once. */
export async function addApiToken(name: string) {
  const user = await requireUser();
  const token = generateApiToken();
  await insertApiToken(db(), { userId: user.id, name, token });
  const account = await describe(user);
  return { token, account };
}

/** Revokes one of the logged-in user's API tokens. */
export async function removeApiToken(id: string) {
  const user = await requireUser();
  await deleteApiTokenById(db(), { userId: user.id, id });
  return describe(user);
}

/** Serves `GET /api/planner/answers?character=<name>` with Bearer token auth. */
export function handlePlannerAnswersRequest(request: Request) {
  return servePlannerAnswers(request, {
    database: db(),
    checkLimit: async (key) => {
      const { success } = await env.ACCOUNT_LIMIT.limit({ key });
      return success;
    },
  });
}
