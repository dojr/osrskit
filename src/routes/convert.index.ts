import { createFileRoute } from "@tanstack/react-router";
import { takeWaiting } from "../features/screenshots/converters.server";

/** Where the converters ask for pictures. */
export const Route = createFileRoute("/convert/")({
  server: { handlers: { POST: ({ request }) => takeWaiting(request) } },
});
