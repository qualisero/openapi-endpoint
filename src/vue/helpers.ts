import { toValue } from 'vue'
import { QueryClient, QueryCache, MutationCache } from '@tanstack/vue-query'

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
