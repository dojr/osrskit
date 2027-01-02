import { createFileRoute, Link } from "@tanstack/react-router";
import type { ComponentType } from "react";
import { z } from "zod";
import type { Snapshot } from "../features/storage/data";
import { ExportPage } from "../features/storage/export-page";
import { loadPreview, shareMeta } from "../features/sharing/shares";
import {
  BetterAlched,
  NotSeen,
  SplitUp,
  Supplies,
} from "../features/tidy/tidy-tabs";
import { optionalStringParam } from "../shared/schemas";
import { Shell, tabClass } from "../shared/shell";
import "../features/storage/storage-log.css";
import "../features/tidy/tidy.css";

const tabKeys = ["split", "alch", "unseen", "supplies"] as const;
type Tab = (typeof tabKeys)[number];
const tabs: Record<Tab, { label: string; View: ComponentType<Snapshot> }> = {
  split: { label: "Split up", View: SplitUp },
  alch: { label: "Better alched", View: BetterAlched },
  unseen: { label: "Not seen yet", View: NotSeen },
  supplies: { label: "Supplies", View: Supplies },
};

const tidySearchSchema = z.object({
  tab: z.enum(tabKeys).optional().catch(undefined),
  /** Someone's shared export, to show instead of the open one. */
  share: optionalStringParam,
});

export const Route = createFileRoute("/tidy")({
  validateSearch: tidySearchSchema,
  loaderDeps: ({ search: { share } }) => ({ share }),
  loader: ({ deps }) => loadPreview(deps.share),
  // A link's preview never changes.
  staleTime: Infinity,
  head: ({ match, loaderData }) => ({
    meta: [
      { title: "Tidy Up | OSRSKit" },
      ...shareMeta(match.search.share, loaderData),
    ],
  }),
  component: () => (
    <ExportPage title="Tidy Up" closable>
      {(data) => <TidyUp {...data} />}
    </ExportPage>
  ),
});

function TidyUp(data: Snapshot) {
  const { character } = data;
  const { tab: chosen = "split", share } = Route.useSearch();
  // Supplies are the visitor's own choices, which are not about what is shared.
  const listed = tabKeys.filter((key) => !share || key !== "supplies");
  const tab = listed.includes(chosen) ? chosen : "split";
  const { View } = tabs[tab];
  return (
    <Shell
      title={"Tidy Up" + (character ? " - " + character : "")}
      closable
      fromExport
    >
      <nav
        className="osrs-tabs-list tab-row tidy-tabs"
        aria-label="Ways to tidy up"
      >
        {listed.map((key) => (
          <Link
            key={key}
            className={tabClass}
            to="/tidy"
            search={{ tab: key === "split" ? undefined : key, share }}
            activeOptions={{ exact: true }}
            aria-current={tab === key ? "page" : undefined}
            data-active={tab === key || undefined}
          >
            {tabs[key].label}
          </Link>
        ))}
      </nav>
      <div className="panes">
        <View key={tab + character} {...data} />
      </div>
    </Shell>
  );
}
