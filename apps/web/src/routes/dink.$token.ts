import { createFileRoute } from "@tanstack/react-router";
import { receiveDink } from "../features/account/dink.server";

/** Where Dink sends a character's screenshots. */
export const Route = createFileRoute("/dink/$token")({
  server: {
    handlers: {
      POST: ({ params, request }) => receiveDink(params.token, request),
      GET: () =>
        new Response(
          "This link is for the Dink plugin. Add it to Primary Webhook URLs in its settings.",
          { headers: { "Cache-Control": "no-store" } },
        ),
    },
  },
});
