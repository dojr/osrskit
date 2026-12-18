import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/collection-log")({
  beforeLoad: () => {
    throw redirect({ to: "/storage-log", search: true, replace: true });
  },
});
