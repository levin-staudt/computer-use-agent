// Explicit Boat desktop test. Only act on a freshly created synthetic GTK window.
import { randomBytes } from 'node:crypto'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { beginComputer } from '../src/core/desktop'

if (process.platform !== 'linux' || !process.env.DISPLAY) throw Error('Run in Boat X11')
const root = await mkdtemp(join(tmpdir(), 'glide-gestures-'))
const name = 'Glide' + randomBytes(4).toString('hex')
const file = join(root, name)
await copyFile('/usr/bin/python3', file)
const child = spawn(file, ['bench/gestures.py', name], { stdio: ['ignore', 'pipe', 'inherit'] })
const timeout = AbortSignal.timeout(35000)
let output = ''
const stop = new AbortController()
let interrupt = false
child.stdout.on('data', (data) => {
  output += data
  if (interrupt && data.toString().includes('down Left')) stop.abort()
})
try {
  await once(child.stdout, 'data', { signal: timeout })
  await plannerCrash()
  output = ''
  const session = await beginComputer(timeout)
  try {
    const run = (tool: string, args = {}, signal = timeout) =>
      session.tools.find((t) => t.name === 'desktop_' + tool)!.run(args, signal)
    const list = (await run('windows')).text
    const row = list.split('\n').find((line) => line.startsWith('["w') && line.includes(name))
    assert.ok(row)
    await run('switch', { window: JSON.parse(row)[0] })
    async function refs(left = 'Left', right = 'Right') {
      const view = (await run('snapshot', { includeText: true })).text
      assert.ok(view.includes(name))
      const read = (label: string) => {
        const match = view
          .split('\n')
          .find((line) => line.startsWith('["@') && line.includes('"' + label + '"'))
        assert.ok(match)
        return JSON.parse(match)[0]
      }
      return { from: read(left), to: read(right) }
    }
    await run('scroll', { ref: (await refs()).to, deltaY: 2 })
    await run('scroll', { ref: (await refs()).from, deltaX: 2 })
    await delay(100)
    assert.match(output, /wheel Right down/, output)
    assert.match(output, /wheel Left right/, output)
    await run('drag', { ...(await refs()), duration: 300 })
    await delay(100)
    assert.match(output, /down Left\nup Right/, output)
    await refs()
    const frame = (await run('screenshot')).text.split('frame=')[1]
    await run('visual_drag', {
      frame,
      from: { x: 250, y: 250 },
      to: { x: 750, y: 250 },
      target: 'Karte',
      duration: 300,
    })
    await delay(100)
    assert.equal(output.split('up Right').length, 3, output)
    await run('drag', { ...(await refs('Card', 'Archive')), duration: 500 })
    await delay(200)
    assert.match(output, /received/, output)
    assert.match((await run('snapshot', { includeText: true })).text, /Archived/)
    interrupt = true
    await assert.rejects(run('drag', { ...(await refs()), duration: 1500 }, stop.signal), {
      name: 'AbortError',
    })
    await delay(150)
    assert.match(output, /down Left\nup Left\n$/, output)
    assert.equal(output.match(/up /g)?.length, 3)
    console.log(output)
  } finally {
    await session.close()
  }
} finally {
  child.kill('SIGKILL')
  await rm(root, { force: true, recursive: true })
}

// GTK creates an extra drag window after a native data transfer. Exercise
// the CLI's image-based session before that X11 target becomes ambiguous.
async function plannerCrash() {
  output = ''
  const cli = spawn(
    process.execPath,
    [
      '--require',
      './bench/gesture-planner.cjs',
      'release/cli/glide.cjs',
      '--json',
      'Verschiebe die Karte auf die rechte Seite.',
    ],
    {
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
      env: {
        ...process.env,
        DEEPSEEK_API_KEY: 'offline-only',
        AI_GATEWAY_API_KEY: '',
        GLIDE_GESTURE_FIXTURE: name,
      },
    },
  )
  let brain = 0,
    report = ''
  cli.stdout!.on('data', (data) => {
    report += data
  })
  cli.on('message', (data) => {
    brain = (data as { brain: number }).brain
  })
  const exit = once(cli, 'exit', { signal: timeout })
  try {
    for (let i = 0; i < 160 && !output.includes('down Left') && cli.exitCode === null; i++) await delay(50)
    assert.ok(brain > 0 && output.includes('down Left'), report)
    process.kill(brain, 'SIGKILL')
    assert.equal((await exit)[0], 1)
    assert.match(report, /Verbindung zur Planung unterbrochen/)
    assert.equal(output, 'down Left\nup Left\n')
    console.log('Planner terminated mid-drag. Client released the button at source and reported failure.')
  } finally {
    if (cli.exitCode === null) cli.kill()
  }
}
