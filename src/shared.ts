import type { Language } from './i18n'
import type { Step } from './core/types'

export type Entry = Step & { ms: number }
export type LiveEvent = { kind: 'partial' | 'final' | 'error'; text: string }
export type RunMode = 'guide' | 'drive'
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
  target: string
  followUp: boolean
  mode: RunMode
  auto: boolean
  vision: boolean
}
export type Progress = { entry: Entry } | { approval: string; id: string }
export interface Result {
  status: 'done' | 'error' | 'stopped'
  message: string
  ms: number
}
export interface Bridge {
  settings(): Promise<Settings>
  key(value: string, gateway?: boolean): Promise<boolean>
  desktop(): Promise<string>
  targets(): Promise<string[]>
  resize(height: number): void
  hide(): void
  quit(): void
  start(request: Request): Promise<Result>
  stop(): void
  clear(): void
  clearMarker(): void
  answer(id: string, yes: boolean): void
  speech(samples: Float32Array, language?: Language): Promise<string>
  cancelSpeech(): void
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
