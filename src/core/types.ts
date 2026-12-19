import type { Language } from '../i18n'

export type Args = Record<string, unknown>
// Only an app name and a handle from *this* turn may leave the desktop client.
export type Continuation = { app: string; window?: string }
export type WindowMemory = { app: string; identity?: string }
export type Scene = { frame: string; image: string; changed: boolean }
export interface ToolResult {
  scene?: Scene
  text: string
  image?: string
  observed?: boolean
  selectedApp?: string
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
export type DeepSeekModel = 'deepseek-flash' | 'deepseek-v4-pro'
export type Reasoning = 'off' | 'low' | 'high' | 'max'
export interface AgentOptions {
  requireVision?: boolean
  model?: import('./models').PlannerModel
  reasoning?: Reasoning
  language?: Language
  transport?: typeof fetch
  onInvalidRequest?: () => void
  onInferenceStart?: () => void
  onInference?: (sample: InferenceSample) => void
  retryDelayMs?: number
  history?: { task: string; result: string }[]
  continuation?: Continuation
  initialWindow?: string
  key: string
  task: string
  tools: Tool[]
  signal: AbortSignal
  emit: (step: Step) => void
  approve: (message: string) => Promise<boolean>
}

// Metadata only. Never include request headers, model prose, user input, or UI state.
export interface InferenceSample {
  durationMs: number
  parseMs?: number
  requestBytes: number
  responseBytes?: number
  usage?: { prompt: number; cached: number | null; completion: number; reasoning?: number }
}
