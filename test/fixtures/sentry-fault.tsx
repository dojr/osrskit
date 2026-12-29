// Only copied into the disposable site of test/sentry.test.mjs, which has it fail
// in every way that it can. The words after "fault:" are how the test finds a line.
import { Suspense, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { onBroken } from "../on-broken";
import { refusal } from "../monitoring/faults";

/** As bad as errors come, with what must not be sent all over it. */
function fail(error: Error): never {
  Object.assign(error, { token: "s3cretMarker", params: ["s3cretMarker"] });
  error.cause = new Error("s3cretMarker of cause");
  throw error;
}

const onServer = createServerFn({ method: "POST" })
  .validator(z.object({ how: z.string() }))
  .handler(({ data }) => {
    if (data.how === "refusal") throw refusal("Not logged in");
    fail(new TypeError("s3cretMarker of function")); // fault: function
  });

function Late({ how }: { how?: string }) {
  if (how === "late" && typeof window === "undefined")
    fail(new RangeError("s3cretMarker of late")); // fault: late
  if (how === "late-both") fail(new RangeError("s3cretMarker of late-both")); // fault: late-both
  return <p>Late part</p>;
}

function Fault() {
  const { how } = Route.useSearch();
  if (how === "render" && typeof window === "undefined")
    fail(new TypeError("s3cretMarker of render")); // fault: render
  if (how === "both") fail(new TypeError("s3cretMarker of both")); // fault: both
  if (how === "draw" && typeof window !== "undefined")
    fail(new TypeError("s3cretMarker of draw")); // fault: draw
  useQuery({
    queryKey: ["fault", "s3cretMarker"],
    queryFn: () => fail(new TypeError("s3cretMarker of query")), // fault: query
    enabled: how === "query",
  });
  useEffect(() => {
    if (how === "rejection")
      void Promise.resolve().then(
        () => fail(new TypeError("s3cretMarker of rejection")), // fault: rejection
      );
    if (how === "function" || how === "refusal")
      void onServer({ data: { how } });
    if (how === "broken") void onBroken();
    if (how === "offline") void fetch("http://127.0.0.1:1/s3cretMarker");
  }, [how]);
  return (
    <main>
      <h1>Fault page</h1>
      <button
        onClick={() => {
          fail(new TypeError("s3cretMarker of click")); // fault: click
        }}
      >
        Fail
      </button>
      <Suspense fallback={<p>Loading</p>}>
        <Late how={how} />
      </Suspense>
    </main>
  );
}

export const Route = createFileRoute("/fault")({
  validateSearch: (search): { how?: string } => ({
    how: typeof search.how === "string" ? search.how : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps: { how } }) => {
    if (how === "loader" && typeof window === "undefined")
      fail(new TypeError("s3cretMarker of loader")); // fault: loader
  },
  server: {
    handlers: {
      POST: async () => fail(new TypeError("s3cretMarker of route")), // fault: route
    },
  },
  component: Fault,
});
