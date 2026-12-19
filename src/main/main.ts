import { app, BrowserWindow, globalShortcut, ipcMain, screen, session, shell } from 'electron'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { runAgent } from '../core/agent'
import { fileTools } from '../core/files'
import { desktopStatus, beginDesktop } from '../core/desktop'
import { forgetKey, getKey, importKey, saveKey } from './vault'
import type { Progress, Result, Settings } from '../shared'

const smoke = process.argv.includes('--smoke-test')
const live = process.argv.includes('--live-test')
const keyImport = process.argv.includes('--import-key')
let win: BrowserWindow
let running: AbortController | undefined
let pending: { id: string; resolve: (value: boolean) => void } | undefined
let speech: Worker | undefined
let speechIdle: NodeJS.Timeout | undefined
let transcribing = false
let toggle = false
let halt = false
const workspace = () => join(app.getPath('userData'), 'Arbeitsordner')
const request = z.strictObject({
  task: z.string().trim().min(1).max(4000),
  target: z.string().trim().max(128),
})

function stop() {
  running?.abort()
  pending?.resolve(false)
  pending = undefined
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
  const { signal } = controller
  let desktop: Awaited<ReturnType<typeof beginDesktop>> | undefined
  const timeout = setTimeout(stop, 5 * 60_000)
  try {
    const parsed = request.safeParse(input)
    if (!parsed.success) throw new Error('Ungültiger Auftrag oder App-Name.')
    const { task, target } = parsed.data
    if (target) desktop = await beginDesktop(target, signal)
    const tools = [...fileTools(workspace()), ...(desktop?.tools ?? [])]
    const message = await runAgent({
      key: await getKey(),
      task,
      tools,
      signal,
      emit: (step) => progress({ entry: { ...step, ms: elapsed() } }),
      approve: (approval) =>
        new Promise((resolve) => {
          if (signal.aborted) {
            resolve(false)
            return
          }
          const id = randomUUID()
          pending = { id, resolve }
          progress({ approval, id })
          if (!win.isVisible()) win.showInactive()
        }),
    })
    signal.throwIfAborted()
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
    clearTimeout(timeout)
    await desktop?.close().catch(() => console.warn('Sitzung konnte nicht geschlossen werden.'))
    running = undefined
    pending = undefined
  }
}

function cancelSpeech() {
  clearTimeout(speechIdle)
  void speech?.terminate()
  speech = undefined
}
function transcribe(samples: Float32Array): Promise<string> {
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
    worker.postMessage(samples)
  })
}

