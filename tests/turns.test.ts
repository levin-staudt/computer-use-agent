import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Turns, voiceCommand } from '../src/ui/turns'
import type { Request } from '../src/shared'

const req: Request = {
  task: 'A',
  model: 'deepseek-v4-pro',
  reasoning: 'low',
  vision: false,
  mode: 'drive',
  followUp: false,
}
test('interruption cancels execution, drops queued corrections, waits for cleanup', async () => {
  const events: string[] = []
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  const turns = new Turns({
    async start({ task }) {
      events.push(task)
      if (task === 'A') await waiting
      return { status: 'done', message: task, ms: 0 }
    },
    stop() {
      events.push('stop')
    },
  })
  const a = turns.submit(req)
  await Promise.resolve()
  const b = turns.submit({ ...req, task: 'B' })
  const c = turns.submit({ ...req, task: 'C' })
  assert.deepEqual(events, ['A', 'stop'])
  release()
  assert.equal(await a, undefined)
  assert.equal(await b, undefined)
  assert.equal((await c)?.message, 'C')
  assert.deepEqual(events, ['A', 'stop', 'C'])
})
test('voice stop and marker commands are local and unambiguous', () => {
  assert.equal(voiceCommand('Glide, Stopp!'), 'stop')
  assert.equal(voiceCommand('Markierung entfernen.'), 'clear')
  assert.equal(voiceCommand('Schreibe Stopp in eine Datei'), 'task')
  assert.equal(voiceCommand('Glide, cancel!'), 'stop')
  assert.equal(voiceCommand('Clear the marker.'), 'clear')
  assert.equal(voiceCommand('Hide arrow'), 'clear')
  assert.equal(voiceCommand('Write stop in the file'), 'task')
  assert.equal(voiceCommand('Cancel my appointment.'), 'task')
})
