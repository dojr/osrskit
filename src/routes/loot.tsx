import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon } from "../shell";

export const Route = createFileRoute("/loot")({
  head: () => ({ meta: [{ title: "Loot | OSRSKit" }] }),
  component: () => <ComingSoon title="Loot" />,
});
