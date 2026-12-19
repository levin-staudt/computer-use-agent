import { setTimeout as delay } from 'node:timers/promises'

export type Point = { x: number; y: number }
export interface Pointer {
  move(p: Point, held: boolean): void
  button(p: Point, down: boolean): void
  close(): void
}

// Never expose down/up as planner tools. The desktop client owns the whole
// gesture. The synchronous abort handler works even during a slow focus probe.
export async function dragPointer(
  pointer: Pointer,
  from: Point,
  to: Point,
  duration: number,
  signal: AbortSignal,
  check: () => Promise<void>,
) {
  let held = false
  let current = from
  const release = () => {
    if (!held) return
    pointer.button(current, false)
    held = false
  }
  const emergency = () => {
    try {
      release()
    } catch {
      /* Retry in finally. */
    }
  }
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', emergency, { once: true })
    process.once('exit', emergency)
    await check()
    signal.throwIfAborted()
    pointer.move(from, false)
    signal.throwIfAborted()
    held = true
    pointer.button(from, true)
    const start = performance.now()
    let nextProbe = start + 150
    for (;;) {
      await delay(12, undefined, { signal })
      signal.throwIfAborted()
      if (performance.now() >= nextProbe) {
        await check()
        signal.throwIfAborted()
        nextProbe = performance.now() + 150
      }
      const progress = Math.min(1, (performance.now() - start) / duration)
      current = {
        x: Math.round(from.x + (to.x - from.x) * progress),
        y: Math.round(from.y + (to.y - from.y) * progress),
      }
      pointer.move(current, true)
      if (progress === 1) break
    }
    await delay(100, undefined, { signal })
    await check()
    signal.throwIfAborted()
  } finally {
    signal.removeEventListener('abort', emergency)
    process.off('exit', emergency)
    try {
      release()
    } finally {
      pointer.close()
    }
  }
}

// Lazy, local OS bindings. No helper process can be killed between down and
// up. Paths and functions are fixed by the client, never supplied by a model.
export async function nativePointer(): Promise<Pointer> {
  const { default: ffi } = await import('koffi')
  const failed = () => Error('Maussteuerung nicht verfügbar.')
  if (process.platform === 'linux' && process.env.DISPLAY && process.env.XDG_SESSION_TYPE !== 'wayland') {
    const x = ffi.load('libX11.so.6')
    const xt = ffi.load('libXtst.so.6')
    const flush = x.func('int XFlush(void *)')
    const close = x.func('int XCloseDisplay(void *)')
    const motion = xt.func('int XTestFakeMotionEvent(void *, int, int, int, unsigned long)')
    const button = xt.func('int XTestFakeButtonEvent(void *, unsigned int, int, unsigned long)')
    const display = x.func('void *XOpenDisplay(const char *)')(null)
    if (!display) throw failed()
    return {
      move(p) {
        if (!motion(display, -1, p.x, p.y, 0)) throw failed()
        flush(display)
      },
      button(_, down) {
        if (!button(display, 1, Number(down), 0)) throw failed()
        flush(display)
      },
      close: () => close(display),
    }
  }
  if (process.platform === 'win32') {
    const user = ffi.load('user32.dll')
    const move = user.func('int __stdcall SetCursorPos(int, int)')
    const button = user.func('void __stdcall mouse_event(uint32_t, uint32_t, uint32_t, uint32_t, uintptr_t)')
    return {
      move(p) {
        if (!move(p.x, p.y)) throw failed()
      },
      button(_, down) {
        button(down ? 2 : 4, 0, 0, 0, 0)
      },
      close() {},
    }
  }
  if (process.platform === 'darwin') {
    const cg = ffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
    const cf = ffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
    const point = ffi.struct({ x: 'double', y: 'double' })
    const create = cg.func('CGEventCreateMouseEvent', 'void *', ['void *', 'uint32_t', point, 'uint32_t'])
    const post = cg.func('void CGEventPost(uint32_t, void *)')
    const free = cf.func('void CFRelease(void *)')
    function send(p: Point, kind: number) {
      const event = create(null, kind, p, 0)
      if (!event) throw failed()
      try {
        post(0, event)
      } finally {
        free(event)
      }
    }
    return {
      move: (p, held) => send(p, held ? 6 : 5),
      button: (p, down) => send(p, down ? 1 : 2),
      close() {},
    }
  }
  throw failed()
}
