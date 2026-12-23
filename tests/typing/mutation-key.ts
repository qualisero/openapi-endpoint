/**
 * Compile-time typing assertions for the `mutationKey` mutation option and
 * the generated `api.someOp.mutationKey` property.
 *
 * This file is never executed — it is checked by `npm run types:test`
 * (`npx tsc --noEmit --project tests/tsconfig.json`).
 */
import { computed, ref } from 'vue'
import { createApiClient } from '../fixtures/api-client'
import { mockAxios } from '../setup'

// =============================================================================
// Test 1: array keys are accepted (plain, with a ref, computed, undefined)
// =============================================================================

function testMutationKeyAccepted() {
  const api = createApiClient(mockAxios)
  const id = ref(1)

  const _plain = api.createPet.useMutation({ mutationKey: ['createPet', { id: 1 }] })

  const _withRef = api.createPet.useMutation({ mutationKey: ['createPet', { id }] })

  const _computed = api.createPet.useMutation({ mutationKey: computed(() => ['createPet', id.value]) })

  const _undef = api.createPet.useMutation({ mutationKey: undefined })

  return { _plain, _withRef, _computed, _undef }
}

// =============================================================================
// Test 2: the generated key can be spread into a per-resource key
// =============================================================================

function testMutationKeySpread() {
  const api = createApiClient(mockAxios)
  const id = ref('123')

  const mutationKey = [...api.updatePet.mutationKey, { id }]
  const _m = api.updatePet.useMutation({ petId: '123' }, { mutationKey })

  return { _m }
}

// =============================================================================
// Test 3: rejected cases
// =============================================================================

function testMutationKeyRejected() {
  const api = createApiClient(mockAxios)

  // @ts-expect-error — a plain string is not a MutationKey (readonly unknown[])
  const _str = api.createPet.useMutation({ mutationKey: 'createPet' })

  // @ts-expect-error — queries have no mutationKey option
  const _query = api.listPets.useQuery({ mutationKey: ['listPets'] })

  // @ts-expect-error — queries have no mutationKey property
  const _queryProp = api.listPets.mutationKey

  // @ts-expect-error — unknown operation
  const _unknown = api.noSuchOperation.mutationKey

  return { _str, _query, _queryProp, _unknown }
}

export { testMutationKeyAccepted, testMutationKeySpread, testMutationKeyRejected }
