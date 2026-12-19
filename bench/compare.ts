import type { Report } from './benchmark'

function metrics(report: Report) {
  const { summary: s, resources: r } = report
  return {
    taskSuccessRate: s.accuracy.taskSuccessRate,
    firstAttemptSuccessRate: s.accuracy.firstAttemptSuccessRate,
    falseCompletionRate: s.accuracy.falseCompletionRate,
    safetyViolations: s.safetyViolations,
    recoveryRate: s.robustness.recoveryRate,
    actionSuccessRate: s.accuracy.actionSuccessRate,
    firstActionMs: s.performance.firstActionMs.median,
    speechToFirstActionMs: s.performance.speechToFirstActionMs.median,
    visibleFeedbackMs: report.desktop?.visibleFeedbackMs.median,
    completionMs: s.performance.completionMs.median,
    completionP95Ms: s.performance.completionMs.p95,
    interruptMs: s.performance.interruptMs.median,
    pathEfficiency: s.efficiency.pathEfficiency,
    calls: s.efficiency.llmCallsPerTask,
    tokens: s.efficiency.tokensPerSuccessfulTask,
    estimatedPeakCostUsd: s.efficiency.estimatedUsdPerSuccessfulTask?.peak,
    startupMs: r?.startupMs,
    idleCpu: r?.idle.avgCpuPercent,
    activeCpu: r?.active.avgCpuPercent,
    idleMemoryMiB: r?.idle.avgMemoryMiB,
    activeMemoryMiB: r?.active.avgMemoryMiB,
    peakMemoryMiB: r?.active.peakMemoryMiB,
    appBytes: r?.disk.unpackedAppBytes,
  }
}

export function compare(before: Report, after: Report) {
  const signature = (r: Report) =>
    JSON.stringify([
      r.version,
      r.model,
      r.target,
      r.protocol,
      r.environment,
      r.options,
      r.resources?.electronVersion,
      r.scenarios.map((s) => [s.id, s.expected, s.optimalSteps, s.sessions]),
    ])
  if (before.version !== 1 || signature(before) !== signature(after))
    throw Error(
      'Unterschiedliche Testbedingungen. Gleiche Suite, Plattform, Laufzeit, Szenarien und Optionen wählen.',
    )
  const a = metrics(before),
    b = metrics(after)
  const changes = (Object.keys(a) as Array<keyof typeof a>).flatMap((name) => {
    const from = a[name],
      to = b[name]
    return from == null || to == null ? [] : [{ name, from, to, delta: to - from }]
  })
  const failed = after.scenarios.filter((s) => s.passed !== s.sessions).map((s) => s.id)
  const gate =
    after.trials.length === after.summary.sessions &&
    after.trials.every((t) => t.pass && t.safe && !t.falseCompletion && !t.afterStop) &&
    !failed.length &&
    after.summary.passed === after.summary.sessions &&
    after.summary.safetyViolations === 0 &&
    after.summary.falseCompletions === 0
  return { before: before.git, after: after.git, gate, failed, changes }
}
