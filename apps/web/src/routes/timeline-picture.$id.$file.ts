import { createFileRoute } from "@tanstack/react-router";
import { timelinePicture } from "../features/timeline/timelines.server";

/** A picture on a timeline that others can see, or its thumbnail. */
export const Route = createFileRoute("/timeline-picture/$id/$file")({
  server: {
    handlers: { GET: ({ params }) => timelinePicture(params.id, params.file) },
  },
});
