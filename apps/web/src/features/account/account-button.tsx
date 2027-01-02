import { lazy, Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { showAccount, startAccount, useAccount } from "./account";

const LazyAccountDialog = lazy(() =>
  import("./account-dialog").then((m) => ({ default: m.AccountDialog })),
);

/** Opens the account's dialog, or the one to log in with. */
export function AccountButton() {
  const { account } = useAccount();
  // Here, as every page has it, and React has then taken over the page that the
  // dialog may open on.
  useEffect(startAccount, []);
  return (
    <Button
      size="sm"
      aria-haspopup="dialog"
      // Keeps its place until it is known which of the two it is.
      className={account === undefined ? "invisible" : undefined}
      onClick={() => showAccount(true)}
    >
      {account ? "Account" : "Log in"}
    </Button>
  );
}

/** Lazy-loads the account dialog chunk only once it is opened. */
export function AccountDialogHost() {
  const { open } = useAccount();
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <LazyAccountDialog />
    </Suspense>
  );
}
