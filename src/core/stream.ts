import { z } from 'zod'
import type { InferenceSample } from './types'

const part = z.object({
  index: z.literal(0),
  finish_reason: z.string().nullish(),
  delta: z.object({
    content: z.string().nullish(),
    reasoning_content: z.string().nullish(),
    tool_calls: z
      .array(
        z.object({
          index: z.number().int().min(0).max(15),
          id: z.string().nullish(),
          type: z.literal('function').optional(),
          function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }),
        }),
      )
      .nullish(),
  }),
})

// DeepSeek attaches usage to the finish event. Release the reader immediately
// at that boundary. Partial argument JSON is never an executable command.
export type StreamCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
export async function readCompletion(
  response: Response,
  sample: InferenceSample,
  signal: AbortSignal,
  start?: (call: StreamCall) => boolean,
) {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const text = await response.text()
    sample.responseBytes = Buffer.byteLength(text)
    return JSON.parse(text)
  }
  const invalid = () => new Error('DeepSeek hat keine gültige Antwort geliefert.')
  const reader = response.body?.getReader()
  if (!reader) throw invalid()
  const abort = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', abort, { once: true })
  const calls: StreamCall[] = []
  let dispatched = false
  let pending = '',
    text = '',
    reasoning = '',
    bytes = 0
  const decoder = new TextDecoder()
  try {
    while (true) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      if (done) throw invalid()
      bytes += value.length
      if (bytes > 4 * 1024 * 1024) throw invalid()
      pending += decoder.decode(value, { stream: true })
      const lines = pending.split('\n')
      pending = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') throw invalid()
        const frame = JSON.parse(data)
        if (frame.error || frame.choices?.length !== 1) throw invalid()
        const result = part.safeParse(frame.choices[0])
        if (!result.success) throw invalid()
        const { delta, finish_reason } = result.data
        text += delta.content ?? ''
        reasoning += delta.reasoning_content ?? ''
        for (const t of delta.tool_calls ?? []) {
          if (t.index > calls.length) throw invalid()
          if (dispatched && t.index === 0 && (t.function.name || t.function.arguments?.trim()))
            throw invalid()
          const call = (calls[t.index] ??= {
            id: '',
            type: 'function',
            function: { name: '', arguments: '' },
          })
          if (t.id && call.id && t.id !== call.id) throw invalid()
          if (t.id) call.id = t.id
          call.function.name += t.function.name ?? ''
          call.function.arguments += t.function.arguments ?? ''
        }
        if (!finish_reason) {
          const first = calls[0]
          if (
            !dispatched &&
            calls.length === 1 &&
            first.id &&
            first.function.arguments.trimEnd().endsWith('}')
          )
            dispatched = start?.(first) ?? false
          continue
        }
        if ((finish_reason === 'tool_calls') !== !!calls.length) throw invalid()
        return {
          usage: frame.usage,
          choices: [
            {
              finish_reason,
              message: {
                content: text || null,
                reasoning_content: reasoning || undefined,
                tool_calls: calls.length ? calls : undefined,
              },
            },
          ],
        }
      }
    }
  } finally {
    sample.responseBytes = bytes
    signal.removeEventListener('abort', abort)
    abort()
  }
}
