import { app, BrowserWindow, globalShortcut, ipcMain, screen, session } from 'electron'
import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { z } from 'zod'
import { EmergencyKey } from './emergency'
import { trackAvoidance } from './avoidance'
import { checkInterface } from './smoke'
import type { Language } from '../i18n'
import { Transcription } from './transcription'
import { Conversation, mouseMoved, permitted, taskPolicy } from '../core/session'
import { clearMarker, showMarker } from './overlay'
import { observeWindow } from './frames'
import { runAgent } from '../core/agent'
import { desktopStatus, beginComputer } from '../core/desktop'
import { forgetKey, getKey, importKey, saveKey } from './vault'
import type { Progress, Result, Settings } from '../shared'

const smoke = process.argv.includes('--smoke-test')
const bench = process.argv.includes('--bench-live')
const resources = process.argv.includes('--bench-resources')
const gatewayImport = process.argv.includes('--import-gateway-key')
const keyImport = gatewayImport || process.argv.includes('--import-key')
const conversation = new Conversation()
const downloads = new Set<string>()
let stream: Transcription | undefined
let generation = 0

function mute() {
  generation++
  stream?.close()
  stream = undefined
}
async function listen(language: Language) {
  mute()
  const token = generation
  try {
    const key = await getKey(true)
    if (!key || token !== generation) return false
    const client = new Transcription(
      key,
      (event) => {
        if (token !== generation || win.isDestroyed()) return
        win.webContents.send('live', event)
        if (event.kind === 'error') mute()
      },
      language,
    )
    stream = client
    await client.open()
    return token === generation
  } catch {
    if (token === generation) mute()
    return false
  }
}
function haltAll() {
  stop()
  mute()
  cancelSpeech()
  emergency.clear()
  if (win && !win.isDestroyed()) win.webContents.send('halt')
}
let win: BrowserWindow
let avoidance: ReturnType<typeof trackAvoidance> | undefined
const emergency = new EmergencyKey(globalShortcut, haltAll, (key) => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed() && !win.webContents.isLoading())
    win.webContents.send('stop-key', key)
})
let running: AbortController | undefined
let speech: Worker | undefined
let speechIdle: NodeJS.Timeout | undefined
let transcribing = false
let toggle = false
let halt = false
const request = z.strictObject({
  language: z.enum(['de', 'en']).default('de'),
  task: z.string().trim().min(1).max(4000),
  model: z.enum(['deepseek-v4-pro', 'deepseek-flash']),
  reasoning: z.enum(['off', 'low', 'high', 'max']),
  mode: z.enum(['guide', 'drive']),
  vision: z.boolean(),
  followUp: z.boolean(),
})

