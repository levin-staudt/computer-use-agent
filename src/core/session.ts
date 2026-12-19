import type { RunMode } from '../shared'
import type { Tool } from './types'

const observation = ['desktop_snapshot', 'desktop_wait_for_change', 'desktop_screenshot']
const guide = new Set([...observation, 'desktop_point'])
const drive = new Set([...observation, 'desktop_click', 'desktop_type', 'desktop_press'])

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
