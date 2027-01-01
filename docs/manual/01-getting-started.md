---
title: Getting Started
---

# Getting Started

**Sleeptight ensures your REST API is tightly coupled to your frontend (Vue/React).**

- Your OpenAPI spec is the source of truth: the typed client is generated from it.
- TanStack Query composables (Vue) and hooks (React) over axios, one per operation.
- API changes become compile errors; mutations keep the query cache current.

This guide will help you set up and start using `@qualisero/sleeptight` in your Vue project. For React, see the [React guide](./10-react.md).

## Prerequisites

- Vue 3.3 or higher
- TanStack Vue Query 5.90 or higher
- Axios 1.12 or higher
- An OpenAPI specification (JSON) for your API

## Installation

```bash
npm install @qualisero/sleeptight axios vue @tanstack/vue-query
```

Or with yarn:

```bash
yarn add @qualisero/sleeptight axios vue @tanstack/vue-query
```

## Step 1: Generate Types and Operations

This package includes a CLI tool to generate TypeScript types and operation definitions from your OpenAPI specification.

### From a local file

```bash
npx @qualisero/sleeptight ./api/openapi.json ./src/generated
```

### From a remote URL

```bash
npx @qualisero/sleeptight https://api.example.com/openapi.json ./src/api
```

This will generate six files:

- `api-client.ts` - The `createApiClient` factory
- `openapi-types.ts` - TypeScript type definitions for your API
- `api-operations.ts` - Operation definitions combining metadata and types
- `api-enums.ts` - Type-safe enum constants from your API schema
- `api-types.ts` - Type namespace for response and request types
- `api-schemas.ts` - Schema type aliases

With `--emit-value-schemas`, it also writes `api-value-schemas.ts` (JSON Schema value constraints).

## Step 2: Configure Axios

Create an axios instance with your API configuration:

```typescript
// api/axios.ts
import axios from 'axios'

export const axiosInstance = axios.create({
  baseURL: 'https://api.example.com',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Add authentication interceptor if needed
axiosInstance.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})
```

## Step 3: Initialize the API Client

Create a typed API client using the generated `createApiClient` factory:

```typescript
// api/init.ts
import { createApiClient } from './generated/api-client'
import { axiosInstance } from './axios'

const api = createApiClient(axiosInstance)

export { api }
```

### Optional: Custom QueryClient

If you need to customize the TanStack Query client, you can provide your own:

```typescript
// api/init.ts
import { createApiClient } from './generated/api-client'
import { QueryClient } from '@tanstack/vue-query'
import { axiosInstance } from './axios'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: 3,
    },
    mutations: {
      retry: 1,
    },
  },
})

const api = createApiClient(axiosInstance, queryClient)

export { api }
```

See [Default Configuration](./06-cache-management.md#default-configuration) for how these defaults combine with hook options and library defaults.

## Step 4: Use in Your Components

### Using Queries

```vue
<script setup lang="ts">
import { api } from './api/init'

const { data: pets, isLoading, error } = api.listPets.useQuery()

if (error.value) {
  console.error('Failed to load pets:', error.value)
}
</script>

<template>
  <div v-if="isLoading">Loading pets...</div>
  <div v-else-if="error">Error loading pets</div>
  <ul v-else>
    <li v-for="pet in pets" :key="pet.id">{{ pet.name }}</li>
  </ul>
</template>
```

### Using Mutations

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { api } from './api/init'

const name = ref('')

const createPet = api.createPet.useMutation({
  onSuccess: () => {
    console.log('Pet created!')
    name.value = ''
  },
  onError: (error) => {
    console.error('Failed to create pet:', error)
  },
})

const handleSubmit = async () => {
  await createPet.mutateAsync({ data: { name: name.value } })
}
</script>

<template>
  <form @submit.prevent="handleSubmit">
    <input v-model="name" placeholder="Pet name" />
    <button type="submit" :disabled="createPet.isPending.value">
      {{ createPet.isPending.value ? 'Creating...' : 'Create Pet' }}
    </button>
  </form>
</template>
```

## Using Enum Values

The CLI generates type-safe enum constants from your OpenAPI spec:

```vue
<script setup lang="ts">
import { api } from './api/init'
import { PetStatus } from './api/generated/api-enums'

// Use enum constants for intellisense and typo safety
const { data: availablePets } = api.listPets.useQuery({
  queryParams: { status: PetStatus.Available },
})

const createPet = api.createPet.useMutation()

const handleSubmit = async () => {
  await createPet.mutateAsync({
    data: { name: 'Fluffy', status: PetStatus.Pending },
  })
}
</script>
```

## What's Next?

- [Queries](./02-queries.md) - Learn about using queries for GET operations
- [Mutations](./03-mutations.md) - Learn about mutations for POST/PUT/PATCH/DELETE operations
- [Reactive Parameters](./04-reactive-parameters.md) - Learn about reactive query and path parameters
- [Cache Management](./06-cache-management.md) - Learn about automatic and manual cache control
