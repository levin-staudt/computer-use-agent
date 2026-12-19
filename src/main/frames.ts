import { nativeImage } from 'electron'
import { LuminanceGate, luminance } from './luminance'

// Window-scoped, one queued JPEG. Never send a thumbnail to the model.
export function observeWindow(
  capture: (stop: AbortSignal) => Promise<string>,
  signal: AbortSignal,
  warn: (text: string) => void,
) {
  const end = new AbortController()
  const stop = AbortSignal.any([signal, end.signal])
  const gate = new LuminanceGate()
  let latest: string | undefined
  let timer: NodeJS.Timeout | undefined
  let sent = 0

  function clear() {
    clearTimeout(timer)
    latest = undefined
  }
  stop.addEventListener('abort', clear, { once: true })
  async function sample() {
    if (stop.aborted || sent >= 12) return
    try {
      const image = await capture(stop)
      if (stop.aborted || sent >= 12) return
      const bitmap = nativeImage.createFromDataURL(image)
      if (bitmap.isEmpty()) throw Error()
      const { width, height } = bitmap.getSize()
      const resized = (w: number, h: number) => {
        const scale = Math.min(1, w / width, h / height)
        return scale === 1
          ? bitmap
          : bitmap.resize({
              width: Math.max(1, Math.round(width * scale)),
              height: Math.max(1, Math.round(height * scale)),
              quality: 'good',
            })
      }
      const samples = luminance(resized(256, 192).toBitmap())
      if (gate.accept({ width, height, samples })) {
        const jpeg = resized(1152, 900).toJPEG(75)
        latest = 'data:image/jpeg;base64,' + jpeg.toString('base64')
      }
      timer = setTimeout(sample, 900)
    } catch {
      clear()
      if (!stop.aborted && sent < 12) warn('Fensterbild nicht verfügbar. Glide nutzt die Bedienungshilfen.')
    }
  }
  const first = sample()
  return {
    first,
    take() {
      if (!latest || stop.aborted || sent >= 12) return
      const frame = latest
      latest = undefined
      if (++sent >= 12) end.abort()
      return frame
    },
    close() {
      end.abort()
    },
  }
}
