/**
 * React-only runtime behaviour of the React adapter.
 */

import { describe, it, expect, vi } from 'vitest'
import { createElement, StrictMode, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AxiosInstance } from 'axios'

import {
  useEndpointLazyQuery,
  useEndpointMutation,
  useEndpointQuery,
  HttpMethod,
  type EndpointConfig,
} from '@/react/index'

type RequestConfig = { url: string; params: Record<string, unknown> }

function setup(overrides: Partial<EndpointConfig> = {}) {
  const axios = vi.fn((cfg: RequestConfig) => Promise.resolve({ data: { url: cfg.url } }))
  const queryClient = new QueryClient()
  const config: EndpointConfig = {
    axios: axios as unknown as AxiosInstance,
    queryClient,
    path: '/pets/{petId}',
    method: HttpMethod.GET,
    ...overrides,
  }
  const urls = () => axios.mock.calls.map(([cfg]) => cfg.url)
  return { axios, queryClient, config, urls }
}

const providerWrapper =
  (client: QueryClient) =>
  ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children)

describe('client resolution', () => {
  it('uses an explicit client without a provider', async () => {
    const t = setup()
    const { result } = renderHook(() => useEndpointQuery(t.config, { petId: '1' }))

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(t.queryClient.getQueryData(['pets', '1'])).toEqual({ url: '/pets/1' })
  })

  it("uses the provider's client when none is passed", async () => {
    const t = setup({ queryClient: undefined })
    const provided = new QueryClient()
    const { result } = renderHook(() => useEndpointQuery(t.config, { petId: '1' }), {
      wrapper: providerWrapper(provided),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(provided.getQueryData(['pets', '1'])).toEqual({ url: '/pets/1' })
  })

  it('prefers the explicit client over the provider', async () => {
    const t = setup()
    const provided = new QueryClient()
    const { result } = renderHook(() => useEndpointQuery(t.config, { petId: '1' }), {
      wrapper: providerWrapper(provided),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(t.queryClient.getQueryData(['pets', '1'])).toEqual({ url: '/pets/1' })
    expect(provided.getQueryCache().getAll()).toHaveLength(0)
  })

  it('throws when there is neither', () => {
    const t = setup({ queryClient: undefined })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => renderHook(() => useEndpointQuery(t.config, { petId: '1' }))).toThrow(
      'No QueryClient set, use QueryClientProvider to set one',
    )
  })
})

describe('rerenders', () => {
  it('requests again for new path params, queryParams and enabled', async () => {
    const t = setup()
    const { rerender } = renderHook(
      (p: { petId: string; limit: number; enabled: boolean }) =>
        useEndpointQuery(t.config, { petId: p.petId }, { queryParams: { limit: p.limit }, enabled: p.enabled }),
      { initialProps: { petId: '1', limit: 1, enabled: false } },
    )
    expect(t.axios).not.toHaveBeenCalled()

    rerender({ petId: '1', limit: 1, enabled: true })
    await waitFor(() => expect(t.axios).toHaveBeenCalledTimes(1))
    rerender({ petId: '2', limit: 1, enabled: true })
    await waitFor(() => expect(t.axios).toHaveBeenCalledTimes(2))
    rerender({ petId: '2', limit: 5, enabled: true })
    await waitFor(() => expect(t.axios).toHaveBeenCalledTimes(3))

    expect(t.urls()).toEqual(['/pets/1', '/pets/2', '/pets/2'])
    expect(t.axios.mock.calls[2][0].params).toEqual({ limit: 5 })
  })

  it('does not request again for equal path params in a new object', async () => {
    const t = setup()
    const { result, rerender } = renderHook(() => useEndpointQuery({ ...t.config }, { petId: '1' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    rerender()
    rerender()
    await act(async () => {})

    expect(t.axios).toHaveBeenCalledTimes(1)
  })

  it('keeps fetch stable and reads the latest path params', async () => {
    const t = setup()
    const { result, rerender } = renderHook((petId: string) => useEndpointLazyQuery({ ...t.config }, { petId }), {
      initialProps: '1',
    })
    const { fetch } = result.current

    rerender('2')
    expect(result.current.fetch).toBe(fetch)
    expect(t.axios).not.toHaveBeenCalled()
    await act(async () => {
      await fetch()
    })

    expect(t.urls()).toEqual(['/pets/2'])
    await waitFor(() => expect(result.current.data).toEqual({ url: '/pets/2' }))
  })

  it('keeps mutate and mutateAsync stable and reads the latest path params', async () => {
    const t = setup({ method: HttpMethod.PATCH })
    const { result, rerender } = renderHook((petId: string) => useEndpointMutation({ ...t.config }, { petId }), {
      initialProps: '1',
    })
    const { mutate, mutateAsync } = result.current

    rerender('2')
    expect(result.current.mutate).toBe(mutate)
    expect(result.current.mutateAsync).toBe(mutateAsync)
    await act(async () => {
      await mutateAsync()
    })

    expect(t.urls()).toEqual(['/pets/2'])
    expect(t.queryClient.getQueryData(['pets', '2'])).toEqual({ url: '/pets/2' })
  })
})

describe('onLoad', () => {
  it.each([
    ['across rerenders', undefined],
    ['under StrictMode', ({ children }: { children: ReactNode }) => createElement(StrictMode, null, children)],
  ])('fires once %s', async (_label, wrapper) => {
    const t = setup()
    const onLoad = vi.fn()
    const { result, rerender } = renderHook(
      (petId: string) => useEndpointQuery(t.config, { petId }, { onLoad: (data) => onLoad(data) }),
      { initialProps: '1', ...(wrapper && { wrapper }) },
    )
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    rerender('1')
    rerender('2')
    await waitFor(() => expect(result.current.data).toEqual({ url: '/pets/2' }))

    expect(onLoad).toHaveBeenCalledTimes(1)
    expect(onLoad).toHaveBeenCalledWith({ url: '/pets/1' })
  })
})

describe('unmount', () => {
  it('leaves no observer on the query', async () => {
    const t = setup()
    const { result, unmount } = renderHook(() => useEndpointQuery(t.config, { petId: '1' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const query = t.queryClient.getQueryCache().find({ queryKey: ['pets', '1'] })!
    expect(query.getObserversCount()).toBe(1)

    unmount()

    expect(query.getObserversCount()).toBe(0)
  })
})
