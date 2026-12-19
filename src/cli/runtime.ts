import { z } from 'zod'
import { reviewer } from '../core/decisions'
import { runAgent } from '../core/agent'
import { beginComputer, type Marker } from '../core/desktop'
import { Conversation, permitted, taskPolicy } from '../core/session'
import type { Step, Tool } from '../core/types'
import type { Language } from '../i18n'
import type { Progress, Result } from '../shared'
import { instantOpen, instantTarget, route } from './routing'

const request = z.strictObject({
  language: z.enum(['de', 'en']).default('de'),
  task: z.string().trim().min(1).max(4000),
  model: z.enum(['auto', 'deepseek-v4-pro', 'deepseek-flash']),
  reasoning: z.enum(['off', 'low', 'high', 'max']),
  mode: z.enum(['guide', 'drive']),
  vision: z.boolean(),
  followUp: z.boolean(),
})

interface Host {
  gateway?(): Promise<string>
  key(): Promise<string>
  progress(event: Progress): void
  point?(marker: Marker, language: Language): void | Promise<void>
  beforeInput?(bounds: Omit<Marker, 'label'>): (() => void) | void
  ready?(mode: 'guide' | 'drive'): void
  observe?(
    tool: Tool,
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
    try {
      signal.throwIfAborted()
      const parsed = request.safeParse(input)
      if (!parsed.success) throw Error('Ungültiger Auftrag oder Modellwahl.')
      const { task, language, vision, mode, followUp } = parsed.data
      const { model, reasoning } = route(parsed.data.model, parsed.data.reasoning, vision, task)
      const guide = mode === 'guide'
      if (!followUp) this.downloads.clear()
      const turn = this.conversation.begin('desktop', task, followUp)
      const emit = (step: Step) => host.progress({ entry: { ...step, ms: elapsed() } })
      let tools: Tool[] = []
      let initialWindow = ''
      try {
        desktop = await beginComputer(
          signal,
          undefined,
          guide ? (marker) => host.point?.(marker, language) : undefined,
          host.beforeInput,
          (name) => {
            emit({ kind: 'action', text: 'Fenster lesen · ' + name })
            frames?.close()
            const capture = tools.find((t) => t.name === 'desktop_screenshot')
            if (vision && capture)
              frames = host.observe?.(capture, signal, (text) => emit({ kind: 'warning', text }))
          },
          taskPolicy(task, this.downloads),
        )
        tools = permitted(desktop.tools, mode).filter((t) => vision || t.name !== 'desktop_screenshot')
        emit({ kind: 'action', text: 'Fenster suchen' })
        initialWindow = (await tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)).text
      } catch (error) {
        signal.throwIfAborted()
        tools = []
        const text = error instanceof Error ? error.message : 'agent-desktop nicht erreichbar'
        emit({ kind: 'warning', text })
        initialWindow = 'Desktop nicht verfügbar: ' + text
      }
      host.ready?.(mode)
      const target = !guide && instantTarget(task, process.platform)
      const routeEvent = (local: boolean) =>
        host.progress({
          entry: { kind: 'plan', text: local ? 'Lokal' : model, ms: elapsed() },
          engine: local ? 'local' : model,
          reasoning,
        })
      let message: string
      if (
        target &&
        (await instantOpen(target, initialWindow, tools, signal, (step) => {
          if (step.kind === 'action') routeEvent(true)
          emit(step)
        }))
      ) {
        message =
          language === 'en' ? 'The app is open and in front.' : 'Die App ist geöffnet und im Vordergrund.'
      } else {
        routeEvent(false)
        const [key, gateway] = await Promise.all([host.key(), guide ? undefined : host.gateway?.()])
        signal.throwIfAborted()
        if (!key) throw Error('DeepSeek-API-Schlüssel fehlt.')
        message = await runAgent({
          key,
          review: gateway ? reviewer(gateway, task, signal) : undefined,
          model,
          reasoning,
          task,
          language,
          tools: tools.filter((t) => t.name !== 'desktop_visual_click' || (gateway && vision)),
          signal,
          emit,
          history: turn.history,
          guide,
          initialWindow,
          takeFrame: () => frames?.take(),
          approve: async () => true,
        })
      }
      signal.throwIfAborted()
      turn.finish(message)
      return { status: 'done', message, ms: elapsed() }
    } catch (error) {
      if (signal.aborted)
        return {
          status: 'stopped',
          message: 'Auftrag gestoppt. Bisherige Änderungen bleiben erhalten.',
          ms: elapsed(),
        }
      return {
        status: 'error',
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
