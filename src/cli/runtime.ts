import { plannerModels, usesGateway } from '../core/models'
import { Unverified } from '../core/observation'
import { z } from 'zod'
import { plan } from '../brain/client'
import { beginComputer, type InputBounds } from '../core/desktop'
import { foregroundApp } from '../core/foreground'
import { Conversation, permitted, taskPolicy } from '../core/session'
import type { Step, Tool } from '../core/types'
import type { Progress, Result } from '../shared'
import { instantOpen, instantTarget, route } from './routing'

export const request = z.strictObject({
  language: z.enum(['de', 'en']).default('de'),
  task: z.string().trim().min(1).max(4000),
  model: z.enum(['auto', ...plannerModels]),
  reasoning: z.enum(['off', 'low', 'high', 'max']),
  vision: z.boolean(),
  followUp: z.boolean(),
})

interface Host {
  cost?(cost: import('../core/cost').Cost): void
  key(gateway: boolean): Promise<string>
  progress(event: Progress): void
  beforeInput?(bounds: InputBounds): (() => void) | void
  ready?(): void
  observe?(
    capture: (stop: AbortSignal) => Promise<string>,
    signal: AbortSignal,
    warn: (s: string) => void,
  ): { take(): string | undefined; close(): void }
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
    let frames: ReturnType<NonNullable<Host['observe']>> | undefined
    let turn: ReturnType<Conversation['begin']> | undefined
    try {
      signal.throwIfAborted()
      const parsed = request.safeParse(input)
      if (!parsed.success) throw Error('Ungültiger Auftrag oder Modellwahl.')
      const { task, language, vision, followUp } = parsed.data
      const { model, reasoning } = route(parsed.data.model, parsed.data.reasoning, vision, task)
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
          (name, preview, lifetime) => {
            emit({ kind: 'action', text: 'Fenster lesen · ' + name })
            frames?.close()
            if (vision && tools.some((t) => t.name === 'desktop_screenshot'))
              frames = host.observe?.(preview, lifetime, (text) => emit({ kind: 'warning', text }))
          },
          taskPolicy(task, this.downloads),
        )
        tools = permitted(desktop.tools).filter((t) => vision || t.name !== 'desktop_screenshot')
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
      const target = instantTarget(task, process.platform)
      const routeEvent = (local: boolean) =>
        host.progress({
          entry: { kind: 'plan', text: local ? 'Lokal' : model, ms: elapsed() },
          engine: local ? 'local' : model,
          reasoning,
        })
      let message: string
      let opened: string | undefined
      if (
        target &&
        (await instantOpen(
          target,
          initialWindow,
          tools,
          signal,
          (step) => {
            if (step.kind === 'action') routeEvent(true)
            emit(step)
          },
          foregroundApp,
        ))
      ) {
        const name = target.app === 'Chrome' ? 'Google Chrome' : target.app
        opened = name
        message =
          language === 'en' ? name + ' is open and in front.' : name + ' ist geöffnet und im Vordergrund.'
      } else {
        routeEvent(false)
        const gateway = usesGateway(model)
        const key = await host.key(gateway)
        signal.throwIfAborted()
        if (!key)
          throw Error(gateway ? 'Vercel AI Gateway-Schlüssel fehlt.' : 'DeepSeek-API-Schlüssel fehlt.')
        message = await plan({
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
          takeFrame: () => frames?.take(),
        })
      }
      signal.throwIfAborted()
      turn.finish(message, desktop?.selectedWindow() ?? (opened ? { app: opened } : undefined))
      return { status: 'done', message, ms: elapsed() }
    } catch (error) {
      if (signal.aborted)
        return {
          status: 'stopped',
          message: 'Auftrag gestoppt. Bisherige Änderungen bleiben erhalten.',
          ms: elapsed(),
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
      frames?.close()
      await desktop?.close().catch(() =>
        host.progress({
          entry: { kind: 'warning', text: 'Sitzung konnte nicht geschlossen werden.', ms: elapsed() },
        }),
      )
      this.active = false
    }
  }
}
