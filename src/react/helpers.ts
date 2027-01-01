import { useRef, type RefObject } from 'react'
import { MutationCache, QueryCache, type QueryClient } from '@tanstack/react-query'

import { createApiErrorHandlers } from '../error-policy'
import type { ApiErrorPolicyOptions, QueryClientLike } from '../types'

// Fails to compile if the react-query client stops satisfying the shared interface.
null as unknown as QueryClient satisfies QueryClientLike

/**
 * A ref holding the value of the latest render, for callbacks with a stable identity.
 * Written during render, so a child's effect never reads the previous render's value.
 *
 * @internal
 */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value)
  ref.current = value
  return ref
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
 * `error` is `unknown`, not `AxiosError`: narrow with `isAxiosError` inside the policy.
 * The returned caches own `config.onError`; compose additional handlers inside `opts.onError`.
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