function stop() {
  clearMarker()
  running?.abort()
}
function show() {
  win.show()
  win.focus()
  win.webContents.send('focus-input')
}
function progress(event: Progress) {
  if (!win.isDestroyed()) win.webContents.send('progress', event)
}
async function start(input: unknown): Promise<Result> {
  const started = Date.now()
  const elapsed = () => Date.now() - started
  if (running) return { status: 'error', message: 'Ein Auftrag läuft bereits.', ms: 0 }
  const controller = new AbortController()
  running = controller
  emergency.set('task', true)
  const { signal } = controller
  let desktop: Awaited<ReturnType<typeof beginComputer>> | undefined
  let frames: ReturnType<typeof observeWindow> | undefined
  let watch: NodeJS.Timeout | undefined
  const timeout = setTimeout(haltAll, 5 * 60_000)
  try {
    const parsed = request.safeParse(input)
    if (!parsed.success) throw new Error('Ungültiger Auftrag oder Modellwahl.')
    const { task, model, reasoning, mode, vision, followUp, language } = parsed.data
    clearMarker()
    if (!followUp) downloads.clear()
    const turn = conversation.begin('desktop', task, followUp)
    const emit = (step: import('../core/types').Step) => progress({ entry: { ...step, ms: elapsed() } })
    const guide = mode === 'guide'
    const key = await getKey()
    if (!key) throw new Error('DeepSeek-API-Schlüssel fehlt.')
    let initialWindow: string | undefined
    let tools: import('../core/types').Tool[] = []
    let driving = false
    let cursor = screen.getCursorScreenPoint()
    try {
      signal.throwIfAborted()
      if (!guide) avoidance = trackAvoidance(win, screen)
      desktop = await beginComputer(
        signal,
        undefined,
        guide ? (marker) => showMarker(marker, language) : undefined,
        (bounds) => {
          driving = true
          const release = avoidance?.beforeAction(bounds)
          return () => {
            release?.()
            cursor = screen.getCursorScreenPoint()
            driving = false
          }
        },
        (name) => {
          emit({ kind: 'action', text: 'Fenster lesen · ' + name })
          frames?.close()
          const capture = tools.find((t) => t.name === 'desktop_screenshot')
          if (vision && capture)
            frames = observeWindow(capture, signal, (text) => emit({ kind: 'warning', text }))
        },
        taskPolicy(task, downloads),
      )
      tools = permitted(desktop.tools, mode).filter((t) => vision || t.name !== 'desktop_screenshot')
      emit({ kind: 'action', text: 'Fenster suchen' })
      initialWindow = (await tools.find((t) => t.name === 'desktop_windows')!.run({}, signal)).text
      if (!guide)
        watch = setInterval(() => {
          const next = screen.getCursorScreenPoint()
          if (!driving && mouseMoved(cursor, next)) {
            emit({ kind: 'warning', text: 'Maus bewegt · Auftrag gestoppt' })
            haltAll()
          }
          cursor = next
        }, 60)
    } catch (error) {
      signal.throwIfAborted()
      // Keep plain questions available if the OS denies desktop access.
      tools = []
      const text = error instanceof Error ? error.message : 'agent-desktop nicht erreichbar'
      emit({ kind: 'warning', text })
      initialWindow = 'Desktop nicht verfügbar: ' + text
    }
    const message = await runAgent({
      key,
      model,
      reasoning,
      task,
      language,
      tools,
      signal,
      emit,
      history: turn.history,
      guide,
      initialWindow,
      takeFrame: () => frames?.take(),
      approve: async () => true,
    })
    signal.throwIfAborted()
    turn.finish(message)
    return { status: 'done', message, ms: elapsed() }
  } catch (error) {
    if (signal.aborted)
      return {
        status: 'stopped',
        message: 'Auftrag gestoppt. Bisherige Änderungen bleiben erhalten.',
        ms: elapsed(),
      }
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Auftrag fehlgeschlagen.',
      ms: elapsed(),
    }
  } finally {
    avoidance?.stop()
    avoidance = undefined
    emergency.set('task', false)
    clearTimeout(timeout)
    clearInterval(watch)
    frames?.close()
    await desktop?.close().catch(() => console.warn('Sitzung konnte nicht geschlossen werden.'))
    running = undefined
  }
}

function cancelSpeech() {
  clearTimeout(speechIdle)
  void speech?.terminate()
  speech = undefined
}
function transcribe(samples: Float32Array, language: Language): Promise<string> {
  if (
    !(samples instanceof Float32Array) ||
    samples.length > 30 * 16000 ||
    samples.length < 1600 ||
    transcribing
  )
    return Promise.resolve('')
  return new Promise((resolve) => {
    clearTimeout(speechIdle)
    const worker =
      speech ??
      new Worker(join(__dirname, 'speech.cjs'), {
        workerData: { cache: join(app.getPath('userData'), 'speech') },
        env: {},
        execArgv: [],
      })
    if (!speech)
      worker.on('error', () => {
        if (speech === worker) cancelSpeech()
      })
    speech = worker
    transcribing = true
    const failed = () => finish('')
    const finish = (text: string) => {
      clearTimeout(timer)
      worker.off('message', finish)
      worker.off('error', failed)
      worker.off('exit', failed)
      transcribing = false
      if (speech === worker) {
        if (text) speechIdle = setTimeout(cancelSpeech, 60_000)
        else cancelSpeech()
      }
      resolve(text)
    }
    const timer = setTimeout(() => finish(''), 150000)
    worker.once('message', finish)
    worker.once('error', failed)
    worker.once('exit', failed)
    worker.postMessage({ samples, language })
  })
}

