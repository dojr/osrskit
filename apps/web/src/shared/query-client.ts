import {
  MutationCache,
  QueryCache,
  QueryClient,
  useQuery,
} from "@tanstack/react-query";
import pRetry from "p-retry";
import {
  classifyServerError,
  createServerError,
  isNonRetryableServerError,
  readServerErrorResponse,
  serverErrors,
  type ServerErrorCode,
  type ServerErrorInfo,
} from "./server-error.ts";

const serverQueryPrefixes = new Set([
  "account",
  "planner-answers",
  "screenshots",
  "timeline",
]);

/** Cache key storing the active non-retryable service outage inside React Query. */
export const serviceErrorQueryKey = ["service-error"] as const;

/** Creates a QueryClient with defaults suited for OSRSKit's API calls. */
export function createQueryClient({
  trackServerErrors = typeof window !== "undefined",
} = {}) {
  const onError = (error: unknown) => {
    if (!trackServerErrors) return;
    const info = recordServerError(error, client);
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
  // Keep any latched outage in cache even while no observer is mounted.
  client.setQueryDefaults(serviceErrorQueryKey, {
    staleTime: Infinity,
    gcTime: Infinity,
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

// ---------- React Query-backed service error circuit breaker ----------

/** Current latched service outage in `queryClient`, or `null` when healthy. */
export function getServiceError(
  queryClient: QueryClient = getQueryClient(),
): ServerErrorInfo | null {
  return queryClient.getQueryData<ServerErrorInfo | null>(serviceErrorQueryKey) ?? null;
}

/** Whether a non-retryable service outage is latched in `queryClient`. */
export const isServiceUnavailable = (
  queryClient: QueryClient = getQueryClient(),
) => getServiceError(queryClient) !== null;

/** Latches a non-retryable service outage in `queryClient` so retries stop. */
export function markServiceError(
  code: ServerErrorCode,
  queryClient: QueryClient = getQueryClient(),
) {
  const info = serverErrors[code];
  if (info.retryable) return;
  if (getServiceError(queryClient)?.code === info.code) return;
  queryClient.setQueryData<ServerErrorInfo | null>(serviceErrorQueryKey, info);
}

/** Clears the latched service outage (intended for tests). */
export function resetServiceError(queryClient: QueryClient = getQueryClient()) {
  queryClient.setQueryData<ServerErrorInfo | null>(serviceErrorQueryKey, null);
}

/** React hook reading the latched service outage directly from React Query. */
export function useServiceError(): ServerErrorInfo | null {
  const { data } = useQuery<ServerErrorInfo | null>({
    queryKey: serviceErrorQueryKey,
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return data ?? null;
}

/**
 * Classifies `error` and latches it in React Query if it is a non-retryable
 * service outage. Returns the classified `ServerErrorInfo`, if any.
 */
export function recordServerError(
  error: unknown,
  queryClient: QueryClient = getQueryClient(),
): ServerErrorInfo | undefined {
  const info = classifyServerError(error);
  if (info && !info.retryable) markServiceError(info.code, queryClient);
  return info;
}

/**
 * Classifies an HTTP `response` and latches it in React Query if it is a
 * non-retryable service outage. Returns the classified `ServerErrorInfo`, if any.
 */
export function recordServerResponse(
  response: Response,
  queryClient: QueryClient = getQueryClient(),
): ServerErrorInfo | undefined {
  const info = readServerErrorResponse(response);
  if (info && !info.retryable) markServiceError(info.code, queryClient);
  return info;
}

/** Throws the active latched outage error if the circuit breaker is open. */
export function throwIfServiceUnavailable(
  queryClient: QueryClient = getQueryClient(),
) {
  const active = getServiceError(queryClient);
  if (active) throw createServerError(active.code);
}

/** Retries transient 500/network failures, but never retries outages or 4xx/domain errors. */
export function shouldRetryServerQuery(
  failureCount: number,
  error: unknown,
  maxRetries: number,
  queryClient: QueryClient = getQueryClient(),
): boolean {
  const info = recordServerError(error, queryClient);
  if ((info && !info.retryable) || isServiceUnavailable(queryClient))
    return false;
  if (
    error instanceof Error &&
    /^(Not logged in|Invalid|Too many requests)/.test(error.message)
  )
    return false;
  return failureCount < maxRetries;
}

/** Waits, unless it is stopped meanwhile. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), done()), {
      once: true,
    });
  });

export type PatientlyOptions = {
  signal: AbortSignal;
  rateLimitMs?: number;
  minTimeout?: number;
  queryClient?: QueryClient;
};

/**
 * Asks for something until it works, unless it never will.
 * Pauses for rate limits without consuming retries, and stops immediately on
 * non-retryable server outages, auth, quota, or validation errors.
 */
export function patiently<T>(
  request: () => Promise<T>,
  signalOrOptions: AbortSignal | PatientlyOptions,
): Promise<T> {
  const {
    signal,
    rateLimitMs = 10_000,
    minTimeout = 2_000,
    queryClient = getQueryClient(),
  } = signalOrOptions instanceof AbortSignal
    ? { signal: signalOrOptions }
    : signalOrOptions;

  return pRetry(request, {
    retries: 2,
    minTimeout,
    factor: 2,
    signal,
    shouldConsumeRetry: ({ error }) => error.message !== "Too many requests",
    onFailedAttempt: async ({ error }) => {
      const info = recordServerError(error, queryClient);
      if ((info && !info.retryable) || isServiceUnavailable(queryClient)) return;
      if (error.message === "Too many requests")
        await pause(rateLimitMs, signal);
    },
    shouldRetry: ({ error }) =>
      !isServiceUnavailable(queryClient) &&
      !isNonRetryableServerError(error) &&
      !/^(No room|Too many today|Invalid|Not logged in)/.test(error.message),
  });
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
  const queryClient = options?.queryClient ?? getQueryClient();
  const active = getServiceError(queryClient);
  if (active) return Promise.resolve(active.code);
  const fetchImpl = options?.fetchImpl ?? fetch;
  return queryClient.fetchQuery({
    queryKey: imageProbeQueryKey,
    queryFn: async (): Promise<ImageProbeResult> => {
      const current = getServiceError(queryClient);
      if (current) return current.code;
      try {
        const response = await fetchImpl(url, {
          method: "HEAD",
          cache: "no-store",
        });
        const info = recordServerResponse(response, queryClient);
        if (info) return info.code;
        return response.ok ? "ok" : "error";
      } catch {
        return "error";
      }
    },
    retry: false,
    staleTime: (query) =>
      query.state.data === "server-error" ||
      query.state.data === "service-unavailable"
        ? serverErrorCooldownMs
        : 0,
    gcTime: serverErrorCooldownMs,
  });
}
