import { useEffect, useState } from "react";
import { reportHistoryError } from "./history-state";

/** Loads something, showing what was loaded before until it is there. */
export function useLoaded<T>(load: (() => Promise<T>) | undefined) {
  const [loaded, setLoaded] = useState<{ data?: T; failed: boolean }>({
    failed: false,
  });
  useEffect(() => {
    let current = true;
    load?.().then(
      (data) => current && setLoaded({ data, failed: false }),
      (error) => {
        reportHistoryError(error);
        if (current) setLoaded({ failed: true });
      },
    );
    return () => {
      current = false;
    };
  }, [load]);
  return loaded;
}
