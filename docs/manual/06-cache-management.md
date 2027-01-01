---
title: Cache Management
---

# Cache Management

This guide covers cache management strategies with `@qualisero/sleeptight` and TanStack Query.

The examples use Vue. In React the calls are the same, with plain values instead of refs and no `.value` on the results: see the [React guide](./10-react.md).

## Automatic Cache Management

By default, the library provides intelligent cache management for queries and mutations:

### Query Caching

Queries automatically cache their results based on:

- **Query key** - Unique identifier based on resolved path segments and query parameters
- **Stale time** - How long data is considered fresh
- **Cache time** - How long data stays in memory

```typescript
import { api } from './api/init'

const { data: pets } = api.listPets.useQuery()

// First call: fetches from API
// Second call (with same params): returns cached data immediately
```

### Mutation Cache Updates

Mutations automatically:

1. **Update cache** - Insert returned data into matching cache entries
2. **Invalidate queries** - Mark related queries as stale
3. **Trigger refetch** - Stale queries automatically refetch

```typescript
const createPet = api.createPet.useMutation()

await createPet.mutateAsync({
  data: { name: 'Fluffy', species: 'cat' },
})

// After mutation:
// - New pet is in cache
// - listPets query is invalidated and refetches
```

**PUT/PATCH self-invalidation:** when the response body is written into the
cache (the default for PUT/PATCH), the exact item query is **not** additionally
invalidated — the cached value already is the server's latest state, and
refetching it would mark fresh data stale and spawn a GET that races with
subsequent mutations. List-path invalidation and `invalidateOperations` still
run. To force invalidation-based refetching instead (e.g. when the PATCH
response is not a full representation of the resource), set
`dontUpdateCache: true`.

## Cache Configuration

### Stale Time

`staleTime` determines how long data is considered "fresh":

```typescript
const { data: pets } = api.listPets.useQuery({
  staleTime: 60 * 1000, // 1 minute
})

// Within 1 minute: returns cached data immediately
// After 1 minute: data is stale, may refetch on window focus/reconnect
```

**Common stale times:**

- `0` - Always consider data stale (refetch frequently)
- `5 * 60 * 1000` (5 min) - Good for frequently changing data
- `Infinity` - Never refetch automatically (manual control only)

### Garbage Collection Time (gcTime)

`gcTime` (formerly `cacheTime`) determines how long data stays in memory:

```typescript
const { data: pets } = api.listPets.useQuery({
  gcTime: 10 * 60 * 1000, // 10 minutes
})

// Data removed from memory 10 minutes after becoming inactive
```

### Default Configuration

Set defaults for all queries:

```typescript
import { QueryClient } from '@tanstack/vue-query'
import { createApiClient } from './generated/api-client'

const customQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
      retry: 3,
    },
  },
})

const api = createApiClient(axiosInstance, customQueryClient)
```

`useQuery` has two library defaults: a `staleTime` of 1 minute, and no retry on a 4xx response with up to 3 retries otherwise. For each of them, an option passed to the hook wins over the client's `defaultOptions.queries`, which wins over the library default. The `defaultQueryClient` that Vue uses without a client sets no default options, so the library defaults apply. `useLazyQuery` handles `staleTime` differently: see [Lazy Queries](./07-lazy-queries.md#cache-behavior).

A client that sets `retry` replaces the whole retry policy, including "no retry on 4xx": with `retry: 3` on the client, a 404 is retried three times. Defaults set with `queryClient.setQueryDefaults(key, ...)` are not looked at, so the library default still wins over them.

## Manual Cache Control

### Manual Refetch

```typescript
const { data: pets, refetch } = api.listPets.useQuery()

// Manually trigger refetch
refetch()
```

### Manual Invalidation

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

// Get the query client instance
const queryClient = useQueryClient()

const petsQuery = api.listPets.useQuery()

// Invalidate specific queries by key
queryClient.invalidateQueries({ queryKey: petsQuery.queryKey.value })

