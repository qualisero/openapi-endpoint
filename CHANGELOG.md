# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.33.0] - 2027-01-01

### Changed

- The minimum `axios` version is 1.22 (was 1.12): earlier 1.x versions are affected by [GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r).
- The publish workflow creates the git tag and the GitHub release from the changelog section.
- **Type-level breaking:** `mutate()` and `mutateAsync()` require `data` when the OpenAPI operation marks its request body as required. `createPet.mutate()` and `createPet.mutate({})` no longer compile; pass `{ data }`. Runtime behaviour is unchanged.

### Fixed

- `data` is accepted (and optional) for an operation whose request body is not marked `required`. It was rejected before.

## [0.32.3] - 2027-01-01

### Changed

- Documentation only: a high-level summary of the package opens the README, the Getting Started guide, the npm description and the CLI help. The documentation site now opens on the README.

## [0.32.2] - 2027-01-01

### Fixed

- `useLazyQuery`: `isEnabled` was always `false`. It is now `true` when the path parameters are resolved, which is what the manual already described: `fetch()` can run.
- `useLazyQuery`: a retry of `fetch()` requests the path the call started with. Before, path parameters that changed between attempts made the retry request the new path and cache it under the old key.
- The published CLI wrote `./openapi-types.js` in three type-only imports of the generated files, unlike the other generated imports. All generated imports are now without a suffix, and the Next.js build test fails when the built CLI's output differs from the fixtures.
- Vue manual: the examples no longer call `useMutation` inside an event handler or a `watch` callback (vue-query warns there and the observer is never disposed), and the upload examples pass strict null checks.

### Changed

- Documentation site: the manual pages are listed by title. Their addresses changed from `documents/01-getting-started.html` to `documents/Getting_Started.html`, and likewise for the other pages.
- React guide: the minimum versions are now checked (React 18.2, `@tanstack/react-query` 5.90.1, `axios` 1.12.0), and the rerender behaviour of the hook result is listed under known limits.

## [0.32.1] - 2027-01-01

### Changed

- Documentation only: the README states the query defaults and their precedence, the Vue manual pages say so and point to the React guide, the React guide covers file uploads and `urlFor()`, and the manual is now published on the documentation site.

## [0.32.0] - 2027-01-01

### Changed

- **Query defaults set on the `QueryClient` now win over the library's.** The library's `staleTime` of one minute and its retry policy (no retry on a 4xx, up to 3 retries otherwise) apply only when `defaultOptions.queries` does not set that option. Before, they overrode the client: a client with `retry: false` still retried, and one with `staleTime: 0` still kept data fresh for a minute. An app whose client sets `staleTime` or `retry` will now refetch and retry as its client says; a client `retry` replaces the whole policy, so `retry: 3` also retries a 404. Pass the option to the hook to keep the old value for one query. `useLazyQuery` keeps `staleTime: Infinity` unless the hook sets it.
- Vue: `defaultQueryClient` no longer sets a 5-minute `staleTime`. It never took effect, so the effective default stays one minute.
- `QueryClientLike` gained `getDefaultOptions()`.

### Fixed

- `axiosOptions.params` passed to `mutate()` / `mutateAsync()` were dropped. They are now merged like the hook-level ones.
- Documentation: the examples of the manual and README are checked against the generated client. Several used call shapes that do not compile or that dropped their options.
- A `POST` mutation whose list path is its own path (for example `POST /pets`) refetched a mounted list twice. It now refetches once.

## [0.31.1] - 2027-01-01

### Changed

- Core JSDoc no longer names a framework. No behaviour change.

## [0.31.0] - 2027-01-01

**This release is breaking.** The package is renamed from `@qualisero/openapi-endpoint` to `@qualisero/sleeptight`, and the Vue composables moved to the `@qualisero/sleeptight/vue` entry.

### Migration

1. Swap the package: `npm uninstall @qualisero/openapi-endpoint`, then `npm install @qualisero/sleeptight vue @tanstack/vue-query`. List `vue` and `@tanstack/vue-query` in your app's own `package.json`: the package no longer requires them.
2. In hand-written code, replace `@qualisero/openapi-endpoint` with `@qualisero/sleeptight/vue` project-wide. The Vue entry re-exports the whole core, so every symbol of the old root is there.
3. Rename `openapi-codegen.config.json` to `sleeptight.config.json`, if you have one. The content does not change.
4. Regenerate with `npx @qualisero/sleeptight <spec> <outdir>` and update the script that runs the code generator. Pass `--framework vue` (or set `"framework": "vue"` in the config file) if detection fails: neither TanStack adapter resolves from the output directory, or both do.

