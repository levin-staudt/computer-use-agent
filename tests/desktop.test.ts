import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beginComputer, beginDesktop, desktopStatus, desktopTools } from '../src/core/desktop'
import type { Args } from '../src/core/types'

const signal = new AbortController().signal
const ref = '@s123:e1'
const field = '@s123:e3'
const bounds = { x: -350, y: 120.5, width: 48, height: 20 }
const w = {
  id: 'w-1',
  pid: process.pid + 1,
  process_instance: 'first',
  app_name: 'TextEdit',
  title: 'Test',
  accessible: true,
  visible: true,
  is_focused: true,
  bounds: { x: -400, y: 50, width: 580, height: 500 },
}
const fixture = {
  app: 'TextEdit',
  window: { id: w.id },
  snapshot_id: 's123',
  complete: true,
  tree: {
    role: 'window',
    children: [
      { role: 'button', name: 'Sichern', ref_id: ref, bounds, available_actions: ['Click'] },
      { role: 'password', value: 'do-not-share', ref_id: '@s123:e2', bounds },
      { role: 'textfield', name: 'Titel', ref_id: field, bounds },
      { role: 'button', name: 'Invisible', states: ['hidden'], ref_id: '@s123:e4', bounds },
    ],
  },
}

function fake(app = w.app_name) {
  const calls: { argv: string[]; input?: string }[] = []
  const data = {
    windows: [{ ...w, app_name: app }],
    snapshot: { ...fixture, app } as Args,
    bounds: {} as Args,
    visible: true,
    onGet: () => {},
  }
  const tools = desktopTools(app, async (argv, stop, input) => {
    stop.throwIfAborted()
    calls.push({ argv, input })
    switch (argv[0]) {
      case 'snapshot':
        return data.snapshot
      case 'list-windows':
        return data.windows
      case 'screenshot':
        return { format: 'png', data: 'iVBORw0KGgo=' }
      case 'is':
        return { applicable: true, property: 'visible', result: data.visible, ref: argv[1] }
      case 'get':
        data.onGet()
        return { live: true, ref: argv[1], property: 'bounds', value: bounds, ...data.bounds }
      default:
        return {}
    }
  })
  const tool = (name: string) => tools.find((t) => t.name === 'desktop_' + name)!
  return { calls, data, tool, observe: () => tool('snapshot').run({ includeText: true }, signal) }
}

test('invalid app names, interpreters and targeting flags cannot escape the configured app', async () => {
  for (const app of [
    '',
    ' ',
    '--headed',
    '  --app',
    'Foo/Bar',
    'App\0',
    'App\nBad',
    'Terminal',
    'Windows Terminal',
    'cmd.exe',
    'PowerShell',
    'iTerm2',
    'Glide',
  ]) {
    assert.throws(() => desktopTools(app))
  }
  const { calls, tool } = fake()
  await assert.rejects(tool('snapshot').run({ app: 'Terminal' }, signal))
  await assert.rejects(tool('screenshot').run({ screen: 0 }, signal))
  assert.equal(calls.length, 0)
})

test('only fresh visible references in the pinned foreground window may be clicked', async () => {
  const { calls, tool } = fake()
  const click = tool('click')
  assert.throws(() => click.approval!({ ref }))
  const state = await tool('snapshot').run({}, signal)
  assert.deepEqual(calls[0].argv, ['list-windows', '--app', 'TextEdit'])
  assert.deepEqual(calls[1].argv, ['snapshot', '--window-id', w.id, '--compact', '--include-bounds', '-i'])
  assert.equal(state.observed, true)
  assert.match(state.text, /Sichern/)
  assert.doesNotMatch(state.text, /do-not-share|@s123:e2|Invisible/)
  for (const invalid of ['--headed', '@s123:e2', '@s123:e4', '@s345:e1', '@e1']) {
    await assert.rejects(click.run({ ref: invalid }, signal))
  }
  assert.throws(() => click.approval!({ ref, app: 'other' }))
  assert.match(click.approval!({ ref })!, /TextEdit.*Sichern.*anklicken/)
  const result = await click.run({ ref }, signal)
  assert.equal(result.observed, undefined)
  assert.deepEqual(
    calls.slice(2).map((c) => c.argv[0]),
    ['list-windows', 'is', 'get', 'list-windows', 'click'],
  )
  assert.deepEqual(calls.at(-1)?.argv, ['click', ref, '--headed'])
  await assert.rejects(click.run({ ref }, signal))
})

