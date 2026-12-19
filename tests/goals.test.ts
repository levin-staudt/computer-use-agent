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

test('committing an inline name creates a new file tree item even if the draft had the same name', () => {
  const draft = '[null,"textfield","Name","Coral","focused","TypeText"]'
  const item = '[null,"treeitem","Coral",null,"selected"]'
  const result = { goal: 1, evidence: 'Coral', answer: 'Created' }
  for (const [before, after, accepted] of [
    [draft, item, true],
    [draft, draft, false],
    [draft + '\n' + item, item, false],
    [draft, '[null,"button","Coral",null]', false],
  ] as const) {
    const goals = new Goals(() => {}, true)
    goals.start([{ kind: 'change', label: 'New folder' }])
    goals.observe(before)
    goals.mutate('desktop_press', { key: 'return' })
    goals.observe(after)
    assert.equal(!!goals.check(result), accepted)
  }
})

test('visible save transition is bound to the same edited document and quoted content', () => {
  const title = 'Window title: "draft.txt"'
  const dirty = 'Window title: "draft.txt — Edited"'
  for (const [before, after, key, accepted] of [
    [dirty, title, 'cmd+s', true],
    [dirty, dirty, 'cmd+s', false],
    [dirty, title, 'return', false],
    [dirty, 'Window title: "other.txt"', 'cmd+s', false],
    [title, title, 'cmd+s', false],
  ] as const) {
    const goals = new Goals(() => {}, true)
    goals.start([{ kind: 'change', label: 'Save' }])
    goals.observe(before + '\n' + entry)
    goals.mutate('desktop_press', { key })
    goals.observe(after + '\n' + entry)
    assert.equal(!!goals.check({ ...send, answer: 'Saved' }), accepted)
  }
})

test('multi-field reading requires each line in the same live document', () => {
  const goals = new Goals(() => {}, true)
  goals.start([{ kind: 'read', label: 'Read details' }])
  goals.observe('[null,"statictext","Reference: 125",null]\n[null,"statictext","Total: 7.59",null]')
  for (const second of ['Total: 9.59', 'Total: 7.59']) {
    assert.equal(!!goals.check({ goal: 1, evidence: 'Reference: 125\n' + second, answer: second }), second === 'Total: 7.59')
  }
})

test('TextEdit separates the edit marker from its window title in accessibility', () => {
  const view = 'TextEdit\nWindow title: "note.txt"\n' + entry + '\n'
  const label = '[null,"statictext","note.txt","note.txt"]'
  const marker = '[null,"statictext","—","—"]\n'
  for (const [after, ok] of [[label, true], [marker + label, false], ['', false]] as const) {
    const goals = new Goals(() => {}, true)
    goals.start([{ kind: 'change', label: 'Save' }])
    goals.observe(view + marker + label)
    goals.mutate('desktop_press', { key: 'cmd+s' })
    goals.observe(view + after)
    assert.equal(goals.hint.includes("task_check"), ok)
    assert.equal(!!goals.check({ ...send, answer: 'Saved' }), ok)
  }
})

test('a read-only plan cannot complete an explicit request to save a document', () => {
  const readOnly = [{ kind: 'read', label: 'Read details' }]
  const goals = new Goals(() => {}, true, 'Check the opening hours and save them in hours.txt')
  assert.equal(goals.start(readOnly), false)
  assert.ok(goals.start([...readOnly, { kind: 'change', label: 'Save details' }]))
  assert.ok(new Goals(() => {}, true, 'Read hours.txt').start(readOnly))
  assert.ok(new Goals(() => {}, true, 'Read the Save button in report.txt').start(readOnly))
  assert.ok(!new Goals(() => {}, false, 'Such die Öffnungszeiten und schreib sie in zeiten.txt.').start(readOnly))
})

test('editor dirty dot must clear on save without changing title identity or text', () => {
  for (const [title, expected] of [['data.md', true], ['● data.md', false], ['other.md', false]] as const) {
    const goals = new Goals(() => {}, true)
    goals.start([{ kind: 'change', label: 'Save' }])
    goals.observe('Code\nWindow title: "● data.md"\n' + entry)
    goals.mutate('desktop_press', { key: 'cmd+s' })
    goals.observe('Code\nWindow title: "' + title + '"\n' + entry)
    assert.equal(!!goals.check({ ...send, answer: 'Saved' }), expected)
  }
})

test('file organization requires a change, not just listing what is visible', () => {
  const goals = new Goals(() => {}, false, 'Sortiere die Bilder in Ordner und benenne sie um.')
  assert.equal(goals.start([{ kind: 'read', label: 'Dateien ansehen' }]), false)
})
