import type { EndpointConfig } from './types'

// Stable operation identity: operationId, or "METHOD /path" when absent
export function operationIdentity(config: EndpointConfig): string {
  return config.operationId ?? `${config.method} ${config.path}`
}

// Helper to resolve path parameters in a URL path
export function resolvePath(path: string, pathParams?: Record<string, string | number | undefined> | null): string {
  if (!pathParams) return path

  let resolvedPath = path
  Object.entries(pathParams).forEach(([key, value]) => {
    if (value !== null && value !== undefined) {
      resolvedPath = resolvedPath.replace(`{${key}}`, String(value))
    }
  })

  return resolvedPath
}

// Helper to check if all required path parameters are provided
export function isPathResolved(path: string): boolean {
  return !/{[^}]+}/.test(path)
}

// Helper to generate query key from resolved path
export function generateQueryKey(resolvedPath: string): string[] {
  return resolvedPath.split('/').filter((segment) => segment.length > 0)
}

// Query key of an operation: the path segments, then the query params when there are any
export function operationQueryKey<QueryParams extends Record<string, unknown>>(
  resolvedPath: string,
  queryParams?: QueryParams | null,
): string[] | (string | QueryParams)[] {
  const baseKey = generateQueryKey(resolvedPath)
  return queryParams && Object.keys(queryParams).length > 0 ? [...baseKey, queryParams] : baseKey
}

/**
 * A resolved operation: plain values, no reactivity.
 */
export interface ResolvedOperationValues<PathParams, QueryParams> {
  pathParams: PathParams
  resolvedPath: string
  queryParams: QueryParams
  queryKey: string[] | (string | QueryParams)[]
  /** Whether the path is fully resolved (all params provided) */
  isResolved: boolean
}

/**
 * Resolve an operation's path, query params and query key from plain values.
 * The query params are appended to the query key when there are any.
 */
export function resolveOperation<
  PathParams extends Record<string, string | number | undefined> = Record<string, never>,
  QueryParams extends Record<string, unknown> = Record<string, never>,
>(
  path: string,
  pathParams: PathParams | null | undefined,
  queryParams?: QueryParams | null,
): ResolvedOperationValues<PathParams, QueryParams> {
  const allPathParams = pathParams || ({} as PathParams)
  const resolvedPath = resolvePath(path, allPathParams)
  const allQueryParams = (queryParams || {}) as QueryParams
  return {
    pathParams: allPathParams,
    resolvedPath,
    queryParams: allQueryParams,
    queryKey: operationQueryKey(resolvedPath, allQueryParams),
    isResolved: isPathResolved(resolvedPath),
  }
}

/**
 * Build a full URL string from a baseURL, an OpenAPI path template,
 * optional path parameters, and optional query parameters.
 *
 * Intended for use-cases where a URL string is needed directly —
 * e.g. <img :src="api.getFile.urlFor({ id })" /> — without executing a fetch.
 *
 * NOTE: Only flat scalar query params (string | number | boolean) are supported.
 *
 * @param baseURL    - The axios instance baseURL. Read at call time.
 * @param path       - OpenAPI path template (e.g. "/v3/document/asset/{id}/file")
 * @param pathParams - Values to substitute into the path template
 * @param queryParams - Key/value pairs to append as query string (undefined/null values are omitted)
 */
export function buildUrl(
  baseURL: string | undefined,
  path: string,
  pathParams?: Record<string, string | number | undefined> | null,
  queryParams?: Record<string, unknown> | null,
): string {
  const base = (baseURL ?? '').replace(/\/$/, '')
  const resolvedPath = resolvePath(path, pathParams)
  let url = base + resolvedPath
  if (queryParams) {
    const pairs = Object.entries(queryParams)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    if (pairs.length > 0) url += '?' + pairs.join('&')
  }
  return url
}
