import type {
  MutationKey,
  MutationObserverOptions,
  QueryClient,
  QueryKey,
  QueryObserverOptions,
} from '@tanstack/vue-query'
import type { AxiosError, AxiosResponse } from 'axios'
import type { ComputedRef, Ref } from 'vue'

import type {
  EndpointConfig as CoreEndpointConfig,
  MutationOwnOptions,
  MutationVars,
  NoExcessReturn,
  QueryOwnOptions,
} from '../types'

/**
 * A value that can be reactive (ref, computed, getter function) or direct.
 */
export type ReactiveOr<T> = T | Ref<T> | ComputedRef<T> | (() => T)

/**
 * Reactive value that excludes function getters.
 * @internal Used for internal type inference.
 */
export type ReactiveValue<T> = T | Ref<T> | ComputedRef<T>

/**
 * Call shape of a generated hook that takes path params: a value, ref or computed,
 * or a getter (exact via `NoExcessReturn`).
 */
export type PathParamsHook<P extends Record<string, unknown>, O, R> = {
  (pathParams: P | Ref<P> | ComputedRef<P>, options?: O): R
  <F extends () => P>(pathParams: NoExcessReturn<P, F>, options?: O): R
}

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

type MaybeRefLeaf<T> = T | Ref<T> | ComputedRef<T>
type MaybeRefDeep<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { [K in keyof T]: MaybeRefDeep<T[K]> }
    : MaybeRefLeaf<T>

type BaseQueryOptions<TResponse, _TQueryParams extends Record<string, unknown>, TError = unknown> = MaybeRefDeep<
  QueryObserverOptions<TResponse, AxiosError<TError>, TResponse, TResponse, QueryKey>
> & { shallow?: boolean }

/**
 * Options for `useQuery` composable. Accepts all TanStack Query options plus:
 * - `enabled`: reactive boolean
 * - `queryParams`: reactive query string parameters
 * - `onLoad`: callback when data loads for the first time
 * - `errorHandler`: custom error handler
 * - `axiosOptions`: additional axios config
 *
 * @template TResponse    The response data type for this operation
 * @template TQueryParams The query parameters type for this operation
 */
export type QueryOptions<
  TResponse,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Omit<BaseQueryOptions<TResponse, TQueryParams, TError>, 'queryKey' | 'queryFn' | 'enabled'> &
  QueryOwnOptions<TResponse, TError, ReactiveOr<boolean>, ReactiveOr<TQueryParams>>

type BaseMutationOptions<
  TResponse,
  TPathParams extends Record<string, unknown>,
  TRequest,
  TQueryParams extends Record<string, unknown>,
  TError = unknown,
> = MaybeRefDeep<
  MutationObserverOptions<
    AxiosResponse<TResponse>,
    AxiosError<TError>,
    MutationVars<TPathParams, TRequest, TQueryParams>,
    unknown
  >
> & { shallow?: boolean }

/**
 * Options for `useMutation` composable.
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
> = Omit<BaseMutationOptions<TResponse, TPathParams, TRequest, TQueryParams, TError>, 'mutationFn' | 'mutationKey'> &
  MutationOwnOptions<TError, ReactiveOr<TQueryParams>, ReactiveValue<MutationKey>>
