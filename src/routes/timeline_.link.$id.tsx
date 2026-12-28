import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  NoTimeline,
  SharedTimeline,
  timelineMeta,
} from "../features/timeline/shared-timeline-page";
import { dbLimitNotice, isDbLimitError } from "../shared/db-limit";
import { findLink } from "../features/timeline/timelines";
import "../features/timeline/timeline.css";

/** A timeline that someone shared for a while. */
export const Route = createFileRoute("/timeline_/link/$id")({
  loader: async ({ params }) => {
    const found = await findLink(params.id);
    if (!found) throw notFound();
    return found;
  },
  head: ({ loaderData }) => ({ meta: timelineMeta(loaderData) }),
  component: function LinkPage() {
    return <SharedTimeline found={Route.useLoaderData()} />;
  },
  notFoundComponent: () => (
    <NoTimeline>This link has expired or was deleted.</NoTimeline>
  ),
  errorComponent: ({ error }) => (
    <NoTimeline>
      {isDbLimitError(error)
        ? dbLimitNotice
        : "Couldn't load this timeline."}
    </NoTimeline>
  ),
});
