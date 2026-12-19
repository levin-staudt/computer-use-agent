import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EmergencyKey } from '../src/main/emergency'

test('Escape interrupts the active task outside Glide and is released when idle', () => {
  const keys = new Map<string, () => void>()
  const changes: string[] = []
  let stops = 0
  const stop = new EmergencyKey(
    {
      register(key, fn) {
        keys.set(key, fn)
        return true
      },
      unregister(key) {
        keys.delete(key)
      },
    },
    () => {
      stops++
    },
    (key) => changes.push(key),
  )
  assert.equal(keys.size, 0)
  stop.set('task', true)
  stop.set('audio', true)
  keys.get('Escape')!()
  assert.equal(stops, 1)
  stop.set('task', false)
  assert.ok(keys.has('Escape'))
  stop.set('audio', false)
  assert.equal(keys.size, 0)
  assert.deepEqual(changes, ['Esc', ''])
})

test('fallback never unbinds another application’s reserved key and failures are surfaced', () => {
  const changes: string[] = []
  const removed: string[] = []
  let reserved = false
  const stop = new EmergencyKey(
    {
      register(key) {
        if (key === 'Escape') throw Error('unavailable')
        return !reserved
      },
      unregister(key) {
        removed.push(key)
      },
    },
    () => {},
    (key) => changes.push(key),
  )
  stop.set('task', true)
  stop.set('task', false)
  reserved = true
  stop.set('task', true)
  stop.clear()
  assert.deepEqual(removed, ['F8'])
  assert.deepEqual(changes, ['F8', '', 'unavailable', ''])
})
