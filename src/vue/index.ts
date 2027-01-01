// Vue entry: the framework-free core plus the Vue adapter.
export * from '../index'

// ============================================================================
// Core primitives (called by generated api-client.ts)
// ============================================================================
export { useEndpointQuery, useEndpointLazyQuery } from './query'
export { useEndpointMutation } from './mutation'
export { defaultQueryClient, createApiErrorCaches } from './helpers'

// ============================================================================
// Return types (used in component / composable signatures)
// ============================================================================
export type { QueryReturn, LazyQueryReturn } from './query'
export type { MutationReturn } from './mutation'

// ============================================================================
// Option types (used in component / composable signatures)
// ============================================================================
export type {
  // Endpoint config (used in generated api-client.ts)
  EndpointConfig,

  // Options
  QueryOptions,
  MutationOptions,

  // Reactive helpers
  ReactiveOr,

  // Call shape of generated hooks with path params
  PathParamsHook,
} from './types'

// ============================================================================
// Re-export Vue and TanStack types (ensures consumer's version is used)
// ============================================================================
export type { QueryClient } from '@tanstack/vue-query'
export type { Ref, ComputedRef, ShallowRef, MaybeRefOrGetter } from 'vue'
