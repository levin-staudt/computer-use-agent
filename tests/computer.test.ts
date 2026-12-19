import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beginComputer } from '../src/core/desktop'
import { permitted } from '../src/core/session'
import type { Args } from '../src/core/types'

const signal = new AbortController().signal
const bounds = { x: 10, y: 10, width: 100, height: 100 }
const frame = (id: string, app_name: string) => ({
  id,
  app_name,
  title: 'Document ' + id,
  pid: process.pid + 10,
  process_instance: 'first',
  is_focused: false,
  visible: true,
  accessible: true,
  bounds,
})
async function setup(onWindow?: Parameters<typeof beginComputer>[3]) {
  const wins = [
    frame('a', 'Editor'),
    frame('b', 'Editor'),
    frame('c', 'Browser'),
    frame('d', 'Terminal'),
    { ...frame('e', 'electron'), pid: process.pid },
    frame('f', '1Password'),
  ]
  const calls: string[][] = []
  const computer = await beginComputer(
    signal,
    async (argv: string[]) => {
      calls.push(argv)
      const id = argv[argv.indexOf('--window-id') + 1]
      if (argv[0] === 'session') return { session_id: 'desktop1' }
      if (argv[0] === 'list-windows') return wins
      if (argv[0] === 'screenshot') return { format: 'png', data: 'iVBORw0KGgo=' }
      if (argv[0] === 'focus-window') wins.forEach((w) => (w.is_focused = w.id === id))
      if (argv[0] === 'snapshot')
        return {
          app: wins.find((w) => w.id === id)!.app_name,
          window: { id },
          snapshot_id: 'snap' + id,
          complete: true,
          tree: { role: 'button', name: 'Run', bounds, ref_id: '@snap' + id + ':e1' },
        }
      if (argv[0] === 'get') return { live: true, property: 'bounds', value: bounds, ref: argv[1] }
      if (argv[0] === 'is') return { applicable: true, property: 'visible', result: true, ref: argv[1] }
      return {}
    },
    undefined,
    onWindow,
  )
  const tool = (name: string) => computer.tools.find((t) => t.name === 'desktop_' + name)!
  const run = (name: string, args: Args = {}) => tool(name).run(args, signal)
  const list = (await run('windows')).text
  return { computer, calls, wins, run, list, tool }
}

test('computer-wide tasks isolate same-app windows and invalidate refs across app switches', async () => {
  const { computer, calls, wins, run, list } = await setup()
  assert.match(list, /Editor/)
  assert.match(list, /Browser/)
  assert.doesNotMatch(list, /Terminal|electron|1Password|process_instance|pid/)
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['session', 'list-windows'],
  )
  await assert.rejects(run('switch', { window: 'arbitrary' }))
  assert.match((await run('switch', { window: 'w1' })).text, /@snapa/)
  await run('switch', { window: 'w2' })
  await assert.rejects(run('click', { ref: '@snapa:e1' }))
  await run('click', { ref: '@snapb:e1' })
  await run('switch', { window: 'w3' })
  wins[2].is_focused = false
  await assert.rejects(run('click', { ref: '@snapc:e1' }))
  assert.equal(calls.filter((c) => c[0] === 'click').length, 1)
  await computer.close()
  await assert.rejects(run('windows'))
})

test('passive previews stay bound to the focused window and expire even when switching fails', async () => {
  const views: { capture: (s: AbortSignal) => Promise<string>; lifetime: AbortSignal }[] = []
  const { computer, run, calls, wins } = await setup((_, capture, lifetime) =>
    views.push({ capture, lifetime }),
  )
  await run('switch', { window: 'w1' })
  const first = views[0]
  assert.match(await first.capture(signal), /^data:image\/png;base64,/)
  assert.deepEqual(calls.at(-1)?.slice(0, 3), ['screenshot', '--window-id', 'a'])
  wins[0].is_focused = false
  await assert.rejects(first.capture(signal), /Vordergrund/)
  assert.equal(calls.filter((c) => c[0] === 'focus-window').length, 1)
  await run('switch', { window: 'w2' })
  assert.equal(first.lifetime.aborted, true)
  await assert.rejects(first.capture(signal))
  wins[2].pid++
  await assert.rejects(run('switch', { window: 'w3' }))
  assert.equal(views[1].lifetime.aborted, true)
  await assert.rejects(views[1].capture(signal))
  assert.equal(calls.filter((c) => c[0] === 'screenshot').length, 1)
  await computer.close()
})

test('computer tools reject replaced windows, commands, secrets and removed capabilities', async () => {
  const { computer, calls, wins, run } = await setup()
  wins[0].pid++
  await assert.rejects(run('switch', { window: 'w1' }))
  for (const app of ['Terminal', 'bash', 'Calculator --arg x', '/usr/bin/open', 'file:///tmp/x', 'Glide'])
    await assert.rejects(run('open', { app }))
  assert.equal(calls.length, 3)
  assert.ok(!permitted(computer.tools).some((t) => t.name === 'desktop_point'))
})

test('launch cannot replay blindly and listing windows does not reveal unique document titles', async () => {
  const { run, list, calls } = await setup()
  assert.doesNotMatch(list, /Document c/)
  const app = process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'Explorer' : 'Files'
  await run('open', { app })
  await assert.rejects(run('open', { app }))
  assert.equal(calls.filter((c) => c[0] === 'launch').length, 1)
  await assert.rejects(run('open', { app, args: ['--example'] }))
})

