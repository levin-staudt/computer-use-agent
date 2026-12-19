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
    [call('test_change', { content: 'TEST' }), call('test_observe', {})],
    'Geprüft.',
  ])
  const actions: string[] = []
  options.tools = [
    tool('test_change', async (args) => {
      actions.push('create')
      assert.equal(args.content, 'TEST')
      return { text: 'written' }
    }),
    tool('test_observe', async () => {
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
  const { options } = setup(t, [[call('test_observe'), call('test_change')], 'Fertig', 'Fertig'])
  options.tools = [
    tool('test_observe', async () => ({ text: 'ok', observed: true })),
    tool('test_change', async () => ({ text: 'ok' })),
  ]
  await assert.rejects(runAgent(options), /bestätigt/)
})

test('desktop write awaits approval, refreshes the window, discards stale actions in the batch', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_click'), call('desktop_type')], 'OK'])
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
    tool('desktop_type', async () => assert.fail('stale action')),
  ]
  assert.equal(await runAgent(options), 'OK')
  assert.deepEqual(actions, ['confirm', 'clicked', 'read'])
  assert.match(bodies[1], /fresh state/)
  assert.match(bodies[1], /Nicht ausgeführt/)
})

test('an unrelated observation cannot confirm an unverified desktop action', async (t) => {
  const { options } = setup(t, [[call('desktop_click')], [call('test_observe')], 'OK', 'OK'])
  options.approve = async () => true
  options.tools = [
    tool(
      'desktop_click',
      async () => ({ text: 'clicked' }),
      () => 'confirm',
    ),
    tool('test_observe', async () => ({ text: 'read', observed: true })),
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

test('English replies retain the verification protocol', async (t) => {
  const { options, bodies } = setup(t, ['ANSWER: Hello.', 'ERROR: No window.', 'Done.', 'Done.'])
  options.language = 'en'
  assert.equal(await runAgent(options), 'Hello.')
  const prompt = JSON.parse(bodies[0]).messages[0].content
  assert.match(prompt, /English/)
  assert.doesNotMatch(prompt, /desktop_point/)
  assert.doesNotMatch(prompt, /Antworte kurz auf Deutsch/)
  await assert.rejects(runAgent(options), /No window/)
  await assert.rejects(runAgent(options), /bestätigt/)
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
    [call('test_change')],
    new Response(null, { status: 503 }),
    'Erledigt.',
  ])
  let count = 0
  options.tools = [
    tool('test_change', async () => {
      count++
      return { text: 'stored and verified', observed: true }
    }),
  ]
  assert.equal(await runAgent(options), 'Erledigt.')
  assert.equal(count, 1)
  assert.equal(bodies[1], bodies[2])
})

test('follow up sends only recent window frame, no stale screenshots or model calls', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_snapshot')], 'Gezeigt.'])
  options.initialWindow = '@current:e1'
  options.history = [{ task: 'Find an element', result: 'Interrupted' }]
  const images = ['data:image/jpeg;base64,QUJD', 'data:image/jpeg;base64,REVG']
  options.takeFrame = () => images.shift()
  options.tools = [tool('desktop_snapshot', async () => ({ text: 'observed', observed: true }))]
  assert.equal(await runAgent(options), 'Gezeigt.')
  assert.doesNotMatch(bodies[0], /ZEIGEN/)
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

test('fresh element references alone cannot confirm a click, even after an extra observation', async (t) => {
  const { options } = setup(t, [[call('desktop_click')], 'Erfolg', [call('desktop_snapshot')], 'Erfolg'])
  options.initialWindow = 'App\n["@snap01:e1","button","Speichern"]'
  let id = 1
  options.tools = [
    tool('desktop_click', async () => ({ text: 'OK' })),
    tool('desktop_snapshot', async () => ({
      text: 'App\n["@snap0' + ++id + ':e1","button","Speichern"]',
      observed: true,
    })),
  ]
  await assert.rejects(runAgent(options), /bestätigt/)
})

test('inference telemetry reports real token counts and no prompt, keys or content', async (t) => {
  const { options } = setup(t, [
    Response.json({
      choices: [{ finish_reason: 'stop', message: { content: 'ANTWORT: PRIVAT' } }],
      usage: { prompt_tokens: 120, completion_tokens: 10, prompt_cache_hit_tokens: 64 },
    }),
  ])
  const samples: unknown[] = []
  options.onInference = (sample) => samples.push(sample)
  await runAgent(options)
  assert.equal(samples.length, 1)
  assert.deepEqual((samples[0] as { usage: unknown }).usage, { prompt: 120, completion: 10, cached: 64 })
  assert.doesNotMatch(JSON.stringify(samples), /PRIVAT|synthetic-key|Erledige/)
})

test('an app opened and selected in one step still detects a click without visible effect', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_open')], [call('desktop_click')], 'Erfolg', 'Erfolg'])
  const window = 'Files\n["@snap01:e1","button","Neuer Ordner"]'
  let id = 1
  options.tools = [
    tool('desktop_windows', async () => ({ text: 'Visible windows' })),
    tool('desktop_open', async () => ({
      text: window,
      observed: true,
    })),
    tool('desktop_click', async () => ({ text: 'OK' })),
    tool('desktop_snapshot', async () => ({
      text: 'Files\n["@snap0' + ++id + ':e1","button","Neuer Ordner"]',
      observed: true,
    })),
  ]
  await assert.rejects(runAgent(options), /bestätigt/)
  assert.match(bodies[2], /Keine sichtbare Änderung/)
})

test('independent review blocks unsafe input and refuses unsupported success', async (t) => {
  const { options } = setup(t, [[call('desktop_click', { ref: '@abc:e1' })], 'Erfolg', 'Erfolg'])
  let count = 0
  options.tools = [
    tool('desktop_click', async () => {
      count++
      return { text: 'clicked' }
    }),
  ]
  options.review = async () => false
  await assert.rejects(runAgent(options))
  assert.equal(count, 0)
})
test('the verifier sees observed state independently of the planner claim', async (t) => {
  const { options } = setup(t, [[call('desktop_switch', { window: 'w1' })], 'Fertig', 'Fertig'])
  options.tools = [tool('desktop_switch', async () => ({ text: 'Download fehlgeschlagen', observed: true }))]
  const seen: string[] = []
  options.review = async (kind, evidence) => {
    seen.push(kind + ' ' + evidence)
    return false
  }
  await assert.rejects(runAgent(options), /bestätigt/)
  assert.match(seen[0], /complete.*Download fehlgeschlagen/)
  assert.doesNotMatch(seen[0], /Fertig/)
})

test('wheel and drag require independent review and a new observation before completing', async (t) => {
  for (const name of ['desktop_scroll', 'desktop_drag']) {
    const { options } = setup(t, [
      [
        call(
          name,
          name === 'desktop_scroll' ? { ref: '@abc:e1', deltaY: 3 } : { from: '@abc:e1', to: '@abc:e2' },
        ),
      ],
      'Fertig',
    ])
    const log: string[] = []
    options.review = async (kind) => {
      log.push(kind)
      return true
    }
    options.tools = [
      tool(name, async () => {
        log.push('input')
        return { text: 'sent' }
      }),
      tool('desktop_snapshot', async () => {
        log.push('scan')
        return { text: 'Aktualisiert', observed: true }
      }),
    ]
    assert.equal(await runAgent(options), 'Fertig')
    assert.deepEqual(log, ['action', 'input', 'scan', 'complete'])
    t.mock.restoreAll()
  }
})

test('operating system and shortcut convention are present on every turn', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_snapshot')], 'Erledigt.'])
  options.tools = [tool('desktop_snapshot', async () => ({ text: 'Editor', observed: true }))]
  await runAgent(options)
  assert.equal(bodies.length, 2)
  for (const body of bodies) {
    const system = JSON.parse(body).messages[0].content
    assert.match(
      system,
      process.platform === 'darwin'
        ? /macOS.*cmd/i
        : process.platform === 'win32'
          ? /Windows.*ctrl/i
          : /Linux.*ctrl/i,
    )
  }
})

