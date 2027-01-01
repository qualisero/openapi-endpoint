import { describe, it, expect, vi } from 'vitest'
import { effectScope } from 'vue'
import { QueryClient } from '@tanstack/vue-query'
import type { AxiosInstance } from 'axios'
import { useEndpointMutation } from '@/openapi-mutation'
import { HttpMethod } from '@/types'

type Vars = { pathParams?: Record<string, string>; data?: unknown }

function setup(config: { path: string; method: HttpMethod; listPath?: string | null }, hookParams?: unknown) {
  const urls: string[] = []
  const pending: Array<(data: unknown) => void> = []
  const axios = vi.fn((cfg: { url: string }) => {
    urls.push(cfg.url)
    return new Promise((resolve) => pending.push((data) => resolve({ data })))
  })
  const queryClient = new QueryClient()
  const setSpy = vi.spyOn(queryClient, 'setQueryData')
  const scope = effectScope()
  const mutation = scope.run(() =>
    useEndpointMutation(
      { axios: axios as unknown as AxiosInstance, queryClient, listPath: null, ...config },
      hookParams as undefined,
    ),
  )!
  const mutateAsync = mutation.mutateAsync as unknown as (vars: Vars) => Promise<unknown>
  const writtenKeys = () => setSpy.mock.calls.map((call) => call[0])
  return { urls, pending, queryClient, scope, mutateAsync, writtenKeys }
}

describe('mutation path resolution is per call', () => {
  it('overlapping calls with deferred pathParams each use their own URL and cache key', async () => {
    const t = setup({ path: '/pets/{petId}', method: HttpMethod.PATCH })
    const both = Promise.all([
      t.mutateAsync({ pathParams: { petId: '1' }, data: {} }),
      t.mutateAsync({ pathParams: { petId: '2' }, data: {} }),
    ])
    await vi.waitFor(() => expect(t.pending).toHaveLength(2))
    t.pending[0]({ id: '1' })
    t.pending[1]({ id: '2' })
    await both
    t.scope.stop()

    expect(t.urls).toEqual(['/pets/1', '/pets/2'])
    expect(t.writtenKeys()).toEqual([
      ['pets', '1'],
      ['pets', '2'],
    ])
  })

  it('a call that settles does not change the cache key of a call still in flight', async () => {
    const t = setup({ path: '/pets/{petId}', method: HttpMethod.PATCH })
    const first = t.mutateAsync({ pathParams: { petId: '1' }, data: {} })
    await vi.waitFor(() => expect(t.pending).toHaveLength(1))
    const second = t.mutateAsync({ pathParams: { petId: '2' }, data: {} })
    await vi.waitFor(() => expect(t.pending).toHaveLength(2))
    t.pending[0]({ id: '1' })
    await first
    t.pending[1]({ id: '2' })
    await second
    t.scope.stop()

    expect(t.urls).toEqual(['/pets/1', '/pets/2'])
    expect(t.writtenKeys()).toEqual([
      ['pets', '1'],
      ['pets', '2'],
    ])
  })

  it.each([
    ['hook time', { userId: 'u1', petId: 'p1' }, {}],
    ['mutate time', undefined, { pathParams: { userId: 'u1', petId: 'p1' } }],
  ])('invalidates a list path with its own params when they are given at %s', async (_label, hookParams, vars) => {
    const t = setup(
      { path: '/users/{userId}/pets/{petId}', method: HttpMethod.DELETE, listPath: '/users/{userId}/pets' },
      hookParams,
    )
    t.queryClient.setQueryData(['users', 'u1', 'pets'], [])
    const done = t.mutateAsync(vars)
    await vi.waitFor(() => expect(t.pending).toHaveLength(1))
    t.pending[0](undefined)
    await done
    t.scope.stop()

    expect(t.queryClient.getQueryState(['users', 'u1', 'pets'])?.isInvalidated).toBe(true)
  })
})
