import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Conversation, mouseMoved, permitted } from '../src/core/session'
import type { Tool } from '../src/core/types'

test('both modes allow only explicit desktop actions', () => {
  const tools = [
    'desktop_point',
    'desktop_click',
    'desktop_wait_for_change',
    'desktop_type',
    'desktop_press',
    'desktop_set_value',
    'create_file',
    'create_folder',
    'read_file',
    'unknown',
  ].map((name) => ({ name })) as Tool[]
  assert.deepEqual(
    permitted(tools, 'guide').map((t) => t.name),
    ['desktop_point', 'desktop_wait_for_change'],
  )
  assert.deepEqual(
    permitted(tools, 'drive').map((t) => t.name),
    ['desktop_click', 'desktop_wait_for_change', 'desktop_type', 'desktop_press'],
  )
})
test('pointer motion pauses automated approvals past the jitter threshold', () => {
  assert.equal(mouseMoved({ x: 0, y: 0 }, { x: 0, y: 6 }), false)
  assert.equal(mouseMoved({ x: 0, y: 0 }, { x: 5, y: -5 }), true)
})
test('follow up preserves interrupted state and isolates contexts', () => {
  const c = new Conversation()
  c.begin('Editor', 'A', false).finish('fertig')
  c.begin('Editor', 'B', true)
  const { history } = c.begin('Editor', 'C', true)
  assert.equal(history[0].result, 'fertig')
  assert.match(history[1].result, /Unterbrochen/)
  assert.deepEqual(c.begin('Other', 'D', true).history, [])
  assert.deepEqual(c.begin('Other', 'E', false).history, [])
  c.clear()
  assert.deepEqual(c.begin('Other', 'F', true).history, [])
})

test('only drive mode permits wheel and drag input', () => {
  const tools = ['desktop_drag', 'desktop_visual_drag', 'desktop_scroll'].map((name) => ({ name })) as Tool[]
  assert.deepEqual(permitted(tools, 'guide'), [])
  assert.deepEqual(permitted(tools, 'drive'), tools)
})
