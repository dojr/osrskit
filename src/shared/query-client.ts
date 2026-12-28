import { QueryClient } from "@tanstack/react-query";

/** Creates a QueryClient with defaults suited for OSRSKit's API calls. */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
      },
    },
  });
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
