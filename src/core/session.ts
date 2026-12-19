import { createHash } from 'node:crypto'
import type { RunMode } from '../shared'
import type { Tool } from './types'

const observation = [
  'desktop_windows',
  'desktop_switch',
  'desktop_snapshot',
  'desktop_wait_for_change',
  'desktop_screenshot',
]
const guide = new Set([...observation, 'desktop_point'])
const drive = new Set([
  ...observation,
  'desktop_open',
  'desktop_scroll',
  'desktop_drag',
  'desktop_visual_drag',
  'desktop_visual_click',
  'desktop_click',
  'desktop_type',
  'desktop_press',
])

export function permitted(tools: Tool[], mode: RunMode) {
  const allowed = mode === 'guide' ? guide : drive
  return tools.filter((tool) => allowed.has(tool.name))
}

type Position = { x: number; y: number }
export function mouseMoved(last: Position, next: Position) {
  return Math.hypot(next.x - last.x, next.y - last.y) > 6
}

// Keep a short record of the user's goals and what actually happened. Never replay
// tool calls, DOM/AX trees, images, approvals or stale control refs across turns.
export class Conversation {
  private scope = ''
  private turns: { task: string; result: string }[] = []
  clear() {
    this.turns = []
    this.scope = ''
  }
  begin(target: string, task: string, followUp: boolean) {
    if (!followUp || this.scope !== target) this.clear()
    this.scope = target
    const history = this.turns.map((turn) => ({ ...turn }))
    const current = { task, result: 'Unterbrochen. Vor weiteren Aktionen den Zustand neu prüfen.' }
    this.turns = [...this.turns.slice(-4), current]
    return {
      history,
      finish: (result: string) => {
        current.result = result.slice(0, 1200)
      },
    }
  }
}

// A download can be dispatched before its confirmation appears. Keep only a
// fingerprint for this conversation, including changed form data, never raw text.
export function taskPolicy(task: string, downloads: Set<string>) {
  const wantsOpen =
    /(?:\b(?:open|launch|view|read|edit|play|start|show contents)\b|(?:öffne|öffnen|oeffne|oeffnen|starte|lies|lesen|bearbeite|spiele|abspielen|anzeigen lassen))/iu.test(
      task,
    )
  return {
    beforeKey(key: string, selection: string[]) {
      if (
        !wantsOpen &&
        /^(return|cmd\+o|ctrl\+o)$/.test(key) &&
        selection.some((s) => /\.[\p{L}\d]{1,12}$/u.test(s))
      )
        throw new Error('Datei bereits ausgewählt. Öffnen wurde nicht angefordert.')
    },
    beforeClick(app: string, title: string, label: string, values: string[]) {
      if (!/\b(?:download|herunterladen|ergebnis speichern)\b/i.test(label)) return
      const hash = createHash('sha256')
        .update(JSON.stringify([app, title, label, values]))
        .digest('hex')
      if (downloads.has(hash)) throw new Error('Download bereits ausgelöst. Ergebnis prüfen.')
      downloads.add(hash)
    },
  }
}
