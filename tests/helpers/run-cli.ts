import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { spawnSync, type SpawnSyncOptions } from 'child_process'
import { buildSync } from 'esbuild'
import { afterAll } from 'vitest'

// One bundle per test file (vitest evaluates this module once per file), so parallel files never share it.
// Built from src so the tests do not depend on a pre-existing dist/ directory.
const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openapi-cli-bundle-'))
const CLI = path.join(bundleDir, 'cli.js')

afterAll(() => fs.rmSync(bundleDir, { recursive: true, force: true }))

/**
 * Run the bundled CLI. Positional-mode runs get `--framework vue` unless they pass their own,
 * since neither adapter resolves from the temp output directories the tests use.
 * `detect: true` leaves the args alone so the CLI's own detection runs.
 */
export function runCli(args: string[], { detect, ...opts }: SpawnSyncOptions & { detect?: boolean } = {}) {
  if (!fs.existsSync(CLI)) {
    buildSync({
      entryPoints: [path.join(process.cwd(), 'src/cli.ts')],
      bundle: true,
      platform: 'node',
      outfile: CLI,
      // prettier's CJS wrapper calls createRequire(import.meta.url), which is undefined in a CJS bundle.
      define: { 'import.meta.url': JSON.stringify('file:///tmp/openapi-codegen-bundle.js') },
    })
  }
  const addFramework = !detect && args.length >= 2 && !args.includes('--framework')
  return spawnSync('node', [CLI, ...args, ...(addFramework ? ['--framework', 'vue'] : [])], {
    timeout: 30_000,
    ...opts,
    encoding: 'utf8',
  })
}
