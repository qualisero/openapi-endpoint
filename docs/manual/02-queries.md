---
title: Queries
---

# Queries

This guide covers how to use queries for GET, HEAD, and OPTIONS operations with `@qualisero/sleeptight`.

The examples use Vue. In React the calls are the same, with plain values instead of refs and no `.value` on the results: see the [React guide](./10-react.md).

## What is a Query?

Queries are used for fetching data from your API. They wrap TanStack Query's `useQuery` composable with type safety based on your OpenAPI specification.

## Basic Query Usage

### Query Without Parameters

```typescript
import { api } from './api/init'

// Simple query that fetches data on mount
const { data: pets, isLoading, error, refetch } = api.listPets.useQuery()

console.log(pets.value) // Array of pets
console.log(isLoading.value) // true while fetching
console.log(error.value) // Error object if request failed
```

### Query With Path Parameters

```typescript
import { api } from './api/init'

// Query with required path parameter
const { data: pet } = api.getPet.useQuery({ petId: '123' })

console.log(pet.value) // Pet with id '123'
```

### Query With Query Parameters

```typescript
import { api } from './api/init'
import { PetStatus } from './api/generated/api-enums'

// Query with query parameters - use enum for type safety
const { data: pets } = api.listPets.useQuery({
  queryParams: { limit: 10, status: PetStatus.Available },
})

// Results in: GET /pets?limit=10&status=available
```

## Query Options

You can pass additional options to customize query behavior:

### Enabled/Disabled Queries

```typescript
const { data: pet } = api.getPet.useQuery(
  { petId: '123' },
  {
    enabled: computed(() => Boolean(selectedPetId.value)),
  },
)

// Query only runs when selectedPetId has a value
```

### Stale Time

```typescript
const { data: pets } = api.listPets.useQuery({
  staleTime: 60 * 1000, // 1 minute
})

// Data is considered fresh for 1 minute, no refetch within that time
```

### Garbage Collection Time (gcTime)

```typescript
const { data: pets } = api.listPets.useQuery({
  gcTime: 5 * 60 * 1000, // 5 minutes
})

// Data stays in cache for 5 minutes after becoming inactive
```

### Retry Behavior

```typescript
const { data: pets } = api.listPets.useQuery({
  retry: 3, // Retry failed requests 3 times
  retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
})
```

### Load and Error Handling

Use `onLoad` to run code the first time data is available. To react to errors, watch the returned `error`.

```typescript
import { watch } from 'vue'

const { data: pets, error } = api.listPets.useQuery({
  onLoad: (data) => {
    console.log('Pets loaded:', data)
    // Update local state, show notification, etc.
  },
})

watch(error, (err) => {
  if (err) {
    console.error('Failed to load pets:', err)
    // Show error message to user
  }
})
```

## Axios Configuration

The `axiosOptions` parameter lets you pass custom Axios configuration options to queries. This is useful for authentication headers, timeout settings, request/response transformations, and more.

### Custom Headers

```typescript
const { data } = api.listPets.useQuery({
  axiosOptions: {
    headers: {
      'X-Custom-Header': 'custom-value',
      Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    },
  },
})
```

### Timeout Configuration

```typescript
const { data } = api.getPet.useQuery(
  { petId: '123' },
  {
    axiosOptions: {
      timeout: 5000, // 5 second timeout
    },
  },
)
```

### Request/Response Transformation

```typescript
const { data } = api.listPets.useQuery({
  axiosOptions: {
    transformResponse: [
      (data) => {
        const parsed = JSON.parse(data)
        // Apply custom transformation
        return parsed
      },
    ],
  },
})
```

### Request Cancellation

```typescript
import { ref, onUnmounted } from 'vue'

const controller = new AbortController()

const { data } = api.listPets.useQuery({
  axiosOptions: {
    signal: controller.signal,
  },
})

// Cancel request on unmount
onUnmounted(() => {
  controller.abort()
})
```

### Custom Properties

The `AxiosRequestConfigExtended` type supports arbitrary custom properties beyond standard Axios options:

```typescript
const { data } = api.listPets.useQuery({
  axiosOptions: {
    // Standard Axios options
    timeout: 5000,
    headers: { 'X-Custom-Header': 'value' },
    // Custom properties for interceptors or middleware
    manualErrorHandling: true,
    handledByAxios: false,
    customRetryCount: 3,
    debugMode: true,
    requestMetadata: {
      requestId: 'req-123',
      source: 'list-pets',
    },
  },
})
```

