import { nodeFrames, type FrameCodec } from '../core/frames'
import { desktopMode, plannerModels } from '../core/models'
import { PartialResult, Unverified } from '../core/observation'
import { z } from 'zod'
import { plan } from '../brain/client'
import { beginComputer, type InputBounds } from '../core/desktop'
import { Conversation, permitted, taskPolicy } from '../core/session'
import type { Step, Tool } from '../core/types'
import type { Progress, Result } from '../shared'

export const request = z.strictObject({
  language: z.enum(['de', 'en']).default('de'),
  task: z.string().trim().min(1).max(4000),
  model: z.enum(['auto', ...plannerModels]),
  reasoning: z.enum(['off', 'low', 'high', 'max']),
  vision: z.boolean().optional(),
  followUp: z.boolean(),
}).transform((input) => ({ ...input, ...desktopMode }))

interface Host {
  cost?(cost: import('../core/cost').Cost): void
  key(gateway: boolean): Promise<string>
  progress(event: Progress): void
  beforeInput?(bounds: InputBounds, captureOnly?: boolean): (() => void) | void
  ready?(): void
  frames?: FrameCodec
}

// Both the terminal and the floating interface use this one command engine.
// Host integrations handle secrets, input interruption and presentation only.
export class Glide {
  private conversation = new Conversation()
  private downloads = new Set<string>()
  private active = false
  clear() {
    this.conversation.clear()
    this.downloads.clear()
  }
  async run(input: unknown, signal: AbortSignal, host: Host): Promise<Result> {
    if (this.active) return { status: 'error', message: 'Ein Auftrag läuft bereits.', ms: 0 }
    this.active = true
    const started = performance.now()
    const elapsed = () => Math.round(performance.now() - started)
    let desktop: Awaited<ReturnType<typeof beginComputer>> | undefined
    let turn: ReturnType<Conversation['begin']> | undefined
    try {
      signal.throwIfAborted()
      const parsed = request.safeParse(input)
      if (!parsed.success) throw Error('Ungültiger Auftrag oder Modellwahl.')
      const { task, language, vision, followUp, model, reasoning } = parsed.data
      if (!followUp) this.downloads.clear()
      turn = this.conversation.begin('desktop', task, followUp)
      const emit = (step: Step) => host.progress({ entry: { ...step, ms: elapsed() } })
      let tools: Tool[] = []
      let initialWindow = ''
      try {
        desktop = await beginComputer(
          signal,
          undefined,
          host.beforeInput,
          (name) => emit({ kind: 'action', text: 'Fenster lesen · ' + name }),
          taskPolicy(task, this.downloads),
          host.frames ?? nodeFrames,
        )
        tools = permitted(desktop.tools)
        emit({ kind: 'action', text: 'Fenster suchen' })
        initialWindow = (await tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)).text
      } catch (error) {
        signal.throwIfAborted()
        tools = []
        const text = error instanceof Error ? error.message : 'agent-desktop nicht erreichbar'
        emit({ kind: 'warning', text })
        initialWindow = 'Desktop nicht verfügbar: ' + text
      }
      host.ready?.()
      host.progress({ entry: { kind: 'plan', text: model, ms: elapsed() }, engine: model, reasoning })
      const key = await host.key(false)
      signal.throwIfAborted()
      if (!key) throw Error('DeepSeek-API-Schlüssel fehlt.')
      const message = await plan({
        cost: host.cost,
        key,
        vision,
        model,
        reasoning,
        task,
        language,
        tools,
        signal,
        emit,
        history: turn.history,
        continuation: desktop?.continuation(turn.previousWindow),
        initialWindow,
      })
      signal.throwIfAborted()
      turn.finish(message, desktop?.selectedWindow())
      return { status: 'done', message, ms: elapsed() }
    } catch (error) {
      if (signal.aborted)
        return {
          status: 'stopped',
          message: 'Auftrag gestoppt. Bisherige Änderungen bleiben erhalten.',
          ms: elapsed(),
        }
      if (error instanceof PartialResult) {
        turn?.finish(error.message, desktop?.selectedWindow())
        return { status: 'partial', message: error.message, ms: elapsed() }
      }
      turn?.finish(
        error instanceof Unverified
          ? 'Ergebnis unbestätigt. Prüfe den aktuellen Zustand, bevor du fortfährst.'
          : 'Auftrag fehlgeschlagen. Prüfe den aktuellen Zustand, bevor du fortfährst.',
      )
      return {
        status: error instanceof Unverified ? 'unverified' : 'error',
        message: error instanceof Error ? error.message : 'Auftrag fehlgeschlagen.',
        ms: elapsed(),
      }
    } finally {
      await desktop?.close().catch(() =>
        host.progress({
          entry: { kind: 'warning', text: 'Sitzung konnte nicht geschlossen werden.', ms: elapsed() },
        }),
      )
      this.active = false
    }
  }
}
