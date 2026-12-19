import { nodeFrames } from '../src/core/frames'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { beginComputer } from '../src/core/desktop'
import type { Args } from '../src/core/types'

async function scene(vision = true) {
  const signal = new AbortController().signal
  const w = {
    id: 'a',
    app_name: 'Editor',
    pid: 42,
    process_instance: 'first',
    title: 'Document',
    is_focused: true,
    visible: true,
    accessible: true,
    bounds: { x: 10, y: 15, width: 800, height: 450 },
  }
  const white = await sharp({ create: { width: 1600, height: 900, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
  const state = { image: white, shots: 0, focus: true, protected: false, fail: false, serial: 0 }
  const computer = await beginComputer(
    signal,
    async ([command]) => {
      if (command === 'session') return { session_id: 'desktop1' }
      if (command === 'list-windows') return [w]
      if (command === 'screenshot') {
        state.shots++
        if (state.fail) throw Error('capture failed')
        w.is_focused = state.focus
        return { format: 'png', data: state.image.toString('base64') }
      }
      if (command === 'snapshot') {
        const prefix = 'snap' + ++state.serial
        return {
          app: w.app_name,
          window: { id: 'a' },
          snapshot_id: prefix,
          complete: true,
          tree: {
            role: state.protected ? 'password' : 'button',
            name: 'Apply',
            states: ['focused'],
            ref_id: '@' + prefix + ':e1',
            bounds: { x: 400, y: 230, width: 20, height: 20 },
          },
        }
      }
      return {}
    },
    undefined,
    undefined,
    undefined,
    vision ? nodeFrames : undefined,
  )
  const run = (name: string, args: Args = {}) =>
    computer.tools.find((t) => t.name === 'desktop_' + name)!.run(args, signal)
  await run('windows')
  const initial = await run('switch', { window: 'w1' })
  return { state, initial, run, computer }
}

test('pairs scoped pixels with numbered elements, refreshes after visual-only changes and inspects original pixels', async () => {
  const { state, initial, run, computer } = await scene()
  assert.match(initial.text, /@snap1:e1.*Apply.*500,500/)
  const picture = initial.scene!
  assert.ok(picture.changed)
  assert.equal((await sharp(Buffer.from(picture.image.split(',')[1], 'base64')).metadata()).width, 1152)
  const next = await run('snapshot')
  assert.equal(next.scene?.changed, false)
  assert.match(next.text, /@snap2:e1/)
  const rect = { frame: picture.frame, x: 450, y: 450, width: 100, height: 100 }
  const detail = await run('inspect', rect)
  assert.equal((await sharp(Buffer.from(detail.image!.split(',')[1], 'base64')).metadata()).width, 640)
  assert.equal(state.shots, 2)
  await assert.rejects(run('inspect', { ...rect, x: 950 }))
  state.image = await sharp(state.image).negate().png().toBuffer()
  const changed = await run('wait_for_change', { timeoutMs: 350 })
  assert.equal(changed.scene?.changed, true)
  assert.notEqual(changed.scene?.frame, picture.frame)
  assert.doesNotMatch(changed.text, /Keine Änderung/)
  await assert.rejects(run('inspect', rect))
  await computer.close()
})
test('no permission, failed captures and protected fields expose no images or stale crops', async () => {
  const off = await scene(false)
  assert.equal(off.state.shots, 0)
  assert.equal(off.initial.scene, undefined)
  await off.computer.close()
  const { state, run, initial, computer } = await scene()
  state.fail = true
  const text = await run('snapshot')
  assert.match(text.text, /Apply/)
  assert.equal(text.scene, undefined)
  state.fail = false
  state.protected = true
  assert.equal((await run('snapshot')).scene, undefined)
  await assert.rejects(run('screenshot'))
  await assert.rejects(run('inspect', { frame: initial.scene!.frame, x: 0, y: 0, width: 100, height: 100 }))
  state.protected = false
  state.focus = false
  await assert.rejects(run('snapshot'), /Vordergrund/)
  await computer.close()
})

test('an aborted or stale detail view cannot become a new window observation', async () => {
  const { run, initial, state, computer } = await scene()
  const frame = initial.scene!.frame
  const inspect = computer.tools.find((t) => t.name === 'desktop_inspect')!
  const args = { frame, x: 20, y: 10, width: 100, height: 100 }
  await assert.rejects(inspect.run(args, AbortSignal.abort()), { name: 'AbortError' })
  state.fail = true
  await run('snapshot')
  await assert.rejects(run('inspect', args))
  await computer.close()
  await assert.rejects(run('inspect', args))
})
