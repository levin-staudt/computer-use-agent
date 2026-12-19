import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Conversation, mouseMoved, permitted } from '../src/core/session'
import type { Tool } from '../src/core/types'

test('the desktop permits only explicit desktop actions', () => {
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
    permitted(tools).map((t) => t.name),
    ['desktop_click', 'desktop_wait_for_change', 'desktop_type', 'desktop_press'],
  )
})
test('mouse takeover tolerates trackpad jitter but stops deliberate movement', () => {
  assert.equal(mouseMoved({ x: 0, y: 0 }, { x: 0, y: 6 }), false)
  assert.equal(mouseMoved({ x: 0, y: 0 }, { x: 5, y: -5 }), false)
  assert.equal(mouseMoved({ x: 0, y: 0 }, { x: 20, y: 0 }), true)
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

test('the desktop permits wheel and drag input', () => {
  const tools = ['desktop_drag', 'desktop_visual_drag', 'desktop_scroll'].map((name) => ({ name })) as Tool[]
  assert.deepEqual(permitted(tools), tools)
})

test('chat context keeps a local window identity without sharing it as model history', () => {
  const c = new Conversation()
  const anchor = { app: 'Google Chrome', identity: 'private-local-tag' }
  c.begin('desktop', 'öffne chrome', false).finish('Chrome ist geöffnet.', anchor)
  const next = c.begin('desktop', 'öffne github', true)
  assert.deepEqual(next.previousWindow, anchor)
  assert.deepEqual(next.history, [{ task: 'öffne chrome', result: 'Chrome ist geöffnet.' }])
  next.finish('Unbestätigt.')
  assert.deepEqual(c.begin('desktop', 'nochmal', true).previousWindow, anchor)
  assert.equal(c.begin('desktop', 'Öffne Safari', false).previousWindow, undefined)
  c.clear()
  assert.equal(c.begin('desktop', 'weiter', true).previousWindow, undefined)
})
