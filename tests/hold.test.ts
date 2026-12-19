import test from 'node:test'
import assert from 'node:assert/strict'
import { Hold } from '../src/ui/hold'
import { wave } from '../src/main/clip'

test('only releasing the initiating input may submit once, never a delayed or cancelled permission', () => {
  const h = new Hold()
  const first = h.start('pointer')
  assert.ok(first)
  assert.equal(h.start('key'), undefined)
  assert.equal(h.release('key'), false)
  assert.equal(h.release('pointer'), false)
  assert.equal(h.ready(first), false)
  const second = h.start('key')!
  assert.ok(h.ready(second))
  assert.equal(h.release('key'), true)
  assert.equal(h.release('key'), false)
  h.cancel()
  assert.equal(h.current(second), false)
})
test('silent, nonfinite and overlong clips never go to the gateway', () => {
  const data = new Float32Array(8000)
  assert.equal(wave(data), undefined)
  assert.equal(wave(new Float32Array(16000 * 46).fill(0.2)), undefined)
  data.fill(0.3)
  const encoded = wave(data)!
  assert.equal(encoded.toString('ascii', 0, 4), 'RIFF')
  assert.equal(encoded.readUInt32LE(24), 16000)
  assert.equal(encoded.readUInt32LE(40), 16000)
  data[0] = NaN
  assert.equal(wave(data), undefined)
})
