import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { collect, nativeOptions, save, type Suite } from './benchmark'
import { compare } from './compare'
import { nativeTrial } from './native'
import { runResources } from './resources'

const [suite, ...args] = process.argv.slice(2)
if (suite === 'native') {
  const options = nativeOptions(args)
  await save(await collect(options, { native: () => nativeTrial(options.scenario === 'native-computer') }))
} else if (suite === 'compare') {
  if (args.length !== 2) throw Error('npm run bench:compare -- baseline.json candidate.json')
  const [a, b] = await Promise.all(args.map(async (path) => JSON.parse(await readFile(path, 'utf8'))))
  const result = compare(a, b)
  console.log(JSON.stringify(result, null, 2))
  if (!result.gate) process.exitCode = 1
} else {
  if (!['all', 'performance', 'offline', 'accuracy', 'efficiency', 'robustness', 'resources'].includes(suite))
    throw Error('Unbekannte Suite')
  const { values } = parseArgs({
    args,
    options: {
      iterations: { type: 'string' },
      scenario: { type: 'string' },
      'idle-seconds': { type: 'string' },
      'active-seconds': { type: 'string' },
    },
  })
  const system = ['all', 'performance', 'resources'].includes(suite)
  if (suite === 'resources' && (values.iterations || values.scenario))
    throw Error('Für Ressourcen --idle-seconds und --active-seconds verwenden.')
  if (!system && (values['idle-seconds'] || values['active-seconds']))
    throw Error('Diese Suite misst keine Systemressourcen.')
  const iterations = Number(values.iterations ?? (suite === 'resources' ? 1 : 3))
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 1000)
    throw Error('1–1000 Durchläufe wählen.')
  const report = await collect(
    {
      suite: suite as Suite,
      iterations,
      scenario: values.scenario,
      idleSeconds: system ? Number(values['idle-seconds'] ?? 5) : undefined,
      activeSeconds: system ? Number(values['active-seconds'] ?? 8) : undefined,
    },
    { resources: system ? runResources : undefined },
  )
  await save(report)
}
