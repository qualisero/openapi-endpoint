/**
 * The shared contract against the Vue adapter.
 */

import { describe } from 'vitest'
import { computed, effectScope, reactive, unref } from 'vue'
import { QueryClient, type QueryClientConfig } from '@tanstack/vue-query'

import { createApiErrorCaches, useEndpointMutation, useEndpointQuery } from '@qualisero/sleeptight/vue'
import { createApiClient } from '../fixtures/api-client'
import { defineContract } from '../contract/endpoint-contract'

describe('contract: Vue', () => {
  defineContract({
    createQueryClient: (caches) => new QueryClient(caches as QueryClientConfig),
    createApi: (axios, queryClient) => createApiClient(axios, queryClient as unknown as QueryClient),
    createApiErrorCaches,
    primitives: { useEndpointQuery, useEndpointMutation },
    input: (getter) => computed(getter),
    mount(hook, initialProps) {
      const props = reactive({ ...initialProps }) as typeof initialProps
      const scope = effectScope()
      const result = scope.run(() => hook(props))!
      return {
        current: () => Object.fromEntries(Object.entries(result).map(([key, value]) => [key, unref(value)])),
        setProps: (next) => void Object.assign(props, next),
        unmount: () => scope.stop(),
      }
    },
  })
})
