/**
 * The shared contract against the React adapter.
 */

import { describe, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { QueryClient, type QueryClientConfig } from '@tanstack/react-query'

import { createApiErrorCaches, useEndpointMutation, useEndpointQuery } from '@qualisero/sleeptight/react'
import { createApiClient } from '../fixtures/react/api-client'
import { defineContract } from '../contract/endpoint-contract'

describe('contract: React', () => {
  // The contract waits with `vi.waitFor`, not `act`, so React must not expect `act`.
  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false })
  })

  defineContract({
    createQueryClient: (caches) => new QueryClient(caches as QueryClientConfig),
    createApi: (axios, queryClient) => createApiClient(axios, queryClient as unknown as QueryClient),
    createApiErrorCaches,
    primitives: { useEndpointQuery, useEndpointMutation },
    input: (getter) => getter(),
    mount(hook, initialProps) {
      let props = initialProps
      const { result, rerender, unmount } = renderHook(hook, { initialProps })
      return {
        current: () => result.current,
        setProps: (next) => rerender((props = { ...props, ...next })),
        unmount,
      }
    },
  })
})
