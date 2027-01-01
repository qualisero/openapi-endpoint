// @vitest-environment node
/**
 * Entry isolation: no entry may pull another framework's types into a consumer's program.
 * With skipLibCheck, a missing peer would silently degrade those types to `any`.
 */
import { describe, it, expect } from 'vitest'
import * as fs from 'fs'
import * as path from 'path'
import { spawnSync } from 'child_process'

const ENTRIES = [
  { entry: 'src/index.ts', forbidden: ['vue', '@vue', 'react', '@types/react', '@tanstack'] },
  { entry: 'src/vue/index.ts', forbidden: ['react', '@types/react', '@tanstack/react-query'] },
  { entry: 'src/react/index.ts', forbidden: ['vue', '@vue', '@tanstack/vue-query'] },
]

describe('entry graph', () => {
  it.each(ENTRIES)('$entry loads none of $forbidden', ({ entry, forbidden }) => {
    const root = process.cwd()
    // Inside the project, so the root config's `types: ["node"]` still resolves.
    const dir = fs.mkdtempSync(path.join(root, '.entry-graph-'))
    try {
      const config = path.join(dir, 'tsconfig.json')
      fs.writeFileSync(
        config,
        JSON.stringify({ extends: '../tsconfig.json', include: [], files: [path.join(root, entry)] }),
      )
      const tsc = path.join(root, 'node_modules/typescript/bin/tsc')
      const result = spawnSync('node', [tsc, '-p', config, '--noEmit', '--listFiles'], { encoding: 'utf8' })
      expect(result.status, result.stdout + result.stderr).toBe(0)

      const files = result.stdout.split(/\r?\n/)
      expect(files.some((file) => file.endsWith(`/${entry}`))).toBe(true)
      expect(files.filter((file) => forbidden.some((name) => file.includes(`/node_modules/${name}/`)))).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
