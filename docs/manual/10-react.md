---
title: React
---

# React

This guide covers `@qualisero/sleeptight` in a React app with TanStack React Query.

## Installation and code generation

```bash
npm install @qualisero/sleeptight axios react @tanstack/react-query
npx @qualisero/sleeptight ./api/openapi.json ./src/generated --framework react
```

`--framework` can be left out when `@tanstack/react-query`, and not `@tanstack/vue-query`, resolves from the output directory. In `sleeptight.config.json`, set `"framework": "react"` in `options` or on a spec.

The generated `api-client.ts` imports its hooks from `@qualisero/sleeptight/react`. That entry also exports everything in the framework-free core.

## Setup

Create the API client once, outside your components:

```typescript
// api/init.ts
import axios from 'axios'

import { createApiClient } from './generated/api-client'

export const api = createApiClient(axios.create({ baseURL: 'https://api.example.com' }))
```

Wrap your app in a `QueryClientProvider`:

```tsx
// App.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { PetList } from './PetList'

const queryClient = new QueryClient()

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PetList />
    </QueryClientProvider>
  )
}
```

## Client resolution

Each hook picks its `QueryClient` in this order:

1. the client passed as `createApiClient(axios, queryClient)`,
2. the client of the surrounding `QueryClientProvider`.

With neither, the hook throws `No QueryClient set, use QueryClientProvider to set one`. There is no module-level default client.

## Queries

The generated `useQuery` functions are React hooks: call them at the top level of a component or of another hook.

```tsx
// PetList.tsx
import { api } from './api/init'

export function PetList() {
  const pets = api.listPets.useQuery({ queryParams: { limit: 10 } })

  if (pets.isPending) return <p>Loading...</p>
  if (pets.isError) return <p>{pets.error.message}</p>
  return (
    <ul>
      {pets.data.map((pet) => (
        <li key={pet.id}>{pet.name}</li>
      ))}
    </ul>
  )
}
```

Path parameters are plain values. While one is `undefined`, the query is disabled:

```tsx
import { api } from './api/init'

export function PetName({ petId }: { petId: string | undefined }) {
  const pet = api.getPet.useQuery(
    { petId },
    {
      staleTime: 5000,
      onLoad: (data) => console.log('Loaded', data.name),
    },
  )

  return <p>{pet.isEnabled ? pet.data?.name : 'No pet selected'}</p>
}
```

When the component renders with a new `petId` or new `queryParams`, the hook uses the new query key and fetches as needed. `onLoad` runs once per mounted hook, the first time data is available.

The result is TanStack's `useQuery` result, plus:

| Field             | Description                                    |
| ----------------- | ---------------------------------------------- |
| `isEnabled`       | Whether the query is enabled                   |
| `queryKey`        | The resolved query key                         |
| `pathParams`      | The resolved path parameters                   |
| `responseHeaders` | Headers of the last response this hook fetched |

