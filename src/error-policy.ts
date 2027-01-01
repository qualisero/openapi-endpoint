import { isAxiosError, type AxiosError } from 'axios'

import { operationIdentity } from './openapi-utils'
import type { EndpointConfig, ApiErrorContext, ApiErrorPolicy, ApiErrorPolicyOptions } from './types'

/**
 * Meta key written by `stampErrorPolicyMeta` and read by the caches created
 * via `createApiErrorCaches`. One file owns the wire format so hooks and caches
 * cannot drift independently.
 */
export const ERROR_POLICY_META_KEY = '__openapiEndpoint'

/**
 * Wire format stored under `ERROR_POLICY_META_KEY` in TanStack query/mutation
 * meta. Internal — do not depend on the shape outside this file.
 */
interface ErrorPolicyStamp {
  ctx: ApiErrorContext
  skipGlobalError?: boolean | ((error: AxiosError<unknown>) => boolean)
}

/**
 * Strip `skipGlobalError` from caller options and merge an identity stamp into
 * `meta`. Returns `rest` (options without `skipGlobalError`) and the merged
 * `meta` object to spread into the TanStack hook call.
 *
 * Merges rather than clobbers a caller-supplied `meta`: existing keys survive.
 * The `meta` field may be reactive inside `QueryOptions`/`MutationOptions`
 * (wrapped by `MaybeRefDeep`); it is typed as `unknown` here so that both
 * reactive and plain forms are accepted. The merged output is always a plain
 * `Record<string, unknown>` — TanStack reads it synchronously in cache hooks.
 *
 * @internal Called by hooks only — not part of the public API surface.
 */
export function stampErrorPolicyMeta<
  T extends {
    // meta is `unknown` here because QueryOptions/MutationOptions wrap it in
    // MaybeRefDeep, producing reactive variants that are not assignable to
    // `Record<string, unknown>`. We cast to plain Record in the body.
    meta?: unknown
    // skipGlobalError is `unknown` here (not the specific predicate type) because
    // when TError is narrower than `unknown`, the predicate parameter is narrowed
    // too (e.g. AxiosError<string>), and under strictFunctionTypes that narrowed
    // function type is not assignable to (error: AxiosError<unknown>) => boolean.
    // We cast to the concrete type in the body before storing in ErrorPolicyStamp.
    skipGlobalError?: unknown
  },
>(
  options: T | undefined,
  config: EndpointConfig,
  kind: 'query' | 'mutation',
  // Plain caller meta. An adapter whose options can hold a reactive `meta` unwraps it and passes it here.
  callerMeta: Record<string, unknown> | undefined = options?.meta as Record<string, unknown> | undefined,
): { rest: Omit<T, 'skipGlobalError'>; meta: Record<string, unknown> } {
  const { skipGlobalError, ...rest } = (options ?? {}) as T & {
    skipGlobalError?: boolean | ((error: AxiosError<unknown>) => boolean)
  }

  const ctx: ApiErrorContext = {
    operationId: operationIdentity(config),
    path: config.path,
    method: config.method,
    kind,
  }

  const stamp: ErrorPolicyStamp = { ctx }
  if (skipGlobalError !== undefined) {
    stamp.skipGlobalError = skipGlobalError
  }

  const meta: Record<string, unknown> = {
    ...callerMeta,
    [ERROR_POLICY_META_KEY]: stamp,
  }

  return { rest: rest as Omit<T, 'skipGlobalError'>, meta }
}

/**
 * Build the cache-level `onError` handlers of the error policy. Each adapter
 * passes them to the `QueryCache` and `MutationCache` of its own TanStack package.
 *
 * @internal
 */
export function createApiErrorHandlers(opts: ApiErrorPolicyOptions): {
  onQueryError: (error: unknown, query: { meta?: Record<string, unknown> | undefined }) => void
  onMutationError: (
    error: unknown,
    variables: unknown,
    context: unknown,
    mutation: { meta?: Record<string, unknown> | undefined },
  ) => void
} {
  const onError: ApiErrorPolicy | undefined = opts.onError

  function handleError(error: unknown, meta: Record<string, unknown> | undefined): void {
    const stamp = meta?.[ERROR_POLICY_META_KEY] as ErrorPolicyStamp | undefined
    if (!stamp) return

    const { skipGlobalError, ctx } = stamp

    if (skipGlobalError === true) return

    if (typeof skipGlobalError === 'function') {
      if (isAxiosError(error) && skipGlobalError(error as AxiosError<unknown>)) return
    }

    onError?.(error, ctx)
  }

  return {
    onQueryError: (error, query) => handleError(error, query.meta),
    onMutationError: (error, _variables, _context, mutation) => handleError(error, mutation.meta),
  }
}
