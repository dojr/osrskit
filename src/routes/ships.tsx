import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "../shell";

export const Route = createFileRoute("/ships")({
  head: () => ({ meta: [{ title: "Ships | OSRSKit" }] }),
  component: () => <ComingSoon title="Ships" />,
});
