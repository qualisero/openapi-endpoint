import { computed, ref, toValue, unref, type ComputedRef, type Ref } from 'vue'
import type { MaybeRefOrGetter } from '@vue/reactivity'
import { useMutation } from '@tanstack/vue-query'
import { type AxiosError, type AxiosResponse } from 'axios'

import { type MutationVars, type MutateFn, type MutateAsyncFn, HttpMethod, isMutationMethod } from '../types'
import type { EndpointConfig, MutationOptions } from './types'
import {
  isPathResolved,
  normalizeParamsOptions,
  useResolvedOperation,
  resolvePath,
  generateQueryKey,
  operationIdentity,
} from '../openapi-utils'
import { stampReactiveErrorPolicyMeta } from './helpers'

type AnyCallback = (...args: unknown[]) => unknown

/**
 * Return type of `useEndpointMutation` (the `useMutation` composable on a generated namespace).
 *
 * @template TResponse    Response data type
 * @template TPathParams  Path parameters type (concrete, required values)
 * @template TRequest     Request body type (`never` if none)
 * @template TQueryParams Query parameters type
 *
 * @group Types
 */
export interface MutationReturn<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TRequest = never,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> {
  /** The Axios response (undefined until mutation completes). */
  data: ComputedRef<AxiosResponse<TResponse> | undefined>
  /** The error if the mutation failed. */
  error: Ref<AxiosError<TError> | null>
  /** True while the mutation is in progress. */
  isPending: Ref<boolean>
  /** True when the mutation succeeded. */
  isSuccess: Ref<boolean>
  /** True when the mutation failed. */
  isError: Ref<boolean>
  /** Execute the mutation (non-blocking). */
  mutate: MutateFn<TPathParams, TRequest, TQueryParams>
  /** Execute the mutation and await the response. */
  mutateAsync: MutateAsyncFn<TResponse, TPathParams, TRequest, TQueryParams>
  /** Reset the mutation state. */
  reset: () => void
  /** Whether the mutation can execute (all required path params are resolved). */
  isEnabled: ComputedRef<boolean>
  /** The resolved path parameters. */
  pathParams: ComputedRef<TPathParams>
  /** Additional path params that can be supplied at mutation time. */
  extraPathParams: Ref<TPathParams>
}

/**
 * Execute a type-safe mutation (POST/PUT/PATCH/DELETE) with automatic cache management.
 *
 * This is a low-level primitive — in normal usage it is called by the generated
 * per-operation `useMutation` wrappers in `api-client.ts`, not directly.
 *
 * @template TResponse    The response data type
 * @template TPathParams  The path parameters type (concrete, required values)
 * @template TRequest     The request body type (`never` if no body)
 * @template TQueryParams The query parameters type
 *
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath, operationsRegistry
 * @param pathParams  Path parameters (reactive). Pass `undefined` for operations without path params.
 * @param options     Mutation options (dontInvalidate, refetchEndpoints, etc.)
 */
