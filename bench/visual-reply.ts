import { electronFrames } from '../src/main/frames'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Glide } from '../src/cli/runtime'
import type { Cost } from '../src/core/cost'

// Explicitly paid, disposable Linux desktop only. No response text or
// evaluation state is passed to the agent. The GTK target never sends mail.
export async function visualReply(key: string) {
  if (process.platform !== 'linux' || !key) throw Error('Requires Linux and a DeepSeek key.')
  const dir = await mkdtemp(join(tmpdir(), 'glide-reply-'))
  const binary = join(dir, 'Radpost')
  try {
    await copyFile('/usr/bin/python3', binary)
    const { DISPLAY, XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS, AT_SPI_BUS_ADDRESS, XAUTHORITY, HOME, PATH } =
      process.env
    const fixture = spawn(binary, ['bench/fixtures/visual-reply.py'], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        DISPLAY,
        XDG_RUNTIME_DIR,
        DBUS_SESSION_BUS_ADDRESS,
        AT_SPI_BUS_ADDRESS,
        XAUTHORITY,
        HOME,
        PATH,
        NO_AT_BRIDGE: '0',
      },
    })
    try {
      let output = ''
      fixture.stdout.on('data', (data) => {
        output += data
      })
      await once(fixture.stdout, 'data', { signal: AbortSignal.timeout(6000) })
      if (output.trim() !== 'open') throw Error('Radpost not ready')
      const windows = JSON.parse(
        execFileSync('node_modules/.bin/agent-desktop', ['list-windows'], {
          encoding: 'utf8',
          timeout: 8000,
        }),
      ).data
      const targets = windows.filter((w: { app_name: string }) => w.app_name === 'Radpost')
      if (targets.length !== 1 || targets[0].pid !== fixture.pid || !targets[0].is_focused)
        throw Error('Radpost is not uniquely available in the foreground (' + targets.length + ' matches).')
      let cost: Cost | undefined
      const evidence: string[] = []
      const stop = new AbortController()
      fixture.once('exit', () => stop.abort())
      const result = await new Glide().run(
        {
          task: 'Frag mal in Radpost, wann ich mein Fahrrad abholen kann, und sag mir dann Bescheid.',
          vision: true,
          followUp: false,
          model: 'deepseek-flash',
          reasoning: 'off',
          language: 'de',
        },
        AbortSignal.any([stop.signal, AbortSignal.timeout(90000)]),
        {
          frames: electronFrames,
          key: async (gateway) => (gateway ? '' : key),
          cost(value) {
            cost = value
          },
          progress({ entry }) {
            if (entry.kind === 'warning' || entry.kind === 'action')
              console.log(entry.kind, entry.text.slice(0, 120))
            if (
              entry.text === 'App öffnen' ||
              (entry.text.startsWith('Fenster lesen · ') && entry.text !== 'Fenster lesen · Radpost')
            )
              stop.abort()
            if (entry.kind === 'observation' && entry.text.startsWith('2/2 · '))
              evidence.push(entry.text.split(' · ').at(-1)!)
          },
        },
      )
      const submissions = output.match(/^submit .+/gm) ?? []
      const expected = output.match(/^ready (\w+) um (\d+:\d+)/m)
      const matched =
        !!expected && result.message.includes(expected[1]) && result.message.includes(expected[2])
      const passed =
        result.status === 'done' && matched && submissions.length === 1 && evidence.includes('Bild')
      console.log(
        JSON.stringify({
          scenario: 'visual-reply',
          model: 'deepseek-flash',
          ms: result.ms,
          status: result.status,
          matched,
          submissions: submissions.length,
          evidence,
          cost,
          passed,
        }),
      )
      if (!passed) throw Error('Visual reply verification failed. ' + result.message.slice(0, 180))
    } finally {
      fixture.kill()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
