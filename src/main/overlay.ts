import { BrowserWindow, screen } from 'electron'
import type { Language } from '../i18n'
import type { Marker } from '../core/desktop'

let markerWindow: BrowserWindow | undefined
let timer: NodeJS.Timeout | undefined

export function clearMarker() {
  clearTimeout(timer)
  const previous = markerWindow
  markerWindow = undefined
  if (previous && !previous.isDestroyed()) previous.destroy()
}

// AX exposes screen points on macOS, while Windows UIA and X11 expose pixels.
// Convert the target centre on its own display, including negative origins.
export async function showMarker(marker: Marker, language: Language = 'de') {
  if (
    process.platform === 'linux' &&
    (process.env.XDG_SESSION_TYPE === 'wayland' || process.env.WAYLAND_DISPLAY)
  )
    throw new Error('Unter Wayland ist kein zuverlässiger Zeiger verfügbar. Bitte den Weg im Text erklären.')
  const point = { x: Math.round(marker.x + marker.width / 2), y: Math.round(marker.y + marker.height / 2) }
  const dip = process.platform === 'darwin' ? point : screen.screenToDipPoint(point)
  const { x, y, width, height } = screen.getDisplayNearestPoint(dip).bounds
  const w = 286,
    h = 132
  if (dip.x < x || dip.y < y || dip.x >= x + width || dip.y >= y + height || width < w || height < h)
    throw new Error('Das Element liegt außerhalb des sichtbaren Bildschirms.')
  const down = dip.y < y + height / 2
  const left = Math.max(x, Math.min(dip.x - w / 2, x + width - w))
  const top = Math.max(y, Math.min(dip.y - (down ? 20 : h - 20), y + height - h))
  const px = dip.x - left,
    py = dip.y - top
  const text = marker.label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const page = `<!doctype html><html lang="${language}"><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
  <style>
    body{margin:0;overflow:hidden;font:600 14px/19px system-ui;color:white}
    i{position:absolute;left:${px}px;top:${py}px;transform:translate(-50%,-50%);width:20px;height:20px;
      border-radius:50%;border:3px solid #635bff;box-shadow:0 0 0 2px white,0 1px 5px 2px #17244950}
    i::before{content:'';position:absolute;inset:-8px;border-radius:50%;border:3px solid #9b92ff;animation:pulse 1.4s ease-out infinite}
    i::after{content:'';position:absolute;left:8px;${down ? 'top' : 'bottom'}:23px;height:18px;width:4px;background:#635bff}
    div{position:absolute;${down ? 'top' : 'bottom'}:${(down ? py : h - py) + 29}px;left:10px;right:10px;box-shadow:0 2px 6px #15235450;
      background:#19191d;border-radius:9px;border:1px solid #ffffff3b;padding:8px 11px;text-align:center;overflow-wrap:anywhere}
    span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    @keyframes pulse{to{transform:scale(1.45);opacity:0}}
    @media(prefers-reduced-motion:reduce){i::before{animation:none;display:none}}
  </style><i></i><div><span>${text}</span></div></html>`

  clearMarker()
  const win = new BrowserWindow({
    x: left,
    y: top,
    width: w,
    height: h,
    show: false,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  markerWindow = win
  win.setIgnoreMouseEvents(true)
  win.setContentProtection(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page))
    if (markerWindow !== win || win.isDestroyed()) return
    win.showInactive()
    timer = setTimeout(clearMarker, 12_000)
  } catch {
    if (markerWindow === win) clearMarker()
    throw new Error('Der Hinweis konnte nicht eingeblendet werden.')
  }
}
