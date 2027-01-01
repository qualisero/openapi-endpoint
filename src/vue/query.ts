import { computed, shallowRef, watch, toValue, type ComputedRef, type MaybeRefOrGetter, type ShallowRef } from 'vue'
import { useQuery, type UseQueryReturnType } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'

import type { LazyQueryFetchOptions } from '../types'
import type { EndpointConfig, QueryOptions } from './types'
import { assertQueryMethod, buildQueryFn, lazyFetch, queryDefaults } from '../endpoint-query'
import {
  defaultQueryClient,
  normalizeParamsOptions,
  stampReactiveErrorPolicyMeta,
  useResolvedOperation,
} from './helpers'

/**
 * Return type of `useEndpointQuery` (the `useQuery` composable on a generated namespace).
 *
 * Extends TanStack's `UseQueryReturnType<TResponse, AxiosError<TError>>` so all fields — including
 * `refetch`, `isPending`, `isLoading`, `isSuccess`, `isError`, `error`, etc. — carry
 * their real TanStack types. `data` is overridden with a `ComputedRef` typed to
 * `TResponse | undefined`, and three extra fields are added for our own abstractions.
 *
 * @template TResponse   Response data type
 * @template TPathParams Path parameters type (concrete, no undefined)
 *
 * @group Types
 */
export type QueryReturn<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Omit<
  UseQueryReturnType<TResponse, AxiosError<TError>>,
  // `data` is replaced with a ComputedRef typed to TResponse | undefined.
  // `isEnabled` is replaced with our own computed that also gates on path-param resolution
  // (TanStack's isEnabled only tracks the `enabled` option flag).
  'data' | 'isEnabled'
> & {
  /** The response data (undefined until loaded). */
  data: ComputedRef<TResponse | undefined>
  /** Whether the query is currently enabled. */
  isEnabled: ComputedRef<boolean>
  /** The resolved query key. */
  queryKey: ComputedRef<string[] | (string | unknown)[]>
  /** The resolved path parameters. */
  pathParams: ComputedRef<TPathParams>
  /** Register a callback for when data loads successfully for the first time. */
  onLoad: (callback: (data: TResponse) => void) => void
  /** Response headers from the last successful query. */
  responseHeaders: ShallowRef<Record<string, string>>
}

/**
 * Return type of `useLazyQuery`.
 *
 * Shares the reactive state fields of `QueryReturn` (data, isPending, isSuccess,
 * isError, error, isEnabled, pathParams, queryKey) and adds a `fetch()` method
 * for imperative, on-demand query execution.
 *
 * @template TResponse    Response data type
 * @template TPathParams  Path parameters type
 * @template TQueryParams Query parameters type
 *
 * @group Types
 */
export type LazyQueryReturn<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Pick<
  QueryReturn<TResponse, TPathParams, TError>,
  'data' | 'isPending' | 'isSuccess' | 'isError' | 'error' | 'isEnabled' | 'pathParams' | 'queryKey' | 'responseHeaders'
> & {
  /**
   * Execute a query imperatively.
   *
   * Uses `queryClient.fetchQuery()` — result is written to the TanStack cache
   * under the same key as `useQuery` for this operation+queryParams, so both
   * composables share data automatically.
   *
   * @param options - Per-call queryParams and axiosOptions
   * @returns Promise resolving to response data
   * @throws If path parameters are not yet resolved
   */
  fetch: (options?: LazyQueryFetchOptions<TQueryParams>) => Promise<TResponse>
}

/**
 * Execute a type-safe query (GET/HEAD/OPTIONS) with automatic caching.
 *
 * This is a low-level primitive — in normal usage it is called by the generated
 * per-operation `useQuery` wrappers in `api-client.ts`, not directly.
 *
 * @template TResponse    The response data type
 * @template TPathParams  The path parameters type (concrete, required values)
 * @template TQueryParams The query parameters type
 *
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath
 * @param pathParams  Path parameters (reactive). Pass `undefined` for operations without path params.
 * @param options     Query options (enabled, staleTime, queryParams, onLoad, etc.)
 */
