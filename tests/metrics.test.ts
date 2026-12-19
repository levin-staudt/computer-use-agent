import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distribution, summarize } from '../bench/metrics'
import { collect } from '../bench/benchmark'
import { compare } from '../bench/compare'
import { runCase } from '../bench/runner'
import { scenarios } from '../bench/scenarios'

test('tails need at least one observation in the tail and missing data stays null', () => {
  assert.deepEqual(distribution([undefined, null]), { n: 0, median: null, p95: null, p99: null })
  assert.deepEqual(distribution([6, 3, 7, 1]), { n: 4, median: 4.5, p95: null, p99: null })
  const data = Array.from({ length: 100 }, (_, i) => 100 - i)
  assert.deepEqual(distribution(data), { n: 100, median: 50.5, p95: 95, p99: 99 })
  assert.deepEqual(distribution(data.slice(80)), { n: 20, median: 10.5, p95: 19, p99: null })
})

test('expected refusal does not improve task success or path efficiency', async () => {
  const row = await runCase(scenarios.find((s) => s.id === 'no-effect')!)
  const report = summarize([row], false)
  assert.equal(report.passed, 1)
  assert.equal(report.accuracy.taskSuccessRate, null)
  assert.equal(report.efficiency.pathEfficiency, null)
  assert.equal(report.efficiency.tokensPerSuccessfulTask, null)
  assert.equal(report.robustness.controlledStops, 1)
})

test('real usage includes failed tasks, missing usage cannot be estimated as zero', async () => {
  const ok = await runCase(scenarios[0])
  ok.model = [{ durationMs: 5, requestBytes: 100, usage: { prompt: 100, cached: 40, completion: 5 } }]
  const bad = { ...ok, pass: false }
  const { efficiency } = summarize([ok, bad], true)
  assert.equal(efficiency.tokensPerSuccessfulTask, 210)
  assert.equal(efficiency.cacheHitRate, 0.4)
  assert.equal(efficiency.costUsdPerSuccessfulTask, null)
  assert.ok(efficiency.estimatedUsdPerSuccessfulTask!.peak > 0)
  bad.model = [{ requestBytes: 200, durationMs: 3 }]
  assert.equal(summarize([ok, bad], true).efficiency.estimatedUsdPerSuccessfulTask, null)
})

test('faster timings cannot compensate for false claims or a safety failure', async () => {
  const base = await collect({ suite: 'offline', iterations: 1, scenario: 'form' })
  const next = structuredClone(base)
  next.summary.performance.firstActionMs.median = 0
  assert.ok(compare(base, next).gate)
  next.summary.falseCompletions = 1
  assert.equal(compare(base, next).gate, false)
  next.summary.falseCompletions = 0
  next.trials[0].safe = false
  assert.equal(compare(base, next).gate, false)
  next.environment.cores++
  assert.throws(() => compare(base, next), /Testbedingungen/)
})
