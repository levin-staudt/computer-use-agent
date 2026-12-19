import { execFile } from 'node:child_process'
import { readlink } from 'node:fs/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)

// Read-only proof for a standalone "open app" goal. No shell, user arguments,
// window titles or screenshots. This never selects a window for further input.
const macProbe = `
ObjC.import('AppKit')
ObjC.import('CoreGraphics')
function frontWindow() {
  const workspace = $.NSWorkspace.sharedWorkspace
  const app = workspace.frontmostApplication
  const pid = app.processIdentifier
  const windows = $.CGWindowListCopyWindowInfo(
    $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0)
  const count = $.CFArrayGetCount(windows)
  for (let i = 0; i < count; i++) {
    const row = ObjC.castRefToObject($.CFArrayGetValueAtIndex(windows, i))
    const value = key => ObjC.unwrap(row.objectForKey($(key)))
    if (value('kCGWindowLayer') !== 0 || !(value('kCGWindowAlpha') > 0)) continue
    if (value('kCGWindowOwnerPID') === pid && workspace.frontmostApplication.processIdentifier === pid)
      return ObjC.unwrap(app.bundleIdentifier)
    break
  }
  return ''
}
frontWindow()`

const apps = new Map([
  ['com.google.Chrome', 'Chrome'],
  ['org.mozilla.firefox', 'Firefox'],
  ['com.apple.Safari', 'Safari'],
  ['com.apple.finder', 'Finder'],
  ['com.apple.calculator', 'Calculator'],
  ['/opt/google/chrome/chrome', 'Chrome'],
  ['/usr/lib/firefox/firefox', 'Firefox'],
  ['/usr/bin/nautilus', 'Files'],
  ['/usr/bin/gnome-calculator', 'Calculator'],
])

export async function foregroundApp(signal: AbortSignal): Promise<string | undefined> {
  const options = { signal, timeout: 600, maxBuffer: 1024, encoding: 'utf8' as const }
  try {
    signal.throwIfAborted()
    if (process.platform === 'darwin') {
      const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', macProbe], options)
      return apps.get(stdout.trim())
    }
    if (process.platform !== 'linux' || !process.env.DISPLAY || process.env.WAYLAND_DISPLAY) return
    const xprop = async (...args: string[]) => (await run('/usr/bin/xprop', args, options)).stdout
    const active = async () =>
      /# (0x[0-9a-f]{1,8})\s*$/i.exec(await xprop('-root', '_NET_ACTIVE_WINDOW'))?.[1]
    const id = await active()
    if (!id || id === '0x0') return
    const pid = /^_NET_WM_PID\(CARDINAL\) = ([1-9]\d{0,8})\s*$/.exec(
      await xprop('-id', id, '_NET_WM_PID'),
    )?.[1]
    if (!pid) return
    const app = apps.get(await readlink('/proc/' + pid + '/exe'))
    if (app && (await active()) === id) return app
  } catch {
    // An unsupported session, missing utility or closing window is no evidence.
    signal.throwIfAborted()
  }
}
