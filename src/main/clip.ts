// A mono WAV clip is created only after intentional release. No temporary file.
export function wave(samples: Float32Array) {
  if (!(samples instanceof Float32Array) || samples.length < 3200 || samples.length > 45 * 16000) return
  let voiced = 0
  for (const sample of samples) {
    if (!Number.isFinite(sample)) return
    if (Math.abs(sample) > 0.008) voiced++
  }
  if (voiced < 400) return
  const wav = Buffer.alloc(44 + 2 * samples.length)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24)
  wav.writeUInt32LE(32000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  samples.forEach((v, i) =>
    wav.writeInt16LE(Math.min(32767, Math.max(-32768, Math.round(v * 32768))), 44 + 2 * i),
  )
  return wav
}

export async function transcribeClip(samples: Float32Array, key: string, signal: AbortSignal) {
  const audio = wave(samples)
  if (!audio || !key) return ''
  const [{ createGateway }, { experimental_transcribe: transcribe }] = await Promise.all([
    import('@ai-sdk/gateway'),
    import('ai'),
  ])
  signal.throwIfAborted()
  const result = await transcribe({
    model: createGateway({ apiKey: key }).transcriptionModel('microsoft/mai-transcribe-2.5'),
    audio,
    maxRetries: 0,
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  signal.throwIfAborted()
  const text = result.text.trim()
  return text.length <= 4000 ? text : ''
}
