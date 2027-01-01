import { useState } from 'react'
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query'
import type { AxiosError, AxiosResponse } from 'axios'

import type { MutationVars, MutateFn, MutateAsyncFn } from '../types'
import type { EndpointConfig, MutationOptions } from './types'
import { operationIdentity, resolveOperation } from '../openapi-utils'
import {
  assertMutationMethod,
  createMutationHandlers,
  serializeScopeId,
  warnSerializeConflict,
} from '../endpoint-mutation'
import { stampErrorPolicyMeta } from '../error-policy'
import { useLatest } from './helpers'

/**
 * Return type of `useEndpointMutation` (the `useMutation` hook on a generated namespace).
 *
 * @template TResponse    Response data type
 * @template TPathParams  Path parameters type (concrete, required values)
 * @template TRequest     Request body type (`never` if none)
 * @template TQueryParams Query parameters type
 *
 * @group Types
 */
export type MutationReturn<
  TResponse,
  TPathParams extends Record<string, unknown> = Record<string, never>,
  TRequest = never,
  TQueryParams extends Record<string, unknown> = Record<string, never>,
  TError = unknown,
> = Omit<
  UseMutationResult<
    AxiosResponse<TResponse>,
    AxiosError<TError>,
    MutationVars<TPathParams, TRequest, TQueryParams>,
    unknown
  >,
  'mutate' | 'mutateAsync'
> & {
  /** Execute the mutation (non-blocking). Stable across renders. */
  mutate: MutateFn<TPathParams, TRequest, TQueryParams>
  /** Execute the mutation and await the response. Stable across renders. */
  mutateAsync: MutateAsyncFn<TResponse, TPathParams, TRequest, TQueryParams>
  /** Whether the mutation can execute (all required path params are resolved). */
  isEnabled: boolean
  /** The resolved path parameters. */
  pathParams: TPathParams
}

/**
 * Execute a type-safe mutation (POST/PUT/PATCH/DELETE) with automatic cache management.
 *
 * This is a low-level primitive — in normal usage it is called by the generated
 * per-operation `useMutation` wrappers in `api-client.ts`, not directly.
 *
 * @param config      Endpoint config: axios instance, queryClient, path, method, listPath, operationsRegistry
 * @param pathParams  Path parameters. Pass `undefined` for operations without path params.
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
  pathParams?: Record<string, string | number | undefined> | null,
  options?: MutationOptions<TResponse, TPathParams, TRequest, TQueryParams, TError>,
): MutationReturn<TResponse, TPathParams, TRequest, TQueryParams, TError> {
  assertMutationMethod(config)

  const client = useQueryClient(config.queryClient)
  const { rest, meta } = stampErrorPolicyMeta(options, config, 'mutation')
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
    ...useMutationOptions
  } = rest

  const latest = useLatest({ pathParams, queryParams })

  const handlers = createMutationHandlers<TResponse, TPathParams, TRequest, TQueryParams>(
    client,
    config,
    () => latest.current,
    { axiosOptions, dontInvalidate, dontUpdateCache, invalidateOperations, refetchEndpoints },
  )

  // Once per mount, not on every render.
  useState(() => warnSerializeConflict(config, serialize, useMutationOptions.scope))
  // Hook-time params only, so one call's params never leak into the scope of the next.
  const scopeId = serializeScopeId(config, serialize, pathParams || {})

  const mutation = useMutation<
    AxiosResponse<TResponse>,
    AxiosError<TError>,
    MutationVars<TPathParams, TRequest, TQueryParams>,
    unknown
  >(
    {
      mutationFn: handlers.mutationFn,
      onSuccess: async (response, vars, ...args) => {
        await handlers.onSuccess(response, vars)
        await callerOnSuccess?.(response, vars, ...args)
      },
      ...(scopeId !== undefined && { scope: { id: scopeId } }),
      meta,
      mutationKey,
      // Holds the caller's `onSettled` and explicit `scope`, which wins over `serialize`.
      ...useMutationOptions,
    },
    client,
  )

  const operation = resolveOperation(config.path, pathParams)

  return {
    ...mutation,
    mutate: mutation.mutate as unknown as MutateFn<TPathParams, TRequest, TQueryParams>,
    mutateAsync: mutation.mutateAsync as unknown as MutateAsyncFn<TResponse, TPathParams, TRequest, TQueryParams>,
    isEnabled: operation.isResolved,
    pathParams: operation.pathParams as TPathParams,
  }
}
