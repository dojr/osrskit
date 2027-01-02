import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { optionalNonEmptyParam } from "../shared/schemas";
import { CollectionLogView } from "../features/character/collection-log-view";
import "../features/storage/storage-log.css";
import "../features/character/character.css";
import "../features/character/collection-log.css";

const collectionLogSearchSchema = z.object({
  character: optionalNonEmptyParam,
  tab: optionalNonEmptyParam,
  page: optionalNonEmptyParam,
  show: z.literal("missing").optional().catch(undefined),
});

export const Route = createFileRoute("/collection-log")({
  validateSearch: collectionLogSearchSchema,
  head: () => ({ meta: [{ title: "Collection Log | OSRSKit" }] }),
  component: CollectionLogView,
});
