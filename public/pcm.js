// One 100 ms PCM block per IPC message. No microphone signal reaches the speakers.
class GlideMicrophone extends AudioWorkletProcessor {
  block = new Float32Array(1600)
  offset = 0
  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.block[this.offset++] = sample
      if (this.offset === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer])
        this.block = new Float32Array(1600)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('glide-microphone', GlideMicrophone)
