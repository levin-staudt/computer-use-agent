import { nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import type { Tool } from '../core/types'

// Capture only the explicitly shared app while a task is active. Single slot:
// old frames are discarded even if the network is slower than the capture loop.
export function observeWindow(tool: Tool, signal: AbortSignal, warn: (text: string) => void) {
  const end = new AbortController()
  const stop = AbortSignal.any([signal, end.signal])
  let digest = '',
    latest: string | undefined,
    timer: NodeJS.Timeout | undefined
  let sent = 0
  async function sample() {
    try {
      const { image } = await tool.run({}, stop)
      if (stop.aborted || !image) return
      const bitmap = nativeImage.createFromDataURL(image)
      if (bitmap.isEmpty()) throw Error()
      const { width, height } = bitmap.getSize()
      const scale = Math.min(1, 1152 / width, 900 / height)
      const jpeg = bitmap
        .resize({ width: Math.max(1, Math.round(width * scale)), quality: 'good' })
        .toJPEG(75)
      const next = createHash('sha256').update(jpeg).digest('hex')
      if (next !== digest) {
        latest = 'data:image/jpeg;base64,' + jpeg.toString('base64')
        digest = next
      }
      if (sent < 12) timer = setTimeout(sample, 900)
    } catch {
      if (!stop.aborted) warn('Fensterbild nicht verfügbar. Glide nutzt die Bedienungshilfen.')
    }
  }
  const first = sample()
  return {
    first,
    take() {
      if (!latest || stop.aborted || sent >= 12) return
      const frame = latest
      latest = undefined
      sent++
      return frame
    },
    close() {
      end.abort()
      clearTimeout(timer)
      latest = undefined
    },
  }
}
