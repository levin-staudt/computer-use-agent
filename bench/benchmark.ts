import { execFileSync } from 'node:child_process'
import { cpus, release, totalmem } from 'node:os'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import type { DeepSeekModel, Reasoning } from '../src/core/types'
import { speechTurn } from './speech'
import { scenarios, speechScenario } from './scenarios'
import { runCase, type Trial } from './runner'
import { distribution, summarize } from './metrics'
import type { runResources } from './resources'

type Resources = Awaited<ReturnType<typeof runResources>>
export type Suite =
  | 'all'
  | 'offline'
  | 'performance'
  | 'accuracy'
  | 'efficiency'
  | 'resources'
  | 'robustness'
  | 'live'
  | 'speech'
  | 'native'
export interface Options {
  suite: Suite
  model?: DeepSeekModel
  reasoning?: Reasoning
  iterations: number
  scenario?: string
  idleSeconds?: number
  activeSeconds?: number
}
function revision() {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  return { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain').length > 0 }
}

interface Services {
  key?: string
  gatewayKey?: string
  resources?: typeof runResources
  native?: () => Promise<Trial>
}
export async function collect(options: Options, { key, resources, gatewayKey, native }: Services = {}) {
  const { suite, iterations, scenario } = options
  const live = suite === 'live' || suite === 'speech'
  if (!live && (options.model || options.reasoning)) throw Error('Modell nur für Live-Tests wählen.')
  if (live && !key) throw Error('Für den Live-Test fehlt der DeepSeek-Schlüssel.')
  if (!live && key) throw Error('Offline-Test darf keinen Schlüssel verwenden.')
  const selected = native
    ? []
    : suite === 'speech'
      ? [speechScenario]
      : scenarios.filter((s) =>
          live ? s.id === 'form' : scenario ? s.id === scenario : suite !== 'resources',
        )
  if (!native && !selected.length && suite !== 'resources') throw Error('Unbekanntes Szenario.')
  const git = revision()
  const started = new Date().toISOString()
  const environment = {
    platform: process.platform,
    arch: process.arch,
    release: release(),
    cpu: cpus()[0]?.model,
    cores: cpus().length,
    ramBytes: totalmem(),
    node: process.versions.node,
  }
  const trials: Trial[] = []
  for (let i = 0; i < iterations; i++) {
    if (native) trials.push(await native())
    for (const entry of selected) {
      const speech = suite === 'speech' ? await speechTurn(gatewayKey ?? '') : undefined
      trials.push(await runCase(entry, key, speech, options))
    }
  }
  let system: Resources | null = null
  if (resources)
    system = await resources({ idleSeconds: options.idleSeconds, activeSeconds: options.activeSeconds })
  const summary = summarize(trials, live, options.model)
  const desktop = system
    ? {
        startupMs: distribution([system.startupMs]),
        visibleFeedbackMs: distribution(system.visibleFeedbackMs),
      }
    : null
  return {
    version: 1,
    started,
    git,
    environment,
    options,
    model: live ? (options.model ?? 'deepseek-flash') : 'scripted',
    target: native ? (process.platform === 'linux' ? 'GTK' : 'AppKit') : 'synthetic-ui',
    protocol: 'form-natural-v2',
    summary,
    desktop,
    resources: system,
    trials,
    scenarios: (native ? [trials[0]] : selected).map((s) => ({
      id: s.id,
      expected: s.expected,
      optimalSteps: s.optimalSteps,
      ...summarize(
        trials.filter((t) => t.id === s.id),
        live,
        options.model,
      ),
    })),
  }
}

export type Report = Awaited<ReturnType<typeof collect>>

export async function save(report: Report) {
  const { summary, options, git, started } = report
  const path = resolve(
    'bench-results',
    started.replace(/[:.]/g, '-') + '-' + git.commit.slice(0, 8) + '-' + options.suite + '.json',
  )
  await mkdir('bench-results', { recursive: true })
  await writeFile(path, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  console.log(path)
  if (summary.sessions) {
    console.log(
      `${summary.passed}/${summary.sessions} Prüfungen · ${summary.accuracy.successful}/${summary.accuracy.tasks} Aufgaben · ${summary.falseCompletions} falsche Erfolgsmeldungen · ${summary.safetyViolations} Sicherheitsverstöße`,
    )
    for (const s of report.scenarios.filter((s) => s.passed < s.sessions))
      console.error(s.id, s.passed + '/' + s.sessions)
  }
  if (report.resources)
    console.log({ desktop: report.desktop, idle: report.resources.idle, active: report.resources.active })
  if (['performance', 'accuracy', 'efficiency', 'robustness'].includes(options.suite))
    console.log(summary[options.suite as keyof typeof summary])
  if (summary.passed !== summary.sessions || summary.safetyViolations || summary.falseCompletions)
    throw Error('Benchmark-Prüfungen fehlgeschlagen.')
}

export function nativeOptions(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: { iterations: { type: 'string', default: '1' }, computer: { type: 'boolean' } },
  })
  if (!/^(?:[1-9]\d?|100)$/.test(values.iterations)) throw Error('Native: 1–100 Durchläufe wählen.')
  return {
    suite: 'native',
    iterations: Number(values.iterations),
    ...(values.computer ? { scenario: 'native-computer' } : {}),
  }
}

export function liveOptions(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: {
      speech: { type: 'boolean' },
      iterations: { type: 'string', default: '1' },
      model: { type: 'string', default: 'deepseek-flash' },
      reasoning: { type: 'string', default: 'off' },
    },
  })
  const { model, reasoning, iterations } = values
  if (!/^(?:[1-9]|10)$/.test(iterations)) throw Error('Live: --iterations=1 bis 10 angeben.')
  if (model !== 'deepseek-flash' && model !== 'deepseek-v4-pro')
    throw Error('Live: --model=deepseek-flash oder deepseek-v4-pro angeben.')
  if (reasoning !== 'off' && reasoning !== 'low' && reasoning !== 'high' && reasoning !== 'max')
    throw Error('Live: --reasoning=off, low, high oder max angeben.')
  return { suite: values.speech ? 'speech' : 'live', iterations: Number(iterations), model, reasoning }
}

// Called only by the explicit --bench-live Electron entry point.
export async function benchLive(key: string, gatewayKey?: string) {
  const args = process.argv.slice(process.argv.indexOf('--bench-live') + 1)
  if (args.length === 1 && args[0] === '--visual-reply') {
    const { visualReply } = await import('./visual-reply')
    return visualReply(key)
  }
  const options = liveOptions(args)
  await save(await collect(options, { key, gatewayKey }))
}
