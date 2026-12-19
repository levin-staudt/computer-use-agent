import test from 'node:test'
import assert from 'node:assert/strict'
import { LuminanceGate, luminance } from '../src/main/luminance'

const plane = (value: number, width = 1000, height = 700) => ({
  width,
  height,
  samples: new Uint8Array(256 * 160).fill(value),
})
test('thumbnail input uses BGRA luminance, with no alpha channel in the comparison', () => {
  const values = luminance(Buffer.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]))
  assert.deepEqual([...values], [29, 149, 77, 255])
})

test('slow drift accumulates against the accepted frame, and geometry resets the comparison', () => {
  const gate = new LuminanceGate()
  assert.equal(gate.accept(plane(80)), true)
  assert.equal(gate.accept(plane(80)), false)
  assert.equal(gate.accept(plane(81)), false)
  assert.equal(gate.accept(plane(82)), true)
  assert.equal(gate.accept(plane(82, 1100, 770)), true)
})

test('opposing changes with identical mean brightness still trigger the gate', () => {
  const gate = new LuminanceGate()
  gate.accept(plane(128))
  const moved = plane(128)
  moved.samples.fill(28, 0, 1024)
  moved.samples.fill(228, 1024, 2048)
  assert.equal(gate.accept(moved), true)
})

test('a short flash is discarded, a persistent small edit passes once and a moving spinner is ignored', () => {
  const gate = new LuminanceGate()
  const changed = (start: number) => {
    const next = plane(220)
    next.samples.fill(20, start, start + 9)
    return next
  }
  gate.accept(plane(220))
  assert.equal(gate.accept(changed(10)), false)
  assert.equal(gate.accept(plane(220)), false)
  assert.equal(gate.accept(changed(10)), false)
  assert.equal(gate.accept(changed(30)), false)
  assert.equal(gate.accept(changed(50)), false)
  assert.equal(gate.accept(changed(50)), true)
  assert.equal(gate.accept(changed(50)), false)
})
