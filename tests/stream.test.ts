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
