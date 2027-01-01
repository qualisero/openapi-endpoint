import type { MutationKey, QueryClient, QueryKey, UseMutationOptions, UseQueryOptions } from '@tanstack/react-query'
import type { AxiosError, AxiosResponse } from 'axios'

import type { EndpointConfig as CoreEndpointConfig, MutationOwnOptions, MutationVars, QueryOwnOptions } from '../types'

/**
 * React inputs are plain values: the component rerenders and passes the new one.
 */
export type ReactiveOr<T> = T

/**
 * Signature of a generated hook for an operation with path params.
 */
export type PathParamsHook<P extends Record<string, unknown>, O, R> = (pathParams: P, options?: O) => R

/**
 * Runtime configuration for a single endpoint. Passed directly to
 * `useEndpointQuery` / `useEndpointMutation` by generated code.
 *
 * Created by the generated `createApiClient` factory and embedded per-operation
 * in the generated `api-client.ts`.
 */
// An interface, not an alias, so the public type stays open to declaration merging.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface EndpointConfig extends CoreEndpointConfig<QueryClient> {}

/**
 * Options for `useQuery` hook. Accepts all TanStack Query options plus:
 * - `enabled`: boolean
 * - `queryParams`: query string parameters
 * - `onLoad`: callback when data loads for the first time
 * - `axiosOptions`: additional axios config
 *
 * @template TResponse    The response data type for this operation
 * @template TQueryParams The query parameters type for this operation
 */
export type QueryOptions<
  TResponse,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Omit<UseQueryOptions<TResponse, AxiosError<TError>, TResponse, QueryKey>, 'queryKey' | 'queryFn' | 'enabled'> &
  Omit<QueryOwnOptions<TResponse, TError, boolean, TQueryParams>, 'errorHandler'>

/**
 * Options for `useMutation` hook.
 *
 * @template TResponse    Response data type
 * @template TPathParams  Path parameters type
 * @template TRequest     Request body type
 * @template TQueryParams Query parameters type
 */
export type MutationOptions<
  TResponse,
  TPathParams extends Record<string, unknown>,
  TRequest,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Omit<
  UseMutationOptions<
    AxiosResponse<TResponse>,
    AxiosError<TError>,
    MutationVars<TPathParams, TRequest, TQueryParams>,
    unknown
  >,
  'mutationFn' | 'mutationKey'
> &
  MutationOwnOptions<TError, TQueryParams, MutationKey>
