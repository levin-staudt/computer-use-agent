import { plannerModels } from '../core/models'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { addCost, costSchema } from '../core/cost'

// Older archives contain an extra counter. Drop it on read, keeping the original USD total.
const storedCost = costSchema.strip()
const turn = z.strictObject({
  task: z.string().max(4000),
  message: z.string(),
  status: z.enum(['done', 'error', 'stopped', 'unverified', 'partial']),
  at: z.int().nonnegative(),
  ms: z.number().nonnegative(),
  model: z.enum(['local', ...plannerModels]).optional(),
  cost: storedCost,
})
const chat = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  count: z.int().positive(),
  turns: z.array(turn).min(1).max(100),
  cost: storedCost,
})
export type Chat = z.infer<typeof chat>
export type Turn = z.infer<typeof turn>
export type History = { chats: Chat[]; temporary: boolean; active?: string }

interface Storage {
  load(): Promise<string>
  save(data: string): Promise<void>
}

// Only explicit user turns and final messages enter the archive. Keep the
// planner's short-lived conversation, observations and credentials separate.
export class Archive {
  private chats: Chat[] = []
  private active?: string
  private persisted = new Set<string>()
  private temporary = false
  private queue?: Promise<void>
  constructor(private storage: Storage) {}

  private async load() {
    try {
      const data = await this.storage.load()
      if (data) this.chats = z.array(chat).max(100).parse(JSON.parse(data))
      this.persisted = new Set(this.chats.map((c) => c.id))
    } catch {
      // Never replace an inaccessible encrypted file with an empty archive.
      this.temporary = true
    }
  }
  private serialize<T>(job: () => Promise<T>) {
    const next = (this.queue ?? this.load()).then(job)
    this.queue = next.then(
      () => {},
      () => {},
    )
    return next
  }
  clearActive() {
    this.active = undefined
  }
  read(): Promise<History> {
    return this.serialize(async () => ({ chats: this.chats, temporary: this.temporary, active: this.active }))
  }
  record(followUp: boolean, entry: Turn) {
    return this.serialize(async () => {
      const previous = followUp ? this.chats.find((c) => c.id === this.active) : undefined
      const next: Chat = {
        id: previous?.id ?? randomUUID(),
        title: previous?.title ?? entry.task.slice(0, 180),
        count: (previous?.count ?? 0) + 1,
        turns: [...(previous?.turns ?? []), entry].slice(-100),
        cost: previous ? addCost(previous.cost, entry.cost) : entry.cost,
      }
      this.active = next.id
      this.chats = [next, ...this.chats.filter((c) => c.id !== next.id)].slice(0, 100)
      if (!this.temporary) {
        try {
          await this.storage.save(JSON.stringify(this.chats))
          this.persisted = new Set(this.chats.map((c) => c.id))
        } catch {
          this.temporary = true
        }
      }
      return { id: next.id, cost: next.cost, temporary: this.temporary }
    })
  }
  remove(id: string) {
    return this.serialize(async () => {
      const keep = this.chats.filter((c) => c.id !== id)
      if (keep.length === this.chats.length || (this.temporary && this.persisted.has(id))) return false
      if (!this.temporary) {
        try {
          await this.storage.save(JSON.stringify(keep))
        } catch {
          return false
        }
      }
      this.persisted.delete(id)
      this.chats = keep
      if (this.active === id) this.active = undefined
      return true
    })
  }
}
