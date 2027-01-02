import { createFileRoute } from "@tanstack/react-router";
import { screenshotImage } from "../features/screenshots/screenshots.server";

/** A picture from the account, or its thumbnail, for whoever is logged in. */
export const Route = createFileRoute("/screenshot/$file")({
  server: { handlers: { GET: ({ params }) => screenshotImage(params.file) } },
});
