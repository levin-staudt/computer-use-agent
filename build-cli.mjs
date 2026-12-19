import { build } from 'esbuild'
import { readFile, writeFile, chmod } from 'node:fs/promises'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const out = 'release/cli/glide.cjs'
await build({
  entryPoints: { glide: 'src/cli/index.ts', brain: 'src/brain/server.ts' },
  outdir: 'release/cli',
  outExtension: { '.js': '.cjs' },
  external: ['koffi', 'ws', 'sharp'],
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
      dependencies: {
        'agent-desktop': pkg.dependencies['agent-desktop'],
        koffi: pkg.dependencies.koffi,
        ws: pkg.dependencies.ws,
        sharp: pkg.dependencies.sharp,
      },
    },
    null,
    2,
  ) + '\n',
)
