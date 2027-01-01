import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import type { AxiosError } from 'axios'

import type { LazyQueryFetchOptions } from '../types'
import type { EndpointConfig, QueryOptions } from './types'
import { assertQueryMethod, buildQueryFn, lazyFetch, queryDefaults } from '../endpoint-query'
import { stampErrorPolicyMeta } from '../error-policy'
import { resolveOperation } from '../openapi-utils'
import { useLatest } from './helpers'

/**
 * Return type of `useEndpointQuery` (the `useQuery` hook on a generated namespace).
 *
 * TanStack's `UseQueryResult` plus the fields of our own abstractions. An
 * intersection, so `if (query.isSuccess)` still narrows `query.data`.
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
> = UseQueryResult<TResponse, AxiosError<TError>> & {
  /** Whether the query is currently enabled. */
  isEnabled: boolean
  /** The resolved query key. */
  queryKey: string[] | (string | unknown)[]
  /** The resolved path parameters. */
  pathParams: TPathParams
  /** Response headers from the last successful query. */
  responseHeaders: Record<string, string>
}

/**
 * Return type of `useLazyQuery`.
 *
 * Shares the state fields of `QueryReturn` and adds a `fetch()` method for
 * imperative, on-demand query execution.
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
   * Execute a query imperatively through `queryClient.fetchQuery()`, sharing the
   * cache with `useQuery` for the same operation+queryParams. Stable across renders.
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
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath
 * @param pathParams  Path parameters. Pass `undefined` for operations without path params.
 * @param options     Query options (enabled, staleTime, queryParams, onLoad, etc.)
 */
export function useEndpointQuery<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
>(
  config: EndpointConfig,
  pathParams?: Record<string, string | number | undefined> | null,
  options?: QueryOptions<TResponse, TQueryParams, TError>,
): QueryReturn<TResponse, TPathParams, TError> {
  assertQueryMethod(config)

  const client = useQueryClient(config.queryClient)
  const { rest, meta } = stampErrorPolicyMeta(options, config, 'query')
  const { enabled = true, onLoad, axiosOptions, queryParams, meta: _callerMeta, ...useQueryOptions } = rest
  const operation = resolveOperation(config.path, pathParams, queryParams)
  const isEnabled = enabled && operation.isResolved
  const [responseHeaders, setResponseHeaders] = useState<Record<string, string>>({})

  const query = useQuery<TResponse, AxiosError<TError>>(
    {
      queryKey: operation.queryKey,
      queryFn: buildQueryFn<TResponse>(
        config,
        () => operation.resolvedPath,
        () => operation.queryParams,
        axiosOptions,
        undefined,
        undefined,
        setResponseHeaders,
      ),
      enabled: isEnabled,
      ...queryDefaults(client),
      meta,
      ...useQueryOptions,
    },
    client,
  )

  const loaded = useRef(false)
  const { data } = query
  useEffect(() => {
    if (loaded.current || data === undefined) return
    loaded.current = true
    onLoad?.(data)
  }, [data])

  return {
    ...query,
    isEnabled,
    queryKey: operation.queryKey,
    pathParams: operation.pathParams as TPathParams,
    responseHeaders,
  }
}

/**
 * Execute a type-safe lazy query (GET/HEAD/OPTIONS) with imperative execution.
 *
 * Lazy queries do not auto-execute: call `fetch()`. Results are cached and shared
 * with `useQuery` for the same operation+params.
 *
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath
 * @param pathParams  Path parameters. Pass `undefined` for operations without path params.
 * @param options     Query options (staleTime, axiosOptions — but NOT queryParams/onLoad/enabled)
 */
export function useEndpointLazyQuery<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
>(
  config: EndpointConfig,
  pathParams?: Record<string, string | number | undefined> | null,
  options?: Omit<QueryOptions<TResponse, TQueryParams, TError>, 'queryParams' | 'onLoad' | 'enabled'>,
): LazyQueryReturn<TResponse, TPathParams, TQueryParams, TError> {
  assertQueryMethod(config, 'useLazyQuery')

  const client = useQueryClient(config.queryClient)

  // Underlying query for state only — never auto-fires.
  const query = useEndpointQuery<TResponse, TPathParams, TQueryParams, TError>(config, pathParams, {
    ...options,
    enabled: false,
    staleTime: options?.staleTime ?? Infinity,
  })

  const [responseHeaders, setResponseHeaders] = useState<Record<string, string>>({})
  const latest = useLatest({ client, config, pathParams, options })

  const fetch = useCallback((fetchOptions?: LazyQueryFetchOptions<TQueryParams>): Promise<TResponse> => {
    const current = latest.current
    const { meta } = stampErrorPolicyMeta(current.options, current.config, 'query')
    return lazyFetch<TResponse, TQueryParams>(
      current.client,
      current.config,
      resolveOperation(current.config.path, current.pathParams),
      {
        axiosOptions: current.options?.axiosOptions,
        meta,
        staleTime: current.options?.staleTime as number | undefined,
      },
      fetchOptions,
      setResponseHeaders,
    )
  }, [])

  return {
    data: query.data,
    isPending: query.isPending,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    // Not the inner query's flag, which is always false: whether fetch() can run.
    isEnabled: resolveOperation(config.path, pathParams).isResolved,
    pathParams: query.pathParams,
    queryKey: query.queryKey,
    responseHeaders,
    fetch,
  }
}
