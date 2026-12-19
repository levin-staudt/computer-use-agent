import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { collect, save } from './benchmark'
import { compact, mergeHistory, renderHistory, type Point } from './history'

const inputs = process.argv.slice(2)
const additions: Point[] = []
if (!inputs.length) {
  if (execFileSync('git', ['status', '--porcelain']).length)
    throw Error('Für die Messung einen sauberen Git-Stand wählen.')
  const report = await collect({ suite: 'offline', iterations: 100 })
  await save(report)
  additions.push(compact(report))
} else {
  for (const path of inputs)
    additions.push(compact(JSON.parse(await readFile(path, 'utf8'))))
}

const history = JSON.parse(await readFile('perf/history.json', 'utf8'))
const merged = mergeHistory(history, additions)
const markdown = renderHistory(merged)
await writeFile('perf/history.json', JSON.stringify(merged, null, 2) + '\n')
await writeFile('perf/README.md', markdown)
console.log(`perf/README.md · ${merged.length - history.length} neue Messungen · ${merged.length} insgesamt`)
