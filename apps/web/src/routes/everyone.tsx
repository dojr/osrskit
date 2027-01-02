import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Everyone } from "../features/storage/everyone-view";
import { LinkedPage } from "../features/storage/export-page";
import { optionalAlchParam, optionalStringParam } from "../shared/schemas";

const everyoneSearchSchema = z.object({
  q: optionalStringParam,
  value: optionalAlchParam,
});

export const Route = createFileRoute("/everyone")({
  validateSearch: everyoneSearchSchema,
  head: () => ({ meta: [{ title: "All characters | OSRSKit" }] }),
  component: EveryonePage,
});

function EveryonePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LinkedPage title="All characters">
      {() => (
        <Everyone
          search={search}
          // In place, so that going back does not undo a letter at a time.
          onSearch={(changes) =>
            void navigate({
              search: (current) => ({ ...current, ...changes }),
              replace: true,
            })
          }
        />
      )}
    </LinkedPage>
  );
}
