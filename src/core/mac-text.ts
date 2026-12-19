// Some macOS editors represent the insertion point as a zero-width AX field.
// Only the client can prepare these literal keystrokes, never a planner tool.
export async function macText() {
  const { default: ffi } = await import('koffi')
  const cg = ffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  const cf = ffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
  const create = cg.func('void *CGEventCreateKeyboardEvent(void *, uint16_t, bool)')
  const setText = cg.func('void CGEventKeyboardSetUnicodeString(void *, size_t, const uint16_t *)')
  const flags = cg.func('void CGEventSetFlags(void *, uint64_t)')
  const post = cg.func('void CGEventPostToPid(int32_t, void *)')
  const release = cf.func('void CFRelease(void *)')
  return (pid: number, text: string, confirm = false) => {
    // One short, synchronous burst after the caller's final focus check. Use
    // literal UTF-16, no pasteboard and no key-combination interpreter.
    for (const character of confirm ? [''] : text) {
      const bytes = Buffer.from(character, 'utf16le')
      const down = create(null, confirm ? 36 : 0, true)
      const up = create(null, confirm ? 36 : 0, false)
      try {
        if (!down || !up) throw Error('Tastatureingabe nicht verfügbar.')
        for (const event of [down, up]) {
          flags(event, 0)
          if (!confirm) setText(event, character.length, bytes)
        }
        post(pid, down)
        post(pid, up)
      } finally {
        if (down) release(down)
        if (up) release(up)
      }
    }
  }
}

export function replacement(current: string, selected: string, requested: string) {
  if (!selected || !current.startsWith(selected) || requested.length > 128 ||
      /[\x00-\x1f\x7f/:]/.test(requested) || !requested.trim() || /^\.{1,2}$/.test(requested)) return
  const suffix = current.slice(selected.length)
  if (suffix && !/^\.[^.]+$/.test(suffix)) return
  const value = suffix && requested.endsWith(suffix) ? requested.slice(0, -suffix.length) : requested
  return value.trim() ? value : undefined
}

// Finder presents the rename field in a transient window outside the AX
// hierarchy of its list. Only inspect the active Finder process and bind the
// field to its selected row by position before accepting any keyboard input.
export async function finderEditor() {
  const { default: ffi } = await import('koffi')
  const ax = ffi.load('/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices')
  const cf = ffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')
  const create = ax.func('void *AXUIElementCreateApplication(int32_t)')
  const copy = ax.func('int AXUIElementCopyAttributeValue(void *,void *,_Out_ void **)')
  const make = cf.func('void *CFStringCreateWithCString(void *,const char *,uint32_t)')
  const get = cf.func('bool CFStringGetCString(void *,_Out_ char *,long,uint32_t)')
  const type = cf.func('unsigned long CFGetTypeID(void *)')
  const stringType = cf.func('unsigned long CFStringGetTypeID()')
  const boolType = cf.func('unsigned long CFBooleanGetTypeID()')
  const truth = cf.func('bool CFBooleanGetValue(void *)')
  const coords = ax.func('bool AXValueGetValue(void *,int,_Out_ void *)')
  const release = cf.func('void CFRelease(void *)')
  return (pid: number) => {
    const owned: unknown[] = []
    function keep(value: unknown) {
      if (!value) throw Error()
      owned.push(value)
      return value
    }
    function attr(element: unknown, key: string) {
      const out = [null]
      if (copy(element, keep(make(null, key, 0x08000100)), out)) throw Error()
      return keep(out[0])
    }
    try {
      const app = keep(create(pid))
      const front = attr(app, 'AXFrontmost')
      if (type(front) !== boolType() || !truth(front)) return
      const field = attr(app, 'AXFocusedUIElement')
      function read(key: string) {
        const value = attr(field, key)
        const buf = Buffer.alloc(1024)
        if (type(value) !== stringType() || !get(value, buf, buf.length, 0x08000100)) throw Error()
        return buf.toString().split('\0')[0]
      }
      if (read('AXRole') !== 'AXTextField') return
      const position = Buffer.alloc(16)
      if (!coords(attr(field, 'AXPosition'), 1, position)) return
      return {
        value: read('AXValue'), selected: read('AXSelectedText'),
        x: position.readDoubleLE(0), y: position.readDoubleLE(8),
      }
    } catch {
      return undefined
    } finally {
      for (const value of owned.reverse()) release(value)
    }
  }
}
