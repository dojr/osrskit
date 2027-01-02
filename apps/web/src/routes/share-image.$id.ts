import { createFileRoute } from "@tanstack/react-router";
import { shareImage } from "../features/sharing/shares.server";

/** The picture that chats show with a link to a shared export. */
export const Route = createFileRoute("/share-image/$id")({
  server: { handlers: { GET: ({ params }) => shareImage(params.id) } },
});
