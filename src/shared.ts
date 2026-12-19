import type { Step } from './core/types'

export type Entry = Step & { ms: number }
export interface Settings {
  hasKey: boolean
  envKey: boolean
  toggle: boolean
  halt: boolean
  platform: string
}
export interface Request {
  task: string
  target: string
}
export type Progress = { entry: Entry } | { approval: string; id: string }
export interface Result {
  status: 'done' | 'error' | 'stopped'
  message: string
  ms: number
}
export interface Bridge {
  settings(): Promise<Settings>
  key(value: string): Promise<boolean>
  desktop(): Promise<string>
  folder(): Promise<string>
  resize(height: number): void
  hide(): void
  quit(): void
  start(request: Request): Promise<Result>
  stop(): void
  answer(id: string, yes: boolean): void
  speech(samples: Float32Array): Promise<string>
  cancelSpeech(): void
  onProgress(callback: (event: Progress) => void): () => void
  onFocus(callback: () => void): () => void
}
declare global {
  interface Window {
    glide: Bridge
  }
}
