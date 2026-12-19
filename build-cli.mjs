import { build } from 'esbuild'
import { readFile, writeFile, chmod } from 'node:fs/promises'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const out = 'release/cli/glide.cjs'
await build({
  entryPoints: ['src/cli/index.ts'],
  outfile: out,
  platform: 'node',
  format: 'cjs',
  bundle: true,
  target: 'node24',
  banner: { js: '#!/usr/bin/env node' },
  minify: true,
  legalComments: 'eof',
})
await chmod(out, 0o755)
await writeFile(
  'release/cli/package.json',
  JSON.stringify(
    {
      name: 'glide-desktop-cli',
      version: pkg.version,
      private: true,
      bin: { glide: 'glide.cjs' },
      engines: { node: '>=24' },
      dependencies: { 'agent-desktop': pkg.dependencies['agent-desktop'] },
    },
    null,
    2,
  ) + '\n',
)
