// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from 'vitest'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { spawnSync } from 'child_process'
import { runCli } from '../helpers/run-cli'

describe('CLI Integration Tests', () => {
  const testOutputDir = '/tmp/openapi-test-output'
  const toySpecPath = path.join(process.cwd(), 'tests/fixtures/toy-openapi.json')

  beforeEach(() => {
    // Clean up any existing test output
    if (fs.existsSync(testOutputDir)) {
      fs.rmSync(testOutputDir, { recursive: true, force: true })
    }
  })

  afterEach(() => {
    // Clean up test output
    if (fs.existsSync(testOutputDir)) {
      fs.rmSync(testOutputDir, { recursive: true, force: true })
    }
  })

  describe('File generation from toy OpenAPI spec', () => {
    it('should validate toy OpenAPI spec structure', () => {
      expect(fs.existsSync(toySpecPath)).toBe(true)

      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      expect(spec).toHaveProperty('openapi')
      expect(spec).toHaveProperty('info')
      expect(spec).toHaveProperty('paths')
      expect(spec.openapi).toBe('3.0.3')
      expect(spec.info.title).toBe('Pet Store API')
    })

    it('should have correct operations in toy spec', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      const operations = []

      // Extract all operation IDs
      for (const [_pathUrl, pathItem] of Object.entries(spec.paths)) {
        for (const [_method, operation] of Object.entries(pathItem as any)) {
          if (operation && typeof operation === 'object' && 'operationId' in operation) {
            operations.push(operation.operationId)
          }
        }
      }

      expect(operations.sort()).toEqual([
        'createPet',
        'deletePet',
        'getPet',
        'listPets',
        'listUserPets',
        'searchPets',
        'updatePet',
        'uploadPetPic',
      ])
    })

    it('should validate operation methods and paths', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      // Validate specific operations
      expect(spec.paths['/pets']).toHaveProperty('get')
      expect(spec.paths['/pets']).toHaveProperty('post')
      expect(spec.paths['/pets'].get.operationId).toBe('listPets')
      expect(spec.paths['/pets'].post.operationId).toBe('createPet')

      expect(spec.paths['/pets/{petId}']).toHaveProperty('get')
      expect(spec.paths['/pets/{petId}']).toHaveProperty('put')
      expect(spec.paths['/pets/{petId}']).toHaveProperty('delete')
      expect(spec.paths['/pets/{petId}'].get.operationId).toBe('getPet')
      expect(spec.paths['/pets/{petId}'].put.operationId).toBe('updatePet')
      expect(spec.paths['/pets/{petId}'].delete.operationId).toBe('deletePet')

      expect(spec.paths['/users/{userId}/pets']).toHaveProperty('get')
      expect(spec.paths['/users/{userId}/pets'].get.operationId).toBe('listUserPets')
    })

    it('should validate parameter definitions', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      // Check petId parameter in GET /pets/{petId}
      const getPetOp = spec.paths['/pets/{petId}'].get
      expect(getPetOp.parameters).toHaveLength(1)
      expect(getPetOp.parameters[0].name).toBe('petId')
      expect(getPetOp.parameters[0].in).toBe('path')
      expect(getPetOp.parameters[0].required).toBe(true)

      // Check userId parameter in GET /users/{userId}/pets
      const listUserPetsOp = spec.paths['/users/{userId}/pets'].get
      expect(listUserPetsOp.parameters).toHaveLength(1)
      expect(listUserPetsOp.parameters[0].name).toBe('userId')
      expect(listUserPetsOp.parameters[0].in).toBe('path')
      expect(listUserPetsOp.parameters[0].required).toBe(true)
    })

    it('should validate response schemas', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      // Check that all operations have 200 responses
      const operationPaths = [
        ['paths', '/pets', 'get'],
        ['paths', '/pets', 'post'],
        ['paths', '/pets/{petId}', 'get'],
        ['paths', '/pets/{petId}', 'put'],
        ['paths', '/pets/{petId}', 'delete'],
        ['paths', '/users/{userId}/pets', 'get'],
      ]

      operationPaths.forEach((pathArray) => {
        let obj = spec
        for (const key of pathArray) {
          obj = obj[key]
        }
        expect(obj.responses).toHaveProperty('200')
        expect(obj.responses['200']).toHaveProperty('content')
        expect(obj.responses['200'].content).toHaveProperty('application/json')
      })
    })

    it('should validate component schemas', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      expect(spec).toHaveProperty('components')
      expect(spec.components).toHaveProperty('schemas')
      expect(spec.components.schemas).toHaveProperty('Pet')
      expect(spec.components.schemas).toHaveProperty('NewPet')

      // Validate Pet schema
      const petSchema = spec.components.schemas.Pet
      expect(petSchema.type).toBe('object')
      expect(petSchema.required).toEqual(['name'])
      expect(petSchema.properties).toHaveProperty('id')
      expect(petSchema.properties).toHaveProperty('name')
      expect(petSchema.properties).toHaveProperty('tag')
      expect(petSchema.properties).toHaveProperty('status')

      // Validate NewPet schema
      const newPetSchema = spec.components.schemas.NewPet
      expect(newPetSchema.type).toBe('object')
      expect(newPetSchema.required).toEqual(['name'])
      expect(newPetSchema.properties).toHaveProperty('name')
      expect(newPetSchema.properties).toHaveProperty('tag')
      expect(newPetSchema.properties).toHaveProperty('status')
    })
  })

  describe('Generated code validation', () => {
    it('should have consistent operation naming patterns', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      const operations: { id: string; method: string; path: string }[] = []

      for (const [pathUrl, pathItem] of Object.entries(spec.paths)) {
        for (const [method, operation] of Object.entries(pathItem as any)) {
          if (operation && typeof operation === 'object' && 'operationId' in operation) {
            operations.push({
              id: operation.operationId as string,
              method: method.toUpperCase(),
              path: pathUrl,
            })
          }
        }
      }

      // Validate naming patterns
      const listOperations = operations.filter((op) => op.id.startsWith('list'))
      const getOperations = operations.filter((op) => op.id.startsWith('get'))
      const createOperations = operations.filter((op) => op.id.startsWith('create'))
      const updateOperations = operations.filter((op) => op.id.startsWith('update'))
      const deleteOperations = operations.filter((op) => op.id.startsWith('delete'))

      expect(listOperations.every((op) => op.method === 'GET')).toBe(true)
      expect(getOperations.every((op) => op.method === 'GET')).toBe(true)
      expect(createOperations.every((op) => op.method === 'POST')).toBe(true)
      expect(updateOperations.every((op) => op.method === 'PUT')).toBe(true)
      expect(deleteOperations.every((op) => op.method === 'DELETE')).toBe(true)
    })

    it('should support various REST patterns', () => {
      const specContent = fs.readFileSync(toySpecPath, 'utf8')
      const spec = JSON.parse(specContent)

      // Collection endpoint
      expect(spec.paths).toHaveProperty('/pets')
      expect(spec.paths['/pets']).toHaveProperty('get') // list
      expect(spec.paths['/pets']).toHaveProperty('post') // create

      // Resource endpoint
      expect(spec.paths).toHaveProperty('/pets/{petId}')
      expect(spec.paths['/pets/{petId}']).toHaveProperty('get') // get by id
      expect(spec.paths['/pets/{petId}']).toHaveProperty('put') // update
      expect(spec.paths['/pets/{petId}']).toHaveProperty('delete') // delete

      // Nested resource endpoint
      expect(spec.paths).toHaveProperty('/users/{userId}/pets')
      expect(spec.paths['/users/{userId}/pets']).toHaveProperty('get') // nested list
    })
  })

  describe('Mock usage patterns', () => {
    it('should demonstrate typical API usage patterns', () => {
      // This test demonstrates how the generated types would be used
      // with the actual library (conceptually)

      const mockOperations = {
        listPets: { method: 'GET', path: '/pets' },
        getPet: { method: 'GET', path: '/pets/{petId}' },
        createPet: { method: 'POST', path: '/pets' },
        updatePet: { method: 'PUT', path: '/pets/{petId}' },
        deletePet: { method: 'DELETE', path: '/pets/{petId}' },
        listUserPets: { method: 'GET', path: '/users/{userId}/pets' },
      }

      // Verify that our mock operations match the toy spec
      expect(Object.keys(mockOperations).sort()).toEqual([
        'createPet',
        'deletePet',
        'getPet',
        'listPets',
        'listUserPets',
        'updatePet',
      ])
    })

    it('should validate expected TypeScript generation patterns', () => {
      // Mock what the generated api-operations.ts content should look like
      const expectedOperationIds = ['createPet', 'deletePet', 'getPet', 'listPets', 'listUserPets', 'updatePet']

      const expectedOperationInfo = {
        listPets: { path: '/pets', method: 'GET' },
        createPet: { path: '/pets', method: 'POST' },
        getPet: { path: '/pets/{petId}', method: 'GET' },
        updatePet: { path: '/pets/{petId}', method: 'PUT' },
        deletePet: { path: '/pets/{petId}', method: 'DELETE' },
        listUserPets: { path: '/users/{userId}/pets', method: 'GET' },
      }

      // These should match what our codegen would produce
      expect(expectedOperationIds.length).toBe(6)
      expect(Object.keys(expectedOperationInfo).length).toBe(6)

      // Verify each operation has correct structure
      Object.entries(expectedOperationInfo).forEach(([_opId, info]) => {
        expect(info).toHaveProperty('path')
        expect(info).toHaveProperty('method')
        expect(typeof info.path).toBe('string')
        expect(['GET', 'POST', 'PUT', 'DELETE'].includes(info.method)).toBe(true)
      })
    })
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Real CLI invocation tests (spawn node <bundled cli>)
// The bundle is built once in beforeAll using esbuild so these tests do not
// depend on a pre-existing dist/ directory (which is gitignored and absent in CI).
// ────────────────────────────────────────────────────────────────────────────

/**
 * Extracts the member keys of a generated `export const <name> = { ... } as const` block,
 * in emitted order.
 */
function enumMemberKeys(enumsContent: string, enumName: string): string[] {
  // `enumName` comes from a spec-derived schema name, so escape it before interpolation.
  const escapedName = enumName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const block = new RegExp(`export const ${escapedName} = \\{\\n([\\s\\S]*?)\\n\\} as const`).exec(enumsContent)
  if (!block) {
    throw new Error(`Enum ${enumName} not found in generated api-enums.ts`)
  }
  // `$` is a valid identifier character, so it must be matched in member keys too.
  return [...block[1].matchAll(/^\s*([A-Za-z0-9_$]+):/gm)].map((m) => m[1])
}

describe('CLI --enum-case flag (real subprocess)', { timeout: 30_000 }, () => {
  const TOY_SPEC = path.join(process.cwd(), 'tests/fixtures/toy-openapi.json')
  const COLLISION_SPEC = path.join(process.cwd(), 'tests/fixtures/collision-openapi.json')
  const COLLISION_PASCAL_SPEC = path.join(process.cwd(), 'tests/fixtures/collision-pascal-openapi.json')
  const ENUM_ORDER_SPEC = path.join(process.cwd(), 'tests/fixtures/enum-order-openapi.json')
  const outDir = '/tmp/openapi-enum-case-test'

  beforeEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  afterEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  it('--enum-case const generates ALL_CAPS keys with unchanged values in api-enums.ts', () => {
    const result = runCli([TOY_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')

    // Keys must be ALL_CAPS
    expect(enumsContent).toContain("ADOPTED: 'adopted' as const")
    expect(enumsContent).toContain("AVAILABLE: 'available' as const")
    expect(enumsContent).toContain("PENDING: 'pending' as const")

    // No pascal-case member keys (object property assignment lines)
    expect(enumsContent).not.toMatch(/^\s+Adopted:/m)
    expect(enumsContent).not.toMatch(/^\s+Available:/m)
    expect(enumsContent).not.toMatch(/^\s+Pending:/m)
  })

  it('emits enum members in spec declaration order, not alphabetical order', () => {
    const result = runCli([TOY_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')
    const members = enumMemberKeys(enumsContent, 'PetStatus')

    // Spec declares ['available', 'pending', 'adopted']; alphabetical would start with ADOPTED.
    expect(members).toEqual(['AVAILABLE', 'PENDING', 'ADOPTED'])
  })

  it('preserves spec order for semantically ordered enums and their aliases', () => {
    const result = runCli([ENUM_ORDER_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')

    // low/medium/high must not degrade to the alphabetical HIGH/LOW/MEDIUM.
    expect(enumMemberKeys(enumsContent, 'SeverityLevel')).toEqual(['LOW', 'MEDIUM', 'HIGH'])

    // Identical values in identical order still deduplicate to an alias.
    expect(enumsContent).toContain('export const TrafficLevel = SeverityLevel')
  })

  it('keeps enums with the same values in a different order separate', () => {
    const result = runCli([ENUM_ORDER_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')

    // Deduplication is order-sensitive, so ReversedLevel keeps its own declaration order
    // instead of silently inheriting SeverityLevel's order through an alias.
    expect(enumsContent).not.toContain('export const ReversedLevel = SeverityLevel')
    expect(enumMemberKeys(enumsContent, 'ReversedLevel')).toEqual(['HIGH', 'MEDIUM', 'LOW'])
  })

  it('--enum-case const generates ALL_CAPS keys in api-operations.ts enum consts', () => {
    const result = runCli([TOY_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const opsContent = fs.readFileSync(path.join(outDir, 'api-operations.ts'), 'utf8')

    // Per-operation enum consts use CAPS keys
    expect(opsContent).toContain('AVAILABLE:')
    expect(opsContent).toContain('PENDING:')
    expect(opsContent).toContain('ADOPTED:')

    // Values are unchanged (prettier uses single quotes)
    expect(opsContent).toContain("'available'")
    expect(opsContent).toContain("'pending'")
    expect(opsContent).toContain("'adopted'")
  })

  it('collision spec exits non-zero under --enum-case const and writes no generated files', () => {
    const result = runCli([COLLISION_SPEC, outDir, '--enum-case', 'const'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    // Must fail
    expect(result.status).not.toBe(0)

    // Error output must name the collision
    const combined = (result.stderr ?? '') + (result.stdout ?? '')
    expect(combined).toMatch(/Enum label collision/)
    expect(combined).toMatch(/IN_PROGRESS/)

    // Output directory may be created but must contain no generated files
    const generatedFiles = ['api-enums.ts', 'api-operations.ts', 'api-types.ts', 'api-schemas.ts', 'api-client.ts']
    for (const file of generatedFiles) {
      expect(fs.existsSync(path.join(outDir, file))).toBe(false)
    }
  })

  it('explicit --enum-case pascal produces same pascal keys as omitting the flag', () => {
    const result = runCli([TOY_SPEC, outDir, '--enum-case', 'pascal'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')

    // Pascal keys present
    expect(enumsContent).toContain("Adopted: 'adopted' as const")
    expect(enumsContent).toContain("Available: 'available' as const")
    expect(enumsContent).toContain("Pending: 'pending' as const")

    // No screaming-snake keys for these values
    expect(enumsContent).not.toMatch(/^\s+ADOPTED:/m)
    expect(enumsContent).not.toMatch(/^\s+AVAILABLE:/m)
    expect(enumsContent).not.toMatch(/^\s+PENDING:/m)
  })

  it('pascal collision spec exits non-zero without the flag and writes no generated files', () => {
    // "available" and "Available" both map to the pascal label "Available" → collision in default mode
    const result = runCli([COLLISION_PASCAL_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    // Must fail
    expect(result.status).not.toBe(0)

    // Error output must name the collision and the colliding label
    const combined = (result.stderr ?? '') + (result.stdout ?? '')
    expect(combined).toMatch(/Enum label collision/)
    expect(combined).toMatch(/Available/)

    // Output directory may be created but must contain no generated files
    const generatedFiles = ['api-enums.ts', 'api-operations.ts', 'api-types.ts', 'api-schemas.ts', 'api-client.ts']
    for (const file of generatedFiles) {
      expect(fs.existsSync(path.join(outDir, file))).toBe(false)
    }
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Error-policy and typed-error generator tests (real CLI subprocess)
// These tests verify the §3 generator changes that are unrelated to --enum-case.
// ────────────────────────────────────────────────────────────────────────────

describe('CLI error-policy and typed-error output (real subprocess)', { timeout: 30_000 }, () => {
  const TOY_SPEC = path.join(process.cwd(), 'tests/fixtures/toy-openapi.json')
  const outDir = '/tmp/openapi-error-policy-out'

  beforeEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  afterEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  it('generated api-operations.ts includes ApiErrorData and ApiError type helpers', () => {
    const result = runCli([TOY_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const opsContent = fs.readFileSync(path.join(outDir, 'api-operations.ts'), 'utf8')

    // Import aliases
    expect(opsContent).toContain('ApiErrorData as _ApiErrorData')
    expect(opsContent).toContain('ApiErrorOf as _ApiErrorOf')

    // Type helpers
    expect(opsContent).toContain('export type ApiErrorData<K extends AllOps> = _ApiErrorData<operations, K>')
    expect(opsContent).toContain('export type ApiError<K extends AllOps> = _ApiErrorOf<operations, K>')
  })

  it('generated api-client.ts helpers include ApiErrorData import and ErrorData threading', () => {
    const result = runCli([TOY_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const clientContent = fs.readFileSync(path.join(outDir, 'api-client.ts'), 'utf8')

    // ApiErrorData imported from api-operations
    expect(clientContent).toContain('ApiErrorData')

    // ErrorData type alias in each helper
    // There are 4 helpers so ErrorData must appear multiple times
    const errorDataCount = (clientContent.match(/type ErrorData = ApiErrorData<Op>/g) ?? []).length
    expect(errorDataCount).toBe(4)

    // Verify threading into return types (both query and mutation flavours)
    expect(clientContent).toContain('QueryReturn<Response, Record<string, never>, ErrorData>')
    expect(clientContent).toContain(
      'MutationReturn<Response, Record<string, never>, RequestBody, QueryParams, ErrorData>',
    )
  })

  it('reserved-name Error schema is emitted as ErrorSchema in api-schemas.ts', () => {
    const ERROR_SPEC = path.join(process.cwd(), 'tests/fixtures/error-schema-openapi.json')
    const result = runCli([ERROR_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const schemasContent = fs.readFileSync(path.join(outDir, 'api-schemas.ts'), 'utf8')

    // Must emit ErrorSchema alias, not plain Error (which would shadow the global)
    expect(schemasContent).toContain("export type ErrorSchema = components['schemas']['Error']")
    expect(schemasContent).not.toContain('export type Error = ')

    // The comment pointing to the original schema name must be present
    expect(schemasContent).toContain('// Schema: Error')

    // Non-reserved names should be unaffected
    expect(schemasContent).toContain("export type Item = components['schemas']['Item']")
    expect(schemasContent).toContain("export type NewItem = components['schemas']['NewItem']")
  })

  it('aborts with exit 1 and an explicit error when two schemas collide on the same exported alias', () => {
    const SCHEMA_COLLISION_SPEC = path.join(process.cwd(), 'tests/fixtures/schema-alias-collision-openapi.json')
    const result = runCli([SCHEMA_COLLISION_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    // Must exit non-zero
    expect(result.status).toBe(1)

    // Error message must name both colliding schema names and the resulting alias
    expect(result.stderr).toContain('Schema alias collision')
    expect(result.stderr).toContain('"Error"')
    expect(result.stderr).toContain('"ErrorSchema"')

    // No generated files must be written (fail-fast, zero output).
    // Assert the output dir is empty (or absent) rather than enumerating
    // files, so anything the CLI might write before failing — including
    // openapi-types.ts — is caught.
    const leftovers = fs.existsSync(outDir) ? fs.readdirSync(outDir) : []
    expect(leftovers).toEqual([])
  })

  it('generated api-client.ts cfg literals include operationId for every operation', () => {
    const result = runCli([TOY_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const clientContent = fs.readFileSync(path.join(outDir, 'api-client.ts'), 'utf8')

    // Every operation in toy-openapi.json must appear as operationId: '<id>' in a cfg literal.
    const expectedOps = [
      'listPets',
      'createPet',
      'getPet',
      'updatePet',
      'deletePet',
      'listUserPets',
      'searchPets',
      'uploadPetPic',
    ]
    for (const opId of expectedOps) {
      expect(clientContent).toContain(`operationId: '${opId}'`)
    }

    // Sanity-check that the cfg field appears on the same line as path and method.
    // Example: { path: '/pets', method: HttpMethod.GET, listPath: null, operationId: 'listPets' }
    expect(clientContent).toMatch(/path: '\/pets', method: HttpMethod\.GET, listPath: null, operationId: 'listPets'/)
    expect(clientContent).toMatch(
      /path: '\/pets', method: HttpMethod\.POST, listPath: '\/pets', operationId: 'createPet'/,
    )
  })

  it('generated output type-checks cleanly under tsc --strict (no TS errors in generated files)', () => {
    // Generate from the toy spec.
    const genResult = runCli([TOY_SPEC, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(genResult.status).toBe(0)

    // Pin the enum self-alias fix independently of the type-check below:
    // api-enums.ts must never emit `export const X = X` redeclarations.
    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')
    expect(enumsContent).not.toMatch(/export const (\w+) = \1$/m)

    // Write a temporary tsconfig in the project root so tsconfig-relative paths
    // and node_modules are accessible. External packages need explicit paths because
    // tsc walks up from the source file location (/tmp/...) to find node_modules,
    // not from the tsconfig directory (project root).
    const projRoot = process.cwd()
    const tmpConfig = path.join(projRoot, `tsconfig-gencheck-${Date.now()}.json`)
    const tsconfig = {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'bundler',
        strict: true,
        noEmit: true,
        // skipLibCheck mirrors the project's own tsconfig so external lib
        // declaration errors don't mask real generated-file errors.
        skipLibCheck: true,
        paths: {
          // Resolve the package to the TypeScript sources so the check works
          // on a clean checkout (CI runs tests without a prior build) and
          // validates against current src/, not a possibly stale dist/.
          '@qualisero/sleeptight': ['./src/index'],
          '@qualisero/sleeptight/vue': ['./src/vue/index'],
          // External deps: listed explicitly because TypeScript resolves
          // node_modules by walking up from the source file directory
          // (/tmp/...), not from the tsconfig directory (project root).
          axios: ['./node_modules/axios/index'],
          vue: ['./node_modules/vue/dist/vue'],
          '@tanstack/vue-query': ['./node_modules/@tanstack/vue-query/build/legacy/index'],
        },
      },
      include: [`${outDir}/**/*.ts`],
    }
    fs.writeFileSync(tmpConfig, JSON.stringify(tsconfig, null, 2))

    let tscResult
    try {
      tscResult = spawnSync('npx', ['tsc', '--project', tmpConfig], {
        cwd: projRoot,
        encoding: 'utf8',
        timeout: 60_000,
      })
    } finally {
      fs.unlinkSync(tmpConfig)
    }

    const output = (tscResult.stdout ?? '') + (tscResult.stderr ?? '')
    if (tscResult.status !== 0) {
      // Surface errors in the failure message for easier debugging.
      throw new Error(`tsc type-check of generated files failed:\n${output}`)
    }
    expect(tscResult.status).toBe(0)
  })

  const generatedFiles = [
    'api-client.ts',
    'api-enums.ts',
    'api-operations.ts',
    'api-schemas.ts',
    'api-types.ts',
    'openapi-types.ts',
  ]

  function generate(framework: 'vue' | 'react', dir: string): Record<string, string> {
    const result = runCli([TOY_SPEC, dir, '--framework', framework])
    expect(result.status, String(result.stderr)).toBe(0)
    return Object.fromEntries(generatedFiles.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]))
  }

  it('vue and react output differ only in the api-client.ts import specifier, and leak no framework', () => {
    const vue = generate('vue', path.join(outDir, 'vue'))
    const react = generate('react', path.join(outDir, 'react'))
    const client = vue['api-client.ts']

    expect(client.split("sleeptight/vue'")).toHaveLength(2)
    expect(react).toEqual({ ...vue, 'api-client.ts': client.replace("sleeptight/vue'", "sleeptight/react'") })
    for (const content of [client, react['api-client.ts']]) {
      expect(content).not.toMatch(/from 'vue'|from 'react'|@tanstack\//)
    }
  })

  it.each([
    ['vue', 'tests/fixtures'],
    ['react', 'tests/fixtures/react'],
  ] as const)('%s output is byte-equal to %s/ so hand-patched drift is detected', (framework, fixturesDir) => {
    const generated = generate(framework, outDir)
    for (const file of generatedFiles) {
      // The package was renamed: no generated file may name the old package.
      expect(generated[file]).not.toContain('openapi-endpoint')
      const fixture = fs.readFileSync(path.join(process.cwd(), fixturesDir, file), 'utf8')
      expect(generated[file], `fixture ${file} diverges from CLI output — run npm run fixtures`).toBe(fixture)
    }
  })
})

// ──────────────────────────────────────────────────────────────────────────
// --default-non-nullable flag: programmatic codegen assertion
// Tests that openapiTS({ defaultNonNullable }) propagates through the generated
// openapi-types.ts as expected — a property with a 'default' is optional when
// defaultNonNullable is false and non-optional when defaultNonNullable is true.
// ──────────────────────────────────────────────────────────────────────────

describe('CLI --default-non-nullable flag (real subprocess)', { timeout: 30_000 }, () => {
  const outDir = '/tmp/openapi-default-non-nullable-test'

  // A minimal spec with one property that carries a 'default': the property is
  // not in 'required', so its optionality depends entirely on defaultNonNullable.
  const FIXTURE_SPEC = {
    openapi: '3.0.3',
    info: { title: 'Test', version: '1' },
    paths: {
      '/items': {
        get: {
          operationId: 'listItems',
          responses: {
            '200': {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/Item' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Item: {
          type: 'object',
          properties: {
            // 'name' has a default but is NOT in required:
            // defaultNonNullable:true → name: string (non-optional)
            // defaultNonNullable:false → name?: string (optional)
            name: { type: 'string', default: 'unnamed' },
            id: { type: 'integer' },
          },
        },
      },
    },
  }

  const specPath = path.join(os.tmpdir(), 'openapi-default-non-nullable-spec.json')

  beforeAll(() => {
    fs.writeFileSync(specPath, JSON.stringify(FIXTURE_SPEC, null, 2))
  })

  beforeEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  afterEach(() => {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true })
    }
  })

  it('defaultNonNullable:true (default) makes a property with a default non-optional', () => {
    // Default flag behaviour: --default-non-nullable true (omitting the flag)
    const result = runCli([specPath, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const typesContent = fs.readFileSync(path.join(outDir, 'openapi-types.ts'), 'utf8')

    // With defaultNonNullable:true, 'name' (which has default:'unnamed') must be non-optional.
    // In the generated types, 'name: string' (no '?') appears inside Item.
    expect(typesContent).toMatch(/name:\s+string/)
    expect(typesContent).not.toMatch(/name\?:\s+string/)
  })

  it('--default-non-nullable false keeps a property with a default optional', () => {
    const result = runCli([specPath, outDir, '--default-non-nullable', 'false'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).toBe(0)

    const typesContent = fs.readFileSync(path.join(outDir, 'openapi-types.ts'), 'utf8')

    // With defaultNonNullable:false, 'name' stays optional ('name?: string').
    expect(typesContent).toMatch(/name\?:\s+string/)
  })

  it('--default-non-nullable true produces same output as default', () => {
    const withTrue = runCli([specPath, outDir, '--default-non-nullable', 'true'], {
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(withTrue.status).toBe(0)
    const withTrueContent = fs.readFileSync(path.join(outDir, 'openapi-types.ts'), 'utf8')

    if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true })

    const withDefault = runCli([specPath, outDir], {
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(withDefault.status).toBe(0)
    const withDefaultContent = fs.readFileSync(path.join(outDir, 'openapi-types.ts'), 'utf8')

    expect(withTrueContent).toBe(withDefaultContent)
  })

  it('rejects invalid --default-non-nullable value and exits non-zero', () => {
    const result = runCli([specPath, outDir, '--default-non-nullable', 'yes'], {
      encoding: 'utf8',
      timeout: 30_000,
    })

    expect(result.status).not.toBe(0)
    const combined = (result.stderr ?? '') + (result.stdout ?? '')
    expect(combined).toMatch(/--default-non-nullable/)
  })
})

// ───────────────────────────────────────────────────────────────────────────
// Config-file mode tests (1e): sleeptight.config.json discovered in cwd
// ───────────────────────────────────────────────────────────────────────────
describe('CLI config-file mode (sleeptight.config.json)', { timeout: 60_000 }, () => {
  // Two fixture specs to test multi-spec config.
  const TOY_SPEC = path.join(process.cwd(), 'tests/fixtures/toy-openapi.json')
  const WIDGET_SPEC = path.join(process.cwd(), 'tests/fixtures/value-schemas-openapi.json')

  const configDir = path.join(os.tmpdir(), 'openapi-config-test-cwd')
  const outDir1 = path.join(configDir, 'out-toy')
  const outDir2 = path.join(configDir, 'out-widget')
  const configPath = path.join(configDir, 'sleeptight.config.json')

  beforeEach(() => {
    if (fs.existsSync(configDir)) {
      fs.rmSync(configDir, { recursive: true, force: true })
    }
    fs.mkdirSync(configDir, { recursive: true })
  })

  afterEach(() => {
    if (fs.existsSync(configDir)) {
      fs.rmSync(configDir, { recursive: true, force: true })
    }
  })

  it('invalid option value in config fails fast with a clear error', () => {
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        options: { enumCase: 'Pascal', framework: 'vue' },
        specs: [{ input: TOY_SPEC, output: outDir1 }],
      }),
    )
    const result = runCli([], {
      cwd: configDir,
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).not.toBe(0)
    expect((result.stdout ?? '') + (result.stderr ?? '')).toContain("enumCase: must be 'pascal' or 'const'")
    // Nothing generated: validation failed before any spec ran
    expect(fs.existsSync(outDir1)).toBe(false)
  })

  it('no args and no config file prints help and exits 0', () => {
    // configDir has no config file yet (beforeEach only creates the dir)
    const result = runCli([], {
      cwd: configDir,
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).toBe(0)
    const combined = (result.stdout ?? '') + (result.stderr ?? '')
    expect(combined).toMatch(/Usage:/)
  })

  it('no args with only the old config file name fails and asks for the rename', () => {
    fs.writeFileSync(
      path.join(configDir, 'openapi-codegen.config.json'),
      JSON.stringify({ options: { framework: 'vue' }, specs: [{ input: TOY_SPEC, output: outDir1 }] }),
    )
    const result = runCli([], { cwd: configDir })
    expect(result.status).not.toBe(0)
    expect((result.stdout ?? '') + (result.stderr ?? '')).toContain(
      'Rename openapi-codegen.config.json to sleeptight.config.json',
    )
    expect(fs.existsSync(outDir1)).toBe(false)
  })

  it('config-file run over 2 fixture specs produces both outputs', () => {
    const config = {
      options: { enumCase: 'pascal' as const, defaultNonNullable: true, framework: 'vue' },
      specs: [
        { input: TOY_SPEC, output: outDir1 },
        { input: WIDGET_SPEC, output: outDir2 },
      ],
    }
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))

    const result = runCli([], {
      cwd: configDir,
      encoding: 'utf8',
      timeout: 60_000,
    })

    const combined = (result.stdout ?? '') + (result.stderr ?? '')
    if (result.status !== 0) {
      throw new Error(`CLI config-file mode failed:\n${combined}`)
    }
    expect(result.status).toBe(0)

    // Both output directories must contain generated files.
    const generatedFiles = [
      'openapi-types.ts',
      'api-client.ts',
      'api-operations.ts',
      'api-types.ts',
      'api-enums.ts',
      'api-schemas.ts',
    ]
    for (const file of generatedFiles) {
      expect(fs.existsSync(path.join(outDir1, file)), `toy spec: ${file} should exist`).toBe(true)
      expect(fs.existsSync(path.join(outDir2, file)), `widget spec: ${file} should exist`).toBe(true)
    }

    // Sanity-check content: toy spec has Pet operations; widget spec has createWidget.
    const toyClient = fs.readFileSync(path.join(outDir1, 'api-client.ts'), 'utf8')
    expect(toyClient).toContain('listPets')

    const widgetClient = fs.readFileSync(path.join(outDir2, 'api-client.ts'), 'utf8')
    expect(widgetClient).toContain('createWidget')
  })

  it('CLI arg (--enum-case const) overrides shared config-file option (enumCase: pascal) per-spec', () => {
    // This test verifies the positional-arg CLI path still honours its flags
    // (the config-file path and the CLI arg path are separate code paths).
    const outDir = path.join(configDir, 'out-cli-arg')
    const result = runCli([TOY_SPEC, outDir, '--enum-case', 'const'], {
      cwd: configDir,
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(result.status).toBe(0)

    const enumsContent = fs.readFileSync(path.join(outDir, 'api-enums.ts'), 'utf8')
    // CONSTANT_CASE label for 'adopted' is ADOPTED
    expect(enumsContent).toMatch(/ADOPTED:/)
    expect(enumsContent).not.toMatch(/Adopted:/)
  })

  it('per-spec option in config overrides shared option', () => {
    const config = {
      options: { enumCase: 'pascal' as const, framework: 'vue' },
      specs: [
        // toy spec uses the shared pascal option (default)
        { input: TOY_SPEC, output: outDir1 },
        // widget spec overrides to const
        { input: WIDGET_SPEC, output: outDir2, enumCase: 'const' as const },
      ],
    }
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))

    const result = runCli([], {
      cwd: configDir,
      encoding: 'utf8',
      timeout: 60_000,
    })
    expect(result.status).toBe(0)

    const toyEnums = fs.readFileSync(path.join(outDir1, 'api-enums.ts'), 'utf8')
    expect(toyEnums).toMatch(/Adopted:/) // pascal (shared option)

    const widgetEnums = fs.readFileSync(path.join(outDir2, 'api-enums.ts'), 'utf8')
    expect(widgetEnums).toMatch(/ALPHA:|BETA:|GAMMA:/) // const (per-spec override)
  })

  it('generated output from config-file mode passes eslint with zero errors (lint-clean by construction)', () => {
    // Generate a spec into a directory INSIDE the project so eslint's base path covers it.
    // We use the standard toy spec to get a comprehensive output.
    const projRoot = process.cwd()
    const lintTestDir = path.join(projRoot, `tests/fixtures/eslint-lint-clean-test-${Date.now()}`)

    const config = {
      options: { framework: 'vue' },
      specs: [{ input: TOY_SPEC, output: lintTestDir }],
    }
    const lintConfigDir = path.join(os.tmpdir(), `openapi-lint-cwd-${Date.now()}`)
    fs.mkdirSync(lintConfigDir, { recursive: true })
    const lintConfigPath = path.join(lintConfigDir, 'sleeptight.config.json')
    fs.writeFileSync(lintConfigPath, JSON.stringify(config, null, 2))

    try {
      const genResult = runCli([], {
        cwd: lintConfigDir,
        encoding: 'utf8',
        timeout: 30_000,
      })
      if (genResult.status !== 0) {
        throw new Error(`Codegen failed:\n${(genResult.stdout ?? '') + (genResult.stderr ?? '')}`)
      }

      // Run eslint with --no-fix (exit 0 = zero fixable errors).
      // Only TypeScript files that aren't in .d.ts are linted.
      const generatedTs = fs
        .readdirSync(lintTestDir)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => path.join(lintTestDir, f))

      const eslintResult = spawnSync('npx', ['eslint', '--no-fix', ...generatedTs], {
        cwd: projRoot,
        encoding: 'utf8',
        timeout: 30_000,
      })

      const lintOutput = (eslintResult.stdout ?? '') + (eslintResult.stderr ?? '')
      if (eslintResult.status !== 0) {
        throw new Error(`eslint found errors in generated output (should be zero):\n${lintOutput}`)
      }
      expect(eslintResult.status).toBe(0)
    } finally {
      if (fs.existsSync(lintTestDir)) fs.rmSync(lintTestDir, { recursive: true, force: true })
      if (fs.existsSync(lintConfigDir)) fs.rmSync(lintConfigDir, { recursive: true, force: true })
    }
  })
})

// ────────────────────────────────────────────────────────────────────────────
// --framework: explicit values and detection from the output directory
// ────────────────────────────────────────────────────────────────────────────
describe('CLI --framework (real subprocess)', { timeout: 60_000 }, () => {
  const TOY_SPEC = path.join(process.cwd(), 'tests/fixtures/toy-openapi.json')
  const tempDirs: string[] = []

  /** Temp project whose node_modules holds a stub for each listed TanStack adapter. */
  function project(...adapters: ('vue' | 'react')[]): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-framework-'))
    tempDirs.push(dir)
    for (const adapter of adapters) {
      const pkgDir = path.join(dir, 'node_modules/@tanstack', `${adapter}-query`)
      fs.mkdirSync(pkgDir, { recursive: true })
      const pkg = { name: `@tanstack/${adapter}-query`, version: '0.0.0' }
      fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify(pkg))
    }
    return dir
  }

  function writeConfig(config: object): string {
    const dir = project()
    fs.writeFileSync(path.join(dir, 'sleeptight.config.json'), JSON.stringify(config))
    return dir
  }

  function detect(outDir: string) {
    return runCli([TOY_SPEC, outDir], { detect: true })
  }

  afterAll(() => {
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true })
  })

  it.each(['angular', undefined])('rejects --framework %s and writes nothing', (value) => {
    const outDir = path.join(project('vue'), 'out')
    const result = runCli([TOY_SPEC, outDir, '--framework', ...(value ? [value] : [])])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("--framework must be 'vue' or 'react'")
    expect(fs.existsSync(outDir)).toBe(false)
  })

  it('rejects an invalid framework in the config file and writes nothing', () => {
    const outDir = path.join(project('vue'), 'out')
    const result = runCli([], {
      cwd: writeConfig({ specs: [{ input: TOY_SPEC, output: outDir, framework: 'angular' }] }),
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("specs[0].framework: must be 'vue' or 'react'")
    expect(fs.existsSync(outDir)).toBe(false)
  })

  it('accepts framework in config options and per spec, the spec value winning', () => {
    const root = project()
    const result = runCli([], {
      cwd: writeConfig({
        options: { framework: 'react' },
        specs: [
          { input: TOY_SPEC, output: path.join(root, 'a') },
          { input: TOY_SPEC, output: path.join(root, 'b'), framework: 'vue' },
        ],
      }),
    })

    expect(result.status).toBe(0)
    expect(result.stdout.match(/Framework: .*/g)).toEqual(['Framework: react (explicit)', 'Framework: vue (explicit)'])
  })

  it.each(['vue', 'react'] as const)('detects %s when it is the only adapter', (adapter) => {
    const outDir = path.join(project(adapter), 'src/generated')
    const result = detect(outDir)

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`Framework: ${adapter} (detected)`)
    expect(fs.existsSync(path.join(outDir, 'api-client.ts'))).toBe(true)
  })

  it.each([
    ['none found', []],
    ['both found', ['vue', 'react']],
  ] as const)('fails with "%s", shows both fixes and writes nothing', (message, adapters) => {
    const outDir = path.join(project(...adapters), 'out')
    const result = detect(outDir)

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(message)
    expect(result.stderr).toContain('--framework vue|react')
    expect(result.stderr).toContain('"framework" in sleeptight.config.json')
    expect(fs.existsSync(outDir)).toBe(false)
  })

  it.each([[['vue']], [[]], [['vue', 'react']]] as const)(
    'an explicit flag overrides detection (adapters: %j)',
    (adapters) => {
      const outDir = path.join(project(...adapters), 'out')
      const result = runCli([TOY_SPEC, outDir, '--framework', 'react'])

      expect(result.status).toBe(0)
      expect(result.stdout).toContain('Framework: react (explicit)')
    },
  )

  it('detects each config spec separately and writes nothing if any spec fails', () => {
    const vueDir = project('vue')
    const reactDir = project('react')
    const specs = [
      { input: TOY_SPEC, output: path.join(vueDir, 'out') },
      { input: TOY_SPEC, output: path.join(reactDir, 'out') },
    ]
    const cwd = writeConfig({ specs })

    const ok = runCli([], { cwd })
    expect(ok.status).toBe(0)
    expect(ok.stdout.match(/Framework: .*/g)).toEqual(['Framework: vue (detected)', 'Framework: react (detected)'])

    for (const { output } of specs) fs.rmSync(output, { recursive: true })
    fs.rmSync(path.join(reactDir, 'node_modules'), { recursive: true })

    const failed = runCli([], { cwd })
    expect(failed.status).toBe(1)
    expect(failed.stderr).toContain('none found')
    for (const { output } of specs) expect(fs.existsSync(output)).toBe(false)
  })
})
