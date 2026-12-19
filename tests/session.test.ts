import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Conversation, permitted } from '../src/core/session'
import type { Tool } from '../src/core/types'

test('guide is an allowlist and rejects unknown/future actions', () => {
  const tools = [
    'desktop_point',
    'desktop_click',
    'desktop_wait_for_change',
    'desktop_set_value',
    'create_file',
    'create_folder',
    'read_file',
    'unknown',
  ].map((name) => ({ name })) as Tool[]
  assert.deepEqual(
    permitted(tools, 'guide').map((t) => t.name),
    ['desktop_point', 'desktop_wait_for_change', 'read_file'],
  )
  assert.ok(!permitted(tools, 'drive').some((t) => t.name === 'desktop_point'))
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
