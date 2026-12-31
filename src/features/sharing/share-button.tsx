import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Place } from "../storage/favourites";

const LazyShareDialog = lazy(() =>
  import("./share-dialog").then((m) => ({ default: m.ShareDialog })),
);

/**
 * Lightweight trigger button that lazy-loads the share dialog when opened.
 */
export function ShareButton({ place }: { place?: Place }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  return (
    <>
      <Button
        variant="tile"
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        {place ? "Share this location" : "Share all"}
      </Button>
      {mounted && (
        <Suspense fallback={null}>
          <LazyShareDialog place={place} open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}
