import test from 'node:test'
import assert from 'node:assert/strict'
import { Goals } from '../src/core/goals'
import { PartialResult } from '../src/core/observation'

const msg = 'Wo ist mein Rad?'
const entry = '["@snap1:e1","textbox","Text","' + msg + '","TypeText"]'
const scene = { frame: 'a'.repeat(20), changed: true, image: 'not-sent' }
const send = { goal: 1, evidence: msg }
test('rejects drafts, old replies, repeated submissions, future goals and stale visual evidence', () => {
  const goals = new Goals(() => {}, true)
  const plan = [
    { kind: 'send', label: 'Send' },
    { kind: 'read', label: 'Read' },
  ]
  assert.equal(goals.start(plan), true)
  assert.equal(goals.start([{ kind: 'read', label: 'other' }]), false)
  const earlier = '[null,"text","old answer",null]'
  goals.observe(entry + '\n' + earlier, scene)
  assert.equal(goals.check(send), false)
  goals.mutate('desktop_press', { key: 'return' })
  assert.equal(goals.allowed('desktop_press'), false)
  goals.observe(entry.replace('snap1', 'snap2') + '\n' + earlier, { ...scene, changed: false })
  assert.equal(goals.check(send), false)
  assert.equal(goals.check({ ...send, frame: scene.frame }), false)
  const sent = '[null,"statictext","' + msg + '",null]\n' + earlier
  goals.observe(sent)
  assert.equal(goals.check({ ...send, goal: 2, answer: 'ok' }), false)
  assert.ok(goals.check(send))
  assert.equal(goals.allowed('desktop_type'), false)
  assert.equal(goals.allowed('desktop_scroll'), true)
  for (const evidence of [msg, 'old answer', 'invention'])
    assert.equal(goals.check({ goal: 2, evidence, answer: evidence }), false)
  assert.ok(goals.failure(new Error('Missing reply')) instanceof PartialResult)
})
test('new references or a caret alone never prove a change', () => {
  const goals = new Goals(() => {}, false)
  goals.start([{ kind: 'change', label: 'Einstellung ändern' }])
  goals.observe(entry, scene)
  goals.mutate('desktop_click', { ref: '@snap1:e1' })
  const frame = 'b'.repeat(20)
  goals.observe(entry.replace('snap1', 'snap2'), { ...scene, frame, changed: false })
  assert.equal(goals.check({ goal: 1, frame, evidence: 'Erledigt', answer: 'ok' }), false)
  goals.switchWindow()
  assert.equal(goals.check({ goal: 1, frame, evidence: 'Erledigt', answer: 'ok' }), false)
})

test('typing text alone is never evidence of sending, including with a fresh frame', () => {
  const goals = new Goals(() => {}, false)
  goals.start([{ kind: 'send', label: 'Senden' }])
  goals.observe('["@snap1:e1","entry","Text",null]', scene)
  goals.mutate('desktop_type', { ref: '@snap1:e1', text: msg })
  const frame = 'c'.repeat(20)
  goals.observe(entry, { ...scene, frame })
  assert.equal(goals.check({ ...send, frame, answer: 'ok' }), false)
})

test('scrolling to the delivered message retains the pre-send comparison', () => {
  const goals = new Goals(() => {}, false)
  goals.start([{ kind: 'send', label: 'Senden' }])
  goals.observe(entry)
  goals.mutate('desktop_press', { key: 'return' })
  goals.observe('[null,"text","Verlauf",null]')
  goals.mutate('desktop_scroll', { ref: '@new:e1', deltaY: 3 })
  goals.observe('[null,"statictext","' + msg + '",null]')
  assert.ok(goals.check({ ...send, answer: 'Gesendet.' }))
})

test('a visual change can still be confirmed after a second stable observation', () => {
  const goals = new Goals(() => {}, false)
  goals.start([{ kind: 'change', label: 'Umschalten' }])
  goals.observe(entry, scene)
  goals.mutate('desktop_click', { ref: '@snap1:e1' })
  const frame = 'd'.repeat(20)
  goals.observe(entry, { ...scene, frame })
  goals.observe(entry, { ...scene, frame, changed: false })
  assert.ok(goals.check({ goal: 1, frame, evidence: 'Schalter grün', answer: 'Aktiviert.' }))
})
