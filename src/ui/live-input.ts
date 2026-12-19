import { voiceCommand } from './turns'

// The worklet delivers 100 ms of mono PCM at 16 kHz. Count energetic 20 ms
// frames, not peaks. A single loud tap cannot qualify an entire utterance.
const frame = 320
const minRms = 0.006
const speechFrames = 160 / 20
const expiryFrames = 3000 / 20
const filler = /^(?:äh*m*|ah+m*|e+h+|u+[hm]+|h+m*|m+h*m*)$/iu

function hasWords(text: string) {
  const words = text.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').match(/[\p{L}\p{N}]+/gu)
  return words?.some((word) => !filler.test(word)) ?? false
}

export class LiveInput {
  private recent = 0
  private age = Infinity

  audio(samples: Float32Array) {
    for (let i = 0; i + frame <= samples.length; i += frame) {
      let energy = 0
      for (let j = i; j < i + frame; j++) energy += samples[j] ** 2
      this.age++
      if (energy >= frame * minRms ** 2) {
        this.recent = Math.min(speechFrames, this.recent + 1)
        if (this.recent === speechFrames) this.age = 0
      } else {
        this.recent = Math.max(0, this.recent - 1)
      }
    }
  }

  accept(kind: 'partial' | 'final', text: string) {
    if (voiceCommand(text) === 'stop') return true
    if (kind === 'partial') return false
    // Allow for the provider's 750 ms silence detection and transport delay.
    const heard = this.age <= expiryFrames
    this.age = Infinity
    this.recent = 0
    return heard && hasWords(text)
  }
}