// Invalidate all queries
queryClient.invalidateQueries()

// Invalidate with filters
queryClient.invalidateQueries({
  queryKey: petsQuery.queryKey.value,
  type: 'active', // Only invalidate active queries
})
```

### Set Query Data

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

const queryClient = useQueryClient()
const petQuery = api.getPet.useQuery({ petId: '123' })

// Manually set data in cache
queryClient.setQueryData(petQuery.queryKey.value, {
  id: '123',
  name: 'Fluffy',
  species: 'cat',
})

// Useful for optimistic updates or serverless updates
```

### Get Query Data

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

const queryClient = useQueryClient()
const petsQuery = api.listPets.useQuery()

// Read cached data
const cachedPets = queryClient.getQueryData(petsQuery.queryKey.value)

if (cachedPets) {
  console.log('Pets from cache:', cachedPets)
}
```

## Mutation Cache Options

### Disable Automatic Invalidation

```typescript
const updatePet = api.updatePet.useMutation(
  { petId: '123' },
  {
    dontInvalidate: true, // Don't auto-invalidate any queries
  },
)
```

### Disable Automatic Cache Updates

```typescript
const updatePet = api.updatePet.useMutation(
  { petId: '123' },
  {
    dontUpdateCache: true, // Don't update cache with mutation result
  },
)
```

### Specify Operations to Invalidate

```typescript
const createPet = api.createPet.useMutation({
  invalidateOperations: ['listPets', 'getUserPets'],
})
```

### Refetch Specific Endpoints

```typescript
const petListQuery = api.listPets.useQuery()
const userPetsQuery = api.listUserPets.useQuery({ userId: '123' })

const createPet = api.createPet.useMutation({
  refetchEndpoints: [
    petListQuery, // Refetch these specific endpoints
    userPetsQuery,
  ],
})
```

### Deferred Path Parameters with Cache Options

If you don't have path parameters at hook creation time, you can still configure cache options:

```typescript
// Create mutation without path params but with cache options
// Note: dontInvalidate disables automatic invalidation only; invalidateOperations still applies
const updatePet = api.updatePet.useMutation(undefined, {
  invalidateOperations: { listPets: {} },
})

// Later, provide path params at call time
await updatePet.mutateAsync({
  data: { name: 'Updated' },
  pathParams: { petId: '123' },
})
```

This is useful when:

- Path parameters are loaded asynchronously
- You need cache configuration but the ID is determined later
- The mutation is used in a context where the ID changes

## Optimistic Updates

Optimistic updates show UI changes immediately, then rollback if the mutation fails.

### Basic Optimistic Update

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

const queryClient = useQueryClient()
const petQueryKey = ['pets', '123']

const updatePet = api.updatePet.useMutation(
  { petId: '123' },
  {
    onMutate: async (variables) => {
      // Cancel outgoing queries
      await queryClient.cancelQueries({ queryKey: petQueryKey })

      // Snapshot previous value
      const previousPet = queryClient.getQueryData(petQueryKey)

      // Optimistically update
      queryClient.setQueryData(petQueryKey, (old: any) => ({
        ...old,
        ...variables.data,
      }))

      // Return context with snapshot
      return { previousPet }
    },

    onError: (error, variables, context) => {
      // Rollback on error
      const { previousPet } = (context ?? {}) as { previousPet?: unknown }
      if (previousPet) {
        queryClient.setQueryData(petQueryKey, previousPet)
      }
    },

    onSettled: () => {
      // Refetch on completion (success or error)
      queryClient.invalidateQueries({ queryKey: petQueryKey })
    },
  },
)

await updatePet.mutateAsync({
  data: { name: 'Updated Name' },
})
```

### Optimistic List Update

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

const queryClient = useQueryClient()
const listQueryKey = ['pets']

