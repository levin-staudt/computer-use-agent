import { app, ipcMain, type BrowserWindow } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { runAgent } from '../src/core/agent'
import { scenarios } from './scenarios'
import type { Request, Result } from '../src/shared'
import { sample, interval } from './resources-metrics'

const flag = (name: string) => app.commandLine.getSwitchValue(name)
const profile = flag('user-data-dir')
if (!profile || !process.argv.includes('--bench-resources')) throw new Error('Missing isolated profile')
app.setPath('userData', profile)
app.setPath('sessionData', profile)
app.setAppLogsPath(profile)
app.dock?.hide()

// Keep the normal renderer, preload and progress channel. Only the start handler
// is replaced to run the suite's offline form with a fixed delay per model call.
function setupWorkload() {
  const scenario = scenarios.find((s) => s.id === 'form')!
  ipcMain.removeHandler('start')
  ipcMain.handle('start', async ({ sender }, { task }: Request): Promise<Result> => {
    const start = Date.now()
    const elapsed = () => Date.now() - start
    const controller = new AbortController()
    const fixture = scenario.create(controller)
    const { signal } = controller
    const snapshot = fixture.tools.find((t) => t.name === 'desktop_snapshot')!
    const initialWindow = (await snapshot.run({ includeText: true }, signal)).text
    const message = await runAgent({
      key: 'offline-resource-fixture',
      task,
      initialWindow,
      tools: fixture.tools,
      signal,
      approve: fixture.approve,
      transport: async (...args) => {
        await delay(25)
        return fixture.fetch(...args)
      },
      emit: (step) => sender.send('progress', { entry: { ...step, ms: elapsed() } }),
    })
    if (!Object.values(fixture.evaluate().checks).every(Boolean)) throw new Error('Resource fixture failed')
    return { status: 'done', message, ms: elapsed() }
  })
  return scenario.create(new AbortController()).task
}

async function submit(win: BrowserWindow, text: string): Promise<number> {
  // Synthetic DOM events are confined to this hidden renderer. Wait until
  // React commits the result for this specific request before submitting again.
  return win.webContents.executeJavaScript(`(async () => {
    const task = ${JSON.stringify(text)}
    const field = document.querySelector('textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, task)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    const start = performance.now()
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    let feedback
    while (performance.now() - start < 7000) {
      await new Promise(requestAnimationFrame)
      if (document.querySelector('.task')?.textContent !== task) continue
      feedback ??= performance.now() - start
      if (document.querySelector('.status .success')) return feedback
      if (document.querySelector('.status .alert')) break
    }
    throw Error('Fixture task failed')
  })()`)
}

function snapshot() {
  return sample(app.getAppMetrics())
}

async function measure(durationMs: number, work: (until: number) => Promise<void>) {
  const values = interval(snapshot(), durationMs / 5)
  const timer = setInterval(() => values.add(snapshot()), 250)
  try {
    await work(performance.now() + durationMs)
  } finally {
    clearInterval(timer)
  }
  values.add(snapshot())
  return values.result()
}

async function benchmark(win: BrowserWindow) {
  const { webContents } = win
  await webContents.executeJavaScript(`(async () => {
    if (!(await window.glide.settings()).hasKey) throw Error('Missing synthetic key')
    await document.fonts.ready
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    if (!document.querySelector('textarea')) throw Error('Glide renderer not ready')
  })()`)
  const startupMs = Date.now() - Number(flag('launched'))
  if (win.isVisible()) throw new Error('Resource benchmark requires a hidden window')
  const task = setupWorkload()
  const visibleFeedbackMs: number[] = []
  await delay(1000)
  const idleMs = Number(flag('idle-ms'))
  const idle = await measure(idleMs, () => delay(idleMs))
  let tasks = 0
  const active = await measure(Number(flag('active-ms')), async (until) => {
    while (performance.now() < until) {
      const ms = await submit(win, task + ' #' + ++tasks)
      if (visibleFeedbackMs.length < 1000) visibleFeedbackMs.push(Number(ms.toFixed(3)))
    }
  })
  await delay(2000)
  const recoveredMiB = Number(snapshot().memory.toFixed(3))
  return {
    startupMs,
    visibleFeedbackMs,
    electronVersion: process.versions.electron,
    idle: idle.stats,
    active: { ...active.stats, tasks },
    memoryTrend: {
      idleMiB: idle.endMiB,
      activeEndMiB: active.endMiB,
      recoveredMiB,
      retainedDeltaMiB: Number((recoveredMiB - idle.endMiB).toFixed(3)),
      idleMiBPerMinute: idle.miBPerMinute,
      idleTrendSamples: idle.trendSamples,
      activeMiBPerMinute: active.miBPerMinute,
      trendSamples: active.trendSamples,
      leakConfirmed: null,
    },
    gpuUtilizationPercent: null,
    energyWhPerTask: null,
  }
}

export type ResourceReport = Awaited<ReturnType<typeof benchmark>>

app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', () => {
    benchmark(win)
      .then((report) => writeFile(join(profile, 'report.json'), JSON.stringify(report)))
      .then(() => app.exit(0))
      .catch((error) => {
        console.error(error)
        app.exit(1)
      })
  })
})

require(join(__dirname, 'main.cjs'))
