import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import {
  getServiceError,
  recordServerError,
  recordServerResponse,
  type ServerErrorCode,
} from "./server-error.ts";

const serverQueryPrefixes = new Set(["account", "screenshots", "timeline"]);

/** Creates a QueryClient with defaults suited for OSRSKit's API calls. */
export function createQueryClient({
  trackServerErrors = typeof window !== "undefined",
} = {}) {
  const onError = (error: unknown) => {
    if (!trackServerErrors) return;
    const info = recordServerError(error);
    if (!info || info.retryable) return;
    void client.cancelQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === "string" &&
        serverQueryPrefixes.has(query.queryKey[0]),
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

export type ImageProbeResult = ServerErrorCode | "error" | "ok";

export const imageProbeQueryKey = ["server-error", "image-probe"] as const;
const serverErrorCooldownMs = 10_000;

/**
 * Inspects a failed `<img>` URL via React Query (deduplicating concurrent tile
 * failures and caching generic 5xx cooldowns) so non-retryable 503s trip the
 * global circuit breaker instead of silently failing.
 */
export function probeImageError(
  url: string,
  options?: {
    fetchImpl?: typeof fetch;
    queryClient?: QueryClient;
  },
): Promise<ImageProbeResult> {
  const active = getServiceError();
  if (active) return Promise.resolve(active.code);
  const fetchImpl = options?.fetchImpl ?? fetch;
  const queryClient = options?.queryClient ?? getQueryClient();
  return queryClient.fetchQuery({
    queryKey: imageProbeQueryKey,
    queryFn: async (): Promise<ImageProbeResult> => {
      const current = getServiceError();
      if (current) return current.code;
      try {
        const response = await fetchImpl(url, {
          method: "HEAD",
          cache: "no-store",
        });
        const info = recordServerResponse(response);
        if (info) return info.code;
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