const createPet = api.createPet.useMutation({
  onMutate: async (variables) => {
    await queryClient.cancelQueries({ queryKey: listQueryKey })

    const previousPets = queryClient.getQueryData(listQueryKey)

    // Optimistically add new item
    queryClient.setQueryData(listQueryKey, (old: any) => [...old, { id: 'temp', ...variables.data }])

    return { previousPets }
  },

  onError: (error, variables, context) => {
    const { previousPets } = (context ?? {}) as { previousPets?: unknown }
    if (previousPets) {
      queryClient.setQueryData(listQueryKey, previousPets)
    }
  },

  onSettled: () => {
    queryClient.invalidateQueries({ queryKey: listQueryKey })
  },
})
```

## Advanced Cache Strategies

### Prefetching Data

Load data before it's needed:

```typescript
import { api } from './api/init'

const petQuery = api.getPet.useLazyQuery(
  { petId: '123' },
  { staleTime: 60 * 1000 }, // Fresh for 1 minute
)

// Prefetch on hover
const handleMouseEnter = () => {
  petQuery.fetch().catch(() => {})
}
```

### Pagination Cache Management

```typescript
import { api } from './api/init'

const page = ref(1)

const { data: pets } = api.listPets.useQuery({
  queryParams: computed(() => ({
    page: page.value,
    limit: 20,
  })),
})

const nextPageQuery = api.listPets.useLazyQuery()

// Load next page and keep previous pages in cache
const loadNextPage = () => {
  const nextPage = page.value + 1

  // Prefetch next page
  nextPageQuery.fetch({ queryParams: { page: nextPage, limit: 20 } }).catch(() => {})

  page.value = nextPage // Now the next page is already cached!
}
```

### Server-Side Updates Without Refetch

```typescript
import { useQueryClient } from '@tanstack/vue-query'
import { api } from './api/init'

const queryClient = useQueryClient()
const petQueryKey = ['pets', '123']
const listQueryKey = ['pets']

const updatePet = api.updatePet.useMutation(
  { petId: '123' },
  {
    dontInvalidate: true, // Don't refetch
    dontUpdateCache: true, // Don't use mutation result

    onSuccess: (data, variables) => {
      // Manually update specific cache entry
      queryClient.setQueryData(petQueryKey, (old: any) => ({
        ...old,
        ...variables.data,
        ...data.data, // Merge with server response
      }))

      // Invalidate other dependent queries
      queryClient.invalidateQueries({ queryKey: listQueryKey })
    },
  },
)
```

## Cache Debugging

### Monitor Cache State

```typescript
import { useQueryClient } from '@tanstack/vue-query'

const queryClient = useQueryClient()

// Get all cached queries
const cacheData = queryClient.getQueryCache().getAll()

cacheData.forEach((query) => {
  console.log('Query:', query.queryKey)
  console.log('State:', query.state)
  console.log('Observers:', query.getObserversCount())
})
```

### Clear Cache

```typescript
import { useQueryClient } from '@tanstack/vue-query'

const queryClient = useQueryClient()

// Clear all cache
queryClient.clear()

// Clear specific queries
queryClient.removeQueries({ queryKey: ['pets'] })

// Clear inactive queries
queryClient.removeQueries({ type: 'inactive' })
```

## Best Practices

1. **Use reasonable stale times** - 5-15 minutes for most data, shorter for real-time data

2. **Leverage automatic invalidation** - The library auto-detects related list endpoints

3. **Use optimistic updates carefully** - Always provide rollback logic in `onError`

4. **Prefetch for better UX** - Load data before user navigates or hovers

5. **Manually control critical data** - Use `refetch` and `invalidateQueries` for critical updates

6. **Monitor cache size** - Large caches can cause memory issues, use appropriate `gcTime`

7. **Test cache behavior** - Verify data freshness and invalidation works as expected

## What's Next?

- [Getting Started](./01-getting-started.md) - Back to basics
- [Queries](./02-queries.md) - Learn about query patterns
- [Mutations](./03-mutations.md) - Learn about mutation patterns
