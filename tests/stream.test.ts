import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runAgent } from '../src/core/agent'

const event = (delta: object, finish_reason: string | null = null) =>
  'data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) + '\r\n\r\n'
const call = event({
  tool_calls: [
    { index: 0, id: 'q', type: 'function', function: { name: 'observe', arguments: '{"name":"' } },
  ],
})
const args = event({ tool_calls: [{ index: 0, function: { arguments: 'Öl"}' } }] })
function sse(text: string, close = true) {
  return new Response(
    new ReadableStream({
      start(c) {
        for (const byte of new TextEncoder().encode(text)) c.enqueue(Uint8Array.of(byte))
        if (close) c.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}
test('streamed invocations handle UTF-8 fragments and dispatch on validated finish before HTTP close', async () => {
  let requests = 0,
    executed = 0
  const result = await runAgent({
    task: 'Prüfe.',
    key: 'synthetic-key',
    signal: AbortSignal.timeout(2000),
    emit: () => {},
    approve: async () => false,
    tools: [
      {
        name: 'observe',
        description: 'Read',
        parameters: {},
        async run(a) {
          assert.equal(a.name, 'Öl')
          executed++
          return { text: 'ready', observed: true }
        },
      },
    ],
    async transport(_, init) {
      assert.equal(JSON.parse(String(init?.body)).stream, true)
      return ++requests === 1
        ? sse(call + args + event({}, 'tool_calls'), false)
        : sse(event({ content: 'Fertig.' }, 'stop'))
    },
  })
  assert.equal(result, 'Fertig.')
  assert.equal(executed, 1)
})
test('fragments, even with well formed arguments, cannot drive input on a truncated stream', async () => {
  let executed = 0
  await assert.rejects(
    runAgent({
      task: 'Prüfe.',
      key: 'synthetic-key',
      signal: new AbortController().signal,
      tools: [
        {
          name: 'observe',
          description: 'Read',
          parameters: {},
          async run() {
            executed++
            return { text: 'ok' }
          },
        },
      ],
      emit: () => {},
      approve: async () => false,
      transport: async () => sse(call + args + 'data: [DONE]\n\n'),
    }),
  )
  assert.equal(executed, 0)
})

test('a complete window command starts before generation ends and cannot be replayed', async () => {
  for (const interrupted of [false, true]) {
    let calls = 0,
      requests = 0
    let finish!: () => void
    const action = event({
      tool_calls: [
        {
          index: 0,
          id: 'a',
          type: 'function',
          function: { name: 'desktop_switch', arguments: '{"window":"w1"}' },
        },
      ],
    })
    const run = runAgent({
      key: 'synthetic-key',
      task: 'Zeig mir den Rechner.',
      signal: AbortSignal.timeout(2000),
      approve: async () => false,
      emit: () => {},
      tools: [
        {
          name: 'desktop_switch',
          description: 'Switch',
          parameters: {},
          async run() {
            calls++
            finish()
            return { text: 'Calculator', observed: true }
          },
        },
      ],
      async transport() {
        if (++requests > 1) return sse(event({ content: 'OK' }, 'stop'))
        return new Response(
          new ReadableStream({
            start(c) {
              finish = () =>
                interrupted
                  ? c.error(new TypeError('network'))
                  : c.enqueue(new TextEncoder().encode(event({}, 'tool_calls')))
              c.enqueue(new TextEncoder().encode(action))
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        )
      },
    })
    if (interrupted) {
      await assert.rejects(run)
      assert.equal(requests, 1)
    } else assert.equal(await run, 'OK')
    assert.equal(calls, 1)
  }
})

for (const scroll of [false, true]) {
  const name = scroll ? 'desktop_scroll' : 'desktop_click'
  test(name + ' may run after review before stream end with one fresh verification', async () => {
    let end!: () => void
    const sequence: string[] = []
    const start = event({
      tool_calls: [
        {
          index: 0,
          id: 'a',
          type: 'function',
          function: {
            name,
            arguments: JSON.stringify(scroll ? { ref: '@abc:e1', deltaY: 3 } : { ref: '@abc:e1' }),
          },
        },
      ],
    })
    let requests = 0
    await runAgent({
      key: 'synthetic-key',
      signal: AbortSignal.timeout(2000),
      task: scroll ? 'Wie geht der Artikel weiter?' : 'Bestätige den Test.',
      initialWindow: 'Test button',
      emit: () => {},
      approve: async () => false,
      review: async (kind) => {
        sequence.push(kind)
        return true
      },
      tools: [
        {
          name,
          parameters: {},
          description: name,
          run: async () => {
            sequence.push(name)
            end()
            return { text: 'sent' }
          },
        },
        {
          name: 'desktop_snapshot',
          parameters: {},
          description: 'Check',
          run: async () => {
            sequence.push('snapshot')
            return { observed: true, text: 'Confirmed' }
          },
        },
      ],
      transport: async () => {
        if (++requests > 1) return sse(event({ content: 'OK' }, 'stop'))
        return new Response(
          new ReadableStream({
            start(c) {
              end = () => {
                sequence.push('generation done')
                c.enqueue(new TextEncoder().encode(event({}, 'tool_calls')))
              }
              c.enqueue(new TextEncoder().encode(start))
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        )
      },
    })
    assert.deepEqual(sequence, ['action', name, 'generation done', 'snapshot', 'complete'])
  })
}

test('the final SSE event reports cached input and billed output once', async () => {
  const calls: unknown[] = []
  const usage = { prompt_tokens: 120, completion_tokens: 20, prompt_cache_hit_tokens: 75 }
  const frame = JSON.stringify({ usage, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
  await runAgent({
    task: 'Wie viel ist zwei plus zwei?',
    key: 'offline',
    tools: [],
    signal: AbortSignal.timeout(2000),
    emit: () => {},
    approve: async () => false,
    onInference: (sample) => calls.push(sample.usage),
    transport: async () => sse(event({ content: 'ANTWORT: Vier.' }) + 'data: ' + frame + '\n\n', false),
  })
  assert.deepEqual(calls, [{ prompt: 120, cached: 75, completion: 20 }])
})
