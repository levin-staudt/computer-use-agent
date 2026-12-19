import test from 'node:test'
import assert from 'node:assert/strict'
import { dragPointer } from '../src/core/pointer'

for (const stage of ['move', 'down', 'drop', 'abort', 'normal']) {
  test('drag releases exactly once on ' + stage, async () => {
    const log: string[] = []
    const stop = new AbortController()
    const run = dragPointer(
      {
        move(_, held) {
          if (!held) return
          if (stage === 'move') throw Error('failed')
          if (stage === 'abort') {
            stop.abort()
            assert.deepEqual(log, ['down', 'up'])
          }
        },
        button(_, down) {
          log.push(down ? 'down' : 'up')
          if (down && stage === 'down') throw Error('failed')
        },
        close() {
          log.push('closed')
        },
      },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      20,
      stop.signal,
      async () => {
        if (stage === 'drop' && log.length) throw Error('focus')
      },
    )
    if (stage === 'normal') await run
    else await assert.rejects(run)
    assert.deepEqual(log, ['down', 'up', 'closed'])
  })
}

test('loss of foreground during a drag stops movement before the destination', async () => {
  const x: number[] = []
  const controller = new AbortController()
  let probes = 0
  await assert.rejects(
    dragPointer(
      {
        move(p) {
          x.push(p.x)
        },
        button() {},
        close() {},
      },
      { x: 0, y: 1 },
      { x: 100, y: 1 },
      500,
      controller.signal,
      async () => {
        if (++probes === 2) throw Error('focus')
      },
    ),
    /focus/,
  )
  assert.ok(x.length > 1 && x.at(-1)! < 100)
})
