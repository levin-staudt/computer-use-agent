import test from 'node:test'
import assert from 'node:assert/strict'
import { instantTarget, instantOpen } from '../src/cli/routing'
import { request } from '../src/cli/runtime'
import type { Tool } from '../src/core/types'

test('only explicit complete opening goals qualify for local handling', () => {
  for (const s of ['Öffne bitte den Taschenrechner.', 'Open Calculator', 'Start the calculator!'])
    assert.equal(instantTarget(s, 'linux')?.app, 'Calculator')
  for (const s of [
    'Open Calculator and enter 42',
    'Nicht den Rechner öffnen',
    'Open Terminal',
    'Open Calculator, actually Firefox',
    'Open Finder',
  ])
    assert.equal(instantTarget(s, 'linux'), undefined)
  assert.equal(instantTarget('Öffne Safari', 'darwin')?.app, 'Safari')
  assert.equal(instantTarget('Open Explorer', 'win32')?.app, 'Explorer')
})
test('old preferences cannot turn vision off or change the shared Flash High runtime', () => {
  for (const model of ['auto', 'deepseek-v4-pro', 'deepseek-flash']) {
    const input = request.parse({ task: 'Read this', model, reasoning: 'low', vision: false, followUp: false })
    assert.equal(input.model, 'deepseek-flash')
    assert.equal(input.reasoning, 'high')
    assert.equal(input.vision, true)
  }
})
test('instant commands require a single target and evidence, never repeat a launch', async () => {
  const match = instantTarget('Open Calculator', 'linux')!
  const calls: string[] = []
  const tools: Tool[] = ['desktop_switch', 'desktop_open'].map((name) => ({
    name,
    parameters: {},
    description: '',
    run: async () => {
      calls.push(name)
      return { text: 'test', observed: true, selectedApp: 'gnome-calculator' }
    },
  }))
  const stop = new AbortController()
  const run = (view: string) => instantOpen(match, view, tools, stop.signal, () => {})
  const row = '["w1","gnome-calculator",null,true]'
  assert.equal(await run(row + '\n' + row), false)
  assert.deepEqual(calls, [])
  assert.equal(await run(row), true)
  assert.deepEqual(calls, ['desktop_switch'])
  tools[1].run = async () => ({ text: 'Visible windows' })
  await assert.rejects(run(''), /bestätigt/)
  stop.abort()
  await assert.rejects(run(row))
  assert.equal(calls.length, 1)
})

test('spoken requests to open Chrome match without swallowing a second goal', () => {
  for (const task of [
    'Kannst du mir mal Chrome öffnen?',
    'Öffne mal bitte Google Chrome.',
    'Mach Chrome auf',
    'Could you open Chrome for me?',
  ])
    assert.equal(instantTarget(task, 'darwin')?.app, 'Chrome', task)
  for (const task of [
    'Öffne Chrome und suche nach Kinos',
    'Chrome bitte nicht öffnen',
    'Open Chrome settings',
    'Öffne Chrome im Inkognitomodus',
  ])
    assert.equal(instantTarget(task, 'darwin'), undefined, task)
})
test('a late focused Chrome window verifies a launch without a second input', async () => {
  const calls: string[] = []
  const tools: Tool[] = ['desktop_open', 'desktop_windows'].map((name) => ({
    name,
    description: '',
    parameters: {},
    async run() {
      calls.push(name)
      return {
        text: calls.length < 3 ? 'Visible windows' : 'Visible windows\n["w2","Google Chrome",null,true]',
      }
    },
  }))
  const ok = await instantOpen(
    instantTarget('Open Chrome', 'darwin')!,
    '',
    tools,
    AbortSignal.timeout(4000),
    () => {},
  )
  assert.equal(ok, true)
  assert.deepEqual(calls, ['desktop_open', 'desktop_windows', 'desktop_windows'])
})
test('a browser title with Chrome is not a foreground Chrome window', async () => {
  const signal = AbortSignal.timeout(4000)
  const tools: Tool[] = ['desktop_open', 'desktop_windows'].map((name) => ({
    name,
    description: '',
    parameters: {},
    async run() {
      return { text: '["w1","Firefox","Google Chrome",true]\n["w2","Google Chrome",null,false]' }
    },
  }))
  await assert.rejects(
    instantOpen(instantTarget('Open Chrome', 'darwin')!, '', tools, signal, () => {}),
    /Vordergrund/,
  )
})

test('stopping during a focus recheck cancels the observation loop', async () => {
  const ctl = new AbortController()
  let launches = 0
  const tools: Tool[] = [
    {
      name: 'desktop_open',
      parameters: {},
      description: '',
      async run() {
        launches++
        throw Error('timeout')
      },
    },
    {
      name: 'desktop_windows',
      parameters: {},
      description: '',
      async run() {
        ctl.abort()
        return { text: '["w1","Chrome",null,true]' }
      },
    },
  ]
  await assert.rejects(
    instantOpen(instantTarget('Open Chrome', 'win32')!, '', tools, ctl.signal, () => {}),
    { name: 'AbortError' },
  )
  assert.equal(launches, 1)
})

test('independent foreground evidence handles a missing accessibility tree without opening another window', async () => {
  const match = instantTarget('Mach Chrome auf', 'linux')!
  const calls: string[] = []
  const tools: Tool[] = ['desktop_open', 'desktop_windows'].map((name) => ({
    name,
    description: '',
    parameters: {},
    async run() {
      calls.push(name)
      return { text: 'No accessible windows.' }
    },
  }))
  const open = (front: () => Promise<string | undefined>) =>
    instantOpen(match, 'No accessible windows.', tools, AbortSignal.timeout(4000), () => {}, front)
  assert.equal(await open(async () => 'Chrome'), true)
  assert.deepEqual(calls, [])
  assert.equal(await open(async () => (calls.length ? 'Chrome' : 'Firefox')), true)
  assert.equal(calls.filter((n) => n === 'desktop_open').length, 1)
})

test('stop while the operating system checks focus prevents both launch and confirmation', async () => {
  const control = new AbortController()
  let launches = 0
  const tools: Tool[] = [
    {
      name: 'desktop_open',
      description: '',
      parameters: {},
      async run() {
        launches++
        return { text: '', observed: true, selectedApp: 'Chrome' }
      },
    },
  ]
  await assert.rejects(
    instantOpen(
      instantTarget('Open Chrome', 'darwin')!,
      '',
      tools,
      control.signal,
      () => {},
      async () => {
        control.abort()
        return 'Chrome'
      },
    ),
    { name: 'AbortError' },
  )
  assert.equal(launches, 0)
})