function setupIpc() {
  ipcMain.handle(
    'settings',
    async (): Promise<Settings> => ({
      hasKey: !!(await getKey()),
      envKey: !!process.env.DEEPSEEK_API_KEY,
      gateway: !!(await getKey(true)),
      gatewayEnv: !!process.env.AI_GATEWAY_API_KEY,
      platform: process.platform,
      toggle,
      halt,
    }),
  )
  const languageOf = (language: unknown) => (language === 'en' ? 'en' : 'de')
  ipcMain.handle('live-open', (_, language) => listen(languageOf(language)))
  ipcMain.on('audio-active', (_, active) => emergency.set('audio', active === true))
  ipcMain.on('audio', (_, samples) => stream?.push(samples))
  ipcMain.on('live-close', mute)
  ipcMain.on('clear-marker', clearMarker)
  ipcMain.on('clear', () => {
    conversation.clear()
    downloads.clear()
    clearMarker()
  })
  ipcMain.handle('key', async (_, value, gateway = false) => {
    if (
      typeof value !== 'string' ||
      typeof gateway !== 'boolean' ||
      running ||
      stream ||
      (gateway ? process.env.AI_GATEWAY_API_KEY : process.env.DEEPSEEK_API_KEY)
    )
      return false
    try {
      if (value) await saveKey(value, gateway)
      else await forgetKey(gateway)
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('desktop', () => desktopStatus())
  ipcMain.handle('start', (_, input) => start(input))
  ipcMain.handle('speech', (_, samples, language) => transcribe(samples, languageOf(language)))
  ipcMain.on('cancelSpeech', cancelSpeech)
  ipcMain.on('stop', stop)
  ipcMain.on('hide', () => (toggle ? win.hide() : win.minimize()))
  ipcMain.on('quit', () => app.quit())
  ipcMain.on('resize', (_, height) => {
    if (!Number.isFinite(height)) return
    const bounds = win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    bounds.height = Math.min(area.height, Math.max(60, Math.ceil(height)))
    bounds.y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height))
    win.setBounds(bounds)
    avoidance?.refresh()
  })
}

async function createWindow() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = Math.min(432, area.width)
  win = new BrowserWindow({
    width,
    height: 156,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + 6),
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      backgroundThrottling: !smoke && !resources,
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  const contents = win.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (e) => e.preventDefault())
  contents.on('render-process-gone', () => {
    haltAll()
    app.quit()
  })
  contents.on('did-start-loading', () => {
    haltAll()
    conversation.clear()
    downloads.clear()
  })
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(
      wc === contents &&
        permission === 'media' &&
        'mediaTypes' in details &&
        !!details.mediaTypes?.length &&
        details.mediaTypes.every((t) => t === 'audio'),
    )
  })
  win.on('hide', mute)
  win.on('closed', () => {
    clearMarker()
    stop()
    mute()
  })
  win.on('minimize', mute)
  setupIpc()
  if (!smoke && !resources) {
    toggle = globalShortcut.register('CommandOrControl+Shift+Space', () =>
      win.isFocused() ? win.hide() : show(),
    )
    halt = globalShortcut.register('CommandOrControl+Shift+Escape', haltAll)
  }
  await win.loadFile(join(__dirname, 'index.html'))
  if (smoke) {
    await checkInterface(win)
    if (process.env.GLIDE_SMOKE_IMAGE) {
      const { writeFile } = await import('node:fs/promises')
      await writeFile(process.env.GLIDE_SMOKE_IMAGE, (await contents.capturePage()).toPNG())
    }
    console.log('Glide renderer and isolated bridge ready.')
    app.exit(0)
  } else if (!resources) show()
}

app.on('before-quit', () => {
  haltAll()
  globalShortcut.unregisterAll()
})
app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (win && !win.isDestroyed()) show()
})
if (!smoke && !bench && !resources && !keyImport && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win) show()
  })
  app
    .whenReady()
    .then(async () => {
      if (bench) {
        const { benchLive } = require('./benchmark.cjs')
        await benchLive(await getKey(), process.argv.includes('--speech') ? await getKey(true) : undefined)
        app.exit(0)
      } else if (keyImport) {
        await importKey(gatewayImport)
        app.exit(0)
      } else await createWindow()
    })
    .catch((err) => {
      console.error(keyImport ? 'Schlüsselimport fehlgeschlagen.' : String(err).slice(0, 250))
      app.exit(1)
    })
}
