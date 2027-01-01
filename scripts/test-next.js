// Builds tests/next-app against the packed package.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'tests/next-app')
const generated = join(app, 'lib/generated')
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' }

// execFileSync throws on a non-zero exit, which fails the script.
const npm = (args, stdio = 'inherit') => execFileSync('npm', args, { cwd: root, env, stdio, encoding: 'utf8' })

const packDir = mkdtempSync(join(tmpdir(), 'sleeptight-pack-'))
try {
  npm(['run', 'build'])
  const packed = JSON.parse(npm(['pack', '--json', '--pack-destination', packDir], ['ignore', 'pipe', 'inherit']))
  // npm prints an array (<12) or an object keyed by package name
  const tarball = join(packDir, Object.values(packed)[0].filename)

  // The built CLI, not the committed fixtures: its output is what a user gets.
  rmSync(generated, { recursive: true, force: true })
  const cli = ['dist/cli.js', 'tests/fixtures/toy-openapi.json', generated, '--framework', 'react']
  execFileSync('node', cli, { cwd: root, stdio: 'inherit' })

  npm(['ci', '--prefix', app])
  npm(['install', '--no-save', '--prefix', app, tarball])
  npm(['run', 'build', '--prefix', app])
} finally {
  rmSync(packDir, { recursive: true, force: true })
}
