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
async function setup() {
  const wins = [
    frame('a', 'Editor'),
    frame('b', 'Editor'),
    frame('c', 'Browser'),
    frame('d', 'Terminal'),
    { ...frame('e', 'electron'), pid: process.pid },
    frame('f', '1Password'),
  ]
  const calls: string[][] = []
  const computer = await beginComputer(signal, async (argv: string[]) => {
    calls.push(argv)
    const id = argv[argv.indexOf('--window-id') + 1]
    if (argv[0] === 'session') return { session_id: 'desktop1' }
    if (argv[0] === 'list-windows') return wins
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
  })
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

test('computer tools reject replaced windows, commands, secrets and drive actions in guide mode', async () => {
  const { computer, calls, wins, run } = await setup()
  wins[0].pid++
  await assert.rejects(run('switch', { window: 'w1' }))
  for (const app of ['Terminal', 'bash', 'Calculator --arg x', '/usr/bin/open', 'file:///tmp/x', 'Glide'])
    await assert.rejects(run('open', { app }))
  assert.equal(calls.length, 3)
  const guide = permitted(computer.tools, 'guide').map((t) => t.name)
  assert.ok(guide.includes('desktop_windows'))
  for (const name of ['desktop_open', 'desktop_click', 'desktop_press', 'desktop_type'])
    assert.ok(!guide.includes(name))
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
