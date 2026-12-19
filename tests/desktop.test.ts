import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beginDesktop, desktopStatus, desktopTools } from '../src/core/desktop'
import type { Args } from '../src/core/types'

const signal = new AbortController().signal
const ref = '@s123:e1'
const fixture = {
  app: 'TextEdit',
  snapshot_id: 's123',
  complete: true,
  tree: {
    role: 'window',
    children: [
      { role: 'button', name: 'Sichern', ref_id: ref, available_actions: ['Click'] },
      { role: 'password', value: 'do-not-share', ref_id: '@s123:e2' },
    ],
  },
}

function fake(snapshot: Args = fixture) {
  const calls: { argv: string[]; input?: string }[] = []
  const tools = desktopTools('TextEdit', async (argv, _signal, input) => {
    calls.push({ argv, input })
    if (argv[0] === 'snapshot') return snapshot
    if (argv[0] === 'screenshot') return { format: 'png', data: 'iVBORw0KGgo=' }
    return {}
  })
  return { calls, tool: (name: string) => tools.find((t) => t.name === 'desktop_' + name)! }
}

test('invalid app names and targeting flags cannot escape the configured app', async () => {
  for (const app of ['', ' ', '--headed', '  --app', 'Foo/Bar', 'App\0', 'App\nBad']) {
    assert.throws(() => desktopTools(app))
  }
  const { calls, tool } = fake()
  await assert.rejects(tool('snapshot').run({ app: 'Terminal' }, signal))
  await assert.rejects(tool('screenshot').run({ screen: 0 }, signal))
  assert.equal(calls.length, 0)
})

test('only fresh, non-password references belong to the run', async () => {
  const { calls, tool } = fake()
  const click = tool('click')
  assert.throws(() => click.approval!({ ref }))
  const state = await tool('snapshot').run({}, signal)
  assert.deepEqual(calls[0].argv, ['snapshot', '--app', 'TextEdit', '--compact', '-i'])
  assert.equal(state.observed, true)
  assert.match(state.text, /Sichern/)
  assert.doesNotMatch(state.text, /do-not-share|@s123:e2/)
  for (const invalid of ['--headed', '@s123:e2', '@s345:e1', '@e1']) {
    await assert.rejects(click.run({ ref: invalid }, signal))
  }
  assert.throws(() => click.approval!({ ref, app: 'other' }))
  assert.match(click.approval!({ ref })!, /TextEdit.*Sichern.*anklicken/)
  assert.equal(calls.length, 1)
  const result = await click.run({ ref }, signal)
  assert.equal(result.observed, undefined)
  assert.deepEqual(calls[1].argv, ['click', ref])
  await assert.rejects(click.run({ ref }, signal))
})

test('snapshot rejects cross-app data and refs from unrelated snapshots', async () => {
  for (const fixtureOverride of [{ app: 'TextEdit Pro' }, { snapshot_id: 's999' }]) {
    const { tool } = fake({ ...fixture, ...fixtureOverride })
    await assert.rejects(tool('snapshot').run({}, signal))
    assert.throws(() => tool('click').approval!({ ref }))
  }
})

test('set-value uses stdin for all content and asks before replacing', async () => {
  const { tool, calls } = fake()
  await tool('snapshot').run({ includeText: true }, signal)
  assert.ok(!calls[0].argv.includes('-i'))
  const set = tool('set_value')
  const value = '--headed $(danger)\nHallo'
  assert.match(set.approval!({ ref, value })!, /ersetzen/)
  await set.run({ ref, value }, signal)
  assert.deepEqual(calls[1], { argv: ['set-value', ref, '--stdin'], input: value })
})

test('screenshot always scopes to the approved application', async () => {
  const { tool, calls } = fake()
  const shot = tool('screenshot')
  assert.match(shot.approval!({})!, /TextEdit.*DeepSeek/)
  const result = await shot.run({}, signal)
  assert.deepEqual(calls[0].argv, ['screenshot', '--app', 'TextEdit'])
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

test('desktop run isolates refs, disables tracing and closes even after cancellation', async () => {
  const calls: string[][] = []
  const controller = new AbortController()
  const session = await beginDesktop('TextEdit', controller.signal, async (argv, signal) => {
    signal.throwIfAborted()
    calls.push(argv)
    return argv[0] === 'snapshot' ? fixture : { session_id: 'run-1' }
  })
  const snapshot = session.tools.find((t) => t.name === 'desktop_snapshot')!
  await snapshot.run({}, controller.signal)
  controller.abort()
  await session.close()
  await session.close()
  assert.deepEqual(calls[0], ['session', 'start', '--no-trace', '--cursor', '--name', 'Glide'])
  assert.deepEqual(calls[1].slice(-2), ['--session', 'run-1'])
  assert.deepEqual(calls[2], ['session', 'end', 'run-1'])
  assert.equal(calls.length, 3)
  await assert.rejects(snapshot.run({}, signal), /beendet/)
})
