import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { Await, RouterProvider } from "@tanstack/react-router";
import { hydrateStart } from "@tanstack/react-start/client";
import { settle } from "./monitoring/faults";
import { reportBrowserErrors } from "./monitoring/report.browser";

const options = reportBrowserErrors();
const hydration = hydrateStart().then((router) => {
  // What failed on the server comes along with the page, and was reported there.
  for (const { error } of router.state.matches) settle(error);
  return router;
});

// The same as TanStack's `StartClient`, which does not let others at the router.
startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <Await promise={hydration}>
        {(router) => <RouterProvider router={router} />}
      </Await>
    </StrictMode>,
    options,
  );
});