test('snapshot rejects cross-app data, replaced window IDs and unrelated refs', async () => {
  for (const override of [{ app: 'TextEdit Pro' }, { snapshot_id: 's999' }, { window: { id: 'w-9' } }]) {
    const { data, tool, observe } = fake()
    Object.assign(data.snapshot, override)
    await assert.rejects(observe())
    assert.throws(() => tool('click').approval!({ ref }))
  }
})

test('input fails closed on hidden, ambiguous, replaced, background or moved targets', async () => {
  for (const override of [
    { id: 'w-2' },
    { pid: w.pid + 1 },
    { process_instance: 'second' },
    { visible: false },
    { is_focused: false },
    { title: 'Developer Tools' },
    { title: 'Changed' },
    { accessible: false },
    { minimized: true },
  ]) {
    const { data, tool, observe, calls } = fake()
    await observe()
    Object.assign(data.windows[0], override)
    await assert.rejects(tool('click').run({ ref }, signal))
    assert.ok(!calls.some((c) => c.argv[0] === 'click'))
  }
  const { data, observe, calls, tool } = fake()
  data.windows.push({ ...w, id: 'w-2' })
  await assert.rejects(observe(), /Mehrere/)
  data.windows.pop()
  await observe()
  data.visible = false
  await assert.rejects(tool('click').run({ ref }, signal), /sichtbar/)
  data.visible = true
  await observe()
  data.bounds = { value: { ...bounds, y: 135 } }
  await assert.rejects(tool('click').run({ ref }, signal), /geändert/)
  data.bounds = {}
  await observe()
  data.onGet = () => {
    data.windows[0].is_focused = false
  }
  await assert.rejects(tool('click').run({ ref }, signal), /Vordergrund/)
  assert.ok(!calls.some((c) => c.argv[0] === 'click'))
})

test('only explicit return from the confirmation UI can restore focus mid-task', async () => {
  let focused = true
  let approved = false
  let focusCount = 0
  const tools = desktopTools(
    'TextEdit',
    async ([command]) => {
      if (command === 'list-windows') return [{ ...w, is_focused: focused }]
      if (command === 'snapshot') return fixture
      if (command === 'focus-window') {
        focused = true
        focusCount++
        return {}
      }
      if (command === 'screenshot') return { format: 'png', data: 'iVBORw0KGgo=' }
      throw new Error(command)
    },
    () => approved,
  )
  const shot = tools.find((t) => t.name === 'desktop_screenshot')!
  await tools.find((t) => t.name === 'desktop_snapshot')!.run({}, signal)
  focused = false
  await assert.rejects(shot.run({}, signal), /Vordergrund/)
  assert.equal(focusCount, 0)
  approved = true
  await shot.run({}, signal)
  assert.equal(focusCount, 1)
})

test('headed text insertion requires a visible text field and sends its content only through stdin', async () => {
  const { tool, calls, observe } = fake()
  await observe()
  assert.ok(!calls[1].argv.includes('-i'))
  const type = tool('type')
  const text = '--headed $(danger)\nHallo'
  assert.throws(() => type.approval!({ ref, text }))
  assert.throws(() => type.approval!({ ref: field, text: 'javascript:alert()' }))
  assert.match(type.approval!({ ref: field, text })!, /Titel.*Hallo.*eingeben/)
  await type.run({ ref: field, text }, signal)
  assert.deepEqual(calls.at(-1), { argv: ['type', field, '--stdin', '--headed'], input: text })
})

