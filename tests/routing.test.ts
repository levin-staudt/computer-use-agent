import test from 'node:test'
import assert from 'node:assert/strict'
import { instantTarget, route, instantOpen } from '../src/cli/routing'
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
test('routing respects manual preference and keeps images away from Pro', () => {
  assert.equal(route('deepseek-v4-pro', 'high', true, 'Hallo').model, 'deepseek-flash')
  assert.equal(route('deepseek-v4-pro', 'high', false, 'Hallo').reasoning, 'high')
  assert.equal(route('auto', 'low', false, 'Find my invoice and email it to Lucy').model, 'deepseek-v4-pro')
  assert.equal(route('auto', 'low', false, 'Scroll down').model, 'deepseek-flash')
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
