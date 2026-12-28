import { createFileRoute } from "@tanstack/react-router";
import { timelineText } from "../features/timeline/timelines.server";

/** What is on a timeline that others can see. */
export const Route = createFileRoute("/timeline-data/$id")({
  server: { handlers: { GET: ({ params }) => timelineText(params.id) } },
});
