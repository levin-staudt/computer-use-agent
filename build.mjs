import { build } from 'esbuild'
await build({
  entryPoints: [
    { in: 'src/brain/server.ts', out: 'brain' },
    'src/main/main.ts',
    'src/main/preload.ts',
    'src/main/speech.ts',
    'bench/resources-electron.ts',
    'bench/benchmark.ts',
  ],
  outdir: 'dist',
  entryNames: '[name]',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  packages: 'external',
  external: ['./benchmark.cjs'],
  outExtension: { '.js': '.cjs' },
})
