import { useState } from "react";
import { serverErrorNotice } from "../../shared/server-error";

/** Does something with the account, and says so while it takes and if it fails. */
export function useAction<T extends unknown[]>(
  action: (...args: T) => Promise<unknown>,
  problem: string,
) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  return {
    busy,
    run: async (...args: T) => {
      setBusy(true);
      setFailed(undefined);
      await action(...args).catch((error) =>
        setFailed(
          error instanceof Error && error.message === "Too many characters"
            ? "Your account is full. Remove another character first."
            : serverErrorNotice(error, problem),
        ),
      );
      setBusy(false);
    },
    problem: failed && (
      <p className="open-problem" role="alert">
        {failed}
      </p>
    ),
  };
}