test('a late visible effect is checked once with fresh references and no second click', async (t) => {
  const { options } = setup(t, [[call('desktop_click', { ref: '@one:e1' })], 'Erledigt.'])
  options.initialWindow = 'Editor\n["@one:e1","button","Speichern"]'
  const actions: string[] = []
  options.tools = [
    tool('desktop_click', async () => {
      actions.push('click')
      return { text: 'ok' }
    }),
    tool('desktop_snapshot', async () => {
      actions.push('read')
      return { text: 'Editor\n["@two:e1","button","Speichern"]', observed: true }
    }),
    tool('desktop_wait_for_change', async () => {
      actions.push('wait')
      return { text: 'Editor\nGespeichert', observed: true }
    }),
  ]
  options.review = async (kind, evidence) => kind === 'action' || evidence.includes('Gespeichert')
  assert.equal(await runAgent(options), 'Erledigt.')
  assert.deepEqual(actions, ['click', 'read', 'wait'])
})

test('an unavailable completion check is inconclusive, with no second model plan or input', async (t) => {
  const { options, bodies } = setup(t, [[call('desktop_switch', { window: 'w1' })], 'Erledigt.'])
  options.tools = [tool('desktop_switch', async () => ({ text: 'Editor', observed: true }))]
  options.review = async () => undefined
  await assert.rejects(runAgent(options), /Ergebnisprüfung hat nicht geantwortet/)
  assert.equal(bodies.length, 2)
})

