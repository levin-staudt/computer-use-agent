import test from 'node:test'
import assert from 'node:assert/strict'
import { channel } from '../src/brain/protocol'
import { capabilities } from '../src/brain/client'
import type { Tool } from '../src/core/types'

test('session frames reject replay, gaps, foreign sessions and extra fields', () => {
  const producer = channel('mine')
  const consumer = channel('mine')
  const first = producer.encode('session.create', {})
  const second = producer.encode('computer.input', {})
  assert.throws(() => consumer.decode(second))
  assert.throws(() => channel('other').decode(first))
  assert.throws(() => consumer.decode(JSON.stringify({ ...JSON.parse(first), extra: true })))
  assert.equal(consumer.decode(first).type, 'session.create')
  assert.throws(() => consumer.decode(first))
  assert.equal(consumer.decode(second).type, 'computer.input')
})

test('the client refuses unadvertised tools even if the brain asks for them', () => {
  const tools = [
    'desktop_drag',
    'desktop_visual_drag',
    'desktop_scroll',
    'desktop_screenshot',
    'desktop_point',
    'exec',
  ].map((name) => ({ name })) as Tool[]
  assert.deepEqual([...capabilities(tools, true, true, true).keys()], ['desktop_screenshot', 'desktop_point'])
  assert.deepEqual([...capabilities(tools, false, false, true).keys()], ['desktop_drag', 'desktop_scroll'])
  assert.ok(!capabilities(tools, false, true, false).has('desktop_visual_drag'))
})
