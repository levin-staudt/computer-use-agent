import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Point, Rectangle } from 'electron'
import { placement, trackAvoidance } from '../src/main/avoidance'

const area = { x: 0, y: 30, width: 1200, height: 800 }
const initial = { x: 280, y: 36, width: 640, height: 240 }
const target = { x: 260, y: 140, width: 400, height: 60 }

function separate(a: Rectangle, b: Rectangle) {
  return a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
}

test('a live input target can be covered even with the mouse outside Glide', () => {
  const cursor = { x: 500, y: 829, width: 1, height: 1 }
  const next = placement(initial, [area], [cursor, target])!
  assert.ok(separate(next, cursor) && separate(next, target))
  assert.deepEqual(placement(next, [area], [cursor, target]), next)
})

test('fits in the only gap between obstacles even if every corner is blocked', () => {
  const top = { x: 0, y: 30, width: 1200, height: 280 }
  const bottom = { x: 0, y: 550, width: 1200, height: 280 }
  assert.deepEqual(placement(initial, [area], [top, bottom]), { ...initial, y: 310 })
  assert.equal(placement(initial, [area], [top, { ...bottom, y: 549 }]), undefined)
})

test('another monitor with a negative origin is usable when the main screen is full', () => {
  const left = { ...area, x: -1200, y: -300 }
  const next = placement(initial, [area, left], [area])!
  assert.ok(next.x >= left.x && next.x + next.width <= 0)
  assert.ok(next.y >= left.y && next.y + next.height <= left.y + left.height)
})

function fixture(workArea = area, convert = (p: Point) => p, platform: NodeJS.Platform = 'win32') {
  const state = {
    bounds: { ...initial },
    cursor: { x: 1150, y: 800 },
    ignored: false,
    moves: 0,
    refuseMove: false,
  }
  const tracker = trackAvoidance(
    {
      getBounds: () => ({ ...state.bounds }),
      isDestroyed: () => false,
      setPosition(x, y) {
        state.moves++
        if (!state.refuseMove) state.bounds = { ...state.bounds, x, y }
      },
      setIgnoreMouseEvents(ignore) {
        state.ignored = ignore
      },
    },
    {
      getCursorScreenPoint: () => state.cursor,
      getAllDisplays: () => [{ workArea }],
      screenToDipPoint: convert,
    },
    platform,
  )
  return { state, tracker }
}

test('scaled input bounds stay clear through cursor changes and renderer resize', (t) => {
  const { state, tracker } = fixture(area, ({ x, y }) => ({ x: x / 2, y: y / 2 }))
  t.after(tracker.stop)
  const input = { x: 350, y: 180, width: 200, height: 80 }
  const release = tracker.beforeAction({ x: 700, y: 360, width: 400, height: 160 })
  assert.ok(separate(state.bounds, input))
  state.bounds = { ...initial, height: 330 }
  state.cursor = { x: 350, y: 815 }
  tracker.refresh()
  assert.ok(separate(state.bounds, input))
  assert.ok(state.bounds.y + state.bounds.height <= state.cursor.y)
  release()
  tracker.stop()
  assert.deepEqual(state.bounds, { ...initial, height: 330 })
})

test('macOS uses screen points and keeps the delivery point of a full-screen document visible', (t) => {
  const { state, tracker } = fixture(area, () => assert.fail('already in points'), 'darwin')
  t.after(tracker.stop)
  state.bounds.y = 300
  const release = tracker.beforeAction(area)
  assert.ok(separate(state.bounds, { x: 600, y: 430, width: 1, height: 1 }))
  release()
})

test('a deferred window-manager move cannot leave the panel intercepting input', (t) => {
  const { state, tracker } = fixture()
  t.after(tracker.stop)
  state.refuseMove = true
  const release = tracker.beforeAction(target)
  assert.equal(state.ignored, true)
  release()
  assert.equal(state.ignored, false)
})

test('approvals stay reachable, small movements do not cause repeated jumps, and stop restores', (t) => {
  const { state, tracker } = fixture()
  t.after(tracker.stop)
  tracker.pause(true)
  state.cursor = { x: initial.x, y: initial.y }
  tracker.refresh()
  assert.equal(state.moves, 0)
  tracker.pause(false)
  assert.equal(state.moves, 1)
  state.cursor.x += 3
  tracker.refresh()
  assert.equal(state.moves, 1)
  tracker.stop()
  assert.deepEqual(state.bounds, initial)
  tracker.refresh()
  assert.equal(state.moves, 2)
})

test('an unavoidable overlay passes input through only while delivering the action', (t) => {
  const { state, tracker } = fixture(initial)
  t.after(tracker.stop)
  const release = tracker.beforeAction(target)
  assert.equal(state.ignored, true)
  release()
  assert.equal(state.ignored, false)
  tracker.beforeAction(target)
  tracker.pause(true)
  assert.equal(state.ignored, false)
  tracker.pause(false)
  tracker.beforeAction(target)
  tracker.stop()
  assert.equal(state.ignored, false)
})
