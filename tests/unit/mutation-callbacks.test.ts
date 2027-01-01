/**
 * Tests that caller-supplied `onSuccess` / `onSettled` run in addition to the
 * built-in callbacks (cache write, invalidation, refetch, path-param reset)
 * instead of replacing them.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { QueryClient } from '@tanstack/vue-query'
import { createApiClient } from '../fixtures/api-client'
import { createTestScope } from '../helpers'
import { mockAxios } from '../setup'

describe('caller mutation callbacks', () => {
  let api: ReturnType<typeof createApiClient>
  let scope: ReturnType<typeof effectScope>
  let run: <T>(fn: () => T) => T
  let queryClient: QueryClient

  beforeEach(() => {
    vi.clearAllMocks()
    // gcTime: Infinity so seeded cache entries without observers survive until asserted
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
    ;({ api, scope, run } = createTestScope(mockAxios, queryClient))
  })

  afterEach(() => {
    scope.stop()
  })

  const updated = { id: '1', name: 'Updated' }

  describe('onSuccess', () => {
    it.each([
      ['PUT', () => api.updatePet, { petId: '1' }, ['pets', '1']],
      ['PATCH', () => api.updatePetPetId, { pet_id: '1' }, ['api', 'pet', '1']],
    ] as const)('%s still writes the response to the cache', async (_method, op, params, key) => {
      const onSuccess = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: updated })
      const mutation = run(() => (op() as typeof api.updatePet).useMutation(params as never, { onSuccess }))

      await mutation.mutateAsync({ data: { name: 'Updated' } } as never)

      expect(queryClient.getQueryData([...key])).toEqual(updated)
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('still invalidates the list path', async () => {
      queryClient.setQueryData(['pets'], [])
      queryClient.setQueryData(['pets', { limit: 1 }], [])
      mockAxios.mockResolvedValueOnce({ data: { id: '9', name: 'New' } })
      const mutation = run(() => api.createPet.useMutation({ onSuccess: () => {} }))

      await mutation.mutateAsync({ data: { name: 'New' } })

      expect(queryClient.getQueryState(['pets'])?.isInvalidated).toBe(true)
      expect(queryClient.getQueryState(['pets', { limit: 1 }])?.isInvalidated).toBe(true)
    })

    it('still runs invalidateOperations', async () => {
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      mockAxios.mockResolvedValueOnce({ data: { id: '9', name: 'New' } })
      const mutation = run(() => api.createPet.useMutation({ invalidateOperations: ['listPets'], onSuccess: () => {} }))

      await mutation.mutateAsync({ data: { name: 'New' } })

      expect(spy).toHaveBeenCalledWith({ queryKey: ['pets'], exact: true })
    })

    it('still runs refetchEndpoints', async () => {
      const refetch = vi.fn().mockResolvedValue(undefined)
      mockAxios.mockResolvedValueOnce({ data: { id: '9', name: 'New' } })
      const mutation = run(() =>
        api.createPet.useMutation({ refetchEndpoints: [{ refetch }] as never, onSuccess: () => {} }),
      )

      await mutation.mutateAsync({ data: { name: 'New' } })

      expect(refetch).toHaveBeenCalledTimes(1)
    })

    it('runs after the cache work and receives the response and variables', async () => {
      const response = { data: updated }
      let cachedInside: unknown
      const onSuccess = vi.fn(() => {
        cachedInside = queryClient.getQueryData(['pets', '1'])
      })
      mockAxios.mockResolvedValueOnce(response)
      const mutation = run(() => api.updatePet.useMutation({ petId: '1' }, { onSuccess }))
      const vars = { data: { name: 'Updated' } }

      await mutation.mutateAsync(vars)

      expect(cachedInside).toEqual(updated)
      expect(onSuccess).toHaveBeenCalledWith(response, vars, undefined, expect.anything())
    })

    it('mutateAsync waits for an async onSuccess', async () => {
      let finished = false
      const onSuccess = async () => {
        await new Promise((r) => setTimeout(r, 20))
        finished = true
      }
      mockAxios.mockResolvedValueOnce({ data: { id: '9', name: 'New' } })
      const mutation = run(() => api.createPet.useMutation({ onSuccess }))

      await mutation.mutateAsync({ data: { name: 'New' } })

      expect(finished).toBe(true)
    })

    it('dontInvalidate still opts out of invalidation', async () => {
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      const onSuccess = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: { id: '9', name: 'New' } })
      const mutation = run(() => api.createPet.useMutation({ dontInvalidate: true, onSuccess }))

      await mutation.mutateAsync({ data: { name: 'New' } })

      expect(spy).not.toHaveBeenCalled()
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('dontUpdateCache still opts out of the cache write', async () => {
      const onSuccess = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: updated })
      const mutation = run(() => api.updatePet.useMutation({ petId: '1' }, { dontUpdateCache: true, onSuccess }))

      await mutation.mutateAsync({ data: { name: 'Updated' } })

      expect(queryClient.getQueryData(['pets', '1'])).toBeUndefined()
      expect(onSuccess).toHaveBeenCalledTimes(1)
    })

    it('calls a callback passed as a ref', async () => {
      const fn = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: updated })
      const mutation = run(() => api.updatePet.useMutation({ petId: '1' }, { onSuccess: ref(fn) as never }))

      await mutation.mutateAsync({ data: { name: 'Updated' } })

      expect(fn).toHaveBeenCalledTimes(1)
      expect(queryClient.getQueryData(['pets', '1'])).toEqual(updated)
    })
  })

  describe('onSettled', () => {
    it('resets pathParams and isEnabled after success and receives the variables', async () => {
      const onSettled = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: updated })
      const mutation = run(() => api.updatePet.useMutation(undefined, { onSettled }))
      const vars = { pathParams: { petId: '1' }, data: { name: 'Updated' } }

      expect(mutation.isEnabled.value).toBe(false)
      await mutation.mutateAsync(vars)

      expect(onSettled).toHaveBeenCalledWith(expect.anything(), null, vars, undefined, expect.anything())
      expect(mutation.isEnabled.value).toBe(false)
      expect(mutation.pathParams.value).toEqual({})
    })

    it('resets pathParams and isEnabled after failure and receives the variables', async () => {
      const onSettled = vi.fn()
      const error = new Error('boom')
      mockAxios.mockRejectedValueOnce(error)
      const mutation = run(() => api.updatePet.useMutation(undefined, { onSettled }))
      const vars = { pathParams: { petId: '1' }, data: { name: 'Updated' } }

      await expect(mutation.mutateAsync(vars)).rejects.toThrow('boom')

      expect(onSettled).toHaveBeenCalledWith(undefined, error, vars, undefined, expect.anything())
      expect(mutation.isEnabled.value).toBe(false)
      expect(mutation.pathParams.value).toEqual({})
    })

    it('calls a callback passed as a ref', async () => {
      const fn = vi.fn()
      mockAxios.mockResolvedValueOnce({ data: updated })
      const mutation = run(() => api.updatePet.useMutation(undefined, { onSettled: ref(fn) as never }))

      await mutation.mutateAsync({ pathParams: { petId: '1' }, data: { name: 'Updated' } })

      expect(fn).toHaveBeenCalledTimes(1)
      expect(mutation.pathParams.value).toEqual({})
    })
  })
})