export function useEndpointQuery<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
>(
  config: EndpointConfig,
  pathParams?: MaybeRefOrGetter<Record<string, string | number | undefined> | null | undefined>,
  options?: QueryOptions<TResponse, TQueryParams, TError>,
): QueryReturn<TResponse, TPathParams, TError> {
  assertQueryMethod(config)

  const { pathParams: resolvedPathParamsInput, options: resolvedOptions } = normalizeParamsOptions<
    Record<string, string | number | undefined>,
    QueryOptions<TResponse, TQueryParams, TError>
  >(pathParams, options)

  const { rest: resolvedOptionsWithoutSkip, meta } = stampReactiveErrorPolicyMeta(resolvedOptions, config, 'query')

  const {
    enabled: enabledInit,
    onLoad: onLoadInit,
    axiosOptions,
    errorHandler,
    queryParams,
    meta: _callerMeta,
    ...useQueryOptions
  } = resolvedOptionsWithoutSkip

  const {
    resolvedPath,
    queryKey,
    isResolved,
    queryParams: resolvedQueryParams,
    pathParams: resolvedPathParams,
  } = useResolvedOperation(config.path, resolvedPathParamsInput, queryParams)

  const isEnabled = computed(() => {
    const baseEnabled = enabledInit !== undefined ? toValue(enabledInit) : true
    return baseEnabled && isResolved.value
  })

  const responseHeaders = shallowRef<Record<string, string>>({})

  const queryOptions = {
    queryKey: queryKey as ComputedRef<readonly unknown[]>,
    queryFn: buildQueryFn<TResponse>(
      config,
      () => resolvedPath.value,
      () => resolvedQueryParams.value,
      axiosOptions,
      undefined,
      errorHandler,
      (headers) => {
        responseHeaders.value = headers
      },
    ),
    enabled: isEnabled,
    ...queryDefaults(config.queryClient ?? defaultQueryClient),
    meta,
    ...useQueryOptions,
  } as unknown as Parameters<typeof useQuery>[0]

  const query = useQuery(queryOptions, config.queryClient ?? defaultQueryClient)

  const onLoadCallbacks = new Set<(data: TResponse) => void>()
  if (onLoadInit) onLoadCallbacks.add(onLoadInit)

  if (query.data.value !== undefined) {
    onLoadCallbacks.forEach((cb) => cb(query.data.value as TResponse))
    onLoadCallbacks.clear()
  } else {
    const stopWatch = watch(query.data, (newData) => {
      if (newData !== undefined && onLoadCallbacks.size > 0) {
        onLoadCallbacks.forEach((cb) => cb(newData as TResponse))
        onLoadCallbacks.clear()
        stopWatch()
      }
    })
  }

  const onLoad = (callback: (data: TResponse) => void) => {
    if (query.data.value !== undefined) {
      callback(query.data.value as TResponse)
    } else {
      onLoadCallbacks.add(callback)
    }
  }

  return {
    ...query,
    data: computed(() => query.data.value) as ComputedRef<TResponse | undefined>,
    isEnabled,
    queryKey,
    onLoad,
    pathParams: resolvedPathParams as ComputedRef<TPathParams>,
    responseHeaders,
  } as unknown as QueryReturn<TResponse, TPathParams, TError>
}

/**
 * Execute a type-safe lazy query (GET/HEAD/OPTIONS) with imperative execution.
 *
 * Lazy queries do not auto-execute. The `fetch()` method must be called explicitly
 * with query parameters. Results are cached and shared with `useQuery` for the same
 * operation+params.
 *
 * This is a low-level primitive — in normal usage it is called by the generated
 * per-operation `useLazyQuery` wrappers in `api-client.ts`, not directly.
 *
 * @template TResponse    The response data type
 * @template TPathParams  The path parameters type (concrete, required values)
 * @template TQueryParams The query parameters type
 *
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath
 * @param pathParams  Path parameters (reactive). Pass `undefined` for operations without path params.
 * @param options     Query options (staleTime, errorHandler, axiosOptions — but NOT queryParams/onLoad/enabled)
 */
export function useEndpointLazyQuery<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
>(
  config: EndpointConfig,
  pathParams?: MaybeRefOrGetter<Record<string, string | number | undefined> | null | undefined>,
  options?: Omit<QueryOptions<TResponse, TQueryParams, TError>, 'queryParams' | 'onLoad' | 'enabled'>,
): LazyQueryReturn<TResponse, TPathParams, TQueryParams, TError> {
  assertQueryMethod(config, 'useLazyQuery')

  const { pathParams: resolvedPathParamsInput } = normalizeParamsOptions<
    Record<string, string | number | undefined>,
    Omit<QueryOptions<TResponse, TQueryParams, TError>, 'queryParams' | 'onLoad' | 'enabled'>
  >(pathParams, options)

  const { rest: optionsWithoutSkip, meta } = stampReactiveErrorPolicyMeta(options, config, 'query')

  const {
    axiosOptions,
    errorHandler,
    meta: _callerMetaLazy,
    ...useQueryOptions
  } = (optionsWithoutSkip || {}) as Omit<
    QueryOptions<TResponse, TQueryParams, TError>,
    'queryParams' | 'onLoad' | 'enabled' | 'skipGlobalError'
  >

  // Use shared path/key resolution
  const {
    resolvedPath,
    isResolved,
    pathParams: resolvedPathParams,
    queryKey,
  } = useResolvedOperation(
    config.path,
    resolvedPathParamsInput,
    undefined, // no queryParams at hook level for lazy queries
  )

  // Underlying query for reactive state only — never auto-fires.
  // Pass the full `options` (not `optionsWithoutSkip`) so the inner hook's
  // stampErrorPolicyMeta call also includes `skipGlobalError`, making both
  // stamps identical and removing the ordering dependency on fetchQuery being
  // the last writer of meta.
  const query = useEndpointQuery<TResponse, TPathParams, TQueryParams, TError>(config, pathParams, {
    ...options,
    enabled: false,
    staleTime: useQueryOptions?.staleTime ?? Infinity,
  })

  const responseHeaders = shallowRef<Record<string, string>>({})

  const fetch = (fetchOptions?: LazyQueryFetchOptions<TQueryParams>): Promise<TResponse> =>
    lazyFetch<TResponse, TQueryParams>(
      config.queryClient ?? defaultQueryClient,
      config,
      // Getters, not values: a retry reads the path current at request time, as before the extraction.
      {
        get resolvedPath() {
          return resolvedPath.value
        },
        get isResolved() {
          return isResolved.value
        },
      },
      { axiosOptions, errorHandler, meta, staleTime: useQueryOptions?.staleTime as number | undefined },
      fetchOptions,
      (headers) => {
        responseHeaders.value = headers
      },
    )

  return {
    data: query.data,
    isPending: query.isPending,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    isEnabled: query.isEnabled,
    pathParams: resolvedPathParams as ComputedRef<TPathParams>,
    queryKey: queryKey as ComputedRef<string[]>,
    responseHeaders,
    fetch,
  }
}