export function useEndpointMutation<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TRequest = never,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
>(
  config: EndpointConfig,
  pathParams?: MaybeRefOrGetter<Record<string, string | number | undefined> | null | undefined>,
  options?: MutationOptions<TResponse, TPathParams, TRequest, TQueryParams, TError>,
): MutationReturn<TResponse, TPathParams, TRequest, TQueryParams, TError> {
  if (!isMutationMethod(config.method)) {
    throw new Error(
      `Operation at '${config.path}' uses method ${config.method} and cannot be used with useMutation(). ` +
        `Use useQuery() for GET/HEAD/OPTIONS operations.`,
    )
  }

  const { pathParams: resolvedPathParamsInput, options: resolvedOptions } = normalizeParamsOptions<
    Record<string, string | number | undefined>,
    MutationOptions<TResponse, TPathParams, TRequest, TQueryParams, TError>
  >(pathParams, options)

  const { rest: resolvedOptionsWithoutSkip, meta } = stampReactiveErrorPolicyMeta(resolvedOptions, config, 'mutation')

  const {
    axiosOptions,
    dontInvalidate,
    dontUpdateCache,
    invalidateOperations,
    refetchEndpoints,
    queryParams,
    serialize,
    mutationKey = [operationIdentity(config)],
    meta: _callerMeta,
    onSuccess: callerOnSuccess,
    onSettled: callerOnSettled,
    ...useMutationOptions
  } = resolvedOptionsWithoutSkip

  const extraPathParams = ref({}) as Ref<Record<string, string | undefined>>

  const {
    resolvedPath,
    queryParams: resolvedQueryParams,
    pathParams: allPathParams,
  } = useResolvedOperation(config.path, resolvedPathParamsInput, queryParams, extraPathParams)

  // Resolve path and key per call, from the call's own pathParams: overlapping
  // calls must not read each other's params through the shared `extraPathParams`.
  const resolveCall = (vars: unknown) => {
    const callPathParams = {
      ...(toValue(resolvedPathParamsInput) || {}),
      ...((vars as { pathParams?: Record<string, string | undefined> } | undefined)?.pathParams || {}),
    }
    const callPath = resolvePath(config.path, callPathParams)
    const baseKey = generateQueryKey(callPath)
    const hasQueryParams = Object.keys(resolvedQueryParams.value || {}).length > 0
    return {
      callPathParams,
      callPath,
      callQueryKey: hasQueryParams ? [...baseKey, resolvedQueryParams.value] : baseKey,
    }
  }

  // Compute the serialization scope. Explicit caller `scope` (passed through
  // useMutationOptions) always takes priority. When `serialize` is set and no
  // explicit scope is present, derive the scope id from the path resolved with
  // hook-time params (or fall back to the path template when path params are
  // deferred to mutate time). The scope is a computed so reactive hook-time
  // params keep the scope id in sync; it deliberately excludes mutate-time
  // `extraPathParams` so one call's deferred params never leak into the scope
  // of the next.
  const explicitScope = (useMutationOptions as { scope?: { id: string } }).scope
  // `serialize` is typed as a plain `boolean | string`, but unwrap defensively
  // with toValue() so untyped (JS) callers passing a ref/getter do not get
  // silently wrong behaviour (e.g. Ref(false) treated as enabled).
  const serializeValue = toValue(serialize as MaybeRefOrGetter<boolean | string | undefined>)
  // A string scope id is used verbatim, so any string (including '') enables
  // serialization; only `undefined`/`false` mean "not set".
  const serializeEnabled = serializeValue !== undefined && serializeValue !== false
  if (serializeEnabled && explicitScope) {
    console.warn(
      `[openapi-endpoint] Both 'serialize' and 'scope' are set on mutation '${config.path}'. ` +
        `Explicit 'scope' takes precedence; 'serialize' will be ignored.`,
    )
  }
  const serializeScope =
    !explicitScope && serializeEnabled
      ? computed(() => ({
          id:
            typeof serializeValue === 'string'
              ? serializeValue
              : `serialize:${config.method}:${resolvePath(config.path, toValue(resolvedPathParamsInput) || {})}`,
        }))
      : undefined

  const mutation = useMutation(
    {
      mutationFn: async (vars: MutationVars<TPathParams, TRequest, TQueryParams>) => {
        const {
          pathParams: pathParamsFromMutate,
          axiosOptions: axiosOptionsFromMutate,
          queryParams: queryParamsFromMutate,
        } = (vars || {}) as MutationVars<TPathParams, TRequest, TQueryParams> & {
          pathParams?: Record<string, string | undefined>
        }
        const data = (vars as { data?: TRequest } | undefined)?.data

        extraPathParams.value = (pathParamsFromMutate || {}) as Record<string, string | undefined>
        const { callPathParams, callPath, callQueryKey } = resolveCall(vars)

        if (!isPathResolved(callPath)) {
          return Promise.reject(
            new Error(
              `Cannot execute mutation at '${config.path}': path parameters not resolved. ` +
                `Path: '${callPath}', provided params: ${JSON.stringify(callPathParams)}`,
            ),
          )
        }

        await config.queryClient.cancelQueries({ queryKey: callQueryKey, exact: false })

        return config.axios({
          method: config.method.toLowerCase(),
          url: callPath,
          ...(data !== undefined && { data }),
          ...axiosOptions,
          ...axiosOptionsFromMutate,
          params: {
            ...(axiosOptions?.params || {}),
            ...(resolvedQueryParams.value || {}),
            ...(queryParamsFromMutate || {}),
          },
          headers: {
            ...(axiosOptions?.headers || {}),
            ...(axiosOptionsFromMutate?.headers || {}),
          },
        })
      },
      onSuccess: async (response, vars, ...rest) => {
        const data = (response as AxiosResponse<TResponse>).data
        const {
          dontInvalidate: dontInvalidateMutate,
          dontUpdateCache: dontUpdateCacheMutate,
          invalidateOperations: invalidateOperationsMutate,
          refetchEndpoints: refetchEndpointsMutate,
        } = (vars || {}) as MutationVars<TPathParams, TRequest, TQueryParams>
        const { callPathParams, callQueryKey } = resolveCall(vars)

        // Update cache for PUT/PATCH.
        // An empty response body (e.g. 204 No Content) surfaces from axios as
        // undefined/null/'' — nothing usable to write, so fall through to
        // invalidation-based refetching instead. Valid falsy JSON bodies
        // (0, false) are cached like any other value.
        const hasResponseBody = data !== undefined && data !== null && data !== ''
        const cacheUpdated =
          (dontUpdateCacheMutate !== undefined ? !dontUpdateCacheMutate : !dontUpdateCache) &&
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
          const cancelled = config.queryClient.cancelQueries({ queryKey: callQueryKey, exact: true })
          config.queryClient.setQueryData(callQueryKey, data)
          await cancelled
        }

        // Invalidate queries for this path
        if (dontInvalidateMutate !== undefined ? !dontInvalidateMutate : !dontInvalidate) {
          // Skip item-level invalidation when:
          // - DELETE — the resource no longer exists, so a refetch would 404.
          // - The cache was just updated from the PUT/PATCH response — the cached
          //   value is already the server's latest state; invalidating it would mark
          //   fresh data stale and spawn a refetch that races with subsequent
          //   mutations. List-path invalidation below still runs in both cases.
          if (config.method !== HttpMethod.DELETE && !cacheUpdated) {
            await config.queryClient.invalidateQueries({
              queryKey: callQueryKey,
              exact: config.method !== HttpMethod.POST,
            })
          }

          // Invalidate associated list path
          if (config.listPath) {
            const listResolvedPath = resolvePath(config.listPath, callPathParams)
            if (isPathResolved(listResolvedPath)) {
              const listQueryKey = generateQueryKey(listResolvedPath)
              await config.queryClient.invalidateQueries({
                predicate: (query: { queryKey: readonly unknown[] }) => {
                  const qKey = query.queryKey
                  if (!qKey || qKey.length === 0) return false
                  const normalizedKey =
                    typeof qKey[qKey.length - 1] === 'object' && qKey[qKey.length - 1] !== null
                      ? qKey.slice(0, -1)
                      : qKey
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
        const allInvalidateOps = [invalidateOperations, invalidateOperationsMutate].filter(Boolean)

        const operationsWithPathParams: [string, Record<string, string | undefined>][] = []
        for (const ops of allInvalidateOps) {
          if (!ops) continue
          if (Array.isArray(ops)) {
            operationsWithPathParams.push(...ops.map((id) => [id, {}] as [string, Record<string, string | undefined>]))
          } else {
            operationsWithPathParams.push(
              ...Object.entries(ops).map(
                ([id, params]) => [id, params] as [string, Record<string, string | undefined>],
              ),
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
              return config.queryClient.invalidateQueries({ queryKey: opQueryKey, exact: true })
            } else {
              console.warn(`Cannot invalidate operation '${opId}', path not resolved: ${opPath}`)
              return Promise.resolve()
            }
          })
          await Promise.all(promises)
        }

        const allRefetch = [...(refetchEndpoints || []), ...(refetchEndpointsMutate || [])]
        if (allRefetch.length > 0) {
          await Promise.all(allRefetch.map((ep) => ep.refetch()))
        }

        // unref (not toValue): the callback is a function, toValue would call it as a getter.
        await (unref(callerOnSuccess) as AnyCallback | undefined)?.(response, vars, ...rest)
      },
      onSettled: async (...args: unknown[]) => {
        extraPathParams.value = {}
        await (unref(callerOnSettled) as AnyCallback | undefined)?.(...args)
      },
      ...(serializeScope && { scope: serializeScope }),
      meta,
      mutationKey,
      ...useMutationOptions,
    },
    config.queryClient,
  )

  return {
    ...mutation,
    data: mutation.data as ComputedRef<AxiosResponse<TResponse> | undefined>,
    isEnabled: computed(() => isPathResolved(resolvedPath.value)),
    extraPathParams: extraPathParams as Ref<TPathParams>,
    pathParams: allPathParams as ComputedRef<TPathParams>,
  } as unknown as MutationReturn<TResponse, TPathParams, TRequest, TQueryParams, TError>
}
