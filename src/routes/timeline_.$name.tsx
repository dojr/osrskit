import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  NoTimeline,
  SharedTimeline,
  timelineMeta,
} from "../shared-timeline-page";
import { findPage } from "../timelines";
import "../timeline.css";

/** The page someone published of a character that they proved is theirs. */
export const Route = createFileRoute("/timeline_/$name")({
  loader: async ({ params }) => {
    const found = await findPage(params.name);
    if (!found) throw notFound();
    return found;
  },
  head: ({ loaderData }) => ({ meta: timelineMeta(loaderData) }),
  component: function PublishedPage() {
    return <SharedTimeline found={Route.useLoaderData()} />;
  },
  notFoundComponent: () => (
    <NoTimeline>Nobody has published a timeline under this name.</NoTimeline>
  ),
});
