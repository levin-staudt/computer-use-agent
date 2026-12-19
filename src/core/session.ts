import type { RunMode } from '../shared'
import type { Tool } from './types'

const readOnly = new Set([
  'read_pdf',
  'read_file',
  'list_files',
  'desktop_snapshot',
  'desktop_point',
  'desktop_wait_for_change',
  'desktop_screenshot',
])
export function permitted(tools: Tool[], mode: RunMode) {
  return tools.filter((tool) => (mode === 'guide' ? readOnly.has(tool.name) : tool.name !== 'desktop_point'))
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
