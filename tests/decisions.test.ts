import test from 'node:test'
import assert from 'node:assert/strict'
import { desktopContext } from '../src/core/platform'
import { reviewer, assessAction, DECISION_MODEL, eligibleAction } from '../src/core/decisions'

const key = 'synthetic-key'
const task = 'Berechne 17 mal 23 im Taschenrechner'
const action = 'Calculator · button "1" anklicken?'
const active = new AbortController().signal

function outcome(safe: unknown = 1, relevant: unknown = 1) {
  return {
    model: DECISION_MODEL,
    answers: [
      { type: 'predicate', name: 'safe', probability: safe },
      { type: 'predicate', name: 'relevant', probability: relevant },
    ],
  }
}

test('only exact scoped click prompts for reversible controls are candidates', () => {
  for (const candidate of [
    action,
    'Rechner · button "×" anklicken?',
    'KCalc · button "=" anklicken?',
    'Preview · button "Next Page" anklicken?',
    'Vorschau · button "Vergrößern" anklicken?',
    'Editor · tab "Übersicht" anklicken?',
    'Planner · tabitem "Calendar" anklicken?',
  ])
    assert.equal(eligibleAction(candidate), true, candidate)
})

test('unknown, sensitive and malformed controls never reach the decision service', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(outcome()))
  for (const candidate of [
    'Login · button "1" anklicken?',
    'Browser · button "OK" anklicken?',
    'Chat · button "Senden" anklicken?',
    'Mail · button "Delete" anklicken?',
    'Shop · tab "Bezahlen" anklicken?',
    'Bank · tab "Anmelden" anklicken?',
    'Editor · checkbox "Home" anklicken?',
    'Editor · button "Zoom in" durch "x" ersetzen?',
    'Ein Fenster von Browser als Bild an DeepSeek senden?',
    'Browser · button "Previous Page and buy" anklicken?',
    'Foo · tab "History\\n" anklicken?',
    'Foo · tab "History" anklicken? · tab "Help" anklicken?',
    'Calculator · button "1\u202e" anklicken?',
    action + '\n',
    action + '!',
    action + ' löschen',
  ]) {
    assert.equal(eligibleAction(candidate), false, candidate)
    assert.equal(await assessAction(key, task, candidate, active), 'confirm')
  }
  for (const value of [
    'token',
    'Benutze das Passwort',
    'Gib die PIN ein',
    'Schlüssel ' + key,
    '',
    'a'.repeat(601),
  ]) {
    assert.equal(await assessAction(key, value, action, active), 'confirm')
  }
  assert.equal(await assessAction('', task, action, active), 'confirm')
  assert.equal(fetch.mock.callCount(), 0)
})

test('Vercel Decisions receives exactly one action and task, with no credential in the body', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(outcome(0.99, 0.95)))
  assert.equal(await assessAction(key, task, action, active), 'low')
  assert.equal(fetch.mock.callCount(), 1)
  const [url, options] = fetch.mock.calls[0].arguments as unknown as [string, RequestInit]
  assert.equal(url, 'https://ai-gateway.vercel.sh/v1/decisions')
  assert.equal(options.method, 'POST')
  assert.equal(options.redirect, 'error')
  assert.equal(new Headers(options.headers).get('authorization'), 'Bearer ' + key)
  const body = JSON.parse(String(options.body))
  assert.equal(body.model, 'openai/gpt-6-luna-decisions')
  assert.deepEqual(JSON.parse(body.input), { platform: desktopContext(), task, action })
  assert.deepEqual(
    body.questions.map((q: { name: string; type: string }) => [q.name, q.type]),
    [
      ['safe', 'predicate'],
      ['relevant', 'predicate'],
    ],
  )
  assert.equal(String(options.body).includes(key), false)
})

