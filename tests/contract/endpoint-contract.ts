/**
 * Behaviour both adapters must share. Framework specifics come only through the harness.
 */

import { describe, it, expect, vi } from 'vitest'
import type { AxiosInstance } from 'axios'

// The two generated clients have unrelated types; the contract only checks runtime behaviour.
type Loose = any

export interface TestQueryClient {
  getQueryData(queryKey: unknown[]): unknown
  setQueryData(queryKey: unknown[], data: unknown): unknown
  getQueryState(queryKey: unknown[]): { isInvalidated: boolean } | undefined
  cancelQueries(): Promise<void>
  getMutationCache(): { getAll(): { options: { mutationKey?: readonly unknown[] } }[] }
}

export interface Mounted {
  current(): Loose
  setProps(props: Record<string, unknown>): void
  unmount(): void
}

export interface Harness {
  createQueryClient(caches?: object): TestQueryClient
  createApi(axios: AxiosInstance, queryClient: TestQueryClient): Loose
  mount<P extends Record<string, unknown>>(hook: (props: P) => object, props: P): Mounted
  input<T>(getter: () => T): Loose
  /** Caches come from the adapter's own TanStack package. */
  createApiErrorCaches(opts: { onError: (error: unknown, ctx: unknown) => void }): object
  /** The generated clients never offer the wrong hook for a method, so the guards need the primitives. */
  primitives: {
    useEndpointQuery(config: Loose): unknown
    useEndpointMutation(config: Loose): unknown
  }
}

type Request = {
  method: string
  url: string
  data?: unknown
  params: Record<string, unknown>
  headers: Record<string, unknown>
  signal?: AbortSignal
}

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status } })

