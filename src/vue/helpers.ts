import { computed, toValue, type ComputedRef } from 'vue'
import type { MaybeRefOrGetter } from '@vue/reactivity'
import { QueryClient, QueryCache, MutationCache } from '@tanstack/vue-query'

import { isPathResolved, operationQueryKey, resolvePath } from '../openapi-utils'
import { createApiErrorHandlers, stampErrorPolicyMeta } from '../error-policy'
import type { ApiErrorPolicyOptions, EndpointConfig, QueryClientLike } from '../types'

// Fails to compile if the vue-query client stops satisfying the shared interface.
null as unknown as QueryClient satisfies QueryClientLike

/**
 * Default QueryClient with sensible defaults (5-minute stale time).
 * Used when no custom QueryClient is provided to the generated `createApiClient`.
 */
export const defaultQueryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5 },
  },
})

/**
 * `stampErrorPolicyMeta` for Vue options: `meta` may be a ref, and spreading a
 * ref would copy its internals instead of the resolved value.
 *
 * @internal
 */
export function stampReactiveErrorPolicyMeta<T extends { meta?: unknown; skipGlobalError?: unknown }>(
  options: T | undefined,
  config: EndpointConfig,
  kind: 'query' | 'mutation',
): ReturnType<typeof stampErrorPolicyMeta<T>> {
  return stampErrorPolicyMeta(options, config, kind, toValue(options?.meta) as Record<string, unknown> | undefined)
}

/**
 * Create a `QueryCache` and `MutationCache` pre-wired with the library's error
 * policy. Pass them to your `QueryClient` constructor:
 *
 * ```ts
 * const { queryCache, mutationCache } = createApiErrorCaches({
 *   onError(error, ctx) {
 *     // observe-only: the promise always rejects afterwards.
 *     showErrorBanner(ctx.operationId)
 *   }
 * })
 * const queryClient = new QueryClient({ queryCache, mutationCache })
 * ```
 *
 * **Observe-only.** `opts.onError` is a side-effect hook — the promise always
 * rejects regardless of what the callback does or returns.
 *
 * **`error` is `unknown`, not `AxiosError`**, because cache-level `onError`
 * fires for ANY rejection, including non-axios throws (e.g. errors synthesised
 * by request interceptors). Narrow with `isAxiosError` inside the policy.
 *
 * **The returned caches own `config.onError`.** A consumer that needs an
 * additional cache-level `onError` must compose it inside `opts.onError`, not
 * replace the caches.
 *
 * @param opts - Policy options including the `onError` callback.
 */
export function createApiErrorCaches(opts: ApiErrorPolicyOptions): {
  queryCache: QueryCache
  mutationCache: MutationCache
} {
  const { onQueryError, onMutationError } = createApiErrorHandlers(opts)
  return {
    queryCache: new QueryCache({ onError: onQueryError }),
    mutationCache: new MutationCache({ onError: onMutationError }),
  }
}

/**
 * Return type for useResolvedOperation composable
 */
export interface ResolvedOperation<PathParams, QueryParams> {
  /** Computed path parameters (resolved from reactive source) */
  pathParams: ComputedRef<PathParams>
  /** Computed resolved path with parameters substituted */
  resolvedPath: ComputedRef<string>
  /** Computed query parameters (resolved from reactive source) */
  queryParams: ComputedRef<QueryParams>
  /** Computed query key for TanStack Query */
  queryKey: ComputedRef<string[] | (string | QueryParams)[]>
  /** Whether the path is fully resolved (all params provided) */
  isResolved: ComputedRef<boolean>
}

/**
 * Composable for resolving operation paths and parameters.
 * Consolidates the common pattern of computing resolved paths, query keys, and parameters.
 *
 * @param path - The OpenAPI path template (e.g., '/pets/{petId}')
 * @param pathParams - Reactive path parameters
 * @param queryParams - Optional reactive query parameters
 * @param extraPathParams - Optional ref for additional path params (used by mutations)
 */
export function useResolvedOperation<
  PathParams extends Record<string, string | number | undefined> = Record<string, never>,
  QueryParams extends Record<string, unknown> = Record<string, never>,
>(
  path: string,
  pathParams: MaybeRefOrGetter<PathParams | null | undefined>,
  queryParams?: MaybeRefOrGetter<QueryParams | null | undefined>,
  extraPathParams?: { value: Partial<PathParams> },
): ResolvedOperation<PathParams, QueryParams> {
  // Compute all path params (base + extra for mutations)
  const allPathParams = computed(() => {
    const base = toValue(pathParams) || ({} as PathParams)
    if (extraPathParams?.value) {
      return { ...base, ...extraPathParams.value } as PathParams
    }
    return base
  })

  // Compute resolved path
  const resolvedPath = computed(() => resolvePath(path, allPathParams.value))

  // Compute query params
  const allQueryParams = computed(() => {
    const result = toValue(queryParams)
    return (result || {}) as QueryParams
  })

  // Generate query key including query params if present
  const queryKey = computed(() => operationQueryKey(resolvedPath.value, allQueryParams.value))

  // Check if path is resolved
  const isResolved = computed(() => isPathResolved(resolvedPath.value))

  return {
    pathParams: allPathParams,
    resolvedPath,
    queryParams: allQueryParams,
    queryKey,
    isResolved,
  }
}

export function normalizeParamsOptions<PathParams extends Record<string, unknown>, Options>(
  pathParams?: MaybeRefOrGetter<PathParams | null | undefined>,
  options?: Options,
): {
  pathParams: MaybeRefOrGetter<PathParams | null | undefined>
  options: Options
} {
  return {
    pathParams: pathParams ?? ({} as MaybeRefOrGetter<PathParams | null | undefined>),
    options: options ?? ({} as Options),
  }
}
