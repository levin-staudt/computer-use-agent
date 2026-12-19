import test from 'node:test'
import assert from 'node:assert/strict'
import { Meter, deepSeekUsd } from '../src/core/cost'
import { Archive } from '../src/main/archive'

const monday = Date.parse('2026-12-21T06:00:00Z')
const usage = { prompt: 1000, cached: 400, completion: 100, reasoning: 35 }
test('per-call prices account for cache, UTC peak boundaries and weekends, without double counting reasoning', () => {
  for (const [ms, peak] of [
    [monday, 2],
    [monday - 1, 1],
    [monday - 86400000, 1],
    [monday + 4 * 3600000, 1],
  ]) {
    assert.equal(deepSeekUsd('deepseek-flash', usage, ms), (151.2 * peak) / 1e6)
    assert.equal(deepSeekUsd('deepseek-v4-pro', usage, ms), (602.8 * peak) / 1e6)
  }
})
test('unknown bills and unfinished requests never look free, even alongside successful requests', () => {
  const meter = new Meter()
  assert.equal(meter.total().missing, 0)
  meter.begin()
  assert.equal(meter.total().missing, 1)
  meter.inference('deepseek-flash', usage, monday)
  assert.equal(meter.total().missing, 0)
  assert.equal(meter.total().usd, 302.4 / 1e6)
  meter.begin()
  meter.inference('deepseek-flash', undefined, monday)
  assert.equal(meter.total().missing, 1)
})
test('follow-ups share totals, stopped runs survive reload, deletion forgets the active chat', async () => {
  let disk = ''
  const storage = {
    load: async () => disk,
    save: async (s: string) => {
      disk = s
    },
  }
  const store = new Archive(storage)
  const turn = {
    task: 'Hallo',
    status: 'done' as const,
    message: 'Hi',
    ms: 50,
    at: 1,
    model: 'local' as const,
    cost: { usd: 0.03, missing: 0, tokens: 10, calls: 1 },
  }
  const first = await store.record(false, turn)
  const next = await store.record(true, { ...turn, status: 'stopped' })
  assert.equal(next.id, first.id)
  assert.equal(next.cost.usd, 0.06)
  await store.record(false, { ...turn, status: 'partial', message: 'Question sent, answer missing.' })
  // Legacy chat and turn totals remain readable after retiring the old counter.
  disk = disk.replaceAll('"tokens":', '"reviews":2,"tokens":')
  const loaded = new Archive(storage)
  const { chats } = await loaded.read()
  assert.equal(chats.length, 2)
  assert.equal(chats[0].turns[0].status, 'partial')
  assert.equal(chats[1].cost.usd, 0.06)
  assert.ok(!('reviews' in chats[1].turns[0].cost))
  assert.equal(chats[1].turns[1].status, 'stopped')
  await loaded.remove(chats[0].id)
  assert.equal((await new Archive(storage).read()).chats.length, 1)
  const fresh = await loaded.record(true, turn)
  assert.notEqual(fresh.id, first.id)
})
test('a locked archive stays untouched, with visible session-only history', async () => {
  let writes = 0
  const store = new Archive({
    load: async () => {
      throw Error()
    },
    save: async () => {
      writes++
    },
  })
  await store.record(false, {
    task: 'Test',
    message: 'Hi',
    status: 'done',
    ms: 20,
    at: 1,
    model: 'local',
    cost: new Meter().total(),
  })
  const result = await store.read()
  assert.equal(result.temporary, true)
  assert.equal(result.chats.length, 1)
  assert.equal(writes, 0)
})

test('failed writes cannot turn deletion of previously saved messages into a false success', async () => {
  let disk = ''
  let locked = false
  const store = new Archive({
    load: async () => disk,
    save: async (s: string) => {
      if (locked) throw Error()
      disk = s
    },
  })
  const entry = {
    task: 'Hallo',
    message: 'Hi',
    status: 'done' as const,
    ms: 10,
    at: 5,
    cost: new Meter().total(),
  }
  const first = await store.record(false, entry)
  locked = true
  const second = await store.record(false, entry)
  assert.ok(second.temporary)
  assert.equal(await store.remove(first.id), false)
  assert.equal(await store.remove(second.id), true)
  assert.ok(disk.includes(first.id))
})
