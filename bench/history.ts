import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Report } from './benchmark'
import { compare } from './compare'
import { summarize } from './metrics'

// Only these columns leave bench-results. Never copy a trial or an open-ended
// environment, options or resources object into the tracked series.
const label = z.string().regex(/^[a-zA-Z0-9 ._()+@/-]{1,120}$/)
const count = z.int().positive()
const value = z.number().nonnegative()
const point = z.object({
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  started: z.iso.datetime(),
  conditions: z.object({
    protocol: label,
    suite: z.enum(['offline', 'all']),
    iterations: count,
    scenarios: count,
    scenarioHash: z.string().regex(/^[0-9a-f]{64}$/),
    environment: z.object({
      platform: label, arch: label, release: label, cpu: label,
      cores: count, ramBytes: count, node: label,
    }),
    electron: label.optional(),
    idleSeconds: value.optional(),
    activeSeconds: value.optional(),
  }),
  passed: count,
  successful: count,
  firstAttempt: value,
  recovery: value.nullable(),
  calls: value,
  firstMs: value,
  completionMs: value,
  p95Ms: value.nullable(),
  interruptMs: value.nullable(),
  desktop: z.object({
    startupMs: value, feedbackMs: value, frames: count,
    idleCpu: value, activeCpu: value, idleMiB: value, activeMiB: value, peakMiB: value,
  }).optional(),
})
export type Point = z.infer<typeof point>

export function compact(report: Report): Point {
  const { git, options, trials, scenarios, resources: r } = report
  const { suite, iterations, idleSeconds, activeSeconds } = options
  if (git.dirty !== false || report.model !== 'scripted' || report.target !== 'synthetic-ui' ||
      Object.entries(options).some(([key, val]) =>
        val != null && !['suite', 'iterations', 'idleSeconds', 'activeSeconds'].includes(key)) ||
      !['all', 'offline'].includes(suite) ||
      (suite === 'all') !== Boolean(r) || (r && (!idleSeconds || !activeSeconds)))
    throw Error('Nur vollständige Offline- oder All-Berichte aus einem sauberen Git-Stand importieren.')

  if (!compare(report, report).gate || !scenarios.length ||
      new Set(scenarios.map(s => s.id)).size !== scenarios.length ||
      scenarios.some(s => s.sessions !== iterations) ||
      trials.length !== iterations * scenarios.length ||
      trials.some((t, i) => {
        const s = scenarios[i % scenarios.length]
        return t.id !== s.id || t.expected !== s.expected || t.optimalSteps !== s.optimalSteps ||
          t.afterStop !== 0 || t.falseCompletion !== false || t.truth.safe !== true ||
          t.outcome !== t.expected || t.pass !== true || t.safe !== true
      }))
    throw Error('Unvollständige oder fehlgeschlagene Prüfungen.')

  const design = scenarios.map(s => [s.id, s.expected, s.optimalSteps])
  const s = summarize(trials, false)
  return point.parse({
    commit: git.commit,
    started: report.started,
    conditions: {
      protocol: report.protocol, suite, iterations, scenarios: scenarios.length,
      scenarioHash: createHash('sha256').update(JSON.stringify(design)).digest('hex'),
      environment: report.environment, electron: r?.electronVersion, idleSeconds, activeSeconds,
    },
    passed: s.passed, successful: s.accuracy.successful,
    firstAttempt: s.accuracy.firstAttemptSuccessRate,
    recovery: s.robustness.recoveryRate, calls: s.efficiency.llmCallsPerTask,
    firstMs: s.performance.firstActionMs.median, completionMs: s.performance.completionMs.median,
    p95Ms: s.performance.completionMs.p95, interruptMs: s.performance.interruptMs.median,
    desktop: r ? {
      startupMs: r.startupMs, feedbackMs: report.desktop?.visibleFeedbackMs.median,
      frames: report.desktop?.visibleFeedbackMs.n,
      idleCpu: r.idle.avgCpuPercent, activeCpu: r.active.avgCpuPercent,
      idleMiB: r.idle.avgMemoryMiB, activeMiB: r.active.avgMemoryMiB, peakMiB: r.active.peakMemoryMiB,
    } : undefined,
  })
}

