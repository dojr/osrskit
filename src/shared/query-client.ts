import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import {
  isDbLimited,
  recordDbError,
  recordDbResponse,
} from "./db-limit.ts";

const dbQueryPrefixes = new Set(["account", "screenshots", "timeline"]);

/** Creates a QueryClient with defaults suited for OSRSKit's API calls. */
export function createQueryClient({
  trackDbLimit = typeof window !== "undefined",
} = {}) {
  const onError = (error: unknown) => {
    if (!trackDbLimit || !recordDbError(error)) return;
    void client.cancelQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === "string" &&
        dbQueryPrefixes.has(query.queryKey[0]),
    });
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
  return client;
}

let browserClient: QueryClient | undefined;

/**
 * Returns a shared QueryClient in the browser (so imperative helpers and React
 * hooks share one cache) and a fresh client on the server so SSR requests never
 * share cached data.
 */
export function getQueryClient() {
  if (typeof window === "undefined") return createQueryClient();
  return (browserClient ??= createQueryClient());
}

export type ImageProbeResult = "db-limit" | "server-error" | "error" | "ok";

export const imageProbeQueryKey = ["db-limit", "image-probe"] as const;
const serverErrorCooldownMs = 10_000;

/**
 * Inspects a failed `<img>` URL via React Query (deduplicating concurrent tile
 * failures and caching generic 5xx cooldowns) so DB-limit 503s trip the global
 * latch instead of silently failing.
 */
export function probeImageError(
  url: string,
  options?: {
    fetchImpl?: typeof fetch;
    queryClient?: QueryClient;
  },
): Promise<ImageProbeResult> {
  if (isDbLimited()) return Promise.resolve("db-limit");
  const fetchImpl = options?.fetchImpl ?? fetch;
  const queryClient = options?.queryClient ?? getQueryClient();
  return queryClient.fetchQuery({
    queryKey: imageProbeQueryKey,
    queryFn: async (): Promise<ImageProbeResult> => {
      if (isDbLimited()) return "db-limit";
      try {
        const response = await fetchImpl(url, {
          method: "HEAD",
          cache: "no-store",
        });
        if (recordDbResponse(response)) return "db-limit";
        if (response.status >= 500) return "server-error";
        return response.ok ? "ok" : "error";
      } catch {
        return "error";
      }
    },
    retry: false,
    staleTime: (query) =>
      query.state.data === "server-error" ? serverErrorCooldownMs : 0,
    gcTime: serverErrorCooldownMs,
  });
}