function setupIpc() {
  ipcMain.handle(
    'settings',
    async (): Promise<Settings> => ({
      hasKey: !!(await getKey()),
      envKey: !!process.env.DEEPSEEK_API_KEY,
      platform: process.platform,
      toggle,
      halt,
    }),
  )
  ipcMain.handle('key', async (_, value) => {
    if (typeof value !== 'string' || running || process.env.DEEPSEEK_API_KEY) return false
    try {
      if (value) await saveKey(value)
      else await forgetKey()
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('folder', () => shell.openPath(workspace()))
  ipcMain.handle('desktop', () => desktopStatus())
  ipcMain.handle('start', (_, input) => start(input))
  ipcMain.handle('speech', (_, samples) => transcribe(samples))
  ipcMain.on('cancelSpeech', cancelSpeech)
  ipcMain.on('answer', (_, id, yes) => {
    if (pending && pending.id === id) {
      pending.resolve(yes === true)
      pending = undefined
    }
  })
  ipcMain.on('stop', stop)
  ipcMain.on('hide', () => (toggle ? win.hide() : win.minimize()))
  ipcMain.on('quit', () => app.quit())
  ipcMain.on('resize', (_, height) => {
    if (!Number.isFinite(height)) return
    const bounds = win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    bounds.height = Math.min(area.height, Math.max(175, Math.ceil(height)))
    bounds.y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height))
    win.setBounds(bounds)
  })
}

async function createWindow() {
  await mkdir(workspace(), { recursive: true, mode: 0o700 })
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = Math.min(646, area.width)
  win = new BrowserWindow({
    width,
    height: 310,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + area.height * 0.21),
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      backgroundThrottling: !smoke,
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
    stop()
    app.quit()
  })
  contents.on('did-start-loading', () => {
    stop()
    cancelSpeech()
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
  setupIpc()
  if (!smoke) {
    toggle = globalShortcut.register('CommandOrControl+Shift+Space', () =>
      win.isFocused() && !pending ? win.hide() : show(),
    )
    halt = globalShortcut.register('CommandOrControl+Shift+Escape', stop)
  }
  await win.loadFile(join(__dirname, 'index.html'))
  if (smoke) {
    await new Promise((resolve) => setTimeout(resolve, 600))
    const ok = await contents.executeJavaScript(`(async () => {
      const wait = () => new Promise(resolve => setTimeout(resolve, 120))
      if (typeof window.glide.start !== 'function' || typeof window.require !== 'undefined') return false
      document.querySelector('[title="Zurück"]')?.click()
      await wait()
      if (!document.querySelector('textarea')) return false
      for (const name of ['Einstellungen', 'Zugriff wählen']) {
        document.querySelector('[title="' + name + '"]').click()
        await wait()
        for (let retry = 0; retry < 10 && document.body.scrollHeight > innerHeight + 1; retry++) await wait()
        if (!document.querySelector('.settings') || document.body.scrollHeight > innerHeight + 1) return {name, height:innerHeight, doc:document.body.scrollHeight, root:document.getElementById('root').offsetHeight}
        document.querySelector('[title="Zurück"]').click()
        await wait()
      }
      return !!document.querySelector('textarea')
    })()`)
    if (ok !== true) throw new Error('Renderer smoke test failed ' + JSON.stringify(ok))
    if (process.env.GLIDE_SMOKE_IMAGE) {
      const { writeFile } = await import('node:fs/promises')
      await writeFile(process.env.GLIDE_SMOKE_IMAGE, (await contents.capturePage()).toPNG())
    }
    console.log('Glide renderer and isolated bridge ready.')
    app.exit(0)
  } else show()
}

async function testApi() {
  const root = await mkdtemp(join(tmpdir(), 'glide-test-'))
  try {
    const token = randomUUID().slice(0, 8)
    const calls: string[] = []
    await runAgent({
      key: await getKey(),
      signal: AbortSignal.timeout(90000),
      tools: fileTools(root),
      task:
        'Erstelle test.txt mit dem Inhalt ' +
        token +
        ' und lies die Datei danach mit read_file erneut ein. Bestätige den Inhalt.',
      approve: async () => false,
      emit: (event) => {
        if (event.kind === 'action') calls.push(event.text.split(' · ')[0])
      },
    })
    if ((await readFile(join(root, 'test.txt'), 'utf8')).trim() !== token || !calls.includes('Datei lesen'))
      throw new Error('Readback failed')
    console.log('DeepSeek live test passed:', calls.join(', '))
  } finally {
    await rm(root, { force: true, recursive: true })
  }
}

app.on('before-quit', () => {
  stop()
  cancelSpeech()
  globalShortcut.unregisterAll()
})
app.on('window-all-closed', () => app.quit())
app.on('activate', () => {
  if (win && !win.isDestroyed()) show()
})
if (!smoke && !live && !keyImport && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win) show()
  })
  app
    .whenReady()
    .then(async () => {
      if (keyImport) {
        await importKey()
        app.exit(0)
      } else if (live) {
        await testApi()
        app.exit(0)
      } else await createWindow()
    })
    .catch((err) => {
      console.error(keyImport ? 'Schlüsselimport fehlgeschlagen.' : String(err).slice(0, 250))
      app.exit(1)
    })
}
