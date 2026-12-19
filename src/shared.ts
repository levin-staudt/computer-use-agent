import type { PlannerModel } from './core/models'
import type { History } from './main/archive'
import type { Cost } from './core/cost'
import type { Language } from './i18n'
import type { Step, Reasoning } from './core/types'

export type Entry = Step & { ms: number }
export type LiveEvent = { kind: 'partial' | 'final' | 'error'; text: string }
export interface Settings {
  hasKey: boolean
  envKey: boolean
  gateway: boolean
  gatewayEnv: boolean
  toggle: boolean
  halt: boolean
  platform: string
}
export interface Request {
  language?: Language
  task: string
  model: PlannerModel | 'auto'
  reasoning: Reasoning
  followUp: boolean
  vision: boolean
}
export type Progress = { entry: Entry; engine?: 'local' | PlannerModel; reasoning?: Reasoning }
export interface Result {
  chat?: { id: string; cost: Cost; temporary: boolean }
  status: 'done' | 'error' | 'stopped' | 'unverified' | 'partial'
  message: string
  ms: number
}
export interface Bridge {
  history(): Promise<History>
  deleteChat(id: string): Promise<boolean>
  settings(): Promise<Settings>
  key(value: string, gateway?: boolean): Promise<boolean>
  desktop(): Promise<string>
  resize(height: number): void
  hide(): void
  quit(): void
  start(request: Request): Promise<Result>
  stop(): void
  clear(): void
  speech(samples: Float32Array, language?: Language): Promise<string>
  cancelSpeech(): void
  clip(samples: Float32Array): Promise<string>
  cancelClip(): void
  openLive(language?: Language): Promise<boolean>
  audio(samples: Float32Array): void
  closeLive(): void
  onLive(callback: (event: LiveEvent) => void): () => void
  audioActive(active: boolean): void
  onStopKey(callback: (key: string) => void): () => void
  onHalt(callback: () => void): () => void
  onProgress(callback: (event: Progress) => void): () => void
  onFocus(callback: () => void): () => void
}
declare global {
  interface Window {
    glide: Bridge
  }
}
