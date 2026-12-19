import type { BrowserWindow, Point, Rectangle, Screen } from 'electron'

function clear(a: Rectangle, b: Rectangle, gap = 0) {
  return (
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  )
}

// Keep a small dead zone between the threshold for moving and the new resting
// position. If space is tight, give up the margin before covering a control.
export function placement(current: Rectangle, areas: Rectangle[], avoid: Rectangle[]) {
  const { width, height } = current
  for (const gap of [64, 16, 0]) {
    let best: Rectangle | undefined
    let distance = Infinity
    for (const area of areas) {
      const right = area.x + area.width - width
      const bottom = area.y + area.height - height
      if (right < area.x || bottom < area.y) continue
      const x0 = Math.max(area.x, Math.min(current.x, right))
      const y0 = Math.max(area.y, Math.min(current.y, bottom))
      if (x0 === current.x && y0 === current.y && avoid.every((r) => clear(current, r, 16))) return current

      // The nearest feasible origin lies at the clamped origin or against an
      // obstacle edge on each axis. Corners alone miss gaps between controls.
      const xs = [x0, ...avoid.flatMap((r) => [r.x - width - gap, r.x + r.width + gap])]
      const ys = [y0, ...avoid.flatMap((r) => [r.y - height - gap, r.y + r.height + gap])]
      for (const x of xs) {
        if (x < area.x || x > right) continue
        for (const y of ys) {
          if (y < area.y || y > bottom) continue
          const d = (x - current.x) ** 2 + (y - current.y) ** 2
          const candidate = { x, y, width, height }
          if (d < distance && avoid.every((r) => clear(candidate, r, gap))) {
            distance = d
            best = candidate
          }
        }
      }
    }
    if (best) return best
  }
}

type Panel = Pick<BrowserWindow, 'getBounds' | 'isDestroyed' | 'setPosition' | 'setIgnoreMouseEvents'>
type Desktop = Pick<Screen, 'getCursorScreenPoint' | 'screenToDipPoint'> & {
  getAllDisplays(): { workArea: Rectangle }[]
}

const pixel = (p: Point) => ({ x: p.x, y: p.y, width: 1, height: 1 })

export function trackAvoidance(win: Panel, screen: Desktop, platform = process.platform) {
  const home = win.getBounds()
  const areas = () => screen.getAllDisplays().map((display) => display.workArea)
  let active: { element: Rectangle; center: Rectangle } | undefined
  let stopped = false
  let paused = false
  let ignoring = false

  function ignore(value: boolean) {
    if (ignoring === value || win.isDestroyed()) return
    win.setIgnoreMouseEvents(value)
    ignoring = value
  }

  function move(from: Rectangle, to: Rectangle | undefined) {
    if (to && (from.x !== to.x || from.y !== to.y)) win.setPosition(to.x, to.y, false)
  }

  function refresh() {
    if (paused || stopped || win.isDestroyed()) return
    const bounds = win.getBounds()
    const cursor = pixel(screen.getCursorScreenPoint())
    const displays = areas()
    const fit = (...avoid: Rectangle[]) => placement(bounds, displays, avoid)
    // A document can fill the whole display. Preserve the actual delivery
    // point first if there is no way to expose both it and the current cursor.
    const next =
      active &&
      (fit(active.element, cursor) ?? fit(active.center, cursor) ?? fit(active.element) ?? fit(active.center))
    move(bounds, next ?? fit(cursor) ?? fit())
    // A window manager can also refuse or defer a move.
    if (active && !clear(win.getBounds(), active.element)) ignore(true)
  }

  function release() {
    active = undefined
    ignore(false)
  }

  // AX already reports points. Convert UIA/X11 pixels using the display at
  // each point, independently of the display containing Glide.
  function dip(x: number, y: number) {
    const point = { x: Math.round(x), y: Math.round(y) }
    return platform === 'darwin' ? point : screen.screenToDipPoint(point)
  }

  function beforeAction({ x, y, width, height }: Rectangle) {
    const center = pixel(dip(x + width / 2, y + height / 2))
    const start = dip(Math.floor(x), Math.floor(y))
    const end = dip(Math.ceil(x + width), Math.ceil(y + height))
    const left = Math.min(start.x, end.x, center.x)
    const top = Math.min(start.y, end.y, center.y)
    const element = {
      x: left,
      y: top,
      width: Math.max(start.x, end.x, center.x + 1) - left,
      height: Math.max(start.y, end.y, center.y + 1) - top,
    }
    active = { element, center }
    refresh()
    return release
  }

  refresh()
  const timer = setInterval(refresh, 50)
  return {
    beforeAction,
    refresh,
    pause(value: boolean) {
      paused = value
      if (paused) release()
      else refresh()
    },
    stop() {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      release()
      if (win.isDestroyed()) return
      const bounds = win.getBounds()
      move(bounds, placement({ ...bounds, x: home.x, y: home.y }, areas(), []))
    },
  }
}
