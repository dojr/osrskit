import { createFileRoute } from "@tanstack/react-router";
import { handlePlannerAnswersRequest } from "../features/account/api-tokens.server";

/** Read-only endpoint returning a character's saved planner answers for Bearer tokens. */
export const Route = createFileRoute("/api/planner/answers")({
  server: {
    handlers: {
      GET: ({ request }) => handlePlannerAnswersRequest(request),
    },
  },
});