The existing CLI flags, the generated file names, `createApiClient(axios, queryClient)` and the hook calls do not change. An npm alias from the old name does not work, because previously generated clients import Vue symbols from the package root. See also [Migration from openapi-endpoint](https://github.com/qualisero/sleeptight#migration-from-openapi-endpoint).

### Added

- React support: a React adapter for `@tanstack/react-query`, and generated React clients. See the React guide in `docs/manual/10-react.md`.
- Entries `@qualisero/sleeptight/vue` and `@qualisero/sleeptight/react`. Each exports its adapter and everything in the core: import hooks, option and return types, `createApiErrorCaches` and (Vue) `defaultQueryClient` from there.
- CLI option `--framework vue|react`, and the config key `framework` in `options` and per spec. Without it, the framework is detected from which TanStack adapter resolves from the output directory.

### Changed

- **Breaking:** the package is renamed to `@qualisero/sleeptight`.
- **Breaking:** the root entry `@qualisero/sleeptight` is framework-free. It no longer exports the composables, `createApiErrorCaches`, `defaultQueryClient`, the Vue option and return types, or the Vue types (`Ref`, `ComputedRef`, `ShallowRef`, `MaybeRefOrGetter`).
- **Breaking:** the CLI fails, and writes nothing, when no framework is given and it cannot detect exactly one.
- **Breaking:** the config file is now `sleeptight.config.json`. The CLI exits with an error if only `openapi-codegen.config.json` is present.
- **Breaking:** the bin is renamed from `openapi-codegen` to `sleeptight`.
- **Breaking:** the value of `ERROR_POLICY_META_KEY` changes from `'__openapiEndpoint'` to `'__sleeptight'`.
- `@tanstack/vue-query`, `@tanstack/react-query` and `react` are optional peer dependencies. `vue` is no longer a declared peer: with an optional `vue >=3.3` peer, npm 10 fails to install the package in a React app. The Vue adapter still needs Vue 3.3 or higher.
- The second parameter of the generated `createApiClient` is optional and has no default value. Vue behaviour is the same: without it the hooks use `defaultQueryClient`.
- The log prefix of library warnings is now `[sleeptight]`.
- The generated `api-client.ts` imports `./api-operations` without a `.js` suffix: Turbopack (Next.js) cannot resolve the suffixed import to the `.ts` file.

### Removed

- The `@vue/reactivity` peer dependency.

### Fixed

- A mutation response is cached, and its queries invalidated, under the path params the request was sent with. Before, hook-time params that changed while the request was in flight moved the PUT or PATCH response to the new params' cache key.

## [0.30.3] - 2027-01-01

### Changed

- Internal restructuring only: the request, cache and error-policy logic no longer imports Vue or TanStack, and the Vue composables moved to `src/vue/`. Behaviour and public types are unchanged, with one exception: `createApiErrorCaches` now returns the `QueryCache` and `MutationCache` of `@tanstack/vue-query` (subclasses of the `@tanstack/query-core` ones it returned before), so the package no longer imports `@tanstack/query-core`, which it never declared as a dependency.

### Added

- Exported types `QueryClientLike`, `QueryOwnOptions` and `MutationOwnOptions`, the framework-independent building blocks of `EndpointConfig`, `QueryOptions` and `MutationOptions`.

## [0.30.2] - 2027-01-01

### Fixed

- Overlapping mutation calls on one hook with different `pathParams` given at mutate time each use their own URL and cache key. Previously both requests went to the last call's URL and both wrote the last call's cache entry.
- A `listPath` with its own path parameters (e.g. `/users/{userId}/pets`) is now invalidated when those parameters are given at mutate time, not only at hook time.

## [0.30.1] - 2026-12-23

### Fixed

- **Common-suffix enum promotion no longer merges enums with different value sets.** Previously, enums whose names shared a 3+ word suffix were collapsed into one promoted enum carrying the first variant's values, aliasing every operation-specific name to it: aliases for operations with disjoint values (e.g. `'accepted' | 'refused'` vs `'needs_review'`) could not represent valid request values. Promotion now requires an identical (order-sensitive) value set across all affected enums; otherwise the operation-specific names are kept with their truthful values. After regenerating, the promoted short name is no longer exported for such a suffix: import the operation-specific enum instead.

## [0.30.0] - 2026-12-23

### Added

- Every mutation now gets a default mutation key, and `useMutation` accepts a `mutationKey` option to override it. The key is also exposed as `api.someOp.mutationKey`. Only the `api.someOp.mutationKey` property needs a regenerated client. ([#165](https://github.com/qualisero/openapi-endpoint/issues/165))

### Fixed

- Passing `onSuccess` or `onSettled` to `useMutation` no longer replaces the built-in cache handling; your callback now runs after it. Apps that pass `onSuccess` will start seeing the documented cache updates, invalidations and refetches. ([#166](https://github.com/qualisero/openapi-endpoint/issues/166))

## [0.29.0] - 2026-11-30

### Changed

- The code generator now uses `openapi-typesafe` 1.0.0-rc.16 instead of `openapi-typescript`, which is unmaintained and crashes when the project's `typescript` is 7.x. The generated `paths` / `operations` / `components` shape is unchanged. The file header of `openapi-types.ts` and the JSDoc comments on discriminator properties now name `openapi-typesafe`. The dependency is pinned to a release candidate; a later release moves to 1.0.0. ([#163](https://github.com/qualisero/openapi-endpoint/issues/163))
- **Breaking:** the package now declares `engines.node >=22.12.0`. Installs on older Node.js warn, or fail with `engine-strict`.
- The bundled `prettier` dependency now requires 3.10.1 or later. Development tooling is upgraded to ESLint 10, Vitest 5, jsdom 31 and TypeScript 6.

### Fixed

- A schema's own `$defs` is now optional in types generated from OpenAPI 3.1 specs.

## [0.28.2] - 2026-10-07

### Changed

- Normalized `package.json` metadata (`repository.url` uses the `git+https://` form, `bin` path has no `./` prefix) so `npm publish` no longer emits auto-correction warnings. No runtime change.

## [0.28.1] - 2026-10-07

### Fixed

- **Stale GET no longer overwrites a PUT/PATCH response in the cache.** `useMutation` cancelled in-flight queries before sending the request, but a GET on the same key that started _during_ the mutation round trip was left running; when it landed after the response body was written with `setQueryData`, it overwrote the cache with the older body. The mutation now cancels the exact item key again immediately before the write. Guarantee: when the response body is written to the cache, any in-flight GET on the same key is cancelled first, and after `mutateAsync` resolves `useQuery(...).data` for that key equals the response body.
- **TanStack `signal` is forwarded to axios.** `useQuery` and `useLazyQuery.fetch` now pass TanStack's `AbortSignal` to the request, so cancelled queries abort the network call instead of only being discarded client-side. A caller-supplied `axiosOptions.signal` (call-time, then hook-time) keeps priority.

## [0.28.0] - 2026-09-08

### Added

- **`x-direction-finalized` marker detection:** the codegen CLI now reads the root-level `x-direction-finalized: true` OAS extension key. When present, an advisory is logged: presence policy is already spec-side (dump-direction `required` encoded in the spec), `RequireAll` in `ApiResponse` is a no-op over fully-required schemas, and `--use-strict-response` is redundant for that spec. No behaviour change is made in this release; the `Response` / `StrictResponse` collapse for finalized specs is deferred to a later major.
- **`Responses` namespace in `api-schemas.ts`:** codegen now emits `export namespace Responses { ... }` containing one `RequireAll<components['schemas']['X']>` entry per response-reachable component. Reachability is the transitive `$ref` closure seeded from all operation response bodies — never derived from name suffixes. Request-only components are excluded. Enum schemas are not duplicated (they remain in `api-enums.ts`). Each `Responses.*` member carries a `/** Referenced by: opId (response|items) */` JSDoc line listing direct response references.
- **Source JSDoc on `Types.<opId>` members:** when an operation's request or response body directly resolves to a named `$ref`, the generated `Response`, `StrictResponse`, and `Request` type declarations each carry a `Source: components['schemas']['X'] (METHOD /path)` JSDoc suffix. Greppable cross-repo (FE type → BE schema class), doc-only, never part of the type contract.
- **`--default-non-nullable <true|false>` CLI flag** forwarded natively to `openapi-typescript` as `defaultNonNullable`. Default is `true` (current behaviour). The default will flip to `false` in the next major version. Note: `defaultNonNullable: true` is only sound for response types ("the server fills the default"); using it for request bodies (e.g. PATCH groups whose properties carry `default: null`) incorrectly makes those properties non-optional.
- **Config-file mode:** create `openapi-codegen.config.json` in your project root to codegen multiple specs in one invocation. Running `openapi-codegen` with no arguments discovers and uses the config automatically. Passing positional arguments bypasses the config entirely (one-off runs use CLI flags only). The config shape is `{ "options": { shared options }, "specs": [ { "input", "output", per-spec overrides } ] }`. Option values are validated on load: invalid values fail fast instead of silently falling back to defaults. See `--help` for an example.
- `RequireAll<T>`, `Writable<T>`, and `Mutable<T>` are now exported from the package root. Consumers can use these utilities directly instead of hand-rolling equivalents.
  - `RequireAll<T>` — deep-require all fields; the response presence policy applied internally by `ApiResponse`.
  - `Writable<T>` — direction: response shape → request shape. Excludes properties whose `readonly` modifier originates from an OpenAPI `readOnly: true` marker, recursing into nested objects and arrays. Previously shallow (only top-level keys were filtered).
  - `Mutable<T>` — direction: response shape → mutable store shape. Strips all TypeScript `readonly` modifiers without removing keys, recursing into nested objects and arrays (including `readonly` arrays). Replaces hand-rolled `CleanMutable` utilities in consumers.
- `openapi-typescript` is now a direct dependency (was peer-only) so the programmatic API is available without a separate install step for CLI users.

### Changed

- **Transitional docstrings on `Response` and `StrictResponse`:** generated `api-types.ts` now carries multi-line JSDoc on both type aliases explaining the duality, its transitional nature, and when it collapses (`x-direction-finalized: true`).
- `generateTypes` now calls the `openapi-typescript` programmatic API (`openapiTS` + `astToString`) instead of shelling out via `npx openapi-typescript`. Removes the ESLint post-fix step; generated output is byte-equivalent after formatting. The `defaultNonNullable` option and future options are forwarded natively without shell escaping.
- All generated files are now formatted with prettier programmatically during codegen (no separate post-step required). Output is lint-clean by construction: `eslint --no-fix` exits 0 on fresh generated output. `api-value-schemas.ts` output format changed from JSON-style to formatted TypeScript literal — regenerate to pick up the change.
- `prettier` is now a direct dependency so the programmatic formatter is available without a separate install.

### Deprecated

- **Bare `api-schemas.ts` aliases** (`export type X = components['schemas']['X']`): direction-blind aliases are footguns with specs that encode dump-direction `required`. Kept for one minor cycle with `@deprecated` JSDoc naming the replacement (`Responses.X` for response-reachable schemas, `Types.<opId>.Request` for request-only schemas). Will be removed in the next major version. A `Requests` namespace is intentionally absent — request bodies are always operation-shaped.

### Fixed

- **`RequireAll<T>`, `Writable<T>`, and `Mutable<T>` leaf guard:** `unknown`, `null`, `Date`, `Blob`, `File`, and `Function` values inside object types now pass through unchanged instead of being degraded to `{}`. This fixes request body types that contain `additionalProperties: true` or untyped JSON columns — previously `unknown`-valued properties became `{}`, breaking assignment of `null` and other valid values.
- **`Writable<T>` is now deep:** nested `readOnly`-derived `readonly` properties are excluded from generated `Request` types. Previously, `readonly` properties inside nested objects (e.g. a `createdAt` field inside a PATCH group) leaked through into request types.
- **Empty-object sentinel stripped from generated unions:** `openapi-typescript` renders `{ "properties": {} }` (empty-properties schema) as `Record<string, never>`, which appears in generated `anyOf`/`oneOf` union types (e.g. `GroupA | Record<string, never> | null`). The codegen pipeline now strips the sentinel member from all union types in `openapi-types.ts` via a post-generation transform. Standalone `Record<string, never>` assignments (`webhooks`, `$defs` boilerplate) and unions whose only other member is `null`/`undefined` (e.g. index-signature value types) are preserved. Consumers no longer need hand-rolled `CleanGroup`/`Clean` utilities to work around this artifact.
- **`api-schemas.ts` file docstring rewritten:** now explains the direction-typed surface, what `Responses.*` asserts (same policy as `ApiResponse` / `RequireAll`), when to prefer `StrictResponse`, and why there is no `Requests` namespace.

## [0.27.1] - 2026-09-08

### Fixed

- Enum codegen: generated enum objects in `api-enums.ts` now preserve the member order declared in the OpenAPI spec. The deduplication key was built with `enumValues.sort()`, which sorts in place and therefore mutated the array that the writer emits, so every enum came out sorted alphabetically by value: a spec declaring `low`, `medium`, `high` generated `HIGH`, `LOW`, `MEDIUM`, silently destroying semantic ordering for consumers that iterate `Object.values()` / `EnumHelper.values()` (select options, sliders, severity scales). Deduplication is now order-sensitive: enums are merged into a primary plus aliases only when they declare the same values in the same order, so an alias can no longer inherit a different order than its own spec declaration. Regenerate to pick up the corrected order; member order in generated output changes for any spec whose enums are not already alphabetical.

## [0.27.0] - 2026-09-01

### Changed

- Mutations: when a PUT/PATCH response body is written into the cache (`setQueryData`, the default), the exact item query is no longer additionally invalidated. Writing fresh data and immediately marking it stale triggered a redundant GET whose response could race with (and clobber) subsequent mutations. List-path invalidation, `invalidateOperations`, and `refetchEndpoints` are unaffected. Behavior is unchanged whenever the cache update does not happen: `dontUpdateCache: true`, empty response body, POST, and DELETE all invalidate exactly as before. Set `dontUpdateCache: true` to restore invalidation-based refetching (e.g. when the PATCH response is not a full representation of the resource).

## [0.26.1] - 2026-08-28

### Fixed

- Value-schema conversion: `nullable: true` on a typeless, constraint-free schema (e.g. `{readOnly: true, nullable: true}`) no longer produces a vacuous `anyOf` null-union wrap — a typeless schema already accepts null, so the wrap only buried annotations. Emitted value-schemas for such fields change shape; regenerate.
- Value-schema conversion: when a null-union wrap is synthesized (`$ref`/`allOf` + `nullable`), all annotation keywords (`title`, `description`, `default`, `deprecated`, `readOnly`, `writeOnly`, `examples`) are hoisted to the wrapper's top level instead of being buried in a branch, so form tools (JSONForms, RJSF, vjsf) see them. Validation semantics are unchanged.
- `fieldsOf`: null-union `anyOf`/`oneOf` properties (one payload branch plus null-only branches, e.g. `[{$ref: X}, {type: 'null'}]` or marshmallow-style `[{$ref: X}, {type: ['object', 'null']}]`) are now folded into the payload with `nullable: true`, resolving the payload `$ref` (payload sibling keywords win over the definition) and OR-merging `readOnly` across branches. Folding is skipped for genuine sum types (e.g. a `{type: ['string', 'null']}` branch) and for union nodes carrying sibling constraint keywords next to the `anyOf`/`oneOf`. Also covers native OpenAPI 3.1 null-unions passed through conversion.
- `fieldsOf`: an enum containing `null` now sets `nullable: true` on the field.

## [0.26.0] - 2026-08-28

### Added

- `--emit-value-schemas [request|all]` CLI flag: opt-in generation of `api-value-schemas.ts` alongside the existing six files. Emits three exports — `schemaDefs` (transitively-referenced component schemas converted to portable JSON Schema, sorted alphabetically), `requestSchemas` (per-operation request body schema, keyed by operationId), and `responseSchemas` (first 2xx response schema per operation when `all`, otherwise `{}`). Feed the result of `resolveSchema(requestSchemas.op, schemaDefs)` directly to AJV 8 (with `ajv-formats` registered, or `validateFormats:false`, because `format` keywords are emitted by design), JSONForms, react-jsonschema-form, vjsf, etc. Flag absent means zero change to existing outputs (byte-identical).
- New runtime exports `resolveSchema` and `fieldsOf` from the package for consuming emitted artifacts.
- New type exports `ValueSchema`, `ValueSchemaObject`, `SchemaDefs`, and `SchemaField` from the package. `ValueSchema` models standard JSON Schema fully: boolean schemas and tuple-form `items` are accepted anywhere a schema is expected.
- OpenAPI 3.0 → JSON Schema conversion: `nullable: true` becomes `type: [T, "null"]`, boolean `exclusiveMinimum`/`exclusiveMaximum` become numeric, `xml`/`discriminator`/`externalDocs`/`example` are stripped, and `$ref: "#/components/schemas/X"` is rewritten to `$ref: "#/$defs/X"`. Conversion also recurses into `$defs` and `definitions` members. OpenAPI 3.1 schemas pass through unchanged.
- Entry-local `$defs` support: an operation schema carrying its own `$defs` (e.g. an OpenAPI 3.1 inline body) is merged with the shared `schemaDefs` map by `resolveSchema` instead of clobbering it, with entry-local names shadowing shared ones (a name collision also emits a codegen warning). Entry-local names no longer trigger the dangling-`$ref` warning.
- JSON media-type widening and one-level `$ref` dereferencing across all generators: request bodies and responses referenced via `#/components/requestBodies/X` / `#/components/responses/X` are resolved one level, and schemas are extracted from any JSON media type — exact `application/json` first, else the first `application/*+json` variant in document order (parameters like `; charset=utf-8` allowed). Applies to value-schema emission and operation/enum extraction. The type-level `ApiRequest` / response-data helpers accept the same media-type keys, with exact `application/json` taking priority; multiple `+json` variants resolve to a union of their body types, since key order is not observable at the type level.
- Codegen warnings for skipped operations: a `requestBody` (or, in `all` mode, a 2xx response with content) with no extractable JSON schema (e.g. `text/plain` only) now prints a warning instead of being silently skipped.
- CLI argument validation: invalid `--emit-value-schemas` values (anything other than `request`/`all`) and unknown options now exit 1 with an error instead of being silently accepted or ignored; `--use-strict-response` no longer consumes a following option token as its value.
- `fieldsOf`: inline sibling `properties` win over colliding `allOf` branch properties (the local refinement is the narrower definition).

## [0.25.1] - 2026-08-27

### Fixed

- Schema alias collision detection: when two non-enum schemas in a spec resolve to the same exported alias after schema-suffix removal and reserved-name suffixing (e.g. both `Error` and `ErrorSchema` → `ErrorSchema`), codegen now aborts with exit 1 and an explicit error naming both schema names and the conflicting alias. Previously the generator emitted duplicate `export type ErrorSchema` statements, producing invalid TypeScript.
- Fixture files `api-operations.ts`, `api-schemas.ts`, and `api-types.ts` incorrectly imported `'./openapi-types.js'` (a `.js` suffix the CLI never emits). Fixtures are now byte-equal to real CLI output.

### Changed

- CI `build` job now runs `npm run types:test` after `npm run build` so `tests/typing/**` type assertions are enforced on every push.
- Added integration test asserting the six generated fixture files are byte-equal to CLI output (after prettier), preventing hand-patched fixtures from masking generator regressions.

## [0.25.0] - 2026-08-27

### Added

- Client-level error policy via `createApiErrorCaches`: build your `QueryClient`'s `queryCache` and `mutationCache` from it and pass an `onError` callback that fires **once per logical failure, after retries, and never swallows the rejection** — the right place for a global error banner. The callback receives the error plus the operation's `operationId`, `path`, `method`, and whether it was a query or mutation.
- `skipGlobalError` per-call opt-out on `useQuery` and `useMutation`: `true` always suppresses the global `onError` policy for that call; a predicate (typed to the operation's error body) suppresses it selectively (e.g. only on 409). The promise rejects either way — this controls the global side-effect only.
- Typed error channel: `error.value` is now `AxiosError<TError>` carrying the operation's declared error payload (4xx/5xx/`default` JSON bodies), so `error.value?.response?.data?.errors` is fully typed with no casts. Generated `api-operations.ts` exports `ApiErrorData<Op>` and `ApiError<Op>` helpers.
- `operationId` in the generated endpoint config, enabling the error policy's operation context.

### Changed

- Error type widens from `Error` to `AxiosError<TError>` (default `unknown`) across query/mutation options and return values. `error.value.message` still works (`AxiosError` extends `Error`), but code annotated `: Error` may need updating.
- Reserved schema names (e.g. a schema literally named `Error`) are now emitted with a `Schema` suffix in `api-schemas.ts` (e.g. `ErrorSchema`) so they don't shadow the global `Error`. The original name remains reachable via `components['schemas']['Error']`.

### Deprecated

- `errorHandler` query option: it swallows the error unless it rethrows, and fires per retry attempt. Use the client-level `onError` policy from `createApiErrorCaches` instead, which observes without swallowing and fires once per logical failure.

### Fixed

- `useEndpointLazyQuery`'s `fetch()` now applies the standard no-retry-on-4xx policy. Previously the lazy fetch inherited the `QueryClient`'s default retry, so a 404 could be retried three times.
- Deprecated `errorHandler` swallow path now resolves the query with `null` instead of triggering TanStack v5's "Query data cannot be undefined" error state. Queries that use a swallowing `errorHandler` will have `data.value === null` (previously they entered an error state).
- Generated `api-enums.ts` no longer emits self-alias declarations (`export const X = X`) when a promoted common-suffix enum name coincidentally matches one of its own aliases, which would produce `TS2451` "Cannot redeclare block-scoped variable" errors in the generated output.
- Caller-supplied `meta` that is a Vue `ref` is now unwrapped before merging with the error-policy identity stamp. Previously the ref's internals (`__v_isRef`, `_value`, …) were spread into `meta` instead of its value.
- `ApiErrorData` now resolves error bodies for operations whose status keys are quoted numeric strings (e.g. `'404'`), in addition to the unquoted numeric keys `openapi-typescript` emits.

## [0.24.0] - 2026-07-22

### Added

- `--enum-case <pascal|const>` CLI flag to select the casing style for generated enum member labels. Default is `pascal` (existing behaviour). `const` produces `ALL_CAPS` / `SCREAMING_SNAKE_CASE` labels (e.g. `PetStatus.AVAILABLE`, `PetStatus.IN_PROGRESS`). Only code-level labels change; the values sent over the wire are completely unaffected.

### Changed

- Enum label collisions now abort codegen with an explicit error instead of producing broken or lossy output. A collision occurs when two distinct spec values map to the same generated label (e.g. `available` and `Available` both yielding `Available`). This is a behaviour change for any spec that contains such ambiguous enum values on the default `pascal` path: previously one value was silently dropped or the generated TypeScript contained a duplicate property (TS error 1117 in strict mode); now codegen exits 1 with a message naming the colliding values and the context. Fix by de-duplicating the values in the spec.

## [0.23.1] - 2026-07-18

### Fixed

- `serialize: true` scope id now tracks reactive hook-time path params. Previously the id was frozen at hook setup, so two hooks converging on the same resource after a reactive param change could run concurrently instead of queueing.

## [0.23.0] - 2026-07-18

### Added

- `serialize` option on `useMutation` for first-class serialised (queued) mutations. `serialize: true` derives an automatic scope id from the operation's resolved path so mutations targeting the same resource queue in submission order; a string uses a literal scope id (used verbatim, including `''`) for cross-operation queueing. Maps to TanStack Query v5 `scope`; an explicit `scope` always takes precedence.

## [0.22.0] - 2026-05-27

### Added

- `buildUrl(baseURL, path, pathParams?, queryParams?)` utility for building request URLs without executing a fetch. Exported from the package index.
- `urlFor()` method on every generated query operation (`api.opName.urlFor(pathParams?, queryParams?)`) that returns a plain URL string. Useful for `<img :src>`, anchor `href`, `window.open`, etc. Only flat scalar query params are supported; mutation operations do not get `urlFor`.

## [0.21.5] - 2026-05-26

### Fixed

- DELETE mutation no longer triggers spurious GET refetch by skipping item-level cache invalidation
- List path invalidation still runs as expected after DELETE

## [0.21.4] - 2026-05-26

### Fixed

- DELETE mutation no longer triggers spurious GET refetch by skipping item-level cache invalidation
- List path invalidation still runs as expected after DELETE

## [0.21.3] - 2026-03-26

### Fixed

- Skip enum schemas in `api-schemas.ts` type exports (they're already exported as runtime objects in `api-enums.ts`)

## [0.21.2] - 2026-03-26

### Fixed

- Enum schemas defined in `components.schemas` are now exported directly with their original names as primary, while operation-specific generated names become aliases

## [0.21.1] - 2026-03-15

### Added

- `responseHeaders` shallowRef on `QueryReturn` and `LazyQueryReturn` — exposes response headers (e.g. `X-Pagination`) from the last successful query
- `ShallowRef` is now re-exported from the package entry point

## [0.20.1] - 2026-03-09

### Fixed

- `api-schemas.ts` no longer emits `import type { components }` when there are no schemas, eliminating a spurious unused-import lint warning

## [0.20.0] - 2026-03-05

### Fixed

- Fixed duplicate enum member names when enum values start with numbers (e.g., '0', '0.1', '0.2')
  - Previously would generate duplicate keys like `_Char48` for all values starting with '0'
  - Now generates unique keys: `_0`, `_0_1`, `_0_2`, etc.
  - Also fixes handling of special characters in enum values (e.g., '@', '#', '!', etc.)

## [0.19.1] - 2026-03-02

### Fixed

- `RequireAll` type now recursively processes arrays to make all array elements required

## [0.19.0] - 2026-03-02

### Changed

- **BREAKING**: Complete semantic overhaul of response types based on correct understanding
  - ALL responses (GET, POST, PUT, PATCH, DELETE) now use the SAME type - no distinction between query and mutation responses
  - `ApiResponse` (default): Makes ALL fields required for all endpoint responses - assumes server always returns all fields
  - New `ApiResponseStrict` (opt-in via `--use-strict-response`): Only marks fields as required if they are readonly OR marked as required in OpenAPI spec
  - `readonly` modifier ONLY affects request bodies (mutations), NOT response types
  - Request bodies always exclude readonly fields (client cannot set them) regardless of mode

### Removed

- **BREAKING**: `ApiResponseSafe` type removed (was based on incorrect understanding of requirements)
- **BREAKING**: `--use-query-safe-response` CLI flag removed

### Added

- `--use-strict-response` CLI flag to use `ApiResponseStrict` for all responses (defaults to `false`)
- `ApiResponseStrict` type for strict OpenAPI spec adherence (only readonly/required fields are required)
- `RequireReadonlyOrRequired<T>` type helper for strict mode
- Comprehensive documentation of new response type semantics

### Migration

1. Replace `ApiResponseSafe` with `ApiResponse` (default behavior) or `ApiResponseStrict` (strict mode)
2. Remove `--use-query-safe-response` flag usage - use `--use-strict-response` if you need strict mode
3. Understand that ALL responses now use the same type - no query vs mutation distinction
4. Note that `readonly` only affects what you POST (request bodies), not what API returns (responses)

## [0.18.3] - 2026-02-27

### Fixed

- Added type assertion for `pathItem` in test to fix TypeScript error

## [0.18.2] - 2026-02-26

### Fixed

- Enum extraction now detects enums referenced via `$ref` to `components.schemas`, not just inline enums

## [0.18.1] - 2026-02-26

### Fixed

- Removed unused `LazyQueryFetchOptions` import from generated code to fix ESLint warning

## [0.18.0] - 2026-02-26

### Added

- **Lazy queries** — New `useLazyQuery` hook for imperative query execution
  - `fetch(options)` method executes queries on demand with params passed at call time
  - `useLazyQuery()` on every generated query operation (no-path and with-path)
  - No auto-fire on mount or param change — full control over request timing
  - Cache sharing with `useQuery` — both composables share same cache entry
  - Default `staleTime: Infinity` — execute only when explicitly called
  - New types: `LazyQueryReturn<TResponse, TPathParams, TQueryParams>`, `LazyQueryFetchOptions<TQueryParams>`
  - Export: `useEndpointLazyQuery` from package

### Changed

- **Type safety** — Reverted `queryParams?: ReactiveOr<TQueryParams | undefined>` to `ReactiveOr<TQueryParams>`
  - The `| undefined` type relaxation from 0.17.1 is superseded by `useLazyQuery`
  - Required query params must be provided; TypeScript enforces this at compile time
  - This is a breaking change for code that adopted the 0.17.1 pattern (but that version was not released)

### Documentation

- Added [Lazy Queries guide](./docs/manual/07-lazy-queries.md) with comprehensive examples
- Updated [Queries guide](./docs/manual/02-queries.md) with lazy query overview
- Updated [Reactive Parameters guide](./docs/manual/04-reactive-parameters.md) with lazy query patterns

## [0.17.0] - 2025-02-25

### Added

- **Deferred path parameters for mutations** — Create mutations without path params at hook time, then provide them at call time via `mutateAsync({ pathParams: { ... } })`
  - New third overload for `_UseMutation`: `(pathParams?: undefined | null, options?) => MutationReturn<...>`
  - Enables pattern: `const mutation = api.updatePet.useMutation()` then `await mutation.mutateAsync({ data, pathParams: { petId } })`
  - Supports providing mutation options without path params: `useMutation(undefined, { invalidateOperations: ... })`
  - Useful when path params loaded asynchronously or mutation used across different items

### Changed

- **Type improvements** — `QueryReturn` now extends TanStack's `UseQueryReturnType<T, Error>` instead of manually redeclaring fields
  - Removed manual field declarations for `refetch`, `isPending`, `isLoading`, `isSuccess`, `isError`, `error`
  - Now inherits all TanStack fields: `status`, `isFetching`, `fetchStatus`, `isStale`, etc.
  - `refetch()` return type is now `Promise<QueryObserverResult<T, E>>` (was incorrectly `Promise<void>`)

### Changed

- **Breaking change (minor)**: `refetch()` return type is more specific
  - Old: `Promise<void>` (incorrect)
  - New: `Promise<QueryObserverResult<T, E>>` (accurate to TanStack)
  - Most calling code unaffected (just `await query.refetch()`)
  - Only breaks explicit `Promise<void>` type annotations (which were incorrect)

### Fixed

- `QueryReturn.isEnabled` now explicitly overrides TanStack's version to add path-parameter validation
  - TanStack's `isEnabled` only tracks the `enabled` option
  - Ours also gates on whether path params are fully resolved
- Removed duplicate `refetchEndpoints` spreading in mutation `onSuccess` callback
- Removed unused type imports (`Ref`, `UseQueryReturnType`, `Refetchable`) for cleaner linting

### Documentation

- Added comprehensive examples for deferred path parameters in mutations
- Clarified that mutations DO support reactive path params (`ref`, `computed`, getter functions)
  - Key difference from queries: mutations don't auto-execute when params change
  - Updated examples to use `computed(() => ({ petId: ... }))` instead of incorrect `{ petId: ref }`
- Added section on using cache options with deferred path params
- Updated all JSDoc comments to document the new third overload

## [0.16.0] - 2025-02-24

### Added

- Query return types test suite with 67 tests for end-to-end type verification
- Compile-time type compatibility checks for `refetch()`, `data`, error states
- Bidirectional type checks to verify inferred types match expected OpenAPI types

### Changed

- **QueryReturn** now extends `Omit<UseQueryReturnType, 'data' | 'isEnabled'>` plus custom fields
  - Inherits `refetch`, `isPending`, `isLoading`, `isSuccess`, `isError`, `error` from TanStack
  - Custom `data` field as `ComputedRef<TResponse | undefined>` instead of TanStack's `Ref<TData | undefined>`
  - Custom `isEnabled` that gates on path param resolution + TanStack's `enabled` option
- **Refetchable** interface updated: `refetch` return type changed to `Promise<unknown>` for compatibility

### Fixed

- Stale internal type cast in `openapi-mutation.ts`: removed `{ refetch: () => Promise<void> }[]` in favor of `Refetchable[]`
- Resolved 4 Copilot review comments on typing and documentation

### Removed

- Unused type import `UseQueryReturnType` from test file
- Redundant type casts and annotations that are now properly inferred

## [0.15.0] - 2026-02-24

### Changed

- **BREAKING**: Removed `QueryClientLike` interface - use `QueryClient` directly
  - `createApiClient()` now accepts `QueryClient` from `@tanstack/vue-query` instead of `QueryClientLike`
  - Eliminates need for type casts like `as any` when creating API clients
  - Improved TypeScript autocomplete and error messages
  - Internal casts removed from `openapi-query.ts` and `openapi-mutation.ts`

### Removed

- `QueryClientLike` interface from public API exports
- Internal `as QueryClient` type casts

### Added

- Comprehensive typing and regression tests to prevent `QueryClient` casting issues
  - Runtime tests in `tests/bugfix/queryclient-no-cast.test.ts` (5 tests)
  - Type compatibility tests in `tests/bugfix/queryclient-types.test.ts` (3 tests)

### Migration

1. Remove any `as any` or `as QueryClient` type casts when calling `createApiClient`
2. Regenerate API clients to get updated type signatures
3. If using `QueryClientLike` type directly, replace with `QueryClient` from `@tanstack/vue-query`

## [0.14.0] - 2026-02-24

### Changed

- **BREAKING**: Simplified API client initialization with `createApiClient()` factory
  - Removed two-argument `useOpenApi(config, operationConfig)` function
  - New API: `createApiClient(axios, queryClient?)`
  - No need for `operationConfig` - configuration is embedded in generated code
  - See updated README.md and documentation for migration guide

### Removed

- `operationConfig` parameter from API initialization
- `openapi-typed-operations.ts` file generation (replaced by `api-client.ts`)
- Two-argument `useOpenApi` overload

### Added

- `api-client.ts` generated file with `createApiClient()` factory
- Operation namespace pattern: `api.getPet.useQuery()`, `api.createPet.useMutation()`
- Embedded per-operation configuration in generated code
- Simplified type extraction helpers

## [0.13.2] - 2026-02-19

### Changed

- Simplified type API with improved overloads for path parameters
- Added `HasExcessPathParams` type for stricter path parameter validation
- Added `NoPathParams` and `WithPathParams` types for better type inference

### Removed

- **`useEndpoint` function removed** — Use `useQuery`/`useMutation` directly instead
- **`queryClient` export removed** — No longer part of public API
- **Internal exports removed** — `useEndpointQuery`, `useEndpointMutation` no longer exported from index

## [0.13.1] - 2025-02-16

### Changed

- Updated docs/examples to use OperationId constants and correct query keys derived from paths.
- Replaced deprecated `cacheTime` examples with `gcTime` in manual docs.

## [0.13.0] - 2025-02-13

### Changed

- **BREAKING**: Renamed type helpers to shorter, more intuitive names:
  - `GetResponseData<Ops, Op>` → `ApiResponse<Op>` (simplified usage with OpType)
  - `GetRequestBody<Ops, Op>` → `ApiRequest<Op>`
  - `GetPathParameters<Ops, Op>` → `ApiPathParams<Op>`
  - `GetQueryParameters<Ops, Op>` → `ApiQueryParams<Op>`
  - Old names removed entirely (no backward compatibility aliases)
- **BREAKING**: `ApiResponse` made ALL fields required regardless of `required` status in OpenAPI schema
  - All response fields required - no null checks needed
  - Added `ApiResponseSafe` for opt-out: only readonly fields required, others preserve optional status
  - **NOTE**: This implementation was based on incorrect understanding - see v0.19.0 for corrected semantics
- **BREAKING**: Made `isQueryMethod` and `isMutationMethod` internal (not exported from public API)
- Removed `types-documentation.ts` - type documentation now inline in `types.ts`
- Simplified `index.ts` exports - all public types exported directly from `types.ts`
- Added inline JSDoc to `QQueryOptions` and `QMutationOptions` properties for better intellisense
- Updated CLI to generate simplified type aliases using new names

### Added

- `ApiResponseSafe<Op>` type for unreliable backends - only readonly fields required, others optional
  - **NOTE**: Removed in v0.19.0 due to incorrect semantics

### Removed

- `types-documentation.ts` — redundant JSDoc-enhanced re-exports
- Unused `OperationId` type alias from `types.ts`
- Direct `components` and `operations` type access from tests and examples

## [0.12.0] - 2025-11-22

### Added

- Auto-generation of operation IDs for OpenAPI endpoints without explicit operationIds
- Intelligent operation ID generation with customizable path prefix stripping (default `/api`)
- Snake_case to camelCase conversion within path segments for clean operation IDs
- File extension detection for appropriate prefix selection (`get` for files vs `list` for collections)
- Period-to-PascalCase conversion in operation ID generation
- Automatic collision detection and resolution for duplicate operation IDs with path parameter disambiguation
- Comprehensive test suite with 258 tests covering all operation ID generation scenarios

### Changed

- CLI code generation now preprocesses OpenAPI specs to add missing operation IDs before type generation
- `openapi-typescript` moved from devDependencies to peerDependencies for better consumer compatibility

## [0.11.0] - 2025-11-20

### Added

- Reactive query parameters with automatic refetch support - query parameters can now be reactive using `ref`, `computed`, or function-based values
- Type-safe query parameters extracted from OpenAPI specification via new `GetQueryParameters` type
- `queryParams` option for `useQuery`, `useMutation`, and `useEndpoint` methods with full reactivity support
- Automatic TanStack Query key generation that includes query params to trigger refetch on changes
- Comprehensive test suite with 383 lines of tests covering reactive query parameters functionality
- Documentation and examples for reactive query parameters in README

### Changed

- Query parameters are now included in TanStack Query keys for automatic cache invalidation and refetch
- Enhanced type definitions with `GetQueryParameters` type for compile-time query parameter validation

## [0.10.1] - 2025-10-28

### Fixed

- TypeScript error when using custom axios properties in axiosOptions - now supports properties like `manualErrorHandling` and `handledByAxios` through module augmentation

## [0.10.0] - 2025-10-28

### Added

- Exposed `pathParams` property in endpoint returns for debugging and introspection of current path parameter values
- Comprehensive test suite for reactive path parameters with 8 new test cases covering all pathParams types

### Fixed

- Reactive path parameters for function-based pathParams - functions passed as pathParams now properly track reactive dependencies
- Consistent reactive patterns across query and mutation composables for improved reliability

### Changed

- Enhanced `getParamsOptionsFrom` utility to properly recognize functions as pathParams instead of options
- Improved reactivity handling with consistent `toValue()` usage within computed functions

## [0.9.0] - 2025-10-13

### Changed

- **BREAKING**: Modified `mutationFn` to return Promise instead of extracting `data` for better TanStack Query compatibility
- **BREAKING**: Mutation `data` property now returns `AxiosResponse<T>` instead of `T` directly - access response data via `mutation.data.data`
- **BREAKING**: Error handling for mutations must now use `.catch()` on `mutateAsync()` instead of `errorHandler` option

### Removed

- **BREAKING**: Removed `errorHandler` option from mutation configurations (kept for queries)
- **BREAKING**: Removed `errorHandler` parameter from `QMutationVars` and `QMutationOptions` types

### Fixed

- Improved mutation compatibility with TanStack Query's expected patterns and error handling

## [0.8.0] - 2025-10-13

### Added

- Per-mutation axios options and error handler overrides for `mutate` and `mutateAsync` calls
- Support for passing `axiosOptions` directly to mutation calls with proper merging of setup and per-call options
- Support for passing `errorHandler` directly to mutation calls that overrides setup-time error handlers
- Enhanced `QMutationVars` type with optional `axiosOptions` and `errorHandler` fields for type-safe overrides

### Changed

- Extended mutation implementation to merge setup-time and per-call axios configuration options
- Updated JSDoc documentation to reflect new per-mutation override capabilities

## [0.7.0] - 2025-10-13

### Added

- Multipart/form-data support for file upload endpoints
- Type-safe file upload operations alongside existing JSON API support
- `FormData` as valid input type for multipart endpoints with `Writable<Body> | FormData` typing
- Comprehensive test suite for multipart functionality with 11 new test cases

### Changed

- Enhanced `GetRequestBody` type to handle both `application/json` and `multipart/form-data` content types
- Extended toy OpenAPI specification with `uploadPetPic` endpoint demonstrating multipart usage

## [0.6.0] - 2025-10-11

### Added

- Advanced usage examples in README demonstrating automatic operation type detection with `api.useEndpoint`
- Comprehensive cache management and refetching control documentation with practical examples
- Reactive parameter handling examples showing query chaining and conditional enabling
- JSDoc documentation generation with GitHub Pages deployment (`npm run docs`, `npm run docs:publish`)
- Comprehensive test suite for advanced usage patterns (187 total tests)

### Changed

- Enhanced README with detailed "Advanced Usage" section covering real-world scenarios
- Improved development workflow with JSDoc generation integrated into documentation updates
- Updated ESLint configuration to exclude generated documentation files

### Fixed

- Cache management logic in mutations - corrected `dontUpdateCache` and `dontInvalidate` flag handling

## [0.5.0] - 2025-10-11

### Added

- Comprehensive test coverage for TanStack Query and Axios options with 176 total tests
- TypeScript compilation error validation tests to ensure type safety at compile time
- Advanced Axios configuration tests covering request/response transformation, timeout, proxy, authentication
- TanStack Query-specific tests for retry behavior, cache invalidation, data transformation and meta configuration
- Error handler tests for both queries and mutations with async support

### Changed

- Improved code clarity by consolidating imports, extracting shared constants, and removing dead code
- Streamlined type definitions with better organization and reduced complexity
- Enhanced mutation parameter handling to support operations without request bodies

### Fixed

- DELETE operation support - mutations without request bodies now work correctly without requiring `data` parameter
- Type safety for operations with optional request bodies - `data` parameter is now properly optional when not needed

## [0.4.0] - 2025-01-11

### Added

- Comprehensive JSDoc documentation for all `useOpenApi` methods (`useQuery`, `useMutation`, `useEndpoint`)
- New npm scripts: `dev` (test watcher), `check` (comprehensive validation), and `fix` (auto-format and lint)
- Enhanced CLI code generation with streamlined operations format

### Changed

- **Streamlined operations format**: CLI now generates `openapi-typed-operations.ts` with unified metadata and types
- **Improved API structure**: Consolidated API through unified `useOpenApi` composable
- **Enhanced type safety**: Removed type-unsafe string literals in favor of proper `OperationId` usage
- **Updated test suite**: All tests now use the new streamlined operations format
- **Better developer experience**: Simplified setup with improved documentation and workflow scripts

### Fixed

- Type safety issues with operation ID usage throughout codebase
- Removed unnecessary empty objects from API calls

## [0.3.5] - 2024-10-10

### Fixed

- Vue Query options type support for `api.useQuery()` and `api.useMutation()` methods
- TypeScript compilation errors when using options like `staleTime`, `retry`, and `refetchOnWindowFocus`

## [0.3.4] - 2024-10-10

### Changed

- Improved CHANGELOG format to be more concise and focus on user-facing changes
- Updated version bump guidelines to clarify when to use minor vs patch versions
- Enhanced CHANGELOG update rules to emphasize brevity for patch versions

## [0.3.3] - 2024-10-10

### Changed

- Enforced mandatory formatting and linting after every code change
- Updated development workflow requirements for code quality consistency

## [0.3.2] - 2024-10-10

### Added

- `errorHandler` option for custom error processing in queries and mutations
- Support for error recovery patterns with optional return values

### Changed

- **BREAKING**: Error handlers now control error propagation behavior
- Enhanced error handling with try-catch blocks in query and mutation functions

## [0.3.1] - 2024-10-10

### Fixed

- `axiosOptions` not being passed to axios interceptors in `useEndpoint` calls
- Options parameter detection in `useEndpoint` function

### Added

- Integration tests for `axiosOptions` functionality

## [0.2.0] - 2024-10-07

### Added

- ESLint and Prettier configuration for code quality
- GitHub Actions CI workflow
- Linting and formatting npm scripts

### Changed

- Applied consistent code formatting across all source files

## [0.1.0] - 2024-10-06

### Added

- Initial release of Vue OpenAPI Query library
- Type-safe OpenAPI integration for Vue Query (TanStack Query)
- CLI tool for generating TypeScript types from OpenAPI specifications
- Support for query operations (GET requests) with Vue composables
- Support for mutation operations (POST/PUT/PATCH/DELETE) with Vue composables
- Automatic path parameter resolution and validation
- Built-in cache management and query invalidation
- Full TypeScript support with strict typing
