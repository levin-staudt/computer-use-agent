import type { DeepSeekModel, Reasoning, Step, Tool } from '../core/types'

export type Choice = DeepSeekModel | 'auto'

export function route(choice: Choice, reasoning: Reasoning, vision: boolean, task: string) {
  const simple =
    /^(?:scroll (?:up|down)|scrolle? (?:nach )?(?:oben|unten)|(?:next|previous|nächster|vorheriger) tab|(?:open|öffne|starte|launch) [\p{L}\d.-]+)[.!]?$/iu.test(
      task.trim(),
    )
  const model: DeepSeekModel =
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
  const match =
    /^(?:bitte )?(?:open|start|launch|öffne|starte) (?:bitte )?(?:(?:the|den|meinen|my) )?([\p{L} -]+?)[.!]?$/u.exec(
      task.toLowerCase().trim().replace(/\s+/g, ' '),
    )
  if (!match) return
  const name = match[1]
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
    Chrome: ['chrome', 'google chrome', 'google-chrome'],
  }
  return { app, matches: (value: string) => aliases[app].includes(value.toLowerCase().replace(/\.exe$/, '')) }
}

export async function instantOpen(
  target: NonNullable<ReturnType<typeof instantTarget>>,
  view: string,
  tools: Tool[],
  signal: AbortSignal,
  emit: (step: Step) => void,
) {
  signal.throwIfAborted()
  const candidates = view
    .split('\n')
    .filter((s) => /^\["w\d+",/.test(s))
    .map((s) => JSON.parse(s))
    .filter((row) => target.matches(row[1]))
  if (candidates.length > 1 || candidates[0]?.[2] != null) return false
  const tool = tools.find((t) => t.name === (candidates.length ? 'desktop_switch' : 'desktop_open'))
  if (!tool) return false
  emit({ kind: 'action', text: candidates.length ? 'Fenster auswählen' : 'App öffnen' })
  const result = await tool.run(
    candidates.length ? { window: candidates[0][0] } : { app: target.app },
    signal,
  )
  signal.throwIfAborted()
  // The driver only sets selectedApp after rechecking process, focus and a fresh snapshot.
  if (!result.observed || !result.selectedApp || !target.matches(result.selectedApp))
    throw Error('Das Ergebnis konnte nicht bestätigt werden.')
  emit({ kind: 'observation', text: 'Zustand erfasst' })
  return true
}