test('shortcuts bind to the current view and restrict trash to an explicitly confirmed file selection', async () => {
  const key = process.platform === 'darwin' ? 'cmd+backspace' : 'delete'
  const editor = fake()
  await editor.observe()
  for (const bad of [
    key,
    'escape',
    'shift+delete',
    'cmd+alt+backspace',
    'cmd+space',
    'ctrl+shift+i',
    'ctrl+j',
    '--headed',
  ]) {
    assert.throws(() => editor.tool('press').approval!({ key: bad }))
  }
  const { tool, data, observe, calls } = fake(
    process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'explorer.exe' : 'Files',
  )
  const press = tool('press')
  await observe()
  assert.throws(() => press.approval!({ key }))
  assert.throws(() => tool('type').approval!({ ref: field, text: 'cmd.exe /c test' }))
  data.snapshot.tree = { role: 'tab', name: 'Aktiver Tab', states: ['selected'], bounds, ref_id: ref }
  await observe()
  assert.throws(() => press.approval!({ key }))
  const item = { role: 'row', name: 'Beispiel.txt', states: ['selected'], bounds, ref_id: ref }
  data.snapshot.tree = item
  await observe()
  const question = press.approval!({ key })!
  assert.match(question, /Beispiel.txt.*löschen/)
  item.name = 'Andere.txt'
  await assert.rejects(press.run({ key }, signal), /Auswahl/)
  assert.ok(!calls.some((c) => c.argv[0] === 'press'))
  await observe()
  await press.run({ key }, signal)
  assert.deepEqual(calls.at(-1)?.argv, ['press', key, '--window-id', w.id, '--headed'])
  await assert.rejects(press.run({ key }, signal))
})

test('input hook sees fresh bounds, checks focus again, and cleans up on success or focus loss', async () => {
  const events: string[] = []
  let loseFocus = false
  let focused = true
  const session = await beginDesktop(
    'TextEdit',
    signal,
    async ([command, id]) => {
      events.push(command)
      if (command === 'list-windows') return [{ ...w, is_focused: focused }]
      if (command === 'snapshot')
        return { ...fixture, tree: { ...fixture.tree.children[2], states: ['focused'] } }
      if (command === 'is') return { applicable: true, property: 'visible', result: true, ref: id }
      if (command === 'get') return { live: true, property: 'bounds', value: bounds, ref: id }
      return { session_id: 'run-1' }
    },
    undefined,
    (rect) => {
      assert.deepEqual(rect, bounds)
      events.push('before')
      if (loseFocus) focused = false
      return () => {
        events.push('after')
      }
    },
  )
  const run = (name: string, args: Args) => session.tools.find((t) => t.name === name)!.run(args, signal)
  await run('desktop_snapshot', {})
  await run('desktop_type', { ref: field, text: 'Hello' })
  assert.deepEqual(events.slice(-5), ['get', 'before', 'list-windows', 'type', 'after'])
  await run('desktop_snapshot', {})
  await run('desktop_press', { key: 'tab' })
  assert.deepEqual(events.slice(-4), ['before', 'list-windows', 'press', 'after'])
  await run('desktop_snapshot', {})
  loseFocus = true
  await assert.rejects(run('desktop_click', { ref: field }), /Vordergrund/)
  assert.deepEqual(events.slice(-3), ['before', 'list-windows', 'after'])
  assert.ok(!events.includes('click'))
  await session.close()
})

test('screenshot always scopes to the approved application window', async () => {
  const { tool, calls } = fake()
  const shot = tool('screenshot')
  assert.match(shot.approval!({})!, /TextEdit.*DeepSeek/)
  const result = await shot.run({}, signal)
  assert.deepEqual(calls.at(-2)?.argv, ['screenshot', '--window-id', w.id])
  assert.equal(calls.at(-1)?.argv[0], 'list-windows')
  assert.equal(result.image, 'data:image/png;base64,iVBORw0KGgo=')
})