### Common Axios Options

| Option               | Type          | Description                                   |
| -------------------- | ------------- | --------------------------------------------- |
| `headers`            | `object`      | Custom request headers                        |
| `timeout`            | `number`      | Request timeout in milliseconds               |
| `baseURL`            | `string`      | Override base URL for this request            |
| `auth`               | `object`      | Basic authentication `{ username, password }` |
| `withCredentials`    | `boolean`     | Include cookies in cross-origin requests      |
| `params`             | `object`      | URL parameters (merged with queryParams)      |
| `paramsSerializer`   | `function`    | Custom parameter serializer                   |
| `transformRequest`   | `array`       | Request data transformers                     |
| `transformResponse`  | `array`       | Response data transformers                    |
| `onUploadProgress`   | `function`    | Upload progress callback                      |
| `onDownloadProgress` | `function`    | Download progress callback                    |
| `signal`             | `AbortSignal` | Request cancellation                          |
| `validateStatus`     | `function`    | Custom status code validation                 |

For more advanced Axios configuration patterns, see [Axios Configuration guide](./08-axios-configuration.md).

## Query Return Values

The `useQuery` hook returns a reactive object with the following properties:

```typescript
interface QueryResult {
  data: ComputedRef<T | undefined> // The fetched data
  isLoading: Ref<boolean> // True while initial fetch is in progress
  isFetching: Ref<boolean> // True while any fetch is in progress (including refetches)
  isError: Ref<boolean> // True if an error occurred
  error: Ref<AxiosError | null> // Error object if query failed
  refetch: () => Promise<unknown> // Manually trigger refetch
  queryKey: ComputedRef<unknown[]> // Pass to queryClient.invalidateQueries() to invalidate
}
```

## Lazy Queries

Use `useLazyQuery` when you want to control execution imperatively rather than reactively — for example, when query params are not known at component mount time:

```typescript
const availabilityQuery = api.getAvailabilityQuery.useLazyQuery()

const fetchAvailability = (params: ApiQueryParams<'getAvailabilityQuery'>) =>
  availabilityQuery.fetch({ queryParams: params })
```

- No request fires on mount
- `fetch()` accepts query params at call time and returns `Promise<TResponse>`
- Result is cached — subsequent calls with the same params use `staleTime: Infinity` by default
- `data`, `isPending`, `isError` are reactive, but follow the query key without query parameters. After `fetch({ queryParams })`, read the value that `fetch()` resolves to

**When to use lazy queries:**

- Search on button click (not on each keystroke)
- Prefetch data on hover
- Pagination with explicit next/prev buttons
- Any time you need full control over when a request is made

See [Lazy Queries guide](./07-lazy-queries.md) for full details.

## Common Query Patterns

### Loading Skeleton

```vue
<script setup lang="ts">
import { api } from './api/init'

const { data: pets, isLoading, error } = api.listPets.useQuery()
</script>

<template>
  <div v-if="isLoading" class="skeleton">
    <div class="skeleton-item"></div>
    <div class="skeleton-item"></div>
    <div class="skeleton-item"></div>
  </div>
  <div v-else-if="error" class="error">Failed to load pets. Please try again.</div>
  <div v-else>
    <div v-for="pet in pets" :key="pet.id">
      {{ pet.name }}
    </div>
  </div>
</template>
```

### Pull-to-Refresh

```vue
<script setup lang="ts">
import { api } from './api/init'

const { data: pets, refetch, isFetching } = api.listPets.useQuery()

const handleRefresh = () => {
  refetch()
}
</script>

<template>
  <div @scrolltolower="handleRefresh">
    <div v-for="pet in pets" :key="pet.id">{{ pet.name }}</div>
    <div v-if="isFetching" class="loading">Refreshing...</div>
  </div>
</template>
```

### Dependent Queries

```typescript
// First query
const { data: user } = api.getUser.useQuery({ userId: '123' })

// Second query depends on first query's result
const { data: userPets } = api.listUserPets.useQuery(
  computed(() => ({ userId: user.value?.id })), // Only fetches when user is loaded
  {
    enabled: computed(() => Boolean(user.value)),
  },
)
```

## What's Next?

- [Mutations](./03-mutations.md) - Learn about mutations for POST/PUT/PATCH/DELETE operations
- [Reactive Parameters](./04-reactive-parameters.md) - Learn about reactive query and path parameters
