import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { runAgent } from '../src/core/agent'
import type { AgentOptions, Tool, Step } from '../src/core/types'

const key = 'synthetic-key'
function call(name: string, args: object = {}) {
  return { id: 'tool-' + name, type: 'function', function: { name, arguments: JSON.stringify(args) } }
}

function tool(name: string, run: Tool['run'], approval?: Tool['approval']): Tool {
  return { name, parameters: { type: 'object' }, description: name, run, approval }
}

function setup(t: TestContext, responses: (string | ReturnType<typeof call>[] | Response)[]) {
  const events: Step[] = []
  const controller = new AbortController()
  const bodies: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.equal(request.redirect, 'error')
    assert.equal(new Headers(request.headers).get('authorization'), 'Bearer ' + key)
    const body = String(request.body)
    bodies.push(body)
    assert.equal(body.includes(key), false)
    const response = responses.shift()
    assert.notEqual(response, undefined, 'unexpected model call')
    if (response instanceof Response) return response
    const content = typeof response === 'string' ? response : null
    return Response.json({
      choices: [
        {
          finish_reason: content === null ? 'tool_calls' : 'stop',
          message: {
            role: 'assistant',
            content,
            reasoning_content: 'PRIVATE',
            tool_calls: content === null ? response : undefined,
          },
        },
      ],
    })
  })
  const options: AgentOptions = {
    key,
    signal: controller.signal,
    task: 'Erledige die Aufgabe.',
    tools: [],
    emit: (step) => events.push(step),
    approve: async () => assert.fail('unexpected approval'),
  }
  return { options, events, bodies, controller }
}

test('DeepSeek Flash executes ordered tools, sending only their results and verified evidence', async (t) => {
  const { options, events, bodies } = setup(t, [
    [
      call('create_file', { path: 'example.txt', content: 'TEST' }),
      call('read_file', { path: 'example.txt' }),
    ],
    'Geprüft.',
  ])
  const actions: string[] = []
  options.tools = [
    tool('create_file', async (args) => {
      actions.push('create')
      assert.equal(args.content, 'TEST')
      return { text: 'written' }
    }),
    tool('read_file', async () => {
      actions.push('read')
      return { text: 'TEST', observed: true }
    }),
  ]
  assert.equal(await runAgent(options), 'Geprüft.')
  assert.deepEqual(actions, ['create', 'read'])
  const request = JSON.parse(bodies[1])
  assert.equal(request.model, 'deepseek-flash')
  assert.equal(request.thinking.type, 'disabled')
  assert.deepEqual(
    request.messages.slice(-2).map((m: { content: string }) => m.content),
    ['written', 'TEST'],
  )
  assert.doesNotMatch(bodies[1] + JSON.stringify(events), /PRIVATE/)
  assert.doesNotMatch(JSON.stringify(events), /TEST/)
})

test('rejects unwitnessed success, even with an earlier observed result', async (t) => {
  const { options } = setup(t, [[call('read_file'), call('create_file')], 'Fertig', 'Fertig'])
  options.tools = [
    tool('read_file', async () => ({ text: 'ok', observed: true })),
    tool('create_file', async () => ({ text: 'ok' })),
  ]
  await assert.rejects(runAgent(options), /bestätigt/)
})

test('desktop write awaits approval, refreshes the window, discards stale actions in the batch', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_click'), call('desktop_set_value')], 'OK'])
  const actions: string[] = []
  options.approve = async (message) => {
    actions.push(message)
    return true
  }
  options.tools = [
    tool(
      'desktop_click',
      async () => {
        actions.push('clicked')
        return { text: 'ok' }
      },
      () => 'confirm',
    ),
    tool('desktop_snapshot', async () => {
      actions.push('read')
      return { text: 'fresh state', observed: true }
    }),
    tool('desktop_set_value', async () => assert.fail('stale action')),
  ]
  assert.equal(await runAgent(options), 'OK')
  assert.deepEqual(actions, ['confirm', 'clicked', 'read'])
  assert.match(bodies[1], /fresh state/)
  assert.match(bodies[1], /Nicht ausgeführt/)
})

test('a file read cannot confirm an unverified desktop action', async (t) => {
  const { options } = setup(t, [[call('desktop_click')], [call('list_files')], 'OK', 'OK'])
  options.approve = async () => true
  options.tools = [
    tool(
      'desktop_click',
      async () => ({ text: 'clicked' }),
      () => 'confirm',
    ),
    tool('list_files', async () => ({ text: 'read', observed: true })),
  ]
  await assert.rejects(runAgent(options), /bestätigt/)
})

