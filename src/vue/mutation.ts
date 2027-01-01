import { computed, ref, toValue, unref, type ComputedRef, type Ref } from 'vue'
import type { MaybeRefOrGetter } from '@vue/reactivity'
import { useMutation } from '@tanstack/vue-query'
import { type AxiosError, type AxiosResponse } from 'axios'

import type { MutationVars, MutateFn, MutateAsyncFn } from '../types'
import type { EndpointConfig, MutationOptions } from './types'
import { isPathResolved, operationIdentity } from '../openapi-utils'
import {
  assertMutationMethod,
  createMutationHandlers,
  serializeScopeId,
  warnSerializeConflict,
} from '../endpoint-mutation'
import {
  defaultQueryClient,
  normalizeParamsOptions,
  stampReactiveErrorPolicyMeta,
  useResolvedOperation,
} from './helpers'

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
  assertMutationMethod(config)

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

  const handlers = createMutationHandlers<TResponse, TPathParams, TRequest, TQueryParams>(
    config.queryClient ?? defaultQueryClient,
    config,
    // Getters: each field is read only when the core uses it, so a `pathParams` getter runs once per call.
    () => ({
      get pathParams() {
        return toValue(resolvedPathParamsInput)
      },
      get queryParams() {
        return resolvedQueryParams.value
      },
    }),
    { axiosOptions, dontInvalidate, dontUpdateCache, invalidateOperations, refetchEndpoints },
  )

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
  warnSerializeConflict(config, serializeValue, explicitScope)
  const serializeScope =
    !explicitScope && serializeScopeId(config, serializeValue, {}) !== undefined
      ? computed(() => ({
          id: serializeScopeId(config, serializeValue, toValue(resolvedPathParamsInput) || {})!,
        }))
      : undefined

  const mutation = useMutation(
    {
      mutationFn: (vars: MutationVars<TPathParams, TRequest, TQueryParams>) => {
        extraPathParams.value = ((vars as { pathParams?: Record<string, string | undefined> } | undefined)
          ?.pathParams || {}) as Record<string, string | undefined>
        return handlers.mutationFn(vars)
      },
      onSuccess: async (response, vars, ...rest) => {
        await handlers.onSuccess(response, vars)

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
    config.queryClient ?? defaultQueryClient,
  )

  return {
    ...mutation,
    data: mutation.data as ComputedRef<AxiosResponse<TResponse> | undefined>,
    isEnabled: computed(() => isPathResolved(resolvedPath.value)),
    extraPathParams: extraPathParams as Ref<TPathParams>,
    pathParams: allPathParams as ComputedRef<TPathParams>,
  } as unknown as MutationReturn<TResponse, TPathParams, TRequest, TQueryParams, TError>
}
