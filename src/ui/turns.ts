import type { Request, Result } from '../shared'

// An interrupted run must finish cancelling before a replacement may start.
// Never replay a superseded request or let its late result replace the new one.
export class Turns {
  private sequence = 0
  private tail: Promise<void> = Promise.resolve()
  private active = false
  constructor(private api: { start: (r: Request) => Promise<Result>; stop: () => void }) {}
  stop() {
    ++this.sequence
    if (this.active) this.api.stop()
    this.active = false
  }
  submit(request: Request) {
    this.stop()
    const token = this.sequence
    const job = this.tail.then(async () => {
      if (token !== this.sequence) return
      this.active = true
      try {
        const result = await this.api.start(request)
        if (token === this.sequence) return result
      } catch {
        if (token === this.sequence)
          return { status: 'error' as const, message: 'Verbindung zur App unterbrochen.', ms: 0 }
      } finally {
        if (token === this.sequence) this.active = false
      }
    })
    this.tail = job.then(() => {})
    return job
  }
}

export function voiceCommand(text: string) {
  const utterance = text
    .trim()
    .toLowerCase()
    .replace(/[.!?,]+$/, '')
    .replace(/^glide[, ]+/, '')
  if (/^(?:stopp?|halt|abbrechen|aufhören|pause|stoppen|anhalten|cancel)$/.test(utterance)) return 'stop'
  if (/^(?:markierung|hinweis|pfeil) (?:löschen|ausblenden|entfernen)$/.test(utterance)) return 'clear'
  if (/^(?:clear|hide|remove) (?:the )?(?:marker|pointer|arrow|highlight)$/.test(utterance)) return 'clear'
  return 'task'
}
