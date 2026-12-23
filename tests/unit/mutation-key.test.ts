/**
 * Tests for mutation keys.
 *
 * Every mutation gets a default key `[operationId]` (or `["METHOD /path"]` when the
 * config has no operationId). The generated client exposes the same key as
 * `api.opName.mutationKey`, and callers may replace it with their own `mutationKey`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { computed, effectScope, nextTick, ref } from 'vue'
import { useIsMutating, type QueryClient } from '@tanstack/vue-query'
import { useEndpointMutation } from '@/openapi-mutation'
import { HttpMethod } from '@/types'
import { createApiClient } from '../fixtures/api-client'
import { createTestScope } from '../helpers'
import { mockAxios } from '../setup'

const tick = () => new Promise((r) => setTimeout(r, 10))

/** Axios mock whose single response is settled by the returned `resolve`. */
function deferredResponse(data: unknown) {
  let resolve!: () => void
  mockAxios.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = () => r({ data })
      }),
  )
  return () => resolve()
}

describe('mutation keys', () => {
  let api: ReturnType<typeof createApiClient>
  let scope: ReturnType<typeof effectScope>
  let queryClient: QueryClient
  let run: <T>(fn: () => T) => T

  beforeEach(() => {
    vi.clearAllMocks()
    ;({ api, scope, queryClient, run } = createTestScope())
  })

  afterEach(() => {
    scope.stop()
  })

  const cachedKeys = () =>
    queryClient
      .getMutationCache()
      .getAll()
      .map((m) => m.options.mutationKey)

  it('api.createPet.mutationKey equals the key on the mutation in the cache', async () => {
    const mutation = run(() => api.createPet.useMutation())
    mockAxios.mockResolvedValueOnce({ data: { id: '1', name: 'A' } })
    await mutation.mutateAsync({ data: { name: 'A' } })

    expect(cachedKeys()).toEqual([api.createPet.mutationKey])
  })

  it('default key is [operationId]', async () => {
    expect(api.updatePet.mutationKey).toEqual(['updatePet'])
    const mutation = run(() => api.updatePet.useMutation({ petId: '1' }))
    mockAxios.mockResolvedValueOnce({ data: { id: '1', name: 'A' } })
    await mutation.mutateAsync({ data: { name: 'A' } })

    expect(cachedKeys()).toEqual([['updatePet']])
  })

  it('falls back to "METHOD /path" for a config without operationId', async () => {
    const mutation = run(() =>
      useEndpointMutation<{ id: string }>({
        axios: mockAxios,
        queryClient,
        path: '/widgets',
        method: HttpMethod.POST,
        listPath: null,
      }),
    )
    mockAxios.mockResolvedValueOnce({ data: { id: '1' } })
    await mutation.mutateAsync()

    expect(cachedKeys()).toEqual([['POST /widgets']])
  })

  it('a caller key replaces the default; undefined keeps it', async () => {
    const custom = run(() => api.createPet.useMutation({ mutationKey: ['custom', 1] }))
    const explicitUndefined = run(() => api.createPet.useMutation({ mutationKey: undefined }))
    mockAxios.mockResolvedValue({ data: { id: '1', name: 'A' } })

    await custom.mutateAsync({ data: { name: 'A' } })
    expect(cachedKeys()).toEqual([['custom', 1]])

    await explicitUndefined.mutateAsync({ data: { name: 'B' } })
    expect(cachedKeys()).toEqual([['custom', 1], ['createPet']])
  })

  it("useIsMutating sees another hook's pending call, then returns to 0", async () => {
    const a = run(() => api.createPet.useMutation())
    const b = run(() => api.createPet.useMutation())
    const isMutating = run(() => useIsMutating({ mutationKey: api.createPet.mutationKey }, queryClient))
    const resolve = deferredResponse({ id: '1', name: 'A' })

    const p = a.mutateAsync({ data: { name: 'A' } })
    await tick()

    expect(isMutating.value).toBe(1)
    expect(b.isPending.value).toBe(false)

    resolve()
    await p
    await tick()
    expect(isMutating.value).toBe(0)
  })

  it('a key containing a ref matches its own id and not another id', async () => {
    const id = ref(7)
    const mutation = run(() => api.createPet.useMutation({ mutationKey: ['createPet', { id }] }))
    const own = run(() => useIsMutating({ mutationKey: ['createPet', { id: 7 }] }, queryClient))
    const other = run(() => useIsMutating({ mutationKey: ['createPet', { id: 8 }] }, queryClient))
    const resolve = deferredResponse({ id: '1', name: 'A' })

    const p = mutation.mutateAsync({ data: { name: 'A' } })
    await tick()

    expect(own.value).toBe(1)
    expect(other.value).toBe(0)

    resolve()
    await p
    await tick()
    expect(own.value).toBe(0)
  })

  it('a computed key array is accepted', async () => {
    const id = ref(3)
    const mutation = run(() =>
      api.createPet.useMutation({ mutationKey: computed(() => ['createPet', { id: id.value }]) }),
    )
    mockAxios.mockResolvedValueOnce({ data: { id: '1', name: 'A' } })
    await mutation.mutateAsync({ data: { name: 'A' } })

    expect(cachedKeys()).toEqual([['createPet', { id: 3 }]])
  })

  it('default key: a path param that changes mid-request keeps isPending and data', async () => {
    const petId = ref('1')
    const mutation = run(() => api.updatePet.useMutation(() => ({ petId: petId.value })))
    const resolve = deferredResponse({ id: '1', name: 'A' })

    const p = mutation.mutateAsync({ data: { name: 'A' } })
    await tick()
    expect(mutation.isPending.value).toBe(true)

    petId.value = '2'
    await nextTick()
    await tick()
    expect(mutation.isPending.value).toBe(true)

    resolve()
    await p
    await tick()
    expect(mutation.isPending.value).toBe(false)
    expect(mutation.data.value?.data).toEqual({ id: '1', name: 'A' })
  })

  it('default key: params passed to mutateAsync keep isPending and data', async () => {
    const mutation = run(() => api.updatePet.useMutation())
    const resolve = deferredResponse({ id: '5', name: 'A' })

    const p = mutation.mutateAsync({ pathParams: { petId: '5' }, data: { name: 'A' } })
    await tick()
    expect(mutation.isPending.value).toBe(true)

    resolve()
    await p
    await tick()
    expect(mutation.isPending.value).toBe(false)
    expect(mutation.data.value?.data).toEqual({ id: '5', name: 'A' })
  })

  it('setMutationDefaults([operationId], ...) applies to the generated mutation', async () => {
    queryClient.setMutationDefaults([...api.createPet.mutationKey], { gcTime: 12345 })
    const mutation = run(() => api.createPet.useMutation())
    mockAxios.mockResolvedValueOnce({ data: { id: '1', name: 'A' } })
    await mutation.mutateAsync({ data: { name: 'A' } })

    expect(queryClient.getMutationCache().getAll()[0].options.gcTime).toBe(12345)
  })
})
