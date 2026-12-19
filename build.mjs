import { build } from 'esbuild'
await build({
  entryPoints: ['src/main/main.ts', 'src/main/preload.ts', 'src/main/speech.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  packages: 'external',
  outExtension: { '.js': '.cjs' },
})