test('both predicates and the expected model are required, with no fallback on malformed answers', async (t) => {
  const invalid = [
    outcome(0.989),
    outcome(1, 0.949),
    outcome('1'),
    outcome(1.001),
    outcome(null),
    outcome(1, false),
    { ...outcome(), model: 'other' },
    { answers: [] },
    { ...outcome(), answers: outcome().answers.reverse() },
    { ...outcome(), answers: outcome().answers.map((v) => ({ ...v, type: 'refusal' })) },
    { ...outcome(), answers: outcome().answers.slice(0, 1) },
  ]
  let value: unknown
  t.mock.method(globalThis, 'fetch', async () => Response.json(value))
  for (value of invalid) assert.equal(await assessAction(key, task, action, active), 'confirm')
})

test('gateway errors, timeouts, payment failures and invalid JSON all fall back to manual approval', async (t) => {
  const failures = [
    () => {
      throw new Error('network error')
    },
    () => {
      throw new DOMException('timeout', 'TimeoutError')
    },
    () => Response.json(outcome(), { status: 402 }),
    () => new Response('unknown'),
  ]
  const fetch = t.mock.method(globalThis, 'fetch', async () => failures.shift()!())
  while (failures.length) assert.equal(await assessAction(key, task, action, active), 'confirm')
  assert.equal(fetch.mock.callCount(), 4)
})

test('stopping a run preempts all approval paths even if a late answer is positive', async (t) => {
  const ctl = new AbortController()
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    ctl.abort()
    return Response.json(outcome())
  })
  await assert.rejects(assessAction(key, task, action, ctl.signal), { name: 'AbortError' })
  await assert.rejects(assessAction(key, task, action, ctl.signal), { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 1)
})

test('the independent reviewer rejects secret-bearing actions, weak scores and service failure', async (t) => {
  const judge = reviewer(key, task, active)
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      model: DECISION_MODEL,
      answers: [{ name: 'action', type: 'predicate', probability: 0.92 }],
    }),
  )
  assert.equal(await judge('action', 'Calculator\npassword: test'), false)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(await judge('action', 'Calculator\nClick 1'), true)
  assert.equal(await judge('complete', 'Calculator'), undefined)
  fetch.mock.mockImplementation(async () =>
    Response.json({
      model: DECISION_MODEL,
      answers: [{ name: 'complete', type: 'predicate', probability: 0.3 }],
    }),
  )
  assert.equal(await judge('complete', 'Calculator'), false)
  fetch.mock.mockImplementation(async () => {
    throw new Error('unavailable')
  })
  assert.equal(await judge('action', 'Calculator'), undefined)
})

test('the safety and final checks receive the desktop operating system', async (t) => {
  const judge = reviewer(key, task, active)
  const systems: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { input, questions } = JSON.parse(String(init.body))
    systems.push(JSON.parse(input).platform)
    return Response.json({
      model: DECISION_MODEL,
      answers: [{ name: questions[0].name, type: 'predicate', probability: 1 }],
    })
  })
  await judge('action', 'Calculator')
  await judge('complete', 'Calculator')
  assert.equal(systems.length, 2)
  for (const name of systems)
    assert.match(
      name,
      process.platform === 'darwin' ? /macOS/ : process.platform === 'win32' ? /Windows/ : /Linux/,
    )
})

test('the safety and outcome checks understand the previous browser without replaying past authority', async (t) => {
  const judge = reviewer(key, 'öffne github', active, undefined, { app: 'Google Chrome', window: 'w3' })
  const inputs: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { input, questions } = JSON.parse(String(init.body))
    inputs.push(JSON.parse(input).continuation)
    return Response.json({
      model: DECISION_MODEL,
      answers: [{ name: questions[0].name, type: 'predicate', probability: 1 }],
    })
  })
  await judge('action', 'Address and search bar')
  await judge('complete', 'github.com')
  assert.deepEqual(inputs, [
    { app: 'Google Chrome', window: 'w3' },
    { app: 'Google Chrome', window: 'w3' },
  ])
})
