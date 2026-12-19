// Electron's native bitmaps are premultiplied BGRA on little-endian desktops.
// Integer Rec. 601 weights sum to 256, one byte per thumbnail pixel.
export function luminance(bgra: Uint8Array) {
  const gray = new Uint8Array(bgra.length / 4)
  for (let i = 0, j = 0; i < bgra.length; i += 4)
    gray[j++] = (29 * bgra[i] + 150 * bgra[i + 1] + 77 * bgra[i + 2] + 128) >> 8
  return gray
}

type Plane = { width: number; height: number; samples: Uint8Array }

// For automatic previews only. Never decides whether input is safe or a task succeeded.
export class LuminanceGate {
  private reference?: Plane
  private candidate?: Uint8Array

  accept(next: Plane) {
    const { width, height, samples } = next
    const base = this.reference
    if (base && base.width === width && base.height === height && base.samples.length === samples.length) {
      let total = 0,
        changed = 0,
        stable = 0
      for (let i = 0; i < samples.length; i++) {
        const amount = Math.abs(samples[i] - base.samples[i])
        total += amount
        if (amount < 16) continue
        changed++
        if (this.candidate && Math.abs(samples[i] - this.candidate[i]) <= 8) stable += amount
      }
      // Large changes pass immediately. For small edits require persistent local
      // contrast across two samples. Rejected frames never move the baseline.
      if (total < 1.5 * samples.length && changed < 0.006 * samples.length && stable < 410) {
        this.candidate = changed ? samples : undefined
        return false
      }
    }
    this.reference = next
    this.candidate = undefined
    return true
  }
}
