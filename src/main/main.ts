import { electronFrames } from './frames'
import { app, BrowserWindow, globalShortcut, ipcMain, screen, session } from 'electron'
import { Worker } from 'node:worker_threads'
import { join } from 'node:path'
import { transcribeClip } from './clip'
import { Meter } from '../core/cost'
import { Archive } from './archive'
import { Glide, request } from '../cli/runtime'
import { EmergencyKey } from './emergency'
import { trackAvoidance } from './avoidance'
import { checkInterface } from './smoke'
import type { Language } from '../i18n'
import type { Transcription } from './transcription'
import { mouseMoved } from '../core/session'
import { desktopStatus } from '../core/desktop'
import { encryptedChats, forgetKey, getKey, importKey, saveKey } from './vault'
import type { Progress, Result, Settings } from '../shared'

// The floating controls need little compositing. Allow opting into hardware
// rendering on Linux; keep the other platforms' native defaults.
if (process.platform === 'linux' && process.env.GLIDE_HARDWARE_ACCELERATION !== '1')
  app.disableHardwareAcceleration()

const smoke = process.argv.includes('--smoke-test')
const bench = process.argv.includes('--bench-live')
const resources = process.argv.includes('--bench-resources')
const gatewayImport = process.argv.includes('--import-gateway-key')
const keyImport = gatewayImport || process.argv.includes('--import-key')
const engine = new Glide()
const archive = new Archive(encryptedChats)
let stream: Transcription | undefined
let generation = 0
let clip: AbortController | undefined

function mute() {
  clip?.abort()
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
    const { Transcription } = await import('./transcription')
    if (token !== generation) return false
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
let audioActive = false
let speech: Worker | undefined
let transcribing = false
let toggle = false
let halt = false
function stop() {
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
  if (running) return { status: 'error', message: 'Ein Auftrag läuft bereits.', ms: 0 }
  const started = Date.now()
  const controller = new AbortController()
  running = controller
  emergency.set('task', true)
  let watch: NodeJS.Timeout | undefined
  const timeout = setTimeout(haltAll, 5 * 60_000)
  let driving = false
  let cursor = screen.getCursorScreenPoint()
  let result: Result
  const parsed = request.safeParse(input)
  let model: Progress['engine']
  let cost = new Meter().total()
  try {
    // Let the window manager return keyboard focus before the first desktop
    // observation. A spoken follow-up must never displace another active app.
    if (parsed.success && win.isFocused()) {
      if (process.platform === 'linux' && !audioActive && !stream) {
        // X11 ignores blur(). Remap without activation, but never hide a
        // recording window: hiding is also the user's microphone kill switch.
        win.hide()
        win.showInactive()
      } else {
        win.blur()
        // Electron orders a blurred macOS panel behind other windows.
        if (process.platform === 'darwin') win.showInactive()
      }
    }
    result = await engine.run(input, controller.signal, {
      key: (gateway) => getKey(gateway),
      progress(event) {
        if (event.engine) model = event.engine
        progress(event)
      },
      cost(value) {
        cost = value
      },
      frames: electronFrames,
      beforeInput(bounds, captureOnly) {
        if (captureOnly) return avoidance?.beforeAction(bounds)
        driving = true
        const release = avoidance?.beforeAction(bounds)
        return () => {
          release?.()
          cursor = screen.getCursorScreenPoint()
          driving = false
        }
      },
      ready() {
        avoidance = trackAvoidance(win, screen)
        cursor = screen.getCursorScreenPoint()
        watch = setInterval(() => {
          const next = screen.getCursorScreenPoint()
          if (!driving && mouseMoved(cursor, next)) {
            progress({
              entry: { kind: 'warning', text: 'Maus bewegt · Auftrag gestoppt', ms: Date.now() - started },
            })
            haltAll()
          }
        }, 60)
      },
    })
  } finally {
    avoidance?.stop()
    avoidance = undefined
    emergency.set('task', false)
    clearTimeout(timeout)
    clearInterval(watch)
    running = undefined
  }
  if (parsed.success) {
    const { task, followUp } = parsed.data
    const { message, status, ms } = result
    result.chat = await archive.record(followUp, { task, message, status, ms, at: started, model, cost })
  }
  return result
}

function cancelSpeech() {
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
    const worker = new Worker(join(__dirname, 'speech.cjs'), {
      workerData: { cache: join(app.getPath('userData'), 'speech') },
      env: {},
      execArgv: [],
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
      if (speech === worker) cancelSpeech()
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
  ipcMain.on('clip-cancel', () => clip?.abort())
  ipcMain.handle('clip', async (_, samples) => {
    if (stream || (clip && !clip.signal.aborted)) return ''
    const controller = new AbortController()
    clip = controller
    try {
      return await transcribeClip(samples, await getKey(true), controller.signal)
    } catch {
      return ''
    } finally {
      if (clip === controller) clip = undefined
    }
  })
  ipcMain.handle('live-open', (_, language) => listen(languageOf(language)))
  ipcMain.on('audio-active', (_, active) => {
    audioActive = active === true
    emergency.set('audio', audioActive)
  })
  ipcMain.on('audio', (_, samples) => stream?.push(samples))
  ipcMain.on('live-close', mute)
  ipcMain.on('clear', () => {
    archive.clearActive()
    engine.clear()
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
  let lastRun: Promise<Result> | undefined
  ipcMain.handle('history', async () => {
    await lastRun?.catch(() => {})
    return archive.read()
  })
  ipcMain.handle(
    'delete-chat',
    (_, id) => !running && typeof id === 'string' && id.length === 36 && archive.remove(id),
  )
  ipcMain.handle('desktop', () => desktopStatus())
  ipcMain.handle('start', (_, input) => (lastRun = start(input)))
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
    // Accept typing without activating Electron or leaving the current Space.
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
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
    engine.clear()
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
