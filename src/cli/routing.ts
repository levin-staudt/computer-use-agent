import { usesGateway, type PlannerModel } from '../core/models'
import { setTimeout as delay } from 'node:timers/promises'
import { Unverified } from '../core/observation'
import type { Reasoning, Step, Tool } from '../core/types'

export type Choice = PlannerModel | 'auto'

export function route(choice: Choice, reasoning: Reasoning, vision: boolean, task: string) {
  if (usesGateway(choice) && choice !== 'auto') return { model: choice, reasoning }
  const simple =
    /^(?:scroll (?:up|down)|scrolle? (?:nach )?(?:oben|unten)|(?:next|previous|nächster|vorheriger) tab|(?:open|öffne|starte|launch) [\p{L}\d.-]+)[.!]?$/iu.test(
      task.trim(),
    )
  const model: PlannerModel =
    vision || (choice === 'auto' && simple)
      ? 'deepseek-flash'
      : choice === 'auto'
        ? 'deepseek-v4-pro'
        : choice
  return { model, reasoning: choice === 'auto' && model === 'deepseek-flash' ? ('off' as const) : reasoning }
}

const names = {
  Calculator: ['calculator', 'rechner', 'taschenrechner'],
  Files: ['files', 'file manager', 'dateimanager', 'finder', 'explorer', 'datei-explorer'],
  Safari: ['safari'],
  Firefox: ['firefox'],
  Chrome: ['chrome', 'google chrome'],
} as const

// Closed grammar. A correction, extra verb or filename goes to the planner.
export function instantTarget(task: string, platform: NodeJS.Platform) {
  const phrase = task
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[?!.]+$/, '')
    .replace(/^(?:kannst du|könntest du|würdest du|can you|could you|would you) /, '')
    .replace(/^(?:(?:bitte|mal|mir|einmal|kurz|please) )+/, '')
    .replace(/(?: (?:bitte|please|for me|für mich))$/, '')
  const match =
    /^(?:open|start|launch|öffne|öffnen|starte) (.+)$/.exec(phrase) ??
    /^mach (.+) auf$/.exec(phrase) ??
    /^(.+) (?:öffnen|starten|aufmachen)$/.exec(phrase)
  if (!match) return
  const name = match[1]
    .replace(/ (?:für mich|bitte)$/, '')
    .replace(/^(?:(?:the|den|meinen|my|mir|mal|bitte|please|kurz|einmal) )+/, '')
  const found = Object.entries(names).find(([, list]) => list.some((v) => v === name))?.[0]
  if (!found || (found === 'Safari' && platform !== 'darwin')) return
  const os = platform === 'darwin' ? 'Finder' : platform === 'win32' ? 'Explorer' : 'Files'
  if ((name === 'finder' && os !== 'Finder') || (name.endsWith('explorer') && os !== 'Explorer')) return
  const app = found === 'Files' ? os : found
  const aliases: Record<string, string[]> = {
    Calculator: ['calculator', 'calculatorapp', 'gnome-calculator', 'rechner', 'taschenrechner'],
    Finder: ['finder'],
    Explorer: ['explorer'],
    Files: ['nautilus', 'files'],
    Safari: ['safari'],
    Firefox: ['firefox'],
    Chrome: ['chrome', 'google chrome', 'google-chrome', 'google-chrome-stable'],
  }
  return { app, matches: (value: string) => aliases[app].includes(value.toLowerCase().replace(/\.exe$/, '')) }
}

export async function instantOpen(
  target: NonNullable<ReturnType<typeof instantTarget>>,
  view: string,
  tools: Tool[],
  signal: AbortSignal,
  emit: (step: Step) => void,
  foreground?: (signal: AbortSignal) => Promise<string | undefined>,
) {
  signal.throwIfAborted()
  function matches(text: string) {
    return text.split('\n').flatMap((line): { id: string; focused: boolean; ambiguous: boolean }[] => {
      if (!/^\["w\d+",/.test(line)) return []
      try {
        const row = JSON.parse(line)
        if (!Array.isArray(row) || row.length !== 4 || typeof row[1] !== 'string' || !target.matches(row[1]))
          return []
        return [{ id: row[0], focused: row[3] === true, ambiguous: row[2] != null }]
      } catch {
        return []
      }
    })
  }
  const candidates = matches(view)
  const focused = candidates.filter((c) => c.focused)
  const chosen =
    focused.length === 1
      ? focused[0]
      : candidates.length === 1 && !candidates[0].ambiguous
        ? candidates[0]
        : undefined
  const confirmed = () => {
    emit({ kind: 'observation', text: 'Fenster im Vordergrund bestätigt' })
    return true
  }
  async function independentlyConfirmed() {
    const app = await foreground?.(signal)
    signal.throwIfAborted()
    return app === target.app
  }
  if (!chosen && foreground && (await independentlyConfirmed())) {
    emit({ kind: 'action', text: 'Vordergrundfenster prüfen' })
    return confirmed()
  }
  if (candidates.length && !chosen) return false
  const tool = tools.find((t) => t.name === (chosen ? 'desktop_switch' : 'desktop_open'))
  const inspect = tools.find((t) => t.name === 'desktop_windows')
  if (!tool) return false
  emit({ kind: 'action', text: chosen ? 'Fenster auswählen' : 'App öffnen' })
  // An app can become visible before its accessibility tree is ready.
  // Never send a second launch/click to resolve an uncertain outcome.
  try {
    const result = await tool.run(chosen ? { window: chosen.id } : { app: target.app }, signal)
    signal.throwIfAborted()
    if (result.observed && result.selectedApp && target.matches(result.selectedApp)) return confirmed()
  } catch (error) {
    signal.throwIfAborted()
    if (
      !inspect ||
      (error instanceof Error &&
        /Berechtigung fehlt|ersetzt|nicht verfügbar|nicht gefunden/.test(error.message))
    )
      throw error
  }
  emit({ kind: 'plan', text: 'Vordergrundfenster prüfen' })
  if (!chosen && foreground && (await independentlyConfirmed())) return confirmed()
  if (!inspect) throw new Unverified('Das Ergebnis konnte nicht bestätigt werden.')
  let seen = false
  for (const wait of [0, 120, 300, 600, 900]) {
    if (wait) await delay(wait, undefined, { signal })
    signal.throwIfAborted()
    const state = await inspect.run({}, signal).catch(() => {
      signal.throwIfAborted()
      throw new Unverified(
        'Ich konnte den aktuellen Fensterzustand nicht lesen. Bitte prüfe die Bedienungshilfen.',
      )
    })
    signal.throwIfAborted()
    const rows = matches(state.text)
    seen = rows.length > 0
    const front = rows.filter((row) => row.focused)
    if (front.length === 1 && (!chosen || front[0].id === chosen.id)) return confirmed()
    if (wait && !chosen && foreground && (await independentlyConfirmed())) return confirmed()
  }
  throw new Unverified(
    seen
      ? 'Die App ist geöffnet. Ich konnte ihr Fenster aber nicht im Vordergrund bestätigen. Bitte wähle das gewünschte Fenster aus.'
      : 'Ich sehe noch kein Fenster der App. Prüfe bitte, ob sie noch lädt oder minimiert ist.',
  )
}