Because it is TanStack's result, `if (pets.isSuccess)` narrows `pets.data`. Defaults are a `staleTime` of one minute, and no retry on 4xx errors (up to three retries otherwise). An option passed to the hook wins over the client's `defaultOptions.queries`, which wins over these defaults (see [Default Configuration](./06-cache-management.md#default-configuration)).

## Lazy queries

`useLazyQuery` never fetches by itself. Call `fetch()`:

```tsx
import { api } from './api/init'

export function SearchButton() {
  const pets = api.listPets.useLazyQuery()

  const load = async () => {
    const result = await pets.fetch({ queryParams: { limit: 10 } })
    console.log(result.length)
  }

  return <button onClick={load}>Load pets</button>
}
```

- `fetch` keeps the same identity across renders and uses the path parameters of the latest render. It rejects when they are not resolved.
- Results share the cache with `useQuery`. `fetch` uses `staleTime: Infinity` unless the hook options set `staleTime` (the client's default does not apply), and retries like `useQuery`.
- The hook returns `data`, `isPending`, `isSuccess`, `isError`, `error`, `isEnabled`, `pathParams`, `queryKey`, `responseHeaders` and `fetch`. `isEnabled` is true when the path parameters are resolved, so `fetch()` can run.
- `data` and the state fields follow the query key without query parameters. After `fetch({ queryParams })`, read the value that `fetch` resolves to.
- `isPending` is TanStack's: it is `true` until there is data, also before the first `fetch()`.

## Mutations

```tsx
import { api } from './api/init'

export function RenamePet({ petId }: { petId: string }) {
  const updatePet = api.updatePet.useMutation(
    { petId },
    {
      invalidateOperations: ['listPets'],
      onSuccess: (response) => console.log('Saved', response.data.name),
    },
  )

  return (
    <button disabled={updatePet.isPending} onClick={() => updatePet.mutate({ data: { name: 'Rex' } })}>
      Rename
    </button>
  )
}
```

Path parameters can also be given per call:

```tsx
import { api } from './api/init'

export function DeleteButton({ petId }: { petId: string }) {
  const deletePet = api.deletePet.useMutation()

  return <button onClick={() => deletePet.mutate({ pathParams: { petId } })}>Delete</button>
}
```

The result is TanStack's `useMutation` result, plus `isEnabled` and `pathParams` (both from the hook-time path parameters). `mutate` and `mutateAsync` keep the same identity across renders. `data` is the axios response, so the body is `data.data`.

Cache updates, invalidation, `serialize`, `mutationKey`, `skipGlobalError` and `axiosOptions` behave as described in [Mutations](./03-mutations.md) and [Cache Management](./06-cache-management.md).

File uploads work as in [File Uploads](./05-file-uploads.md): pass a `FormData` (or the typed object) as `data`. `urlFor()` on a query operation is the same generated function in both frameworks and takes plain values.

## Error policy

`createApiErrorCaches` from `@qualisero/sleeptight/react` works as in [Global Error Policy](./09-error-policy.md):

```typescript
import { QueryClient } from '@tanstack/react-query'
import { createApiErrorCaches } from '@qualisero/sleeptight/react'

const { queryCache, mutationCache } = createApiErrorCaches({
  onError: (error, ctx) => console.error(ctx.operationId, error),
})

export const queryClient = new QueryClient({ queryCache, mutationCache })
```

## Differences from Vue

- No `onLoad(cb)` method on the returned query. The `onLoad` option is supported. Registering callbacks during render does not fit React.
- No deprecated `errorHandler` option.
- No `extraPathParams` field on the mutation result.
- Inputs are plain values only: no ref, no getter. The component rerenders and passes the new value.
- Results are plain values: `pets.data`, not `pets.data.value`.
- Without a client argument, React uses the provider's client. Vue uses `defaultQueryClient`, even when `VueQueryPlugin` is installed.

## Next.js App Router

Hooks run only in Client Components. Mount the provider in one:

```tsx
// app/providers.tsx
'use client'

import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

export function Providers({ children }: { children: ReactNode }) {
  // One client per mounted app, never shared between server requests.
  const [queryClient] = useState(() => new QueryClient())
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
```

Render `<Providers>` around `{children}` in `app/layout.tsx`. Do not pass a module-level `QueryClient` to `createApiClient` in a server-rendered app: the server would share its cache between requests.

Put `'use client'` at the top of every file that calls a generated hook. Calling a hook in a Server Component fails the build with:

```
Attempted to call useQueryClient() from the server but useQueryClient is on the client.
```

## Known limits

- `eslint-plugin-react-hooks` does not treat `api.getPet.useQuery()` as a hook call, so the linter does not flag a conditional call. Follow the rules of hooks yourself.
- Behaviour under the React Compiler is not verified.
- The minimum versions are `react` 18 and `@tanstack/react-query` 5.90. The package's tests run on React 19; version 0.32.1 was also checked with React 18.2, `@tanstack/react-query` 5.90.1 and `axios` 1.12.0.
- A component rerenders on every change of the query result, as with TanStack's `notifyOnChangeProps: 'all'`: the hook returns a plain object, so TanStack cannot track which fields the component reads.
- The package is ES module only: `require()` of it fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Vitest, Vite and Next.js need no configuration. Jest does.

### Jest

Jest in its default CommonJS mode reports `Cannot find module`. Map the specifiers to the built files, and let your Jest transform (for example `babel-jest`) process the package:

```js
// jest.config.js
module.exports = {
  moduleNameMapper: {
    '^@qualisero/sleeptight$': '<rootDir>/node_modules/@qualisero/sleeptight/dist/index.js',
    '^@qualisero/sleeptight/react$': '<rootDir>/node_modules/@qualisero/sleeptight/dist/react/index.js',
  },
  transformIgnorePatterns: ['/node_modules/(?!@qualisero/sleeptight/)'],
}
```

For Vue, map `@qualisero/sleeptight/vue` to `dist/vue/index.js` the same way.