export function defineContract(harness: Harness): void {
  function setup(caches?: object) {
    const axios = vi.fn((request: Request): Promise<{ data: unknown; headers?: Record<string, string> }> =>
      Promise.resolve({ data: { url: request.url } }),
    )
    const queryClient = harness.createQueryClient(caches)
    const api = harness.createApi(axios as unknown as AxiosInstance, queryClient)
    const mount = <P extends Record<string, unknown>>(hook: (props: P) => object, props = {} as P) =>
      harness.mount(hook, props)
    const request = (n = 0): Request => axios.mock.calls[n][0]
    const urls = () => axios.mock.calls.map(([r]) => r.url)
    const seed = (...keys: unknown[][]) => keys.forEach((key) => queryClient.setQueryData(key, 'seed'))
    const invalidated = (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated
    return { axios, queryClient, api, mount, request, urls, seed, invalidated }
  }

  const succeeded = (mounted: Mounted) => vi.waitFor(() => expect(mounted.current().isSuccess).toBe(true))
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

  describe('Query', () => {
    it('requests the resolved URL with its params', async () => {
      const t = setup()
      await succeeded(t.mount(() => t.api.getPet.useQuery({ petId: '1' }, { queryParams: { verbose: true } })))

      expect(t.request()).toMatchObject({ method: 'get', url: '/pets/1', params: { verbose: true } })
    })

    it('is gated by enabled', async () => {
      const t = setup()
      const query = t.mount((p) => t.api.listPets.useQuery({ enabled: harness.input(() => p.on) }), { on: false })
      await settle()
      expect(t.axios).not.toHaveBeenCalled()
      expect(query.current().isEnabled).toBe(false)

      query.setProps({ on: true })

      await succeeded(query)
      expect(t.axios).toHaveBeenCalledTimes(1)
    })

    it('is disabled while path params are unresolved', async () => {
      const t = setup()
      const query = t.mount(() => t.api.getPet.useQuery({ petId: undefined }))
      await settle()

      expect(query.current().isEnabled).toBe(false)
      expect(t.axios).not.toHaveBeenCalled()
    })

    it('refetches under a new key when a path param changes', async () => {
      const t = setup()
      const query = t.mount((p) => t.api.getPet.useQuery(harness.input(() => ({ petId: p.id }))), { id: '1' })
      await succeeded(query)

      query.setProps({ id: '2' })

      await vi.waitFor(() => expect(query.current().data).toEqual({ url: '/pets/2' }))
      expect(query.current().queryKey).toEqual(['pets', '2'])
      expect(t.queryClient.getQueryData(['pets', '1'])).toEqual({ url: '/pets/1' })
    })

    it('puts queryParams in the key', async () => {
      const t = setup()
      const query = t.mount(() => t.api.listPets.useQuery({ queryParams: { limit: 1 } }))
      await succeeded(query)

      expect(query.current().queryKey).toEqual(['pets', { limit: 1 }])
      expect(t.queryClient.getQueryData(['pets', { limit: 1 }])).toEqual({ url: '/pets' })
    })

    it('does not retry a 4xx by default', async () => {
      const t = setup()
      t.axios.mockRejectedValue(httpError(404))
      const query = t.mount(() => t.api.listPets.useQuery())

      await vi.waitFor(() => expect(query.current().isError).toBe(true))
      expect(t.axios).toHaveBeenCalledTimes(1)
    })

    it('lets the client retry default replace the library one, lazy fetches included', async () => {
      const t = setup({ defaultOptions: { queries: { retry: 1, retryDelay: 0 } } })
      t.axios.mockRejectedValue(httpError(404))
      const query = t.mount(() => t.api.listPets.useQuery())
      await vi.waitFor(() => expect(query.current().isError).toBe(true))
      expect(t.axios).toHaveBeenCalledTimes(2)

      const lazy = t.mount(() => t.api.getPet.useLazyQuery({ petId: '1' }))
      await expect(lazy.current().fetch()).rejects.toThrow('HTTP 404')
      expect(t.axios).toHaveBeenCalledTimes(4)
    })

    it.each([
      ['the library staleTime when the client sets none', undefined, 1],
      ['the client staleTime default', { defaultOptions: { queries: { staleTime: 0 } } }, 2],
    ])('uses %s', async (_name, clientConfig, requests) => {
      const t = setup(clientConfig)
      await succeeded(t.mount(() => t.api.listPets.useQuery()))
      await succeeded(t.mount(() => t.api.listPets.useQuery()))
      await settle()

      expect(t.axios).toHaveBeenCalledTimes(requests)
    })

    it('forwards the abort signal', async () => {
      const t = setup()
      t.axios.mockReturnValue(new Promise(() => {}))
      t.mount(() => t.api.listPets.useQuery())
      await vi.waitFor(() => expect(t.axios).toHaveBeenCalled())
      const { signal } = t.request()
      expect(signal?.aborted).toBe(false)

      await t.queryClient.cancelQueries()

      expect(signal?.aborted).toBe(true)
    })

    it('exposes responseHeaders', async () => {
      const t = setup()
      t.axios.mockResolvedValue({ data: [], headers: { 'x-total': '3' } })
      const query = t.mount(() => t.api.listPets.useQuery())

      await vi.waitFor(() => expect(query.current().responseHeaders).toEqual({ 'x-total': '3' }))
    })

    it('calls onLoad once', async () => {
      const t = setup()
      const onLoad = vi.fn()
      const query = t.mount(
        (p) =>
          t.api.getPet.useQuery(
            harness.input(() => ({ petId: p.id })),
            { onLoad },
          ),
        {
          id: '1',
        },
      )
      await succeeded(query)

      query.setProps({ id: '2' })

      await vi.waitFor(() => expect(query.current().data).toEqual({ url: '/pets/2' }))
      expect(onLoad.mock.calls).toEqual([[{ url: '/pets/1' }]])
    })
  })

  describe('Lazy query', () => {
    it('does not request on mount', async () => {
      const t = setup()
      t.mount(() => t.api.listPets.useLazyQuery())
      await settle()

      expect(t.axios).not.toHaveBeenCalled()
    })

    it('fetches with and without queryParams', async () => {
      const t = setup()
      const query = t.mount(() => t.api.listPets.useLazyQuery())
      expect(query.current().isEnabled).toBe(true)

      await expect(query.current().fetch()).resolves.toEqual({ url: '/pets' })
      await query.current().fetch({ queryParams: { limit: 1 } })

      expect([t.request(0).params, t.request(1).params]).toEqual([{}, { limit: 1 }])
      expect(t.queryClient.getQueryData(['pets', { limit: 1 }])).toEqual({ url: '/pets' })
    })

    it('rejects on an unresolved path', async () => {
      const t = setup()
      const query = t.mount(() => t.api.getPet.useLazyQuery({ petId: undefined }))
      expect(query.current().isEnabled).toBe(false)

      await expect(query.current().fetch()).rejects.toThrow('path parameters not resolved')
      expect(t.axios).not.toHaveBeenCalled()
    })
  })

  describe('Mutation', () => {
    it('merges body, headers and params', async () => {
      const t = setup()
      const mutation = t.mount(() =>
        t.api.createPet.useMutation({
          axiosOptions: { headers: { 'x-hook': '1' }, params: { a: 1 } },
          queryParams: { b: 2 },
        }),
      )

      await mutation.current().mutateAsync({
        data: { name: 'Rex' },
        axiosOptions: { headers: { 'x-call': '2' }, params: { d: 4 } },
        queryParams: { c: 3 },
      })

      expect(t.request()).toMatchObject({ method: 'post', url: '/pets', data: { name: 'Rex' } })
      expect(t.request().headers).toEqual({ 'x-hook': '1', 'x-call': '2' })
      expect(t.request().params).toEqual({ a: 1, b: 2, c: 3, d: 4 })
    })

    it('takes deferred path params', async () => {
      const t = setup()
      const mutation = t.mount(() => t.api.updatePet.useMutation())

      await mutation.current().mutateAsync({ pathParams: { petId: '2' }, data: {} })

      expect(t.urls()).toEqual(['/pets/2'])
    })

    it('writes the PUT and PATCH response to the cache', async () => {
      const t = setup()
      const put = t.mount(() => t.api.updatePet.useMutation({ petId: '1' }))
      const patch = t.mount(() => t.api.updatePetPetId.useMutation({ pet_id: '2' }))

      await put.current().mutateAsync({ data: {} })
      await patch.current().mutateAsync({ data: {} })

      expect(t.queryClient.getQueryData(['pets', '1'])).toEqual({ url: '/pets/1' })
      expect(t.queryClient.getQueryData(['api', 'pet', '2'])).toEqual({ url: '/api/pet/2' })
    })

    it('caches the response under the params the call was made with', async () => {
      const t = setup()
      let respond!: () => void
      t.axios.mockImplementation(() => new Promise((resolve) => (respond = () => resolve({ data: { name: 'Rex' } }))))
      const mutation = t.mount((p) => t.api.updatePet.useMutation(harness.input(() => ({ petId: p.id }))), { id: '1' })

      const pending = mutation.current().mutateAsync({ data: {} })
      await vi.waitFor(() => expect(t.axios).toHaveBeenCalled())
      mutation.setProps({ id: '2' })
      await settle()
      respond()
      await pending

      expect(t.queryClient.getQueryData(['pets', '1'])).toEqual({ name: 'Rex' })
      expect(t.queryClient.getQueryData(['pets', '2'])).toBeUndefined()
    })

    it('does not invalidate the item after DELETE', async () => {
      const t = setup()
      t.seed(['pets', '1'])
      const mutation = t.mount(() => t.api.deletePet.useMutation({ petId: '1' }))

      await mutation.current().mutateAsync()

      expect(t.invalidated(['pets', '1'])).toBe(false)
    })

    it('invalidates the list path', async () => {
      const t = setup()
      t.seed(['pets'], ['pets', { limit: 1 }])
      const mutation = t.mount(() => t.api.deletePet.useMutation({ petId: '1' }))

      await mutation.current().mutateAsync()

      expect(t.invalidated(['pets'])).toBe(true)
      expect(t.invalidated(['pets', { limit: 1 }])).toBe(true)
    })

    it('refetches a mounted list once after a POST to the list path', async () => {
      const t = setup()
      const list = t.mount(() => t.api.listPets.useQuery())
      await succeeded(list)
      const mutation = t.mount(() => t.api.createPet.useMutation())

      await mutation.current().mutateAsync({ data: { name: 'Rex' } })
      await settle()

      expect(t.axios.mock.calls.map(([r]) => r.method)).toEqual(['get', 'post', 'get'])
    })

    it('invalidates invalidateOperations given as names or as a map', async () => {
      const t = setup()
      t.seed(['pets'], ['users', 'u1', 'pets'])
      const mutation = t.mount(() =>
        t.api.updatePet.useMutation({ petId: '1' }, { dontInvalidate: true, invalidateOperations: ['listPets'] }),
      )

      await mutation.current().mutateAsync({ data: {}, invalidateOperations: { listUserPets: { userId: 'u1' } } })

      expect(t.invalidated(['pets'])).toBe(true)
      expect(t.invalidated(['users', 'u1', 'pets'])).toBe(true)
    })

    it('refetches refetchEndpoints', async () => {
      const t = setup()
      const query = t.mount(() => t.api.listUserPets.useQuery({ userId: 'u1' }))
      await succeeded(query)
      const mutation = t.mount(() => t.api.createPet.useMutation({ refetchEndpoints: [query.current()] }))

      await mutation.current().mutateAsync({ data: {} })

      expect(t.urls()).toEqual(['/users/u1/pets', '/pets', '/users/u1/pets'])
    })

    it('honours dontInvalidate and dontUpdateCache at hook and call level', async () => {
      const off = { dontInvalidate: true, dontUpdateCache: true }
      for (const [hookOptions, callOptions] of [
        [off, {}],
        [{}, off],
      ]) {
        const t = setup()
        t.seed(['pets', '1'], ['pets'])
        const mutation = t.mount(() => t.api.updatePet.useMutation({ petId: '1' }, hookOptions))

        await mutation.current().mutateAsync({ data: {}, ...callOptions })

        expect(t.queryClient.getQueryData(['pets', '1'])).toBe('seed')
        expect(t.invalidated(['pets', '1'])).toBe(false)
        expect(t.invalidated(['pets'])).toBe(false)
      }
    })

    it('has a default and accepts a custom mutationKey', async () => {
      const t = setup()
      const standard = t.mount(() => t.api.createPet.useMutation())
      const custom = t.mount(() => t.api.createPet.useMutation({ mutationKey: ['mine'] }))

      await standard.current().mutateAsync({ data: {} })
      await custom.current().mutateAsync({ data: {} })

      expect(
        t.queryClient
          .getMutationCache()
          .getAll()
          .map((m) => m.options.mutationKey),
      ).toEqual([['createPet'], ['mine']])
    })

    it('runs serialized calls in order', async () => {
      const t = setup()
      const pending: (() => void)[] = []
      t.axios.mockImplementation(
        () => new Promise((resolve) => pending.push(() => resolve({ data: { id: pending.length } }))),
      )
      const mutation = t.mount(() => t.api.updatePet.useMutation({ petId: '1' }, { serialize: true }))

      const first = mutation.current().mutateAsync({ data: { n: 1 } })
      const second = mutation.current().mutateAsync({ data: { n: 2 } })
      await vi.waitFor(() => expect(t.axios).toHaveBeenCalled())
      await settle()
      expect(t.axios).toHaveBeenCalledTimes(1)

      pending[0]()
      await first
      await vi.waitFor(() => expect(t.axios).toHaveBeenCalledTimes(2))
      pending[1]()
      await second

      expect([t.request(0).data, t.request(1).data]).toEqual([{ n: 1 }, { n: 2 }])
    })

    it('runs the caller onSuccess after cache handling', async () => {
      const t = setup()
      t.seed(['pets'])
      const seen: unknown[] = []
      const onSuccess = () => {
        seen.push(t.queryClient.getQueryData(['pets', '1']), t.invalidated(['pets']))
      }
      const mutation = t.mount(() => t.api.updatePet.useMutation({ petId: '1' }, { onSuccess }))

      await mutation.current().mutateAsync({ data: {} })

      expect(seen).toEqual([{ url: '/pets/1' }, true])
    })
  })

  describe('Error policy', () => {
    function setupPolicy() {
      const onError = vi.fn()
      const t = setup(harness.createApiErrorCaches({ onError }))
      return { ...t, onError }
    }

    it('calls onError with the context', async () => {
      const t = setupPolicy()
      t.axios.mockRejectedValue(httpError(404))
      t.mount(() => t.api.getPet.useQuery({ petId: '1' }))
      await vi.waitFor(() => expect(t.onError).toHaveBeenCalledTimes(1))
      const mutation = t.mount(() => t.api.createPet.useMutation())
      await expect(mutation.current().mutateAsync({ data: {} })).rejects.toThrow('HTTP 404')

      expect(t.onError.mock.calls.map(([, ctx]) => ctx)).toEqual([
        { operationId: 'getPet', path: '/pets/{petId}', method: 'GET', kind: 'query' },
        { operationId: 'createPet', path: '/pets', method: 'POST', kind: 'mutation' },
      ])
    })

    it('honours skipGlobalError as boolean and predicate', async () => {
      const t = setupPolicy()
      const fail = async (skipGlobalError: unknown, status: number) => {
        t.axios.mockRejectedValueOnce(httpError(status))
        const mutation = t.mount(() => t.api.createPet.useMutation({ skipGlobalError }))
        await expect(mutation.current().mutateAsync({ data: {} })).rejects.toThrow(`HTTP ${status}`)
      }
      const only409 = (error: { response?: { status: number } }) => error.response?.status === 409

      await fail(true, 500)
      await fail(only409, 409)
      expect(t.onError).not.toHaveBeenCalled()
      await fail(false, 500)
      await fail(only409, 500)
      expect(t.onError).toHaveBeenCalledTimes(2)
    })
  })

  describe('Guards', () => {
    it('useQuery on a mutation method throws', () => {
      const t = setup()
      const config = { axios: t.axios, queryClient: t.queryClient, path: '/pets', method: 'POST' }

      expect(() => t.mount(() => harness.primitives.useEndpointQuery(config) as object)).toThrow(
        'cannot be used with useQuery()',
      )
    })

    it('useMutation on a query method throws', () => {
      const t = setup()
      const config = { axios: t.axios, queryClient: t.queryClient, path: '/pets', method: 'GET' }

      expect(() => t.mount(() => harness.primitives.useEndpointMutation(config) as object)).toThrow(
        'cannot be used with useMutation()',
      )
    })
  })
}
