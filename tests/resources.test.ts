import test from 'node:test'
import assert from 'node:assert/strict'
import { interval, sample } from '../bench/resources-metrics'
import { runResources } from '../bench/resources'

function metric(percentCPUUsage: number, mib: number, type: 'Browser' | 'Tab' = 'Browser') {
  return {
    type,
    cpu: { percentCPUUsage, idleWakeupsPerSecond: 0 },
    memory: { workingSetSize: mib * 1024, peakWorkingSetSize: 1024 * 5000 },
  }
}

test('CPU intervals exclude the warm-up read, sum child processes and weight uneven sampling times', () => {
  const phase = interval(sample([metric(80, 40)], 0), 0)
  phase.add(sample([metric(20, 40), metric(5, 20, 'Tab'), metric(5, 20, 'Tab')], 100))
  phase.add(sample([metric(10, 40), metric(0, 20, 'Tab')], 400))
  assert.deepEqual(phase.result().stats, {
    durationMs: 400,
    samples: 2,
    avgCpuPercent: 15,
    peakCpuPercent: 30,
    avgMemoryMiB: 67.5,
    peakMemoryMiB: 80,
    peakProcesses: 3,
    processesAtEnd: { Browser: 1, Tab: 1 },
  })
})

test('memory trend skips startup allocation and measures MiB/minute with uneven samples', () => {
  const phase = interval(sample([metric(0, 1)], 5000), 10000)
  phase.add(sample([metric(1, 100)], 6000))
  phase.add(sample([metric(1, 50)], 15000))
  assert.equal(phase.result().miBPerMinute, null)
  phase.add(sample([metric(1, 48)], 45000))
  phase.add(sample([metric(1, 44)], 105000))
  assert.equal(phase.result().miBPerMinute, -4)
  assert.equal(phase.result().trendSamples, 3)
})

test('invalid resource durations are rejected before launching Electron', async () => {
  for (const activeSeconds of [0, NaN, Infinity, 86401]) {
    await assert.rejects(runResources({ activeSeconds }), /interval/)
  }
})