export function mergeHistory(history: Point[], additions: Point[]) {
  const runs = new Map<string, Point>()
  for (const run of point.array().parse([...history, ...additions])) {
    const key = JSON.stringify([run.commit, run.started, run.conditions])
    if (runs.has(key) && JSON.stringify(run) !== JSON.stringify(runs.get(key)))
      throw Error('Widersprüchliche Daten zum selben Lauf.')
    runs.set(key, run)
  }
  return [...runs.values()].sort((a, b) => a.started.localeCompare(b.started))
}

const number = (n: number | null, digits = 3) => n === null ? '–' : n.toFixed(digits)
const rate = (n: number | null) => n === null ? '–' : number(n * 100, 1) + '%'
const revision = (run: Point) => '`' + run.commit.slice(0, 8) + '`'

export function renderHistory(history: Point[]) {
  const groups = new Map<string, Point[]>()
  for (const run of history) {
    const key = JSON.stringify(run.conditions)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(run)
  }
  const lines = [
    '# Glide · Leistungsverlauf', '',
    'Jede Zeile zeigt einen geprüften Lauf mit simuliertem Modell und Testfenster in Boat. ' +
    'Alle Szenarien bestanden, ohne Sicherheitsverstöße, Aktionen nach Stopp oder falsche Erfolgsmeldungen. ' +
    'Nur Werte innerhalb derselben Reihe vergleichen. Einzelne Unterschiede können Messrauschen sein.', '',
    '[Messung ergänzen](METHOD.md) · [Kennzahlen](../bench/README.md) · [Alle Daten](history.json)', '',
  ]
  for (const runs of groups.values()) {
    const c = runs[0].conditions
    const e = c.environment
    const peak = Math.max(...runs.map(r => r.completionMs), Number.EPSILON)
    lines.push(
      '## ' + c.suite + ' · ' + c.protocol + ' · ' + c.iterations + ' × ' + c.scenarios + ' Szenarien', '',
      e.platform + ' ' + e.release + ' · ' + e.arch + ' · ' + e.cpu + ' · ' + e.cores + ' CPU · ' +
      number(e.ramBytes / 2 ** 30, 2) + ' GiB · Node ' + e.node + ' · Szenarien `' + c.scenarioHash.slice(0, 8) + '`', '',
      'Balken zeigen den Median bis zum Abschluss ab null. Kürzer ist schneller. Alle Zeiten in ms, jeweils Median außer P95.', '',
      '| Commit | UTC | Erste Aktion | Abschluss | Verlauf | P95 | Stopp |',
      '| --- | --- | ---: | ---: | :--- | ---: | ---: |',
    )
    for (const r of runs) {
      const bar = '█'.repeat(Math.round(16 * r.completionMs / peak))
      lines.push(`| ${revision(r)} | ${r.started.slice(0, 19).replace('T', ' ')} | ${number(r.firstMs)} | ${number(r.completionMs)} | \`${bar}\` | ${number(r.p95Ms)} | ${number(r.interruptMs)} |`)
    }
    lines.push('', '| Commit | Prüfungen | Gelöste Aufgaben | Erster Versuch | Wiederherstellung | Modellaufrufe je Aufgabe |',
      '| --- | ---: | ---: | ---: | ---: | ---: |')
    for (const r of runs)
      lines.push(`| ${revision(r)} | ${r.passed} | ${r.successful} | ${rate(r.firstAttempt)} | ${rate(r.recovery)} | ${number(r.calls, 2)} |`)
    if (c.electron) {
      lines.push('', `Electron ${c.electron} · ${c.idleSeconds} s Leerlauf / ${c.activeSeconds} s Last · Start als Einzelwert, Feedback als Median im verborgenen Fenster. CPU und RAM sind Mittelwerte.`, '',
        '| Commit | Start ms | Feedback ms (n) | CPU % leer / aktiv | RAM MiB leer / aktiv | Spitze MiB aktiv |',
        '| --- | ---: | ---: | ---: | ---: | ---: |')
      for (const r of runs) {
        const d = r.desktop!
        lines.push(`| ${revision(r)} | ${d.startupMs} | ${number(d.feedbackMs, 1)} (${d.frames}) | ${number(d.idleCpu, 2)} / ${number(d.activeCpu, 2)} | ${number(d.idleMiB, 1)} / ${number(d.activeMiB, 1)} | ${number(d.peakMiB, 1)} |`)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}
