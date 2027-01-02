import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Shown while there is no history for anyone. */
export function HistoryWelcome({
  busy,
  children,
  pickBackup,
}: {
  busy?: boolean;
  children: ReactNode;
  pickBackup: () => void;
}) {
  return (
    <div className="loot-welcome">
      <h1 className="osrs-text-bold">Look back at your storage</h1>
      <p>
        See how your wealth grew, what you gained and lost, and where you last
        had an item.
      </p>
      {children}
      <p className="loot-hint">
        The site keeps one export a day for each character, and only on days you
        open it here. It can't look back to before you started.
      </p>
      <section>
        <h2 className="osrs-text-bold">Backup</h2>
        <p>History you downloaded from this page before.</p>
        <div className="loot-buttons">
          <Button size="sm" disabled={busy} onClick={pickBackup}>
            Choose backup
          </Button>
        </div>
      </section>
      <p className="loot-hint">
        Your history stays in this browser and isn't uploaded.
      </p>
    </div>
  );
}
