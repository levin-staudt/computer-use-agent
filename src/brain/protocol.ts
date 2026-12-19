import { plannerModels } from '../core/models'
import { z } from 'zod'

// A private Glide dialect of the Freefall client/brain envelope. Each direction
// has its own sequence. A broken connection ends the task; never retry input.
export const path = '/v1/session'
export const limit = 34 * 1024 * 1024
const envelope = z.strictObject({
  type: z.enum([
    'session.create',
    'session.created',
    'computer.input',
    'computer.input.ack',
    'computer.input.nack',
    'computer.input.cancel',
    'task.progress',
    'task.cost',
    'task.done',
    'task.error',
  ]),
  session: z.string(),
  id: z.int().positive(),
  ts: z.int(),
  data: z.record(z.string(), z.unknown()),
})
export function channel(session: string) {
  let sent = 0,
    received = 0
  return {
    encode(type: z.infer<typeof envelope>['type'], data: object) {
      return JSON.stringify({ type, id: ++sent, session, ts: Date.now(), data })
    },
    decode(raw: string) {
      const message = envelope.parse(JSON.parse(raw))
      if (message.session !== session || message.id !== received + 1) throw Error('Invalid session')
      received++
      return message
    },
  }
}
export const command = z.strictObject({
  request: z.int().positive(),
  name: z.string(),
  args: z.record(z.string(), z.unknown()),
})
export const step = z.strictObject({
  kind: z.enum(['action', 'plan', 'warning', 'observation']),
  text: z.string(),
})
export const config = z.strictObject({
  platform: z.string(),
  task: z.string().min(1).max(4000),
  model: z.enum(plannerModels),
  reasoning: z.enum(['off', 'low', 'high', 'max']),
  language: z.enum(['de', 'en']),
  initialWindow: z.string(),
  history: z.array(z.strictObject({ task: z.string(), result: z.string() })).max(5),
  continuation: z
    .strictObject({
      app: z.string().min(1).max(128),
      window: z
        .string()
        .regex(/^w[1-9]\d*$/)
        .optional(),
    })
    .optional(),
  tools: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string(),
      parameters: z.record(z.string(), z.unknown()),
    }),
  ),
})
