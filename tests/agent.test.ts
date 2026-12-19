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
  const { options, bodies } = setup(t, [[call('desktop_snapshot')], [call('desktop_snapshot')], 'Gezeigt.'])
  options.initialWindow = '@current:e1'
  options.history = [{ task: 'Find an element', result: 'Interrupted' }]
  let i = 0
  options.tools = [
    tool(
      'desktop_screenshot',
      async () => {
        throw Error('No extra capture')
      },
      () => 'image',
    ),
    tool('desktop_snapshot', async () => ({
      text: 'observed',
      observed: true,
      scene: {
        frame: 'f'.repeat(20),
        image: 'data:image/jpeg;base64,' + ['QUJD', 'REVG'][i++],
        changed: true,
      },
    })),
  ]
  assert.equal(await runAgent(options), 'Gezeigt.')
  assert.doesNotMatch(bodies[0], /ZEIGEN/)
  assert.match(bodies[0], /Interrupted/)
  assert.doesNotMatch(bodies[0], /image_url/)
  assert.match(bodies[1], /QUJD/)
  assert.doesNotMatch(bodies[2], /QUJD/)
  assert.match(bodies[2], /REVG/)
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

test('wheel and drag require a new observation before completing', async (t) => {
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
    assert.deepEqual(log, ['input', 'scan'])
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
  assert.equal(await runAgent(options), 'Erledigt.')
  assert.deepEqual(actions, ['click', 'read', 'wait'])
})

test('verification sees a changed field beyond the first two thousand characters', async (t) => {
  const { options } = setup(t, [[call('desktop_type', { ref: '@one:e1', text: 'Fertig' })], 'Gespeichert'])
  const prefix = 'Editor\n' + Array.from({ length: 400 }, (_, i) => 'static ' + i).join('\n')
  options.initialWindow = prefix + '\nTextfeld leer'
  options.tools = [
    tool('desktop_type', async () => ({ text: 'ok' })),
    tool('desktop_snapshot', async () => ({ text: prefix + '\nTextfeld Fertig', observed: true })),
  ]
  assert.equal(await runAgent(options), 'Gespeichert')
})

