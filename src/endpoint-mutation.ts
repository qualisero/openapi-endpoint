import type { AxiosResponse } from 'axios'

import {
  type CacheInvalidationOptions,
  type EndpointConfig,
  type MutationOwnOptions,
  type MutationVars,
  type QueryClientLike,
  HttpMethod,
  isMutationMethod,
} from './types'
import { isPathResolved, resolveOperation, resolvePath, generateQueryKey } from './openapi-utils'

/** Hook-time params of a mutation, as plain values. */
export interface MutationHookParams {
  pathParams?: Record<string, string | number | undefined> | null | undefined
  queryParams?: Record<string, unknown> | null | undefined
}

/** The hook-level options the mutation handlers read. */
export type MutationHandlerOptions = CacheInvalidationOptions &
  Pick<MutationOwnOptions<unknown, unknown, unknown>, 'axiosOptions'>

export function assertMutationMethod(config: EndpointConfig): void {
  if (!isMutationMethod(config.method)) {
    throw new Error(
      `Operation at '${config.path}' uses method ${config.method} and cannot be used with useMutation(). ` +
        `Use useQuery() for GET/HEAD/OPTIONS operations.`,
    )
  }
}

// A string scope id is used verbatim, so any string (including '') enables
// serialization; only `undefined`/`false` mean "not set".
function isSerializeEnabled(serialize: boolean | string | undefined): boolean {
  return serialize !== undefined && serialize !== false
}

/**
 * Scope id for a serialized mutation, or `undefined` when `serialize` is not set.
 * Derived from the path resolved with hook-time params (the path template keeps
 * the placeholders of params that are deferred to mutate time).
 */
export function serializeScopeId(
  config: EndpointConfig,
  serialize: boolean | string | undefined,
  hookPathParams: Record<string, string | number | undefined>,
): string | undefined {
  if (!isSerializeEnabled(serialize)) return undefined
  return typeof serialize === 'string'
    ? serialize
    : `serialize:${config.method}:${resolvePath(config.path, hookPathParams)}`
}

export function warnSerializeConflict(
  config: EndpointConfig,
  serialize: boolean | string | undefined,
  explicitScope: { id: string } | undefined,
): void {
  if (isSerializeEnabled(serialize) && explicitScope) {
    console.warn(
      `[sleeptight] Both 'serialize' and 'scope' are set on mutation '${config.path}'. ` +
        `Explicit 'scope' takes precedence; 'serialize' will be ignored.`,
    )
  }
}

type ResolvedCall = {
  callPathParams: Record<string, string | number | undefined>
  callQueryKey: unknown[]
}

// Hook params can change mid-request, so onSuccess reuses the sent call; module-scope because an
// adapter may build new handlers on every render, so onSuccess may come from another instance than mutationFn.
const calls = new WeakMap<object, ResolvedCall>()

/**
 * The request and cache logic of a mutation. `getHook` returns the current
 * hook-time params; `vars.pathParams` of each call is merged over them.
 */
