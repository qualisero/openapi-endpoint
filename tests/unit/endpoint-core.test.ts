import { describe, it, expect, vi } from 'vitest'
import type { AxiosInstance, AxiosResponse } from 'axios'
import { createMutationHandlers, serializeScopeId } from '@/endpoint-mutation'
import { lazyFetch } from '@/endpoint-query'
import { resolveOperation } from '@/openapi-utils'
import { HttpMethod, type EndpointConfig, type QueryClientLike } from '@/types'

function setup() {
  const pending: Array<(data: unknown) => void> = []
  const axios = vi.fn(
    (_request: { url: string }) => new Promise((resolve) => pending.push((data) => resolve({ data } as AxiosResponse))),
  )
  const client = {
    cancelQueries: vi.fn(async () => {}),
    setQueryData: vi.fn(),
    invalidateQueries: vi.fn(async () => {}),
    fetchQuery: vi.fn(),
    getDefaultOptions: () => ({}),
  } satisfies QueryClientLike
  const config: EndpointConfig = {
    axios: axios as unknown as AxiosInstance,
    path: '/pets/{petId}',
    method: HttpMethod.PATCH,
    operationsRegistry: { getPet: { path: '/pets/{petId}' } },
  }
  // A PATCH with a response body writes the item key instead of invalidating it,
  // so the item key is only invalidated when asked for through invalidateOperations.
  const handlers = createMutationHandlers<unknown, { petId: string }>(client, config, () => ({}), {
    invalidateOperations: ['getPet'],
  })
  const urls = () => axios.mock.calls.map(([request]) => request.url)
  return { pending, client, handlers, urls }
}

describe('resolveOperation', () => {
  it('builds the query key without query params', () => {
    expect(resolveOperation('/pets/{petId}', { petId: '1' }).queryKey).toEqual(['pets', '1'])
  })

  it('appends query params to the query key', () => {
    expect(resolveOperation('/pets/{petId}', { petId: '1' }, { full: true }).queryKey).toEqual([
      'pets',
      '1',
      { full: true },
    ])
  })

  it('keeps the placeholder of an unresolved path', () => {
    const result = resolveOperation('/pets/{petId}', {})

    expect(result.isResolved).toBe(false)
    expect(result.resolvedPath).toBe('/pets/{petId}')
  })
})

describe('createMutationHandlers', () => {
  it('resolves the path from pathParams deferred to the call', async () => {
    const t = setup()
    const done = t.handlers.mutationFn({ pathParams: { petId: '1' } })
    await vi.waitFor(() => expect(t.pending).toHaveLength(1))
    t.pending[0]!({ id: '1' })
    await done

    expect(t.urls()).toEqual(['/pets/1'])
  })

  it('keeps URLs and cache keys separate for overlapping calls', async () => {
    const t = setup()
    const firstVars = { pathParams: { petId: '1' } }
    const secondVars = { pathParams: { petId: '2' } }
    const first = t.handlers.mutationFn(firstVars)
    const second = t.handlers.mutationFn(secondVars)
    await vi.waitFor(() => expect(t.pending).toHaveLength(2))
    t.pending[0]!({ id: '1' })
    t.pending[1]!({ id: '2' })
    await t.handlers.onSuccess(await first, firstVars)
    await t.handlers.onSuccess(await second, secondVars)

    expect(t.urls()).toEqual(['/pets/1', '/pets/2'])
    expect(t.client.setQueryData.mock.calls).toEqual([
      [['pets', '1'], { id: '1' }],
      [['pets', '2'], { id: '2' }],
    ])
    expect(t.client.invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ['pets', '1'], exact: true }],
      [{ queryKey: ['pets', '2'], exact: true }],
    ])
  })
})

describe('serializeScopeId', () => {
  const config = { path: '/pets/{petId}', method: HttpMethod.PATCH } as EndpointConfig

  it('derives the id from method and resolved path for true', () => {
    expect(serializeScopeId(config, true, { petId: '1' })).toBe('serialize:PATCH:/pets/1')
  })

  it('returns a string verbatim', () => {
    expect(serializeScopeId(config, 'pets', {})).toBe('pets')
  })

  it('treats the empty string as enabled', () => {
    expect(serializeScopeId(config, '', {})).toBe('')
  })

  it.each([false, undefined])('returns undefined for %s', (serialize) => {
    expect(serializeScopeId(config, serialize, {})).toBeUndefined()
  })

  it('keeps the placeholder of a deferred path param', () => {
    expect(serializeScopeId(config, true, {})).toBe('serialize:PATCH:/pets/{petId}')
  })
})

describe('lazyFetch', () => {
  it('requests the path it was called with when the path changes before the request is sent', async () => {
    const t = setup()
    const axios = vi.fn(async (request: { url: string }) => ({ data: request.url }))
    const config: EndpointConfig = {
      axios: axios as unknown as AxiosInstance,
      path: '/pets/{petId}',
      method: HttpMethod.GET,
    }
    let path = '/pets/1'
    const operation = {
      isResolved: true,
      get resolvedPath() {
        return path
      },
    }
    // Stands for a retry: the query function runs after the path parameters changed.
    t.client.fetchQuery.mockImplementation(async (options: { queryFn: () => Promise<unknown> }) => {
      path = '/pets/2'
      return options.queryFn()
    })

    await expect(lazyFetch(t.client, config, operation, {})).resolves.toBe('/pets/1')
    expect(t.client.fetchQuery.mock.calls[0][0].queryKey).toEqual(['pets', '1'])
  })
})