test('approval refusal halts without executing or asking again', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_click')]])
  options.approve = async () => false
  options.tools = [
    tool(
      'desktop_click',
      async () => assert.fail('denied'),
      () => 'confirm',
    ),
  ]
  await assert.rejects(runAgent(options), /abgelehnt/)
  assert.equal(bodies.length, 1)
})

test('stop while approving cancels immediately and disarms the tool', { timeout: 1000 }, async (t) => {
  const { options, controller } = setup(t, [[call('desktop_click')]])
  options.approve = async () => {
    controller.abort()
    return new Promise<boolean>(() => {})
  }
  options.tools = [
    tool(
      'desktop_click',
      async () => assert.fail('aborted'),
      () => 'confirm',
    ),
  ]
  await assert.rejects(runAgent(options), { name: 'AbortError' })
})

test('approved screenshot is provided inline only to the API, not the event trace', async (t) => {
  const { options, events, bodies } = setup(t, [[call('desktop_screenshot')], 'Sichtbar.'])
  options.approve = async () => true
  const image = 'data:image/png;base64,QUJD'
  options.tools = [
    tool(
      'desktop_screenshot',
      async () => ({ text: 'capture', image, observed: true }),
      () => 'confirm',
    ),
  ]
  assert.equal(await runAgent(options), 'Sichtbar.')
  assert.equal(JSON.parse(bodies[1]).messages.at(-1).content[1].image_url.url, image)
  assert.equal(JSON.stringify(events).includes(image), false)
})

test('invalid model requests do not execute actions and may be corrected', async (t) => {
  const bad = call('desktop_click')
  bad.function.arguments = '{'
  const { options, bodies } = setup(t, [[bad], [call('desktop_snapshot')], 'Geprüft.'])
  options.tools = [
    tool('desktop_click', async () => assert.fail('invalid arguments')),
    tool('desktop_snapshot', async () => ({ text: 'fresh', observed: true })),
  ]
  assert.equal(await runAgent(options), 'Geprüft.')
  assert.equal(bodies.length, 3)
})

test('authentication errors do not leak response bodies', async (t) => {
  const { options, events } = setup(t, [new Response(key, { status: 401 })])
  await assert.rejects(runAgent(options), { message: 'DeepSeek hat den API-Schlüssel abgelehnt.' })
  assert.equal(JSON.stringify(events).includes(key), false)
})

test('answer-only and explicit failures use the appropriate result path', async (t) => {
  const { options } = setup(t, ['ANTWORT: 42', 'FEHLER: Fenster fehlt.'])
  assert.equal(await runAgent(options), '42')
  await assert.rejects(runAgent(options), /Fenster fehlt/)
})

test('repeated invalid requests are bounded and cannot fall through to a shell', async (t) => {
  const { options, bodies } = setup(
    t,
    Array.from({ length: 3 }, () => [call('shell')]),
  )
  await assert.rejects(runAgent(options), /wiederholt ungültige Aktionen/)
  assert.equal(bodies.length, 3)
})

test('temporary provider failure retries inference without repeating a write', async (t) => {
  const { options, bodies } = setup(t, [
    [call('create_file')],
    new Response(null, { status: 503 }),
    'Erledigt.',
  ])
  let count = 0
  options.tools = [
    tool('create_file', async () => {
      count++
      return { text: 'stored and verified', observed: true }
    }),
  ]
  assert.equal(await runAgent(options), 'Erledigt.')
  assert.equal(count, 1)
  assert.equal(bodies[1], bodies[2])
})

test('follow up sends only recent window frame, no stale screenshots or model calls', async (t) => {
  const { options, bodies } = setup(t, [
    [call('desktop_point', { ref: '@current:e1', label: 'The target' })],
    'Gezeigt.',
  ])
  options.guide = true
  options.initialWindow = '@current:e1'
  options.history = [{ task: 'Find an element', result: 'Interrupted' }]
  const images = ['data:image/jpeg;base64,QUJD', 'data:image/jpeg;base64,REVG']
  options.takeFrame = () => images.shift()
  options.tools = [tool('desktop_point', async () => ({ text: 'pointed', observed: true }))]
  assert.equal(await runAgent(options), 'Gezeigt.')
  assert.match(bodies[0], /ZEIGEN/)
  assert.match(bodies[0], /Interrupted/)
  assert.match(bodies[0], /QUJD/)
  assert.doesNotMatch(bodies[1], /QUJD/)
  assert.match(bodies[1], /REVG/)
})

test('a preloaded window cannot serve as verification of actions not taken', async (t) => {
  const { options } = setup(t, ['Fertig.', 'Fertig.'])
  options.initialWindow = 'Current window'
  await assert.rejects(runAgent(options), /bestätigt/)
})