export function createMutationHandlers<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TRequest = never,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
>(client: QueryClientLike, config: EndpointConfig, getHook: () => MutationHookParams, options: MutationHandlerOptions) {
  // Resolve path and key per call, from the call's own pathParams: overlapping
  // calls must not read each other's params through shared state.
  const resolveCall = (vars: unknown) => {
    const hook = getHook()
    const { pathParams, resolvedPath, queryKey } = resolveOperation(
      config.path,
      {
        ...(hook.pathParams || {}),
        ...((vars as { pathParams?: Record<string, string | undefined> } | undefined)?.pathParams || {}),
      } as Record<string, string | number | undefined>,
      hook.queryParams,
    )
    return {
      callPathParams: pathParams,
      callPath: resolvedPath,
      callQueryKey: queryKey,
      hookQueryParams: hook.queryParams,
    }
  }

  return {
    mutationFn: async (vars: MutationVars<TPathParams, TRequest, TQueryParams>): Promise<AxiosResponse<TResponse>> => {
      const { axiosOptions: axiosOptionsFromMutate, queryParams: queryParamsFromMutate } = (vars || {}) as MutationVars<
        TPathParams,
        TRequest,
        TQueryParams
      >
      const data = (vars as { data?: TRequest } | undefined)?.data

      const { callPathParams, callPath, callQueryKey, hookQueryParams } = resolveCall(vars)

      if (!isPathResolved(callPath)) {
        return Promise.reject(
          new Error(
            `Cannot execute mutation at '${config.path}': path parameters not resolved. ` +
              `Path: '${callPath}', provided params: ${JSON.stringify(callPathParams)}`,
          ),
        )
      }

      await client.cancelQueries({ queryKey: callQueryKey, exact: false })

      const response = await config.axios({
        method: config.method.toLowerCase(),
        url: callPath,
        ...(data !== undefined && { data }),
        ...options.axiosOptions,
        ...axiosOptionsFromMutate,
        params: {
          ...(options.axiosOptions?.params || {}),
          ...(axiosOptionsFromMutate?.params || {}),
          ...(hookQueryParams || {}),
          ...(queryParamsFromMutate || {}),
        },
        headers: {
          ...(options.axiosOptions?.headers || {}),
          ...(axiosOptionsFromMutate?.headers || {}),
        },
      })
      if (response !== null && typeof response === 'object') calls.set(response, { callPathParams, callQueryKey })
      return response
    },
    onSuccess: async (
      response: AxiosResponse<TResponse>,
      vars: MutationVars<TPathParams, TRequest, TQueryParams>,
    ): Promise<void> => {
      const data = response.data
      const {
        dontInvalidate: dontInvalidateMutate,
        dontUpdateCache: dontUpdateCacheMutate,
        invalidateOperations: invalidateOperationsMutate,
        refetchEndpoints: refetchEndpointsMutate,
      } = (vars || {}) as MutationVars<TPathParams, TRequest, TQueryParams>
      const { callPathParams, callQueryKey } = calls.get(response) ?? resolveCall(vars)

      // Update cache for PUT/PATCH.
      // An empty response body (e.g. 204 No Content) surfaces from axios as
      // undefined/null/'' — nothing usable to write, so fall through to
      // invalidation-based refetching instead. Valid falsy JSON bodies
      // (0, false) are cached like any other value.
      const hasResponseBody = data !== undefined && data !== null && data !== ''
      const cacheUpdated =
        (dontUpdateCacheMutate !== undefined ? !dontUpdateCacheMutate : !options.dontUpdateCache) &&
        hasResponseBody &&
        [HttpMethod.PUT, HttpMethod.PATCH].includes(config.method)
      if (cacheUpdated) {
        // Discard any GET that started during the mutation round trip: a stale
        // body landing after this write would otherwise overwrite it (TanStack
        // has no timestamp guard in Query.setData). The pre-request cancel in
        // mutationFn only covers fetches that were already in flight back then.
        // Cancel and write in the same synchronous turn: Query.cancel() reverts
        // and aborts the in-flight fetch synchronously, so no new GET can start
        // between the two. Awaiting the cancel first would open a microtask gap.
        const cancelled = client.cancelQueries({ queryKey: callQueryKey, exact: true })
        client.setQueryData(callQueryKey, data)
        await cancelled
      }

      // Invalidate queries for this path
      if (dontInvalidateMutate !== undefined ? !dontInvalidateMutate : !options.dontInvalidate) {
        // Skip item-level invalidation when:
        // - DELETE — the resource no longer exists, so a refetch would 404.
        // - The cache was just updated from the PUT/PATCH response — the cached
        //   value is already the server's latest state; invalidating it would mark
        //   fresh data stale and spawn a refetch that races with subsequent
        //   mutations. List-path invalidation below still runs in both cases.
        if (config.method !== HttpMethod.DELETE && !cacheUpdated) {
          await client.invalidateQueries({
            queryKey: callQueryKey,
            exact: config.method !== HttpMethod.POST,
          })
        }

        // Invalidate associated list path
        if (config.listPath) {
          const listResolvedPath = resolvePath(config.listPath, callPathParams)
          const listQueryKey = generateQueryKey(listResolvedPath)
          // A POST just invalidated everything under its own path: a list at or under it would refetch twice.
          const alreadyInvalidated =
            config.method === HttpMethod.POST && callQueryKey.every((part, i) => part === listQueryKey[i])
          if (isPathResolved(listResolvedPath) && !alreadyInvalidated) {
            await client.invalidateQueries({
              predicate: (query: { queryKey: readonly unknown[] }) => {
                const qKey = query.queryKey
                if (!qKey || qKey.length === 0) return false
                const normalizedKey =
                  typeof qKey[qKey.length - 1] === 'object' && qKey[qKey.length - 1] !== null ? qKey.slice(0, -1) : qKey
                if (normalizedKey.length !== listQueryKey.length) return false
                for (let i = 0; i < listQueryKey.length; i++) {
                  if (normalizedKey[i] !== listQueryKey[i]) return false
                }
                return true
              },
            })
          }
        }
      }

      // Resolve invalidateOperations entries using the registry
      const registry = config.operationsRegistry || {}
      const allInvalidateOps = [options.invalidateOperations, invalidateOperationsMutate].filter(Boolean)

      const operationsWithPathParams: [string, Record<string, string | undefined>][] = []
      for (const ops of allInvalidateOps) {
        if (!ops) continue
        if (Array.isArray(ops)) {
          operationsWithPathParams.push(...ops.map((id) => [id, {}] as [string, Record<string, string | undefined>]))
        } else {
          operationsWithPathParams.push(
            ...Object.entries(ops).map(([id, params]) => [id, params] as [string, Record<string, string | undefined>]),
          )
        }
      }

      if (operationsWithPathParams.length > 0) {
        const promises = operationsWithPathParams.map(([opId, opParams]) => {
          const opInfo = registry[opId]
          if (!opInfo) {
            console.warn(`Cannot invalidate operation '${opId}': not found in operations registry`)
            return Promise.resolve()
          }
          const opPath = resolvePath(opInfo.path, { ...callPathParams, ...opParams })
          if (isPathResolved(opPath)) {
            const opQueryKey = generateQueryKey(opPath)
            return client.invalidateQueries({ queryKey: opQueryKey, exact: true })
          } else {
            console.warn(`Cannot invalidate operation '${opId}', path not resolved: ${opPath}`)
            return Promise.resolve()
          }
        })
        await Promise.all(promises)
      }

      const allRefetch = [...(options.refetchEndpoints || []), ...(refetchEndpointsMutate || [])]
      if (allRefetch.length > 0) {
        await Promise.all(allRefetch.map((ep) => ep.refetch()))
      }
    },
  }
}
