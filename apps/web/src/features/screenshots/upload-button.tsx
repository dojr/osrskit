import { lazy, Suspense, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Account } from "../account/account";

const LazyUploadDialogContent = lazy(() =>
  import("./upload-dialog").then((m) => ({ default: m.UploadDialogContent })),
);

/** Adds screenshots from RuneLite's folder to the account, lazy-loaded on open. */
export function UploadDialog({
  account,
  shown,
  added,
  children,
  size,
}: {
  account: Account;
  /** Who the page is about now. */
  shown?: string;
  /** Called when some were added, with whose they are. */
  added: (character: string) => void;
  /** What the button says. */
  children: ReactNode;
  size?: "sm";
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  return (
    <>
      <Button
        size={size}
        aria-haspopup="dialog"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        {children}
      </Button>
      {mounted && (
        <Suspense fallback={null}>
          <LazyUploadDialogContent
            account={account}
            shown={shown}
            added={added}
            open={open}
            onOpenChange={setOpen}
          />
        </Suspense>
      )}
    </>
  );
}
