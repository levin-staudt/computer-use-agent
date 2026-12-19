import { createGateway } from '@ai-sdk/gateway'
import { streamTranscription, type TranscriptionStreamPart } from 'ai'
import type { LiveEvent } from '../shared'
import type { Language } from '../i18n'

export const STT_MODEL = 'elevenlabs/scribe-v2-realtime'
const RATE = 16_000
const MAX_SECONDS = 300
const LIMIT = 'Fünf Minuten erreicht. Starte die Spracheingabe bei Bedarf erneut.'

// Never forward raw gateway errors, response bodies, or headers into the renderer.
function message(error: unknown): string {
  const status = (error as { statusCode?: number } | null)?.statusCode
  if (status === 401 || status === 403) return 'Zugriff verweigert. Prüfe deinen Vercel AI Gateway-Schlüssel.'
  if (status === 402) return 'Das Budget im Vercel AI Gateway reicht nicht aus.'
  if (status === 429) return 'Spracherkennung zurzeit ausgelastet. Bitte versuche es später erneut.'
  return 'Live-Transkription unterbrochen. Prüfe Netzwerk, Gateway-Schlüssel und Guthaben.'
}

function encode(samples: Float32Array) {
  const pcm = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), i * 2)
  }
  return pcm
}

// One instance per listening session. The renderer never receives the credential.
export class Transcription {
  private readonly controller = new AbortController()
  private input?: ReadableStreamDefaultController<Uint8Array>
  private timer?: ReturnType<typeof setTimeout>
  private ready = false
  private count = 0

  constructor(
    private readonly key: string,
    private readonly emit: (event: LiveEvent) => void,
    private readonly language: Language = 'de',
  ) {}

  async open(): Promise<void> {
    if (!this.key.trim()) throw new Error('Vercel AI Gateway-Schlüssel fehlt.')
    const { signal } = this.controller
    if (this.input || signal.aborted) throw new Error('Diese Sprachsitzung ist nicht verfügbar.')
    // Two seconds of bounded buffering before we stop rather than acting on stale audio.
    const audio = new ReadableStream<Uint8Array>(
      {
        start: (controller) => {
          this.input = controller
        },
      },
      new ByteLengthQueuingStrategy({ highWaterMark: RATE * 2 * 2 }),
    )
    this.timer = setTimeout(() => this.close(), 12_000)
    try {
      const gateway = createGateway({ apiKey: this.key.trim() })
      const result = streamTranscription({
        model: gateway.transcriptionModel(STT_MODEL),
        audio,
        inputAudioFormat: { type: 'audio/pcm', rate: RATE },
        providerOptions: {
          elevenlabs: {
            languageCode: this.language,
            streaming: { commitStrategy: 'vad', vadSilenceThresholdSecs: 0.75 },
          },
        },
        abortSignal: signal,
      })
      // Claim fullStream first. Reading warnings first would drain the single-consumer stream.
      void this.listen(result.fullStream)
      await result.warnings // resolves when the provider emits stream-start
      signal.throwIfAborted()
      clearTimeout(this.timer)
      this.ready = true
      this.timer = setTimeout(() => this.fail(LIMIT), MAX_SECONDS * 1000)
    } catch (error) {
      this.close()
      throw new Error(message(error))
    }
  }

  push(samples: Float32Array) {
    if (!this.ready || !this.input) return
    if (!(samples instanceof Float32Array) || samples.length > RATE || !samples.length) return
    this.count += samples.length
    if (this.count > RATE * MAX_SECONDS) return this.fail(LIMIT)
    if ((this.input.desiredSize ?? 0) < samples.length * 2) {
      return this.fail('Audio konnte nicht rechtzeitig übertragen werden. Bitte neu starten.')
    }
    try {
      this.input.enqueue(encode(samples))
    } catch {
      this.fail(message(null))
    }
  }

  private async listen(stream: AsyncIterable<TranscriptionStreamPart>) {
    let draft = ''
    try {
      for await (const part of stream) {
        if (this.controller.signal.aborted) return
        if (part.type === 'error') throw part.error
        if (part.type === 'raw') continue
        draft = part.type === 'transcript-delta' ? draft + part.delta : part.text
        if (draft.length > 4000)
          return this.fail('Der Sprachauftrag ist zu lang. Bitte in kürzere Sätze aufteilen.')
        if (part.type === 'transcript-final') {
          if (draft.trim()) this.emit({ kind: 'final', text: draft.trim() })
          draft = ''
        } else {
          this.emit({ kind: 'partial', text: draft })
        }
      }
      this.fail('Sprachsitzung beendet. Bitte bei Bedarf neu starten.')
    } catch (error) {
      this.fail(message(error))
    }
  }

  private fail(text: string) {
    const notify = this.ready
    this.close()
    if (notify) this.emit({ kind: 'error', text })
  }

  close() {
    this.ready = false
    clearTimeout(this.timer)
    this.controller.abort()
    this.input = undefined
  }
}
