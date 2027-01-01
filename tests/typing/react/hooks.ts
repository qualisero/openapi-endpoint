/**
 * Compile-time type tests for the React adapter. They never run — validated by
 * `tsc --noEmit` only.
 */

import { QueryClient } from '@tanstack/react-query'
import type { AxiosResponse } from 'axios'
import type { Ref } from 'vue'
import { useEndpointMutation, type EndpointConfig } from '@qualisero/sleeptight/react'
import { createApiClient, type ApiClient } from '../../fixtures/react/api-client'
import type { ApiRequest, ApiResponse } from '../../fixtures/react/api-operations'
import type { ApiClient as VueApiClient } from '../../fixtures/api-client'
import { mockAxios } from '../../setup'

const api = createApiClient(mockAxios)
const petId = '123'

// Exact equality: unlike `extends`, fails on `any`, extra `undefined` or wrappers.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false

type Pet = ApiResponse<'getPet'>

// =============================================================================
// Test 1: useQuery().data is the plain response type or undefined
// =============================================================================
function testQueryData() {
  const _query = api.getPet.useQuery({ petId })

  const _data: Equal<typeof _query.data, Pet | undefined> = true

  return _data
}

// =============================================================================
// Test 2: isSuccess narrows data (discriminated union survives)
// =============================================================================
function testQueryNarrowing() {
  const query = api.getPet.useQuery({ petId })

  if (query.isSuccess) {
    const _data: Equal<typeof query.data, Pet> = true
    return _data
  }
}

// =============================================================================
// Test 3: rejected path param arguments
// =============================================================================
function testRejectedPathParams() {
  // @ts-expect-error - excess path param
  api.getPet.useQuery({ petId, extra: 'x' })

  // @ts-expect-error - getters are not accepted, pass the plain value
  api.getPet.useQuery(() => ({ petId }))

  const paramsRef: { value: { petId: string } } = { value: { petId } }
  // @ts-expect-error - refs are not accepted, pass the plain value
  api.getPet.useQuery(paramsRef)

  // @ts-expect-error - a Vue Ref is not accepted either
  api.getPet.useQuery(vueRef)
}
declare const vueRef: Ref<{ petId: string }>

// =============================================================================
// Test 4: mutate / mutateAsync variables
// `data` is optional in the shared MutationVars type, so it is not asserted required.
// =============================================================================
function testMutationBody() {
  const create = api.createPet.useMutation()

  create.mutate({ data: { name: 'Fluffy' } })
  const _promise = create.mutateAsync({ data: { name: 'Fluffy' } })
  const _response: Equal<typeof _promise, Promise<AxiosResponse<ApiResponse<'createPet'>>>> = true
  const _data: Equal<NonNullable<Parameters<typeof create.mutate>[0]>['data'], ApiRequest<'createPet'> | undefined> =
    true

  // @ts-expect-error - name must be a string
  create.mutate({ data: { name: 1 } })
  // @ts-expect-error - name must be a string
  create.mutateAsync({ data: { name: 1 } })

  return { _response, _data }
}

function testMutationDeferredPathParams() {
  const update = api.updatePet.useMutation()

  update.mutate({ pathParams: { petId }, data: { name: 'Updated' } })
  update.mutateAsync({ pathParams: { petId }, data: { name: 'Updated' } })

  // @ts-expect-error - petId must be a string
  update.mutate({ pathParams: { petId: 1 }, data: { name: 'Updated' } })
  // @ts-expect-error - unknown path param
  update.mutateAsync({ pathParams: { wrong: petId }, data: { name: 'Updated' } })

  const remove = api.deletePet.useMutation()

  remove.mutate({ pathParams: { petId } })
  // @ts-expect-error - deletePet has no request body
  remove.mutate({ pathParams: { petId }, data: {} })
  // @ts-expect-error - deletePet has no request body
  remove.mutateAsync({ pathParams: { petId }, data: {} })
}

// No fixture mutation declares query params, so only rejection can be asserted.
function testMutationQueryParams() {
  const create = api.createPet.useMutation()

  // @ts-expect-error - unknown query param
  create.mutate({ data: { name: 'Fluffy' }, queryParams: { unknown: 1 } })
  // @ts-expect-error - unknown query param
  create.mutateAsync({ data: { name: 'Fluffy' }, queryParams: { unknown: 1 } })

  // No fixture mutation declares query params, so the accepted case uses the primitive.
  const typed = useEndpointMutation<Pet, Record<string, never>, never, { dryRun?: boolean }>(mutationConfig)
  typed.mutate({ queryParams: { dryRun: true } })
  // @ts-expect-error - wrong query param type
  typed.mutate({ queryParams: { dryRun: 'yes' } })
}
declare const mutationConfig: EndpointConfig

// =============================================================================
// Test 5: createApiClient accepts a react-query QueryClient, or none
// =============================================================================
function testQueryClient() {
  return [createApiClient(mockAxios, new QueryClient()), createApiClient(mockAxios)]
}

// =============================================================================
// Test 6: Vue and React clients expose the same operations
// =============================================================================
const _sameKeys: [keyof ApiClient] extends [keyof VueApiClient]
  ? [keyof VueApiClient] extends [keyof ApiClient]
    ? true
    : false
  : false = true

// =============================================================================
// Test 7: useLazyQuery
// =============================================================================
function testLazyQuery() {
  const query = api.getPet.useLazyQuery({ petId })

  const _promise = query.fetch()
  const _result: Equal<typeof _promise, Promise<Pet>> = true
  const _data: Equal<typeof query.data, Pet | undefined> = true

  return { _result, _data }
}

export {
  testQueryData,
  testQueryNarrowing,
  testRejectedPathParams,
  testMutationBody,
  testMutationDeferredPathParams,
  testMutationQueryParams,
  testQueryClient,
  _sameKeys,
  testLazyQuery,
}
