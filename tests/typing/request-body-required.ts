/**
 * Compile-time tests: `data` is required in mutate() exactly when the spec
 * requires a request body. They never run — validated by `tsc --noEmit` only.
 */

import type { ApiRequest, MutateFn, MutationVars } from '@qualisero/sleeptight'
import { createApiClient as createReactApiClient } from '../fixtures/react/api-client'
import { createApiClient } from '../fixtures/api-client'
import { mockAxios } from '../setup'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false

// The three shapes the generated `operations` type gives `requestBody`.
type Ops = {
  required: { requestBody: { content: { 'application/json': { name: string } } } }
  optional: { requestBody?: { content: { 'application/json': { name: string } } } }
  none: { requestBody?: never }
}

const _required: Equal<ApiRequest<Ops, 'required'>, { name: string }> = true
const _optional: Equal<ApiRequest<Ops, 'optional'>, { name: string } | undefined> = true
const _none: Equal<ApiRequest<Ops, 'none'>, never> = true

type Vars<Op extends keyof Ops> = MutationVars<{ id: string }, ApiRequest<Ops, Op>>
const _requiredData: Equal<Vars<'required'>['data'], { name: string }> = true
const _noneHasNoData: 'data' extends keyof Vars<'none'> ? false : true = true

declare const mutateRequired: MutateFn<{ id: string }, ApiRequest<Ops, 'required'>>
declare const mutateOptional: MutateFn<{ id: string }, ApiRequest<Ops, 'optional'>>
declare const mutateNone: MutateFn<{ id: string }, ApiRequest<Ops, 'none'>>

function testCoreTypes() {
  mutateRequired({ data: { name: 'Rex' } })
  // @ts-expect-error - the body is required
  mutateRequired()
  // @ts-expect-error - the body is required
  mutateRequired({ pathParams: { id: '1' } })

  mutateOptional()
  mutateOptional({})
  mutateOptional({ data: { name: 'Rex' } })
  // @ts-expect-error - name must be a string
  mutateOptional({ data: { name: 1 } })

  mutateNone()
  // @ts-expect-error - the operation has no body
  mutateNone({ data: {} })
}

// Both adapters, through the generated client (createPet and updatePet require a body).
function testGeneratedClients() {
  const vue = createApiClient(mockAxios)
  const react = createReactApiClient(mockAxios)

  for (const create of [vue.createPet.useMutation(), react.createPet.useMutation()]) {
    create.mutate({ data: { name: 'Rex' } })
    // @ts-expect-error - the body is required
    create.mutate()
    // @ts-expect-error - the body is required
    create.mutate({})
    // @ts-expect-error - the body is required
    create.mutateAsync()
  }

  for (const update of [vue.updatePet.useMutation({ petId: '1' }), react.updatePet.useMutation({ petId: '1' })]) {
    update.mutateAsync({ data: { name: 'Rex' } })
    // @ts-expect-error - the body is required
    update.mutateAsync()
  }

  for (const remove of [vue.deletePet.useMutation({ petId: '1' }), react.deletePet.useMutation({ petId: '1' })]) {
    remove.mutate()
  }
}

export { _required, _optional, _none, _requiredData, _noneHasNoData, testCoreTypes, testGeneratedClients }
