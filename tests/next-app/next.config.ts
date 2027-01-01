import type { NextConfig } from 'next'

// The repo root has its own lockfile; without this Next infers it as the workspace root.
const config: NextConfig = { turbopack: { root: import.meta.dirname } }

export default config
