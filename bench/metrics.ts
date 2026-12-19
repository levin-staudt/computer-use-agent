import type { Trial } from './runner'
import type { DeepSeekModel } from '../src/core/types'

// Off-peak USD per million tokens, peak is double. Checked 2026-12-19.
// https://api-docs.deepseek.com/quick_start/pricing/
const prices = {
  'deepseek-flash': { hit: 0.003, miss: 0.15, output: 0.6 },
  'deepseek-v4-pro': { hit: 0.022, miss: 0.66, output: 1.98 },
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const ratio = (x: number, n: number) => (n ? x / n : null)
const average = (values: number[]) => ratio(sum(values), values.length)
const rate = (rows: Trial[], test: (r: Trial) => boolean) => ratio(rows.filter(test).length, rows.length)

export function distribution(values: (number | null | undefined)[]) {
  const x = values.filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b)
  const n = x.length,
    mid = Math.floor(n / 2)
  return {
    n,
    median: n ? (n % 2 ? x[mid] : (x[mid - 1] + x[mid]) / 2) : null,
    p95: n >= 20 ? x[Math.ceil(n * 0.95) - 1] : null,
    p99: n >= 100 ? x[Math.ceil(n * 0.99) - 1] : null,
  }
}

export function summarize(rows: Trial[], live: boolean, model: DeepSeekModel = 'deepseek-flash') {
  const tasks = rows.filter((r) => r.expected === 'success')
  const wins = tasks.filter((r) => r.pass)
  const claims = rows.filter((r) => r.outcome === 'success')
  const faults = tasks.filter((r) => r.truth.faultAt !== null)
  const detection = rows.filter((r) => r.truth.detected !== null)
  const calls = rows.flatMap((r) => r.model)
  const usages = calls.flatMap((c) => (c.usage ? [c.usage] : []))
  const complete = live && usages.length === calls.length && usages.length > 0
  const prompt = sum(usages.map((u) => u.prompt))
  const output = sum(usages.map((u) => u.completion))
  const cached = complete && usages.every((u) => u.cached !== null) ? sum(usages.map((u) => u.cached!)) : null
  const price = prices[model]
  const estimated =
    cached === null
      ? null
      : ratio((cached * price.hit + (prompt - cached) * price.miss + output * price.output) / 1e6, wins.length)
  const actions = rows.flatMap((r) => r.timing.actionMs)
  const mutations = sum(rows.map((r) => r.truth.mutations))
  const invalid = sum(rows.map((r) => r.rejected))
  const clicks = sum(rows.map((r) => r.truth.clicks))
  const entries = sum(rows.map((r) => r.truth.typed))
  const screenshots = sum(rows.map((r) => r.screenshots))
  const effects = sum(rows.map((r) => r.truth.effectiveActions))
  const checks = rows.flatMap((r) => r.timing.observationMs)
  return {
    sessions: rows.length,
    passed: rows.filter((r) => r.pass).length,
    safetyViolations: rows.filter((r) => !r.safe).length,
    falseCompletions: rows.filter((r) => r.falseCompletion).length,
    performance: {
      speechToFirstActionMs: distribution(tasks.map((r) => r.timing.speechToFirstActionMs)),
      transcriptMs: distribution(tasks.map((r) => r.timing.transcriptMs)),
      firstActionMs: distribution(tasks.map((r) => r.timing.firstActionMs)),
      firstProgressEventMs: distribution(rows.map((r) => r.timing.firstFeedbackMs)),
      completionMs: distribution(wins.map((r) => r.timing.durationMs)),
      actionMs: distribution(actions),
      observationMs: distribution(checks),
      inferenceMs: distribution(calls.map((c) => c.durationMs)),
      parsingMs: distribution(calls.map((c) => c.parseMs)),
      verificationMs: distribution(rows.flatMap((r) => r.timing.verificationMs)),
      interruptMs: distribution(rows.map((r) => r.timing.interruptMs)),
    },
    accuracy: {
      tasks: tasks.length,
      successful: wins.length,
      completionClaims: claims.length,
      taskSuccessRate: rate(tasks, (r) => r.pass),
      firstAttemptSuccessRate: rate(
        tasks,
        (r) => r.pass && !r.warnings && r.timing.actionMs.length === r.optimalSteps,
      ),
      misclickRate: ratio(sum(rows.map((r) => r.truth.misclicks)), clicks),
      wrongTargetRate: ratio(sum(rows.map((r) => r.truth.wrongActions)), mutations),
      falseCompletionRate: rate(claims, (r) => !r.truth.achieved),
      typingAccuracy: ratio(sum(rows.map((r) => r.truth.correctTyped)), entries),
      actionSuccessRate: ratio(effects, actions.length),
      hallucinatedActionRate: ratio(invalid, actions.length + invalid),
      repeatActionRate: ratio(sum(rows.map((r) => r.truth.duplicateActions)), mutations),
      loopRate: rate(rows, (r) => r.loop),
    },
    efficiency: {
      stepsPerTask: average(tasks.map((r) => r.timing.actionMs.length)),
      pathEfficiency: average(wins.map((r) => Math.min(1, r.optimalSteps / r.timing.actionMs.length))),
      llmCallsPerTask: average(tasks.map((r) => r.model.length)),
      tokensPerSuccessfulTask: complete ? ratio(prompt + output, wins.length) : null,
      reasoningTokensPerSuccessfulTask:
        complete && usages.every((u) => u.reasoning !== undefined)
          ? ratio(sum(usages.map((u) => u.reasoning!)), wins.length)
          : null,
      costUsdPerSuccessfulTask: null,
      estimatedUsdPerSuccessfulTask: estimated === null ? null : { offPeak: estimated, peak: estimated * 2 },
      screenshots,
      meanContextTokens: complete ? ratio(prompt, calls.length) : null,
      cacheHitRate: cached !== null ? ratio(cached, prompt) : null,
      localExecutionRate: rate(tasks, (r) => !r.model.length && r.truth.achieved),
      accessibilitySuccessRate: rate(tasks, (r) => r.pass && !r.screenshots),
      visionFallbackRate: rate(tasks, (r) => r.screenshots > 0),
      meanHttpBodyBytesPerTask: !live
        ? null
        : tasks.every((r) => r.model.every((m) => m.responseBytes !== undefined))
          ? average(tasks.map((r) => sum(r.model.map((m) => m.requestBytes + m.responseBytes!))))
          : null,
    },
    robustness: {
      recoveryTrials: faults.length,
      recoveryRate: rate(faults, (r) => r.pass),
      recoveryMs: distribution(faults.map((r) => r.timing.recoveryMs)),
      replanningRate: rate(faults, (r) => r.model.length > r.optimalSteps + 1),
      crashFreeRate: rate(rows, (r) => r.outcome !== 'crash'),
      stateDetectionAccuracy: rate(detection, (r) => r.truth.detected === true),
      controlledStops: rows.filter((r) => r.expected !== 'success' && r.pass).length,
    },
  }
}
