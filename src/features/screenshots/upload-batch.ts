import type { QueryClient } from "@tanstack/react-query";
import {
  getServiceError,
  patiently,
  recordServerError,
} from "../../shared/query-client.ts";
import type { ServerErrorInfo } from "../../shared/server-error.ts";

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "";

export type UploadBatchProgress<T> = {
  saved: number;
  /** Those that are not of the game, as far as the check can tell. */
  rejected: T[];
  failed: T[];
  /** Why none of the others can be added either. */
  full?: "No room" | "Too many today" | ServerErrorInfo;
};

export type UploadBatchOptions = {
  concurrency?: number;
  minTimeout?: number;
  rateLimitMs?: number;
  queryClient?: QueryClient;
};

export type UploadBatchSteps<T, P> = {
  /** Reads and converts an item. Done once, as it is slow and fails for good. */
  prepare: (item: T) => Promise<P>;
  /** Sends what was prepared. Only this is tried again. */
  send: (prepared: P) => Promise<"saved" | "rejected">;
};

/**
 * Runs a batch of screenshot uploads with bounded concurrency and retries.
 * Transient failures (including D1 overloads and generic 5xx) are retried per
 * item and leave only failed items in `failed` so the user can retry them;
 * non-retryable outages (like `db-limit`) and quota limits stop the batch.
 */
export async function runUploadBatch<T, P>(
  items: T[],
  { prepare, send }: UploadBatchSteps<T, P>,
  onProgress: (progress: UploadBatchProgress<T>) => void,
  signal: AbortSignal,
  options: UploadBatchOptions = {},
): Promise<UploadBatchProgress<T>> {
  const { concurrency = 3, minTimeout, rateLimitMs, queryClient } = options;
  let progress: UploadBatchProgress<T> = {
    saved: 0,
    rejected: [],
    failed: [],
  };
  const report = (change: Partial<UploadBatchProgress<T>>) =>
    onProgress((progress = { ...progress, ...change }));

  const active = getServiceError(queryClient);
  if (active) {
    report({ failed: [...items], full: active });
    return progress;
  }

  const waiting = [...items];
  async function work() {
    for (
      let item;
      !signal.aborted && !progress.full && (item = waiting.shift());
    )
      try {
        const prepared = await prepare(item);
        const result = await patiently(() => send(prepared), {
          signal,
          minTimeout,
          rateLimitMs,
          queryClient,
        });
        if (result === "saved") report({ saved: progress.saved + 1 });
        else report({ rejected: [...progress.rejected, item] });
      } catch (error) {
        if (signal.aborted) return;
        const info = recordServerError(error, queryClient);
        const outage =
          (info && !info.retryable ? info : undefined) ??
          getServiceError(queryClient);
        const message = messageOf(error);
        report({
          failed: [...progress.failed, item],
          full: outage
            ? outage
            : message === "No room" || message === "Too many today"
              ? message
              : progress.full,
        });
      }
  }

  // Each spends most of its time waiting for the check.
  await Promise.all(Array.from({ length: concurrency }, () => work()));
  return progress;
}
