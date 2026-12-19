import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { collect } from '../bench/benchmark'
import { compact, mergeHistory, renderHistory } from '../bench/history'

const sample = async () => {
  const report = await collect({ suite: 'offline', iterations: 1 })
  report.git.dirty = false
  return report
}

test('history only admits clean, complete, safe scripted runs', async () => {
  const base = await sample()
  for (const change of [
    (r: typeof base) => (r.git.dirty = true),
    (r: typeof base) => (r.model = 'deepseek-flash'),
    (r: typeof base) => (r.options.scenario = 'form'),
    (r: typeof base) => (r.options.iterations = 2),
    (r: typeof base) => (r.scenarios[0].passed = 0),
    (r: typeof base) => (r.trials[0].afterStop = 1),
    (r: typeof base) => (r.trials[0].safe = false),
    (r: typeof base) => (r.trials[0].truth.safe = false),
    (r: typeof base) => (r.trials[0].falseCompletion = true),
    (r: typeof base) => (r.trials[1].id = r.trials[0].id),
  ]) {
    const changed = structuredClone(base)
    change(changed)
    assert.throws(() => compact(changed))
  }
})

test('history strips diagnostics, preserves repeats and never joins mismatched populations', async () => {
  const report = await sample()
  report.trials[0].errors.push('private-example')
  Object.assign(report.environment, { extra: 'private-example' })
  const a = compact(report)
  assert.ok(!JSON.stringify(a).includes('private-example'))
  assert.equal(a.p95Ms, null)
  report.started = new Date(Date.parse(report.started) + 1).toISOString()
  const b = compact(report)
  assert.deepEqual(mergeHistory([b], [a, b]), [a, b])
  report.environment.cores++
  const otherMachine = compact(report)
  report.protocol = 'form-v2'
  const otherProtocol = compact(report)
  const page = renderHistory([a, b, otherMachine, otherProtocol])
  assert.equal(page.match(/^## /gm)?.length, 3)
  assert.ok(page.includes(a.commit.slice(0, 8)))
})

test('checked-in benchmark dashboard matches the compact history', async () => {
  const history = mergeHistory([], JSON.parse(await readFile('perf/history.json', 'utf8')))
  assert.equal(await readFile('perf/README.md', 'utf8'), renderHistory(history))
})
