import { nativeImage, type NativeImage } from 'electron'
import { luminance } from '../core/luminance'
import type { FrameCodec } from '../core/frames'

function resize(bitmap: NativeImage, scale: number) {
  const { width, height } = bitmap.getSize()
  return scale === 1
    ? bitmap
    : bitmap.resize({
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
        quality: 'good',
      })
}

export const electronFrames: FrameCodec = {
  async decode(png) {
    const bitmap = nativeImage.createFromBuffer(png)
    if (bitmap.isEmpty()) throw Error('Kein PNG-Fensterbild verfügbar.')
    const { width, height } = bitmap.getSize()
    const samples = luminance(resize(bitmap, Math.min(1, 256 / width, 192 / height)).toBitmap())
    const jpeg = resize(bitmap, Math.min(1, 1152 / width, 900 / height)).toJPEG(75)
    return { width, height, samples, jpeg }
  },
  async crop(png, area, longest) {
    const bitmap = nativeImage.createFromBuffer(png).crop(area)
    if (bitmap.isEmpty()) throw Error('Kein PNG-Fensterbild verfügbar.')
    return resize(bitmap, longest / Math.max(area.width, area.height)).toJPEG(85)
  },
}
