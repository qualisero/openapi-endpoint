# sleeptight

[![npm version](https://badge.fury.io/js/@qualisero%2Fsleeptight.svg?v=0.32.3)](https://badge.fury.io/js/@qualisero%2Fsleeptight)
[![CI](https://github.com/qualisero/sleeptight/workflows/CI/badge.svg?refresh=20270101)](https://github.com/qualisero/sleeptight/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Documentation](https://img.shields.io/badge/docs-online-brightgreen.svg)](https://qualisero.github.io/sleeptight/)

**Sleeptight ensures your REST API is tightly coupled to your frontend (Vue/React).**

- Your OpenAPI spec is the source of truth: the typed client is generated from it.
- TanStack Query composables (Vue) and hooks (React) over axios, one per operation.
- API changes become compile errors; mutations keep the query cache current.

The package has three entries:

| Entry                         | Contents                                                            |
| ----------------------------- | ------------------------------------------------------------------- |
| `@qualisero/sleeptight`       | Framework-free core: types, `HttpMethod`, `buildUrl`, value schemas |
| `@qualisero/sleeptight/vue`   | Vue adapter, plus everything in the core                            |
| `@qualisero/sleeptight/react` | React adapter, plus everything in the core                          |

## Installation

```bash
# Vue
npm install @qualisero/sleeptight axios vue @tanstack/vue-query

# React
npm install @qualisero/sleeptight axios react @tanstack/react-query
```

`@tanstack/vue-query`, `@tanstack/react-query` and `react` are optional peer dependencies: install the pair your app uses. `vue` is not a declared peer: it comes with `@tanstack/vue-query`. Minimum versions: `axios` 1.12, `vue` 3.3, `react` 18, `@tanstack/vue-query` and `@tanstack/react-query` 5.90.

The package is ES module only. It requires Node.js 22.12 or later. The code generator runs with TypeScript 5.4 through 7, or with no `typescript` installed.

## Quick Start

### Vue

```bash
# 1. Generate the client from your OpenAPI spec
npx @qualisero/sleeptight ./api/openapi.json ./src/generated
```

```typescript
// 2. Initialize the API client
import { createApiClient } from './generated/api-client'
import axios from 'axios'

const api = createApiClient(axios.create({ baseURL: 'https://api.example.com' }))

// 3. Use in your Vue components
const { data: pets, isLoading } = api.listPets.useQuery()
const { data: pet } = api.getPet.useQuery({ petId: '123' })

const createPet = api.createPet.useMutation()
await createPet.mutateAsync({ data: { name: 'Fluffy' } })
```

### React

```bash
npx @qualisero/sleeptight ./api/openapi.json ./src/generated --framework react
```

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import axios from 'axios'

import { createApiClient } from './generated/api-client'

const queryClient = new QueryClient()
// No client passed: the hooks use the one from QueryClientProvider.
const api = createApiClient(axios.create({ baseURL: 'https://api.example.com' }))

function Pet({ petId }: { petId: string }) {
  const pet = api.getPet.useQuery({ petId })
  const updatePet = api.updatePet.useMutation({ petId })

  if (!pet.isSuccess) return <p>Loading...</p>
  return <button onClick={() => updatePet.mutate({ data: { name: 'Rex' } })}>{pet.data.name}</button>
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Pet petId="123" />
    </QueryClientProvider>
  )
}
```

The [React guide](docs/manual/10-react.md) covers the differences from Vue and Next.js. The examples in the rest of this README are Vue unless stated otherwise.

## Features

- **Fully typed**: operations, parameters and responses are type-checked against your OpenAPI spec
- **Reactive parameters**: queries refetch when parameter values change
- **Automatic cache management**: mutations invalidate and update related queries
- **Vue 3 and React**: both adapters share the request and cache logic
- **File uploads**: multipart/form-data endpoints are supported

## Code Generation

### Basic usage

```bash
# From local file
npx @qualisero/sleeptight ./api/openapi.json ./src/generated

# From remote URL
npx @qualisero/sleeptight https://api.example.com/openapi.json ./src/generated

# Choose the framework explicitly
npx @qualisero/sleeptight ./api/openapi.json ./src/generated --framework react

# Also emit JSON Schema value constraints (add 'all' for response schemas too)
npx @qualisero/sleeptight ./api/openapi.json ./src/generated --emit-value-schemas
```

### Framework selection

The generated `api-client.ts` imports from `@qualisero/sleeptight/vue` or `@qualisero/sleeptight/react`. Pass `--framework vue|react` to choose. Without it, the CLI picks the framework whose TanStack adapter (`@tanstack/vue-query` or `@tanstack/react-query`) resolves from the output directory. If neither or both resolve (for example in a hoisted monorepo with Vue and React apps), it exits with an error and writes nothing.

### Config file mode

Create `sleeptight.config.json` in your project root to codegen multiple specs in one invocation:

```json
{
  "options": {
    "enumCase": "const",
    "defaultNonNullable": false
  },
  "specs": [
    {
      "input": "../specs/api-v1.json",
      "output": "src/generated/api-v1"
    },
    {
      "input": "../specs/api-v2.json",
      "output": "src/generated/api-v2",
      "framework": "react"
    }
  ]
}
```

Run `npx @qualisero/sleeptight` with no arguments to discover and use the config automatically. Passing positional arguments bypasses the config entirely: one-off runs use CLI flags only.

The `framework` key (`"vue"` or `"react"`) can be set in `options` for all specs, or per spec, where it overrides `options`. Each spec without it is detected from its own output directory, and the framework of every spec is resolved before any file is written.

### Common CLI flags

- `--framework <vue|react>` — Target framework (default: detected from the output directory)
- `--enum-case <pascal|const>` — Enum label casing (default: `pascal`)
- `--emit-value-schemas [request|all]` — Emit JSON Schema constraints (default: off)
- `--default-non-nullable <true|false>` — Forward to openapi-typesafe (default: `true`). Note: `defaultNonNullable: true` is only sound for responses; it makes PATCH request bodies non-optional when they carry `default: null`, which is usually incorrect. The default will flip to `false` in the next major version.
- `--use-strict-response` — Use `ApiResponseStrict` (only readonly/required fields required) instead of `ApiResponse` (all fields required)

Generated files:

| File                | Description                                  |
| ------------------- | -------------------------------------------- |
| `api-client.ts`     | `createApiClient` factory (main entry point) |
| `api-operations.ts` | Operations map and type helpers              |
| `api-types.ts`      | Type namespace for response/request types    |
| `api-enums.ts`      | Schema enums                                 |
| `api-schemas.ts`    | Schema type aliases                          |
| `openapi-types.ts`  | Raw OpenAPI types                            |

With `--emit-value-schemas [request|all]` (default: off):

| File                   | Description                                                                  |
| ---------------------- | ---------------------------------------------------------------------------- |
| `api-value-schemas.ts` | Standard JSON Schema value constraints (see [Value schemas](#value-schemas)) |

## API Reference

### Initialization

```typescript
import { createApiClient } from './generated/api-client'

const api = createApiClient(axiosInstance, queryClient) // queryClient is optional
```

Without a `queryClient`, Vue uses the library's `defaultQueryClient` (exported by `@qualisero/sleeptight/vue`) and React uses the client of the surrounding `QueryClientProvider`.

### Queries (GET/HEAD/OPTIONS)

```typescript
// No parameters
const { data, isLoading, error, refetch } = api.listPets.useQuery()

// With path parameters
const { data } = api.getPet.useQuery({ petId: '123' })

// With query parameters
const { data } = api.listPets.useQuery({
  queryParams: { limit: 10, status: 'available' },
})

// Reactive parameters
const limit = ref(10)
const { data } = api.listPets.useQuery({
  queryParams: computed(() => ({ limit: limit.value })),
})
// Automatically refetches when limit.value changes

// With options
const { data, onLoad } = api.listPets.useQuery({
  enabled: computed(() => isLoggedIn.value),
  staleTime: 5000,
  onLoad: (data) => console.log('Loaded:', data),
})

// onLoad callback method
const query = api.getPet.useQuery({ petId: '123' })
query.onLoad((pet) => console.log('Pet:', pet.name))
```

**Defaults:** `useQuery` uses a `staleTime` of one minute and does not retry a 4xx response (other errors are retried up to 3 times). An option passed to the hook wins over the `QueryClient`'s `defaultOptions.queries`, which wins over these library defaults. `useLazyQuery`'s `fetch()` uses `staleTime: Infinity` unless the hook sets it. See [Default Configuration](docs/manual/06-cache-management.md#default-configuration).

**Request cancellation:** TanStack's `AbortSignal` is forwarded to axios, so a cancelled query (`queryClient.cancelQueries`, last observer unmounting mid-fetch, or a mutation on the same key) aborts the network request instead of only discarding the result. To drive cancellation yourself, pass `axiosOptions: { signal }`: an explicit signal takes priority over the TanStack one (call-time `fetch()` options win over hook-time options for `useLazyQuery`).

### Getting a URL without fetching

Every query operation also exposes `urlFor()`, which returns a plain URL string without performing a request. This is the right tool for `<img :src>`, anchor `href`, `window.open`, or native `fetch`:

```ts
const url = api.getAssetDocumentFile.urlFor({ asset_id, document_ref }, { view: true })
// → "https://api.example.com/api/v3/document/asset/.../file?view=true"
```

Notes:

- Synchronous; takes plain values only (not refs or getters). Wrap in `computed(...)` for reactivity.
- Only flat scalar query params (`string | number | boolean`) are supported.
- `baseURL` is read from the axios instance at call time.
- Available on query operations only (GET / HEAD / OPTIONS), not mutations.

### Mutations (POST/PUT/PATCH/DELETE)

```typescript
// Simple mutation
const createPet = api.createPet.useMutation()
await createPet.mutateAsync({ data: { name: 'Fluffy' } })

// With path parameters
const updatePet = api.updatePet.useMutation({ petId: '123' })
await updatePet.mutateAsync({ data: { name: 'Updated' } })

// Deferred path params: omit at hook time, provide at call time
const deletePet = api.deletePet.useMutation()
await deletePet.mutateAsync({ pathParams: { petId: '123' } })

// Deferred path params with options
const updateWithCache = api.updatePet.useMutation(undefined, {
  invalidateOperations: { listPets: {} },
})
await updateWithCache.mutateAsync({
  data: { name: 'Updated' },
  pathParams: { petId: '123' },
})

// With options
const mutation = api.createPet.useMutation({
  dontInvalidate: true,
  invalidateOperations: ['listPets'],
  onSuccess: (response) => console.log('Created:', response.data),
})
```

**Callbacks:** your `onSuccess` and `onSettled` callbacks run after the built-in cache updates, invalidations and refetches, and are awaited.

**Cache guarantee for PUT/PATCH:** when the response body is written to the cache (the default unless `dontUpdateCache: true` or the body is empty), any in-flight GET on the same key is cancelled first. After `mutateAsync` resolves, `useQuery(...).data` for that key equals the response body, and the item query is left fresh (not invalidated, no refetch spawned). The list path is still invalidated.

### Serialised mutations

The `serialize` option queues mutations so they run one at a time in submission order, preventing last-write-wins races in auto-save flows. It maps directly to TanStack Query v5's `scope` mechanism.

```typescript
// Auto-scope: derived from the resolved path — same resource, same queue
const patch = api.updateContract.useMutation({ contract_id: '123' }, { serialize: true })
await patch.mutateAsync({ data: changes1 })
await patch.mutateAsync({ data: changes2 }) // waits for changes1 to complete first

// String scope: share a queue across different operations
const updatePet = api.updatePet.useMutation({ petId: '1' }, { serialize: 'pet-editor' })
const updateStatus = api.updatePetStatus.useMutation({ petId: '1' }, { serialize: 'pet-editor' })
// Both mutations queue behind each other in submission order

// Raw TanStack scope passthrough also works without serialize:
const mutation = api.updatePet.useMutation({ petId: '1' }, { scope: { id: 'my-scope' } })
```

**`serialize: true` scope derivation:** the scope id is `serialize:<METHOD>:<resolvedPath>`, e.g. `serialize:PATCH:/api/contract/123`. Two components mutating the same resource (same path params at hook time) share a queue automatically; different resources do not block each other. The scope id is reactive: if hook-time path params are refs/getters and change, subsequent mutations use the updated scope.

**Deferred path params caveat:** when path parameters are supplied at `mutateAsync` time rather than hook time, the scope id falls back to the path template (e.g. `serialize:PATCH:/api/contract/{contract_id}`), serialising all mutations of that operation regardless of target resource. For per-resource granularity, supply path parameters at hook-creation time or use a string scope.

**Explicit `scope` always wins:** if both `scope` and `serialize` are set, `scope` takes precedence and a warning is logged.

### Mutation keys

Every mutation has the constant key `[operationId]`. Generated mutations expose it as `api.someOp.mutationKey`, so separate components can see each other's pending calls via TanStack's `useIsMutating` / `useMutationState`:

```ts
import { useIsMutating } from '@tanstack/vue-query' // React: '@tanstack/react-query'
import { computed } from 'vue'

// Any call to this operation, no setup needed
const anyUpdating = useIsMutating({ mutationKey: api.updatePet.mutationKey })

// One resource: pass the same key on both sides
const mutationKey = [...api.updatePet.mutationKey, { petId }] // petId is a ref
const updatePet = api.updatePet.useMutation(
  computed(() => ({ petId: petId.value })),
  { mutationKey },
)
const isUpdating = useIsMutating({ mutationKey })
```

A caller `mutationKey` (plain, ref or computed) replaces the default; start it with the operation's key so operation-level filters still match.

Limits:

- A per-resource key that changes resets the hook: `isPending` and `data` clear, while the request itself continues. The default key is constant and never resets.
- Ids must have the same type on both sides: `1` does not match `'1'`.
- Without a `queryClient` argument, `useIsMutating` uses the app's injected (Vue) or provided (React) client. See the warning below.
- `setMutationDefaults` cannot override `mutationFn`, `onSuccess`, `onSettled` or `meta`, because the hook sets them.
- `api.someOp.mutationKey` appears after regenerating the client. The default key and the `mutationKey` option work without regenerating.

**Warning (Vue): pass your app's `QueryClient` to `createApiClient`.** Without one, the generated hooks use the library's `defaultQueryClient`, even when `VueQueryPlugin` is installed with your own client. The app then has two caches. `useQueryClient()`, `useIsMutating`, devtools, your client's default options and error caches, and calls such as `invalidateQueries` or `clear` on it do not reach the data of the generated hooks. React has no such fallback: without an argument it uses the provider's client.

### Global error policy

`createApiErrorCaches` builds the `queryCache` and `mutationCache` for your `QueryClient` with a single `onError` callback that observes every failure from hooks created by this library. It fires **once per logical failure, after retries**, and **never swallows the rejection** — the right place for a global error banner:

```typescript
import { createApiErrorCaches } from '@qualisero/sleeptight/vue' // React: '@qualisero/sleeptight/react'
import { QueryClient } from '@tanstack/vue-query' // React: '@tanstack/react-query'
import axios from 'axios'

import { createApiClient } from './generated/api-client'

const { queryCache, mutationCache } = createApiErrorCaches({
  onError: (error, ctx) => {
    // ctx: { operationId, path, method, kind: 'query' | 'mutation' }
    showErrorBanner(`Request to ${ctx.operationId} failed`)
  },
})

const queryClient = new QueryClient({ queryCache, mutationCache })
const api = createApiClient(axios.create({ baseURL: 'https://api.example.com' }), queryClient)
```

Notes:

- The callback is observe-only: the query or mutation still rejects.
- It fires for any rejection, including non-axios throws — narrow with `isAxiosError` (from `axios`) inside the callback.
- Queries and mutations you register yourself (outside the generated hooks) are untouched.

Opt out per call with `skipGlobalError` — `true` always suppresses the global policy for that call, or a predicate typed to the operation's declared error body suppresses it selectively:

```typescript
// Never trigger the global banner for this query
const { data } = api.getPet.useQuery({ petId: '123' }, { skipGlobalError: true })

// Skip only specific errors (e.g. you handle 409 inline)
const createPet = api.createPet.useMutation({
  skipGlobalError: (e) => e.response?.status === 409,
})
```

The promise rejects either way — `skipGlobalError` controls the global side-effect only.

### Typed errors

`error.value` is `AxiosError<TError> | null`, where `TError` is the operation's declared error body (the union of JSON bodies from its 4xx / 5xx / `default` responses). No more casting:

```typescript
const { error, mutateAsync } = api.createPet.useMutation()

// after a rejection, the declared error body is fully typed:
error.value?.response?.data?.errors // no cast, no hand-written interface
```

The generated `api-operations.ts` also exports helpers for use in plain functions:

```typescript
import type { ApiError, ApiErrorData } from './generated/api-operations'

type PetErrorBody = ApiErrorData<'createPet'>
function isConflict(e: ApiError<'createPet'>): boolean {
  return e.response?.status === 409
}
```

Operations that declare no JSON error body fall back to `unknown`.

### Axios Configuration

Pass custom Axios options through the `axiosOptions` parameter for advanced HTTP configuration:

```typescript
// Custom headers
const { data } = api.listPets.useQuery({
  axiosOptions: {
    headers: {
      'X-Custom-Header': 'custom-value',
      Authorization: 'Bearer token123',
    },
  },
})

// Timeout configuration
const { data } = api.getPet.useQuery(
  { petId: '123' },
  {
    axiosOptions: {
      timeout: 5000, // 5 second timeout
    },
  },
)

// Request/response transforms
const { data } = api.createPet.useMutation({
  axiosOptions: {
    transformRequest: [(data) => JSON.stringify(data)],
    transformResponse: [(data) => JSON.parse(data)],
  },
})

// Override baseURL for specific requests
const { data } = api.listPets.useQuery({
  axiosOptions: {
    baseURL: 'https://custom-api.example.com',
  },
})

// Custom properties (via AxiosRequestConfigExtended)
const { data } = api.listPets.useQuery({
  axiosOptions: {
    timeout: 5000,
    manualErrorHandling: true, // Custom property
    handledByAxios: false, // Custom property
    customRetryCount: 3, // Custom property
  },
})
```

**Common Axios options supported:**

- `headers` - Custom request headers
- `timeout` - Request timeout in milliseconds
- `baseURL` - Override base URL for this request
- `auth` - Basic authentication
- `withCredentials` - Include cookies in cross-origin requests
- `params` - URL parameters (merged with queryParams)
- `paramsSerializer` - Custom parameter serializer
- `transformRequest` / `transformResponse` - Request/response transformers
- `onUploadProgress` / `onDownloadProgress` - Progress callbacks
- `signal` - Request cancellation with AbortController
- `validateStatus` - Custom status code validation

**Note:** The `AxiosRequestConfigExtended` type also supports arbitrary custom properties beyond standard Axios options.

### Return Types

The shapes below are Vue's. For React see the [React guide](docs/manual/10-react.md).

**Query Return:**

```typescript
{
  data: ComputedRef<T | undefined>
  isLoading: Ref<boolean>
  error: Ref<AxiosError<TError> | null>
  isEnabled: ComputedRef<boolean>
  queryKey: ComputedRef<unknown[]>
  onLoad: (cb: (data: T) => void) => void
  refetch: () => Promise<QueryObserverResult<T, AxiosError<TError>>>
}
```

**Mutation Return:**

```typescript
{
  data: ComputedRef<AxiosResponse<T> | undefined>
  isPending: Ref<boolean>
  error: Ref<AxiosError<TError> | null>
  mutate: (vars) => void
  mutateAsync: (vars) => Promise<AxiosResponse>
  extraPathParams: Ref<PathParams> // for dynamic path params
}
```

### Type Helpers

#### Response and request types

```typescript
import type {
  ApiResponse, // Response type (ALL fields required - default)
  ApiResponseStrict, // Response type (only readonly/required fields required - strict mode)
  ApiRequest, // Request body type
  ApiPathParams, // Path parameters type
  ApiQueryParams, // Query parameters type
} from './generated/api-operations'

// ApiResponse - default, ALL fields required
type PetResponse = ApiResponse<'getPet'>
// { readonly id: string, name: string, tag: string, status: 'available' | ... }

// ApiResponseStrict - strict mode, only readonly/required fields required
type PetResponseStrict = ApiResponseStrict<'getPet'>
// { readonly id: string, name: string, tag?: string, status?: 'available' | ... }
```

> **Transitional note — `Response` vs `StrictResponse` duality:**
> `ApiResponse` (the default) wraps the spec type in `RequireAll<T>`, asserting that the API
> serialises every documented field. This is a stopgap for specs that do not yet encode
> dump-direction `required` explicitly — it may be overly strict if the backend omits optional
> fields. `ApiResponseStrict` is spec-faithful (only `required`/`readonly` fields are required).
>
> Specs stamped with `x-direction-finalized: true` (an OAS extension set by the BE finalize pass)
> already encode presence policy as dump-direction `required`. For those specs `Response` ≡
> `StrictResponse` and `--use-strict-response` is redundant — the codegen will log an advisory.
> In a later major release the duality collapses and the `RequireAll` wrapper is dropped for
> finalized specs.

#### Direction utilities

Three utilities are exported for working with response/request direction transformations:

```typescript
import type { RequireAll, Writable, Mutable } from '@qualisero/sleeptight'

// RequireAll<T> — deep-require all fields (the policy applied by ApiResponse)
type StrictPet = RequireAll<Pet>

// Writable<T> — convert response → request (exclude readonly fields, recurse nested objects/arrays)
type PetRequest = Writable<Pet>

// Mutable<T> — strip readonly modifiers without removing keys (useful for store/copy shapes)
type MutablePet = Mutable<Pet>
```

#### Response-reachable schemas namespace

The generated `api-schemas.ts` exports a `Responses` namespace containing direction-typed aliases for all response-reachable components, with traceability JSDoc:

```typescript
import type { Responses } from './generated/api-schemas'

// Response-reachable schemas are wrapped in RequireAll (same policy as ApiResponse)
// JSDoc shows which operations reference each schema
type AssetDetail = Responses.AssetDetail
```

Bare component aliases (e.g. `export type Asset = components['schemas']['Asset']`) remain for one minor cycle but are deprecated — migrate to `Responses.*` for response-typed access or `Types.<opId>.Request` for request bodies.

### Enums

The CLI generates type-safe enum constants:

```typescript
import { PetStatus } from './generated/api-enums'

// Use enum for intellisense and typo safety
const { data } = api.listPets.useQuery({
  queryParams: { status: PetStatus.Available },
})

// Still works with string literals
const { data } = api.listPets.useQuery({
  queryParams: { status: 'available' }, // also valid
})
```

#### ALL_CAPS enum labels

Pass `--enum-case const` to generate `SCREAMING_SNAKE_CASE` member labels instead of the default PascalCase:

```bash
npx @qualisero/sleeptight openapi.json src/generated --enum-case const
```

```typescript
import { PetStatus } from './generated/api-enums'

// Labels are ALL_CAPS; values sent over the wire are unchanged
const { data } = api.listPets.useQuery({
  queryParams: { status: PetStatus.AVAILABLE }, // value is still 'available'
})
```

Only code-level labels change. The values sent over the wire, the emitted union types, and the runtime library behaviour are all unchanged.

### Value schemas

Pass `--emit-value-schemas` to additionally generate `api-value-schemas.ts`: per-operation request (and, with `all`, response) value constraints as standard JSON Schema data, with shared component schemas in a `schemaDefs` map. Use `resolveSchema` to compose a self-contained schema document for any JSON-Schema tool — validators (AJV 8 with `ajv-formats` registered, or `validateFormats:false`, because `format` keywords are emitted by design), form generators (JSONForms, react-jsonschema-form, vjsf), etc.:

```bash
npx @qualisero/sleeptight ./api/openapi.json ./src/generated --emit-value-schemas all
```

Install the validator in your app (`ajv` and `ajv-formats` are not transitive dependencies of this package): `npm i ajv ajv-formats`. Register `ajv-formats` because emitted schemas carry `format` keywords (`date-time`, `uuid`, …) and AJV 8 throws on unknown formats in its default strict mode; alternatively pass `new Ajv({ validateFormats: false })` to skip format checking entirely.

```typescript
import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import { resolveSchema } from '@qualisero/sleeptight'
import { requestSchemas, schemaDefs } from './generated/api-value-schemas'

const ajv = addFormats(new Ajv())
const validate = ajv.compile(resolveSchema(requestSchemas.createPet, schemaDefs))
validate({ name: 'Fluffy', species: 'cat' }) // true or false, errors in validate.errors
```

Request bodies and responses referenced via `#/components/requestBodies/...` / `#/components/responses/...` are dereferenced one level, and any JSON media type is accepted: exact `application/json` first, then `application/*+json` variants such as `application/vnd.api+json` (parameters like `; charset=utf-8` are allowed). Operations with no extractable JSON schema (e.g. `text/plain` only) are skipped with a codegen warning.

For hand-rolled form rules or tables, `fieldsOf(requestSchemas.createPet, schemaDefs)` returns a flat list of fields with their constraints (`type`, `required`, `enum`, `minLength`, `maxLength`, `minimum`, `maximum`, `format`, `readOnly`, `nullable`).

## Documentation

For detailed guides, see the manual:

- [Getting Started](docs/manual/01-getting-started.md)
- [Queries](docs/manual/02-queries.md)
- [Mutations](docs/manual/03-mutations.md)
- [Axios Configuration](docs/manual/08-axios-configuration.md)
- [Reactive Parameters](docs/manual/04-reactive-parameters.md)
- [File Uploads](docs/manual/05-file-uploads.md)
- [Cache Management](docs/manual/06-cache-management.md)
- [Lazy Queries](docs/manual/07-lazy-queries.md)
- [Global Error Policy](docs/manual/09-error-policy.md)
- [React](docs/manual/10-react.md)

## Migration from openapi-endpoint

`@qualisero/openapi-endpoint` is now `@qualisero/sleeptight`. For a Vue app:

1. **Swap the package.** The package no longer requires `vue` and `@tanstack/vue-query`, so list them in your app's own `package.json`:

   ```bash
   npm uninstall @qualisero/openapi-endpoint
   npm install @qualisero/sleeptight vue @tanstack/vue-query
   ```

2. **Replace the import specifier** in hand-written code, project-wide: `@qualisero/openapi-endpoint` becomes `@qualisero/sleeptight/vue`. The Vue entry re-exports the whole core, so every symbol of the old package root is available there.
3. **Rename the config file**, if you have one: `openapi-codegen.config.json` becomes `sleeptight.config.json`. The content does not change.
4. **Regenerate** and update the script that runs the code generator:

   ```bash
   npx @qualisero/sleeptight <spec> <outdir>
   ```

   Pass `--framework vue` (or set `"framework": "vue"` in the config file) if the framework cannot be detected: neither TanStack adapter resolves from the output directory, or both do.

5. **Rename the command**, if a script calls the bin directly: `openapi-codegen` becomes `sleeptight`.
6. **Replace the literal** `'__openapiEndpoint'`, if your code reads the error-policy stamp from `meta` by that string: the value of `ERROR_POLICY_META_KEY` is now `'__sleeptight'`. Code that uses the constant needs no change.

7. **Check your `QueryClient` defaults**, if it sets `staleTime` or `retry` in `defaultOptions.queries`: since 0.32.0 they apply to the generated hooks. Before, the library's own defaults (one minute, no retry on 4xx) overrode them. See [Default Configuration](./docs/manual/06-cache-management.md#default-configuration).

The existing CLI flags, the generated file names, `createApiClient(axios, queryClient)` and the hook calls do not change.

An npm alias (`"@qualisero/openapi-endpoint": "npm:@qualisero/sleeptight@..."`) does not work: a previously generated `api-client.ts` imports Vue symbols from the package root, which is now framework-free.

## License

MIT
