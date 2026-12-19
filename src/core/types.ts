export type Args = Record<string, unknown>
export interface ToolResult {
  text: string
  image?: string
  observed?: boolean
}
export interface Tool {
  name: string
  description: string
  parameters: Record<string, unknown>
  approval?: (args: Args) => string | undefined
  run: (args: Args, signal: AbortSignal) => Promise<ToolResult>
}
export interface Step {
  kind: 'plan' | 'action' | 'observation' | 'warning'
  text: string
}
export interface AgentOptions {
  history?: { task: string; result: string }[]
  guide?: boolean
  initialWindow?: string
  takeFrame?: () => string | undefined
  key: string
  task: string
  tools: Tool[]
  signal: AbortSignal
  emit: (step: Step) => void
  approve: (message: string) => Promise<boolean>
}
