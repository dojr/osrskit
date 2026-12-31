import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { z } from "zod";
import { ExportPage } from "../features/storage/export-page";
import { Shell } from "../shared/shell";
import "../features/storage/storage-log.css";
import "../features/planner/planner.css";

const plannerSearchSchema = z.object({
  tab: z.enum(["gear", "items", "routes"]).optional().catch(undefined),
  /** Which one is shown on the last tab. */
  route: z
    .enum(["pile", "bank", "balanced", "full"])
    .optional()
    .catch(undefined),
  /** What the plan is for. The page knows which there are. */
  goal: z.string().optional().catch(undefined),
  /** Which level to train to. */
  level: z.coerce.number().int().min(2).max(99).optional().catch(undefined),
  /** How many to kill, which is only for this once. */
  kills: z.coerce
    .number()
    .int()
    .positive()
    .max(1_000_000)
    .optional()
    .catch(undefined),
});
export type PlannerSearch = z.infer<typeof plannerSearchSchema>;

export const Route = createFileRoute("/planner")({
  validateSearch: plannerSearchSchema,
  head: () => ({ meta: [{ title: "Planner | OSRSKit" }] }),
  component: PlannerRoute,
});

// It knows every item, which is too much to load before it is needed.
const PlannerPage = lazy(() =>
  import("../features/planner/planner-page").then((m) => ({
    default: m.PlannerPage,
  })),
);

const loading = (
  <div className="empty" role="status">
    Loading...
  </div>
);

function PlannerRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ExportPage title="Planner" closable>
      {({ character, from }) => (
        <Shell
          title={"Planner" + (character ? " - " + character : "")}
          closable
          fromExport
        >
          <Suspense fallback={loading}>
            <PlannerPage
              key={character}
              character={character}
              from={from}
              search={search}
              setSearch={(changes) =>
                void navigate({
                  search: (last) => ({ ...last, ...changes }),
                  replace: true,
                })
              }
            />
          </Suspense>
        </Shell>
      )}
    </ExportPage>
  );
}