// One model round trip fewer: the launch reply names the exact new window.
// Select it only when it is live, focused and the sole window of its app.
async function launching(extra: (wins: ReturnType<typeof frame>[]) => void = () => {}) {
  const wins = [frame('a', 'Editor')]
  const calls: string[][] = []
  const opened = { ...frame('n', 'nautilus'), is_focused: true }
  const computer = await beginComputer(signal, async (argv: string[]) => {
    calls.push(argv)
    const id = argv[argv.indexOf('--window-id') + 1]
    if (argv[0] === 'session') return { session_id: 'desktop1' }
    if (argv[0] === 'list-windows') return wins
    if (argv[0] === 'launch') {
      wins.forEach((w) => (w.is_focused = false))
      wins.push({ ...opened })
      extra(wins)
      return { app: 'nautilus', pid: opened.pid, window: opened }
    }
    if (argv[0] === 'snapshot')
      return {
        app: wins.find((w) => w.id === id)!.app_name,
        window: { id },
        snapshot_id: 'snap' + id,
        complete: true,
        tree: { role: 'button', name: 'Home', bounds, ref_id: '@snap' + id + ':e1' },
      }
    if (argv[0] === 'get') return { live: true, property: 'bounds', value: bounds, ref: argv[1] }
    if (argv[0] === 'is') return { applicable: true, property: 'visible', result: true, ref: argv[1] }
    return {}
  })
  const run = (name: string, args: Args = {}) =>
    computer.tools.find((t) => t.name === 'desktop_' + name)!.run(args, signal)
  await run('windows')
  return { run, calls, wins }
}
const files = process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'Explorer' : 'Files'

test('opening an app selects its unique focused new window without another model step', async () => {
  const { run, calls } = await launching()
  const result = await run('open', { app: files })
  assert.equal(result.observed, true)
  assert.doesNotMatch(result.text, /Visible windows|Editor/)
  assert.match(result.text, /@snapn:e1/)
  assert.equal(calls.filter((c) => c[0] === 'snapshot').length, 1)
  await run('click', { ref: '@snapn:e1' })
  assert.equal(calls.filter((c) => c[0] === 'click').length, 1)
})

test('opening an app falls back to the window list when its window is ambiguous or unfocused', async () => {
  for (const extra of [
    (wins: ReturnType<typeof frame>[]) => wins.push({ ...frame('m', 'nautilus') }),
    (wins: ReturnType<typeof frame>[]) => (wins.at(-1)!.is_focused = false),
    (wins: ReturnType<typeof frame>[]) => wins.at(-1)!.pid++,
    (wins: ReturnType<typeof frame>[]) => (wins.at(-1)!.process_instance = 'replaced'),
    (wins: ReturnType<typeof frame>[]) => {
      for (let i = 0; i < 80; i++) wins.push(frame('extra' + i, 'Browser'))
      wins.push(frame('second', 'nautilus'))
    },
  ]) {
    const { run, calls } = await launching(extra)
    const result = await run('open', { app: files })
    assert.notEqual(result.observed, true)
    assert.doesNotMatch(result.text, /@snap/)
    assert.equal(calls.filter((c) => c[0] === 'snapshot').length, 0)
    await assert.rejects(run('click', { ref: '@snapn:e1' }))
  }
})

test('focused selection needs one fresh identity check and never snapshots a replacement', async () => {
  const { computer, calls, wins, run } = await setup()
  try {
    wins[0].is_focused = true
    calls.length = 0
    assert.match((await run('switch', { window: 'w1' })).text, /@snapa/)
    assert.deepEqual(
      calls.map(([cmd]) => cmd),
      ['list-windows', 'snapshot'],
    )
    calls.length = 0
    await run('snapshot')
    assert.deepEqual(
      calls.map(([cmd]) => cmd),
      ['list-windows', 'snapshot'],
    )
    calls.length = 0
    wins[0].process_instance = 'replacement'
    await assert.rejects(run('switch', { window: 'w1' }), /ersetzt/)
    assert.deepEqual(
      calls.map(([cmd]) => cmd),
      ['list-windows'],
    )
  } finally {
    await computer.close()
  }
})

test('duplicate native window identities are ambiguous even when focused', async () => {
  const { computer, calls, wins, run } = await setup()
  try {
    wins[0].is_focused = true
    wins.push({ ...wins[0] })
    await assert.rejects(run('switch', { window: 'w1' }), /Mehrere|eindeutig/)
    assert.ok(!calls.some(([cmd]) => cmd === 'snapshot'))
  } finally {
    await computer.close()
  }
})

test('follow-up resolves the same live window even after focus and task handles change', async () => {
  const { computer, run, wins } = await setup()
  await run('switch', { window: 'w1' })
  const saved = computer.selectedWindow()!
  assert.equal(saved.app, 'Editor')
  wins[0].is_focused = false
  wins[1].is_focused = true
  wins.reverse()
  const next = await beginComputer(signal, async ([cmd]) =>
    cmd === 'session' ? { session_id: 'desktop2' } : wins,
  )
  await next.tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)
  const hint = next.continuation(saved)
  assert.deepEqual(hint, { app: 'Editor', window: 'w3' })
  assert.doesNotMatch(JSON.stringify(hint), /Document|process_instance|pid/)
  wins.find((w) => w.id === 'a')!.pid++
  await next.tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)
  assert.deepEqual(next.continuation(saved), { app: 'Editor' })
  await next.close()
  await computer.close()
})
