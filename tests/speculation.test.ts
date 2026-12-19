import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runAgent } from '../src/core/agent'
import type { AgentOptions, Tool } from '../src/core/types'

const event = (delta: object, finish_reason: string | null = null) =>
  'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + '\n\n'
const sse = (text: string) =>
  new Response(text, { headers: { 'content-type': 'text/event-stream' } })
const request = (id: string, name: string, args: object) =>
  sse(
    event({ tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }) +
      event({}, 'tool_calls'),
  )
const answer = (text: string) => sse(event({ content: text }, 'stop'))

function fixture(replies: (() => Response)[], unchanged = false) {
  let view = 'App\n["@snap01:e1","button","Weiter"]'
  let step = 1
  const tools: Tool[] = [
    {
      name: 'desktop_click',
      description: 'Click',
      parameters: {},
      async run() {
        if (unchanged) return { text: 'sent' }
        step++
        view = 'App\nSchritt ' + step + '\n["@snap0' + step + ':e1","button","Weiter"]'
        return { text: 'sent' }
      },
    },
    {
      name: 'desktop_snapshot',
      description: 'Read',
      parameters: {},
      async run() {
        return { text: view, observed: true }
      },
    },
  ]
  return {
    options: {
      key: 'synthetic-key',
      task: 'Mach bitte weiter.',
      signal: AbortSignal.timeout(5000),
      initialWindow: view,
      emit: () => {},
      approve: async () => false,
      tools,
      async transport() {
        return replies.shift()!()
      },
    } satisfies AgentOptions,
  }
}

const click = (n: number) => () => request(String(n), 'desktop_click', { ref: '@snap0' + n + ':e1' })
const done = () => answer('Erledigt.')

test('completion review starts before the final planner response and never sees its claim', async () => {
  const events: string[] = []
  const { options } = fixture([click(1), () => {
    events.push('answer')
    return done()
  }])
  const result = await runAgent({
    ...options,
    async review(kind, evidence) {
      events.push(kind)
      if (kind === 'complete') {
        assert.match(evidence, /Schritt 2/)
        assert.doesNotMatch(evidence, /Erledigt/)
      }
      return true
    },
  })
  assert.equal(result, 'Erledigt.')
  assert.deepEqual(events, ['action', 'complete', 'answer'])
})

test('intermediate work cancels the sole speculative check and discards a stale success', async () => {
  const { options } = fixture([click(1), click(2), click(3), done, done])
  const checks: { text: string; stop?: AbortSignal }[] = []
  await assert.rejects(runAgent({
    ...options,
    async review(kind, text, stop) {
      if (kind === 'action') return true
      checks.push({ text, stop })
      return checks.length === 1
    },
  }), /nicht bestätigt/)
  assert.equal(checks.length, 3) // one speculation and two rejected answers
  assert.equal(checks[0].stop?.aborted, true)
  assert.match(checks[0].text, /Schritt 2/)
  for (const check of checks.slice(1)) {
    assert.equal(check.stop, undefined)
    assert.match(check.text, /Schritt 4/)
  }
})

test('planner errors cancel unused completion checks', async () => {
  const { options } = fixture([click(1), () => answer('FEHLER: Abbruch.')])
  const stops: AbortSignal[] = []
  await assert.rejects(runAgent({
    ...options,
    async review(kind, _, stop) {
      if (kind === 'complete' && stop) stops.push(stop)
      return true
    },
  }), /Abbruch/)
  assert.equal(stops[0]?.aborted, true)
})

test('no speculation for unchanged states or guide mode', async () => {
  for (const guide of [false, true]) {
    const { options } = fixture([click(1), done, done], !guide)
    let checks = 0
    const result = runAgent({
      ...options,
      guide,
      async review(kind) {
        if (kind === 'complete') checks++
        return true
      },
    })
    if (guide) assert.equal(await result, 'Erledigt.')
    else await assert.rejects(result, /nicht bestätigt/)
    assert.equal(checks, 0)
  }
})

test('a user stop cancels in-flight review even before the planner has finished', async () => {
  const controller = new AbortController()
  let cancelled = false
  const { options } = fixture([
    click(1),
    () => {
      controller.abort()
      return done()
    },
  ])
  await assert.rejects(
    runAgent({
      ...options,
      signal: controller.signal,
      async review(kind, _, stop) {
        if (kind === 'action') return true
        return new Promise<boolean>((resolve) => {
          stop?.addEventListener('abort', () => {
            cancelled = true
            resolve(false)
          }, { once: true })
        })
      },
    }),
    { name: 'AbortError' },
  )
  assert.equal(cancelled, true)
})
