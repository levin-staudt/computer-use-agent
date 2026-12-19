import type { ProcessMetric } from 'electron'

type Metric = Pick<ProcessMetric, 'type' | 'cpu' | 'memory'>
export function sample(metrics: Metric[], at = performance.now()) {
  const processes: Record<string, number> = {}
  let cpu = 0
  let memory = 0
  for (const { type, cpu: usage, memory: info } of metrics) {
    processes[type] = (processes[type] ?? 0) + 1
    cpu += usage.percentCPUUsage
    memory += info.workingSetSize / 1024
  }
  return { at, cpu, memory, processes, count: metrics.length }
}

type Sample = ReturnType<typeof sample>
const round = (n: number) => Number(n.toFixed(3))

// getAppMetrics() resets its CPU counters on each read. Weight the intervals
// by elapsed time and keep constant space even for a day-long soak test.
export function interval(baseline: Sample, warmupMs: number) {
  let previous = baseline
  let cpu = 0
  let memory = 0
  let peakCpu = 0
  let peakMemory = baseline.memory
  let peakProcesses = baseline.count
  let samples = 0
  let trendSamples = 0
  let sumTime = 0,
    sumMemory = 0,
    sumProduct = 0,
    sumSquared = 0

  function add(s: Sample) {
    const dt = s.at - previous.at
    if (dt <= 0) throw new Error('Non-monotonic resource samples')
    samples++
    cpu += s.cpu * dt
    memory += ((s.memory + previous.memory) * dt) / 2
    peakCpu = Math.max(peakCpu, s.cpu)
    peakMemory = Math.max(peakMemory, s.memory)
    peakProcesses = Math.max(peakProcesses, s.count)
    previous = s
    // Least squares slope of resident memory against elapsed minutes.
    const ms = s.at - baseline.at
    if (ms < warmupMs) return
    const t = ms / 60000
    trendSamples++
    sumTime += t
    sumMemory += s.memory
    sumProduct += t * s.memory
    sumSquared += t * t
  }

  function result() {
    if (!samples) throw new Error('Empty resource interval')
    const durationMs = previous.at - baseline.at
    const covariance = trendSamples * sumProduct - sumTime * sumMemory
    const variance = trendSamples * sumSquared - sumTime ** 2
    return {
      stats: {
        durationMs: round(durationMs),
        samples,
        avgCpuPercent: round(cpu / durationMs),
        peakCpuPercent: round(peakCpu),
        avgMemoryMiB: round(memory / durationMs),
        peakMemoryMiB: round(peakMemory),
        peakProcesses,
        processesAtEnd: previous.processes,
      },
      endMiB: round(previous.memory),
      trendSamples,
      miBPerMinute: variance > 0 ? round(covariance / variance) : null,
    }
  }
  return { add, result }
}
