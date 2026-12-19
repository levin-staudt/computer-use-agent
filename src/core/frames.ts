import { LuminanceGate } from './luminance'
import type { Scene } from './types'

type Region = { x: number; y: number; width: number; height: number }
type Decoded = { width: number; height: number; samples: Uint8Array; jpeg: Buffer }
export interface FrameCodec {
  decode(png: Buffer): Promise<Decoded>
  crop(png: Buffer, area: Region, longest: number): Promise<Buffer>
}

const jpeg = (data: Buffer) => 'data:image/jpeg;base64,' + data.toString('base64')

// Load the native Node codec only for CLI tasks with image access. Electron
// already has an image decoder and must not load a second GLib on Linux.
export const nodeFrames: FrameCodec = {
  async decode(png) {
    const { default: sharp } = await import('sharp')
    const source = sharp(png, { limitInputPixels: 36_000_000 })
    const { width, height } = await source.metadata()
    const samples = await source
      .clone()
      .resize(256, 192, { fit: 'inside', withoutEnlargement: true })
      .greyscale()
      .removeAlpha()
      .raw()
      .toBuffer()
    const jpeg = await source
      .resize(1152, 900, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 75 })
      .toBuffer()
    return { width, height, samples, jpeg }
  },
  async crop(png, { x: left, y: top, width, height }, size) {
    const { default: sharp } = await import('sharp')
    return sharp(png)
      .extract({ left, top, width, height })
      .resize(size, size, { fit: 'inside' })
      .jpeg({ quality: 85 })
      .toBuffer()
  },
}

// One cache per selected window. Exact input guards always use the source
// PNG hash. The change filter is for waiting, never for reusing stale pixels.
export class WindowFrames {
  private gate = new LuminanceGate()
  private latest?: {
    frame: string
    png: Buffer
    image: string
    width: number
    height: number
    samples: Uint8Array
  }
  constructor(private codec: FrameCodec) {}
  async read(frame: string, data: string, signal: AbortSignal): Promise<Scene> {
    signal.throwIfAborted()
    const prior = this.latest
    if (prior?.frame === frame) {
      // Re-sample persistent small changes even when the PNG is identical.
      const changed = this.gate.accept(prior)
      return { frame, image: prior.image, changed }
    }
    const png = Buffer.from(data, 'base64')
    if (png.length < 24 || png.readUInt32BE(16) * png.readUInt32BE(20) > 36_000_000)
      throw Error('Kein PNG-Fensterbild verfügbar.')
    const { width, height, samples, jpeg: bytes } = await this.codec.decode(png)
    signal.throwIfAborted()
    const changed = this.gate.accept({ width, height, samples })
    const image = jpeg(bytes)
    this.latest = { frame, png, image, width, height, samples }
    return { frame, image, changed }
  }
  async inspect(frame: string, area: Region, signal: AbortSignal) {
    signal.throwIfAborted()
    const parent = this.latest
    if (!parent || frame !== parent.frame || area.x + area.width > 1000 || area.y + area.height > 1000)
      throw Error('Fensterbild ist veraltet oder der Ausschnitt liegt außerhalb des Fensters.')
    const { width: w, height: h } = parent
    const x = Math.floor((area.x * w) / 1000),
      y = Math.floor((area.y * h) / 1000)
    const width = Math.ceil(((area.x + area.width) * w) / 1000) - x
    const height = Math.ceil(((area.y + area.height) * h) / 1000) - y
    const size = Math.min(640, 4 * Math.max(width, height))
    const crop = await this.codec.crop(parent.png, { x, y, width, height }, size)
    signal.throwIfAborted()
    if (this.latest !== parent) throw Error('Fensterbild ist veraltet.')
    return jpeg(crop)
  }
}