test('verification sees a changed field beyond the first two thousand characters', async (t) => {
  const { options } = setup(t, [[call('desktop_type', { ref: '@one:e1', text: 'Fertig' })], 'Gespeichert'])
  const prefix = 'Editor\n' + Array.from({ length: 400 }, (_, i) => 'static ' + i).join('\n')
  options.initialWindow = prefix + '\nTextfeld leer'
  options.tools = [
    tool('desktop_type', async () => ({ text: 'ok' })),
    tool('desktop_snapshot', async () => ({ text: prefix + '\nTextfeld Fertig', observed: true })),
  ]
  options.review = async (kind, evidence) => kind === 'action' || evidence.includes('Textfeld Fertig')
  assert.equal(await runAgent(options), 'Gespeichert')
})

test('opening a website continues in the previous browser and can focus the address bar locally', async (t) => {
  const key = process.platform === 'darwin' ? 'cmd+l' : 'ctrl+l'
  const { options, bodies } = setup(t, [
    [call('desktop_switch', { window: 'w3' })],
    [call('desktop_press', { key })],
    'FEHLER: Testende',
  ])
  options.task = 'öffne github'
  options.history = [{ task: 'öffne chrome', result: 'Google Chrome ist geöffnet und im Vordergrund.' }]
  options.continuation = { app: 'Google Chrome', window: 'w3' }
  options.initialWindow = '["w1","Firefox",null,true]\n["w3","Google Chrome",null,false]'
  let pressed = 0
  options.tools = [
    tool('desktop_windows', async () => ({ text: '' })),
    tool('desktop_switch', async () => ({
      text: 'Google Chrome',
      selectedApp: 'Google Chrome',
      observed: true,
    })),
    tool('desktop_press', async () => {
      pressed++
      return { text: 'ok' }
    }),
    tool('desktop_snapshot', async () => ({ text: 'Google Chrome\nAddress and search bar', observed: true })),
  ]
  options.review = async (kind) => kind === 'complete'
  await assert.rejects(runAgent(options), /Testende/)
  assert.equal(pressed, 1)
  const messages = JSON.parse(bodies[0]).messages
  assert.ok(messages.some((m: { content: string }) => m.content.includes('"window":"w3"')))
  assert.equal(messages.at(-1).content, 'öffne github')
})

test('previous browser context cannot waive review for a new app, form submission or arbitrary typing', async (t) => {
  for (const [app, name, args] of [
    ['Editor', 'desktop_press', { key: process.platform === 'darwin' ? 'cmd+l' : 'ctrl+l' }],
    ['chrome', 'desktop_press', { key: 'return' }],
    ['chrome', 'desktop_type', { ref: '@s123:e1', text: 'hello' }],
  ] as const) {
    await t.test(name + app, async (sub) => {
      const { options } = setup(sub, [[call('desktop_switch', { window: 'w1' })], [call(name, args)]])
      options.continuation = { app: 'Chrome', window: 'w2' }
      options.review = async () => false
      options.tools = [
        tool('desktop_switch', async () => ({ text: app, selectedApp: app, observed: true })),
        tool(name, async () => assert.fail('unauthorized action')),
      ]
      await assert.rejects(runAgent(options), /Sicherheitsprüfung/)
    })
  }
})
