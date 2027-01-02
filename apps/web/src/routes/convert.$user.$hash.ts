import { createFileRoute } from "@tanstack/react-router";
import {
  finishWaiting,
  postponeWaiting,
  readWaiting,
} from "../features/screenshots/converters.server";

/** A picture for one of the converters, and what it made of it. */
export const Route = createFileRoute("/convert/$user/$hash")({
  server: {
    handlers: {
      GET: ({ request, params }) => readWaiting(request, params),
      PUT: ({ request, params }) => finishWaiting(request, params),
      DELETE: ({ request, params }) => postponeWaiting(request, params),
    },
  },
});