test('permission probe never requests grants and the adapter respects pre-aborted tasks', async () => {
  const result = await desktopStatus(async (argv) => {
    assert.deepEqual(argv, ['permissions'])
    return { accessibility: { state: 'denied' } }
  })
  assert.match(result, /Bedienungshilfen/)
  const snapshot = desktopTools('Editor').find((t) => t.name === 'desktop_snapshot')!
  await assert.rejects(snapshot.run({}, AbortSignal.abort()), { name: 'AbortError' })
})

test('desktop run confirms initial focus, isolates refs, disables tracing and closes even after cancellation', async () => {
  const calls: string[][] = []
  let active = false
  const controller = new AbortController()
  const session = await beginDesktop('TextEdit', controller.signal, async (argv, signal) => {
    signal.throwIfAborted()
    calls.push(argv)
    if (argv[0] === 'list-windows') return [{ ...w, is_focused: active }]
    if (argv[0] === 'focus-window') active = true
    return argv[0] === 'snapshot' ? fixture : { session_id: 'run-1' }
  })
  const snapshot = session.tools.find((t) => t.name === 'desktop_snapshot')!
  await snapshot.run({}, controller.signal)
  controller.abort()
  await session.close()
  await session.close()
  assert.deepEqual(calls[0], ['session', 'start', '--no-trace', '--cursor', '--name', 'Glide'])
  assert.deepEqual(calls[2], ['focus-window', '--window-id', w.id, '--headed', '--session', 'run-1'])
  assert.ok(calls.slice(1, -1).every((argv) => argv.slice(-2).join(' ') === '--session run-1'))
  assert.deepEqual(calls.at(-1), ['session', 'end', 'run-1'])
  assert.equal(calls.length, 6)
  await assert.rejects(snapshot.run({}, signal), /beendet/)
})

test('the removed marker tool is never offered', () => {
  assert.ok(!desktopTools('TextEdit').some((t) => t.name === 'desktop_point'))
})

test('click rejects stale, missing, out-of-window or implausible geometry', async () => {
  const { tool, data, observe } = fake()
  for (const bad of [
    { live: false },
    { ref: '@s345:e5' },
    { value: null },
    { value: { ...bounds, width: 0 } },
    { value: { ...bounds, x: Infinity } },
    { value: { ...bounds, x: 1000 } },
  ]) {
    await observe()
    data.bounds = bad
    await assert.rejects(tool('click').run({ ref }, signal), /Bildschirmposition|außerhalb/)
  }
})

