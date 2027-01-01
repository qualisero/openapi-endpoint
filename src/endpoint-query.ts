import { isAxiosError, type AxiosError } from 'axios'

import {
  type AxiosRequestConfigExtended,
  type EndpointConfig,
  type LazyQueryFetchOptions,
  type QueryClientLike,
  type QueryOwnOptions,
  isQueryMethod,
} from './types'
import { operationQueryKey, type ResolvedOperationValues } from './openapi-utils'

/**
 * No-retry policy for 4xx HTTP errors. Extracted so both `useEndpointQuery`
 * and the lazy `fetch()` call share identical retry behaviour.
 *
 * @internal
 */
export function no4xxRetry(_failureCount: number, error: Error): boolean {
  if (isAxiosError(error) && error.response && error.response.status >= 400 && error.response.status < 500) {
    return false
  }
  return _failureCount < 3
}

/**
 * Private helper: build the query function for useEndpointQuery and useEndpointLazyQuery.
 * Extracted to avoid duplicating axios call logic and error handling.
 *
 * TanStack's `signal` is forwarded to axios so cancelled queries abort the
 * network request instead of only being discarded client-side. A caller-
 * supplied `axiosOptions.signal` (call-time, then hook-time) takes priority.
 * @internal
 */
export function buildQueryFn<TResponse>(
  config: EndpointConfig,
  getResolvedPath: () => string,
  getQueryParams: () => Record<string, unknown>,
  hookAxiosOptions?: AxiosRequestConfigExtended,
  callAxiosOptions?: AxiosRequestConfigExtended,
  errorHandler?: (error: AxiosError) => TResponse | void | Promise<TResponse | void>,
  onHeaders?: (headers: Record<string, string>) => void,
): (context?: { signal?: AbortSignal }) => Promise<TResponse> {
  return async ({ signal }: { signal?: AbortSignal } = {}) => {
    try {
      const response = await config.axios({
        method: config.method.toLowerCase(),
        url: getResolvedPath(),
        ...hookAxiosOptions,
        ...callAxiosOptions,
        signal: callAxiosOptions?.signal ?? hookAxiosOptions?.signal ?? signal,
        params: {
          ...(hookAxiosOptions?.params || {}),
          ...(callAxiosOptions?.params || {}),
          ...getQueryParams(),
        },
        headers: {
          ...(hookAxiosOptions?.headers || {}),
          ...(callAxiosOptions?.headers || {}),
        },
      })
      if (onHeaders) {
        const raw = response.headers
        if (raw && typeof raw === 'object') {
          const plain: Record<string, string> = {}
          for (const [k, v] of Object.entries(raw)) {
            if (v != null) plain[k] = String(v)
          }
          onHeaders(plain)
        } else {
          onHeaders({})
        }
      }
      return response.data
    } catch (error: unknown) {
      if (errorHandler && isAxiosError(error)) {
        const result = await errorHandler(error)
        if (result !== undefined) return result
        // TanStack Query v5 throws when a query function returns `undefined`.
        // Returning null preserves the "swallow" semantics (the query resolves
        // without data) while satisfying TanStack's non-undefined requirement.
        // @deprecated path — callers should migrate to createApiErrorCaches.
        return null as unknown as TResponse
      }
      throw error
    }
  }
}

/**
 * Throw when the operation cannot be queried (POST/PUT/PATCH/DELETE).
 *
 * @internal
 */
export function assertQueryMethod(config: EndpointConfig, hookName: 'useQuery' | 'useLazyQuery' = 'useQuery'): void {
  if (!isQueryMethod(config.method)) {
    throw new Error(
      `Operation at '${config.path}' uses method ${config.method} and cannot be used with ${hookName}(). ` +
        `Use useMutation() for POST/PUT/PATCH/DELETE operations.`,
    )
  }
}

/**
 * The library's query defaults, each left out when the client's
 * `defaultOptions.queries` sets that option: the client's default then applies.
 *
 * @internal
 */
export function queryDefaults(client: QueryClientLike): { staleTime?: number; retry?: typeof no4xxRetry } {
  // shortcut: defaults set with setQueryDefaults(key) are not seen, read client.getQueryDefaults(key) if needed.
  const set = client.getDefaultOptions().queries
  return {
    ...(set?.staleTime === undefined && { staleTime: 1000 * 60 }),
    ...(set?.retry === undefined && { retry: no4xxRetry }),
  }
}

/**
 * Imperative fetch behind `useLazyQuery`'s `fetch()`.
 *
 * @internal
 */
export async function lazyFetch<TResponse, TQueryParams extends Record<string, unknown> = Record<string, never>>(
  client: QueryClientLike,
  config: EndpointConfig,
  operation: Pick<ResolvedOperationValues<unknown, unknown>, 'resolvedPath' | 'isResolved'>,
  hookOptions: Pick<QueryOwnOptions<TResponse, unknown, never, never>, 'axiosOptions' | 'errorHandler'> & {
    staleTime?: number
    meta?: Record<string, unknown>
  },
  fetchOptions?: LazyQueryFetchOptions<TQueryParams>,
  onHeaders?: (headers: Record<string, string>) => void,
): Promise<TResponse> {
  // Read once: a retry must request the path this call is cached under.
  const { resolvedPath } = operation
  if (!operation.isResolved) {
    throw new Error(
      `Cannot fetch '${config.path}': path parameters not resolved. ` + `Resolved path: '${resolvedPath}'`,
    )
  }

  const qParams = fetchOptions?.queryParams
  const { retry } = queryDefaults(client)

  return client.fetchQuery({
    queryKey: operationQueryKey(resolvedPath, qParams),
    queryFn: buildQueryFn<TResponse>(
      config,
      () => resolvedPath,
      () => (qParams ?? {}) as Record<string, unknown>,
      hookOptions.axiosOptions,
      fetchOptions?.axiosOptions,
      hookOptions.errorHandler,
      onHeaders,
    ),
    staleTime: hookOptions.staleTime ?? Infinity,
    // No `retry: undefined` here: an explicit undefined would hide the client's default.
    ...(retry && { retry }),
    meta: hookOptions.meta,
  })
}
