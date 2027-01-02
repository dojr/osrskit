import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PriceOf } from "../screenshots/runelite-screenshots";
import type { Timeline } from "./timeline";

const LazyShareTimelineDialog = lazy(() =>
  import("./timeline-share").then((m) => ({ default: m.ShareTimelineDialog })),
);

type ShareProps = { name: string; timeline: Timeline; price: PriceOf };

/** Lets others see the timeline, lazy-loading the share dialog when opened. */
export function ShareTimeline(props: ShareProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  return (
    <>
      <Button
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        Share
      </Button>
      {mounted && (
        <Suspense fallback={null}>
          <LazyShareTimelineDialog
            {...props}
            open={open}
            onOpenChange={setOpen}
          />
        </Suspense>
      )}
    </>
  );
}