test('wait ignores ref churn, reports a real change, and respects cancellation', async () => {
  let index = 0
  const tools = desktopTools('TextEdit', async (argv) => {
    if (argv[0] === 'list-windows') return [w]
    assert.equal(argv[0], 'snapshot')
    const snapshot_id = 's12' + ++index
    return {
      ...fixture,
      snapshot_id,
      tree: { role: 'button', ref_id: '@' + snapshot_id + ':e3', name: index < 3 ? 'Warten' : 'Bereit' },
    }
  })
  const wait = tools.find((t) => t.name === 'desktop_wait_for_change')!
  await tools.find((t) => t.name === 'desktop_snapshot')!.run({}, signal)
  const state = await wait.run({}, signal)
  assert.match(state.text, /Bereit/)
  assert.equal(index, 3)
  await assert.rejects(wait.run({}, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(index, 3)
})

test('the model cannot target malformed, hidden or self windows', async () => {
  const desktop = await beginComputer(signal, async ([command]) =>
    command === 'session'
      ? { session_id: 'test' }
      : [
          { ...w, app_name: 'Editor' },
          { ...w, app_name: 'hidden', visible: false },
          { ...w, app_name: 'Terminal' },
          { ...w, app_name: '--app' },
          { ...w, app_name: 'self', pid: process.pid },
        ],
  )
  const { text } = await desktop.tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)
  assert.match(text, /Editor/)
  assert.doesNotMatch(text, /hidden|Terminal|--app|self/)
  await desktop.close()
})

test(
  'Linux Chromium activates buttons via verified keyboard focus, never after focus loss',
  {
    skip: process.platform !== 'linux',
  },
  async () => {
    for (const focused of [true, false]) {
      const calls: string[][] = []
      const app = 'chrome'
      const tools = desktopTools(app, async (argv) => {
        calls.push(argv)
        switch (argv[0]) {
          case 'list-windows':
            return [{ ...w, app_name: app }]
          case 'snapshot':
            return {
              ...fixture,
              app,
              tree: { ...fixture.tree.children[0], available_actions: ['Click', 'SetFocus'] },
            }
          case 'is':
            return { applicable: true, property: argv[3], result: argv[3] === 'visible' || focused, ref }
          case 'get':
            return { live: true, ref, property: 'bounds', value: bounds }
          default:
            return {}
        }
      })
      await tools.find((t) => t.name === 'desktop_snapshot')!.run({}, signal)
      const click = tools.find((t) => t.name === 'desktop_click')!
      assert.match(click.approval!({ ref })!, /Enter/)
      const result = click.run({ ref }, signal)
      if (focused) await result
      else await assert.rejects(result, /Fokus/)
      assert.equal(calls.filter((a) => a[0] === 'focus').length, 1)
      for (const argv of calls.filter((a) => ['snapshot', 'is', 'get', 'focus'].includes(a[0])))
        assert.deepEqual(argv.slice(-2), ['--timeout-ms', '10500'])
      assert.equal(calls.filter((a) => a[0] === 'press').length, Number(focused))
      assert.ok(!calls.some((a) => a[0] === 'click'))
      if (focused) assert.deepEqual(calls.at(-1), ['press', 'return', '--window-id', w.id, '--headed'])
    }
  },
)

test(
  'Linux Chromium download history requires a fresh window',
  {
    skip: process.platform !== 'linux',
  },
  async () => {
    const { tool, observe, calls, data } = fake('chrome')
    const args = { key: 'ctrl+j' }
    await observe()
    data.windows.push({ ...data.windows[0], id: 'temporary' })
    setTimeout(() => data.windows.pop(), 80)
    await observe()
    await tool('press').run(args, signal)
    assert.deepEqual(calls.at(-1)?.argv, ['press', 'ctrl+j', '--window-id', w.id, '--headed'])
    await assert.rejects(tool('press').run(args, signal))
  },
)

test('file manager exposes the current folder and supports native keyboard search', async () => {
  const { tool, data, observe, calls } = fake(
    process.platform === 'darwin' ? 'Finder' : process.platform === 'win32' ? 'explorer.exe' : 'nautilus',
  )
  data.snapshot.window = { id: w.id, title: 'Documents' }
  assert.match((await observe()).text, /Documents/)
  const key = process.platform === 'darwin' ? 'cmd+f' : 'ctrl+f'
  await tool('press').run({ key }, signal)
  assert.equal(calls.at(-1)?.argv[1], key)
})

test('revealing a file cannot activate a selected document or repeat a download', async () => {
  const { taskPolicy } = await import('../src/core/session')
  const history = new Set<string>()
  const reveal = taskPolicy('Where is my document?', history)
  assert.throws(() => reveal.beforeKey('return', ['shopping.txt']))
  assert.doesNotThrow(() => reveal.beforeKey('return', ['Downloads']))
  assert.doesNotThrow(() => taskPolicy('Öffne meine Notiz.', history).beforeKey('return', ['note.txt']))
  const first = taskPolicy('Save this as text', history)
  first.beforeClick('chrome', 'Notizbuch', 'TXT herunterladen', ['Notiz', 'Brot'])
  assert.throws(() => reveal.beforeClick('chrome', 'Notizbuch', 'TXT herunterladen', ['Notiz', 'Brot']))
  assert.doesNotThrow(() =>
    reveal.beforeClick('chrome', 'Notizbuch', 'TXT herunterladen', ['Notiz', 'Kaffee']),
  )
  assert.doesNotThrow(() => reveal.beforeClick('chrome', 'Notizbuch', 'Next', []))
})

test('visual clicks require a fresh exact frame, stable geometry and visible input', async () => {
  let frame = 'iVBORw0KGgoAAAAA',
    window = { ...w }
  const actions: string[][] = []
  const tools = desktopTools('TextEdit', async (argv) => {
    if (argv[0] === 'list-windows') return [window]
    if (argv[0] === 'snapshot') return { ...fixture, tree: { role: 'canvas' } }
    if (argv[0] === 'screenshot') return { format: 'png', data: frame }
    if (argv[0] === 'mouse-click') actions.push(argv)
    return {}
  })
  const run = (name: string, args: Args = {}) =>
    tools.find((t) => t.name === 'desktop_' + name)!.run(args, signal)
  await run('snapshot')
  const capture = async () => ({
    frame: (await run('screenshot')).text.match(/frame=([a-f0-9]+)/)![1],
    x: 500,
    y: 500,
    target: 'Karte',
  })
  const point = await capture()
  await assert.rejects(run('visual_click', { ...point, x: 1000 }))
  frame += 'BBBB'
  await assert.rejects(run('visual_click', point))
  await run('snapshot')
  const moved = await capture()
  window = { ...window, bounds: { ...window.bounds, x: 20 } }
  await assert.rejects(run('visual_click', moved))
  assert.equal(actions.length, 0)
  window = { ...w }
  await run('snapshot')
  const ok = await capture()
  await run('visual_click', ok)
  await assert.rejects(run('visual_click', ok))
  assert.deepEqual(actions, [['mouse-click', '--xy=-110,300', '--headed']])
})

test('visibility and geometry overlap only after focus validation, failure cancels the sibling', async () => {
  const calls: string[] = []
  const pending: AbortSignal[] = []
  let focused = true
  const tools = desktopTools('TextEdit', async ([cmd], stop) => {
    calls.push(cmd)
    if (cmd === 'list-windows') return [{ ...w, is_focused: focused }]
    if (cmd === 'snapshot') return fixture
    if (cmd === 'is') return { applicable: true, property: 'visible', result: false, ref }
    if (cmd === 'get') {
      pending.push(stop)
      return new Promise((_, reject) => {
        stop.addEventListener('abort', () => reject(stop.reason), { once: true })
      })
    }
    throw Error('unexpected input')
  })
  const run = (name: string, args: Args = {}) =>
    tools.find((t) => t.name === 'desktop_' + name)!.run(args, signal)
  await run('snapshot')
  calls.length = 0
  await assert.rejects(run('click', { ref }), /sichtbar/)
  assert.deepEqual(calls, ['list-windows', 'is', 'get'])
  assert.equal(pending[0].aborted, true)
  await run('snapshot')
  focused = false
  calls.length = 0
  await assert.rejects(run('click', { ref }), /Vordergrund/)
  assert.deepEqual(calls, ['list-windows'])
})

test('wheel uses the chosen pane and both axes, never stale or moved controls', async () => {
  const { calls, tool, observe, data } = fake(w.app_name)
  const wheel = () => tool('scroll').run({ ref, deltaX: -3, deltaY: 6 }, signal)
  await observe()
  await wheel()
  assert.deepEqual(calls.at(-1)?.argv, [
    'mouse-wheel',
    '--x=-326',
    '--y=130',
    '--dx=-3',
    '--dy=-6',
    '--headed',
  ])
  await assert.rejects(wheel())
  await observe()
  await assert.rejects(tool('scroll').run({ ref, deltaX: 0, deltaY: 0 }, signal))
  await assert.rejects(tool('scroll').run({ ref, deltaY: 5000 }, signal))
  data.bounds = { value: { ...bounds, x: -300 } }
  await assert.rejects(wheel())
  assert.equal(calls.filter((c) => c.argv[0] === 'mouse-wheel').length, 1)
})

test('drag refuses stale destinations, duplicate endpoints and missing foreground', async () => {
  const { tool, observe, data } = fake(w.app_name)
  const drag = (to: string) => tool('drag').run({ from: ref, to }, signal)
  await observe()
  await assert.rejects(drag('@old:e2'))
  await observe()
  await assert.rejects(drag(ref))
  await observe()
  data.windows[0].is_focused = false
  await assert.rejects(drag(field))
})

test('visual wheel and visual drag reject stale images and coordinates outside the frame', async () => {
  let data = 'iVBORw0KGgoAAAAA'
  const commands: string[][] = []
  const tools = desktopTools('TextEdit', async (argv) => {
    if (argv[0] === 'list-windows') return [w]
    if (argv[0] === 'snapshot') return fixture
    if (argv[0] === 'screenshot') return { format: 'png', data }
    commands.push(argv)
    return {}
  })
  const run = (name: string, args: Args = {}) =>
    tools.find((t) => t.name === 'desktop_' + name)!.run(args, signal)
  const fresh = async () => {
    await run('snapshot')
    return (await run('screenshot')).text.split('frame=')[1]
  }
  const point = { frame: await fresh(), x: 500, y: 500, target: 'List', deltaX: 2 }
  await assert.rejects(run('scroll', { ...point, x: -1 }))
  await run('scroll', point)
  assert.deepEqual(commands, [['mouse-wheel', '--x=-110', '--y=300', '--dx=2', '--dy=0', '--headed']])
  await assert.rejects(run('scroll', point))
  const drag = { frame: await fresh(), from: { x: 400, y: 200 }, to: { x: 750, y: 500 }, target: 'Card' }
  await assert.rejects(run('visual_drag', { ...drag, to: { x: 1000, y: 500 } }))
  data += 'BBBB'
  await assert.rejects(run('visual_drag', drag), /veraltet/)
  assert.equal(commands.length, 1)
})

test('address bar shortcuts tolerate a changing page, Return and lost focus still fail closed', async () => {
  const { tool, data, observe, calls } = fake('Google Chrome')
  const key = process.platform === 'darwin' ? 'cmd+l' : 'ctrl+l'
  const press = tool('press')
  await observe()
  data.snapshot.tree = { role: 'window', name: 'new page text' }
  await press.run({ key }, signal)
  await observe()
  data.snapshot.tree = { role: 'window', name: 'a different field' }
  await assert.rejects(press.run({ key: 'return' }, signal))
  await observe()
  data.windows[0].is_focused = false
  await assert.rejects(press.run({ key }, signal))
  assert.equal(calls.filter((c) => c.argv[0] === 'press').length, 1)
})

test('text editors can reach the end of the document without replacing existing content', async () => {
  const end = process.platform === 'darwin' ? 'cmd+down' : 'ctrl+end'
  const editor = fake('TextEdit')
  await editor.observe()
  await editor.tool('press').run({ key: end }, signal)
  assert.equal(editor.calls.at(-1)?.argv[1], end)
  const other = fake('Chrome')
  await other.observe()
  await assert.rejects(other.tool('press').run({ key: end }, signal))
})

test('CSV document input rejects uneven rows before delivery and accepts quoted decimal commas', async () => {
  const { tool, data, observe, calls } = fake()
  data.windows[0].title = 'ledger.csv'
  await observe()
  await assert.rejects(tool('type').run({ ref: field, text: 'id,total\nabc,31,45' }, signal), /CSV/)
  assert.ok(!calls.some((c) => c.argv[0] === 'type'))
  for (const text of ['id,total\nabc,"31,45"', 'id;total\nabc;31,45', 'id,total\n"a""b, c",31.45']) {
    await observe()
    await tool('type').run({ ref: field, text }, signal)
    assert.equal(calls.at(-1)?.input, text)
  }
})

test('long editor sidebars cannot hide the focused document or selected tree item', async () => {
  const { data, observe } = fake('Code')
  data.snapshot.tree = {
    role: 'window',
    children: [
      ...Array.from({ length: 180 }, (_, i) => ({ role: 'button', name: 'Sidebar ' + i + 'x'.repeat(90) })),
      { role: 'treeitem', name: 'Selected report', states: ['selected'], ref_id: ref, bounds },
      { role: 'textfield', name: 'Report body', states: ['focused'], ref_id: field, bounds },
    ],
  }
  const { text } = await observe()
  assert.match(text, /Selected report/)
  assert.match(text, /Report body/)
  assert.match(text, /Ausschnitt/)
  assert.ok(text.length < 10500)
})

test('browser autocomplete accepts short search terms as paced, headed input', async () => {
  const { data, calls, tool, observe } = fake('Google Chrome')
  data.snapshot.tree = { role: 'combobox', name: 'Origin', ref_id: field, bounds, available_actions: ['TypeText'] }
  await observe()
  await tool('type').run({ ref: field, text: 'München' }, signal)
  const call = calls.at(-1)!
  assert.equal(call.input, 'München')
  assert.ok(call.argv.includes('--interval-ms'))
  assert.ok(call.argv.includes('--headed'))
})

test('a focused zero-width editor caret accepts text only after a stable focus recheck, never clicks', async () => {
  for (const change of ['none', 'blur', 'move']) {
    const { data, calls, tool, observe } = fake('Code')
    const caret = { ...bounds, width: 0 }
    const input = {
      role: 'textfield', name: 'draft.md', value: '\n', ref_id: field,
      bounds: caret, states: ['focused'], available_actions: ['TypeText'],
    }
    data.snapshot.tree = input
    await observe()
    assert.throws(() => tool('click').approval!({ ref: field }))
    if (change === 'blur') input.states = []
    if (change === 'move') caret.x += 10
    const action = tool('type').run({ ref: field, text: 'Notes' }, signal)
    if (change === 'none') {
      await action
      assert.equal(calls.at(-1)?.input, 'Notes')
      assert.ok(calls.at(-1)?.argv.includes('--headed'))
    } else await assert.rejects(action)
    assert.equal(calls.filter((c) => c.argv[0] === 'type').length, change === 'none' ? 1 : 0)
  }
})

test('browser close button of the native window is distinct from a website dialog', async () => {
  const { data, observe } = fake('Google Chrome')
  data.snapshot.tree = { role: 'window', children: [
    { role: 'webarea', children: [{ role: 'button', name: 'Close', ref_id: field, bounds }] },
    { role: 'button', name: 'Close', ref_id: ref, bounds },
  ] }
  const { text } = await observe()
  assert.match(text, /@s123:e1.*window control/i)
  assert.doesNotMatch(text, /@s123:e3.*window control/i)
})

test('Finder rows identify a file by its name column even when AX names the row by metadata', async () => {
  const { data, observe } = fake('Finder')
  data.snapshot.tree = {
    role: 'treeitem', ref_id: ref, name: 'Yesterday, 3 MB', states: ['selected'],
    children: [{ role: 'cell', children: [
      { role: 'image' },
      { role: 'textfield', ref_id: field, value: 'Design.png' },
    ] }],
  }
  assert.match((await observe()).text, /"treeitem","Design.png"/)
})

test('Finder only replaces the selected basename and never duplicates the extension', async () => {
  const { replacement } = await import('../src/core/mac-text')
  assert.equal(replacement('photo.png', 'photo', 'summer.png'), 'summer')
  assert.equal(replacement('photo.png', 'photo', 'summer'), 'summer')
  assert.equal(replacement('Folder', 'Folder', 'Summer'), 'Summer')
  assert.equal(replacement('photo.png', 'pho', 'x'), undefined)
  assert.equal(replacement('photo.png', '', 'x'), undefined)
  assert.equal(replacement('Folder', 'Folder', '../Another'), undefined)
})