test('opening a website continues in the previous browser and can focus the address bar locally', async (t) => {
  const key = process.platform === 'darwin' ? 'cmd+l' : 'ctrl+l'
  const { options, bodies } = setup(t, [
    [call('desktop_switch', { window: 'w3', goals: [{ label: 'GitHub öffnen', kind: 'read' }] })],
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
  await assert.rejects(runAgent(options), /Testende/)
  assert.equal(pressed, 1)
  const messages = JSON.parse(bodies[0]).messages
  assert.ok(messages.some((m: { content: string }) => m.content.includes('"window":"w3"')))
  assert.equal(messages.at(-1).content, 'öffne github')
})

test('visual input works with a fresh explicit screenshot using only the planner', async (t) => {
  const frame = 'a'.repeat(20)
  const { options, bodies } = setup(t, [
    [call('desktop_screenshot')],
    [call('desktop_visual_click', { frame, x: 400, y: 600, target: 'Play' })],
    'Playback started',
  ])
  const log: string[] = []
  options.approve = async () => true
  options.tools = [
    tool(
      'desktop_screenshot',
      async () => ({ text: 'Player · frame=' + frame, image: 'data:image/png;base64,QUJD', observed: true }),
      () => 'Bild',
    ),
    tool('desktop_visual_click', async () => {
      log.push('click')
      return { text: 'sent' }
    }),
    tool('desktop_snapshot', async () => {
      log.push('snapshot')
      return { text: 'Playing', observed: true }
    }),
  ]
  assert.equal(await runAgent(options), 'Playback started')
  assert.deepEqual(log, ['click', 'snapshot'])
  assert.equal(bodies.length, 3)
})

test('Haiku uses the Gateway endpoint, effort and credentials, never the DeepSeek protocol', async () => {
  let calls = 0
  const result = await runAgent({
    task: 'Was ist zwei mal vier?',
    key: 'gateway-test-key',
    signal: new AbortController().signal,
    model: 'anthropic/claude-haiku-5.5',
    reasoning: 'high',
    emit() {},
    tools: [],
    approve: async () => false,
    transport: async (url, init) => {
      calls++
      assert.equal(url, 'https://ai-gateway.vercel.sh/v1/chat/completions')
      assert.equal(new Headers(init!.headers).get('authorization'), 'Bearer gateway-test-key')
      const body = JSON.parse(String(init!.body))
      assert.equal(body.model, 'anthropic/claude-haiku-5.5')
      assert.equal(body.reasoning.effort, 'high')
      assert.equal(body.thinking, undefined)
      return Response.json({ choices: [{ message: { content: 'ANTWORT: 8' }, finish_reason: 'stop' }] })
    },
  })
  assert.equal(result, '8')
  assert.equal(calls, 1)
})

const chatGoals = [
  { label: 'Frage senden', kind: 'send' },
  { label: 'Abholzeit lesen', kind: 'read' },
]
const selectChat = () => call('desktop_switch', { window: 'w1', goals: chatGoals })
const sentProof = () => call('task_check', { goal: 1, evidence: 'Wann ist mein Rad fertig?' })
const draft = 'Browser\n["@old:e1","textfield","Nachricht","Wann ist mein Rad fertig?","TypeText"]'
const sent = 'Browser\n[null,"statictext","Wann ist mein Rad fertig?",null]\n[null,"article","Antwort",null]'
function chat(options: AgentOptions, after: string, vision = true) {
  const actions: string[] = []
  options.task = 'Frag die Werkstatt, wann mein Rad fertig ist, und sag mir die Abholzeit.'
  options.approve = async () => true
  options.tools = [
    tool('desktop_windows', async () => ({ text: 'Visible windows' })),
    tool('desktop_switch', async (args) => {
      assert.deepEqual(args, { window: 'w1' })
      return { text: draft, observed: true, selectedApp: 'Browser' }
    }),
    tool('desktop_press', async () => {
      actions.push('send')
      return { text: 'sent' }
    }),
    tool('desktop_snapshot', async () => ({ text: after, observed: true })),
  ]
  if (vision)
    options.tools.push(
      tool(
        'desktop_screenshot',
        async () => {
          actions.push('capture')
          return {
            text: 'Browser · frame=' + 'a'.repeat(20),
            image: 'data:image/png;base64,QUJD',
            observed: true,
          }
        },
        () => 'Bild',
      ),
    )
  return actions
}

test('hybrid verifies send and answer separately and recovers read-only from missing text', async (t) => {
  const { options, bodies, events } = setup(t, [
    [selectChat()],
    [call('desktop_press', { key: 'return' })],
    [sentProof()],
    'TEILERFOLG: Die Antwort ist nicht lesbar.',
    [
      call('task_check', {
        goal: 2,
        frame: 'a'.repeat(20),
        evidence: 'Freitag ab 16:45',
        answer: 'Freitag ab 16:45.',
      }),
    ],
  ])
  const actions = chat(options, sent)
  assert.equal(await runAgent(options), 'Freitag ab 16:45.')
  assert.deepEqual(actions, ['send', 'capture'])
  assert.match(bodies.at(-1)!, /QUJD/)
  assert.doesNotMatch(bodies.at(-1)!, /"name":"desktop_press","description"/)
  assert.doesNotMatch(JSON.stringify(events), /QUJD/)
})

test('a visible response verifies without image transport or an extra inference', async (t) => {
  const { options, bodies } = setup(t, [
    [selectChat()],
    [call('desktop_press', { key: 'return' })],
    [sentProof()],
    [call('task_check', { goal: 2, evidence: 'Freitag ab 16:45', answer: 'Freitag ab 16:45.' })],
  ])
  const actions = chat(options, sent + '\n[null,"statictext","Freitag ab 16:45",null]')
  assert.equal(await runAgent(options), 'Freitag ab 16:45.')
  assert.deepEqual(actions, ['send'])
  assert.doesNotMatch(bodies.join(''), /image_url/)
})

test('no vision permission preserves the completed step and cannot replay a send', async (t) => {
  const { options } = setup(t, [
    [selectChat()],
    [call('desktop_press', { key: 'return' })],
    [sentProof()],
    [call('desktop_press', { key: 'return' })],
    'FEHLER: Antwort fehlt.',
  ])
  const actions = chat(options, sent, false)
  await assert.rejects(runAgent(options), /Frage senden.*Abholzeit lesen/s)
  assert.deepEqual(actions, ['send'])
})

test('multimodal planner receives the matching view, waits for a stable visual reply and avoids duplicate input', async (t) => {
  const a = '1'.repeat(20),
    b = '2'.repeat(20),
    c = '3'.repeat(20)
  const proof = () =>
    call('task_check', {
      goal: 2,
      frame: c,
      evidence: 'Abholbereit Mittwoch 17 Uhr',
      answer: 'Mittwoch um 17 Uhr.',
    })
  const { options, bodies, events } = setup(t, [
    [selectChat()],
    [call('desktop_press', { key: 'return' })],
    [sentProof()],
    [call('desktop_wait_for_change')],
    [proof()],
    [call('desktop_wait_for_change')],
    [call('desktop_inspect', { frame: c, x: 50, y: 50, width: 300, height: 200 })],
    [proof()],
  ])
  const actions = chat(options, sent)
  const state = (text: string, frame: string, pixels: string, changed = true) => ({
    text,
    observed: true,
    scene: { frame, changed, image: 'data:image/jpeg;base64,' + pixels },
  })
  options.tools.find((t) => t.name === 'desktop_switch')!.run = async () => state(draft, a, 'QUJD')
  options.tools.find((t) => t.name === 'desktop_snapshot')!.run = async () => state(sent, b, 'REVG')
  let reads = 0
  options.tools.push(
    tool('desktop_wait_for_change', async () => state(sent, c, 'R0hJ', ++reads === 1)),
    tool(
      'desktop_inspect',
      async () => ({ text: 'Detail', image: 'data:image/jpeg;base64,SktM', observed: true }),
      () => 'Bild',
    ),
  )
  assert.equal(await runAgent(options), 'Mittwoch um 17 Uhr.')
  assert.deepEqual(actions, ['send'])
  assert.match(bodies[1], /QUJD/)
  assert.match(bodies[1], /textfield/)
  assert.match(bodies[2], /REVG/)
  assert.doesNotMatch(bodies[2], /QUJD/)
  assert.equal(reads, 2)
  assert.match(bodies.at(-1)!, /R0hJ/)
  assert.match(bodies.at(-1)!, /SktM/)
  assert.doesNotMatch(bodies.at(-1)!, /REVG/)
  assert.doesNotMatch(JSON.stringify(events), /base64|SktM/)
})

test('a late image after stop cannot reach a planner or confirm a goal', async (t) => {
  const { options, bodies, controller } = setup(t, [[selectChat()]])
  chat(options, sent)
  options.tools.find((t) => t.name === 'desktop_switch')!.run = async () => {
    controller.abort()
    return {
      text: draft,
      observed: true,
      scene: { frame: 'f'.repeat(20), image: 'data:image/jpeg;base64,QUJD', changed: true },
    }
  }
  await assert.rejects(runAgent(options), { name: 'AbortError' })
  assert.equal(bodies.length, 1)
  assert.doesNotMatch(bodies[0], /QUJD/)
})

test('required vision stops an AX-only session before any UI mutation', async (t) => {
  const { options } = setup(t, [
    [call('desktop_switch', { window: 'w1', goals: [{ kind: 'change', label: 'Edit' }] })],
    [call('desktop_press', { key: 'return' })],
  ])
  const actions = chat(options, 'After', false)
  await assert.rejects(runAgent({ ...options, requireVision: true }), /Fensterbild/)
  assert.deepEqual(actions, [])
})
