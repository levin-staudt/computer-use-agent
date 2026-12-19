import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { Transcription } from '../src/main/transcription'

// Generate only the fixed prompt. No microphone, user recordings or desktop access.
async function synthesize() {
  const phrase = 'Trage in das Feld Titel das Wort Ausflug ein.'
  if (process.platform !== 'darwin' && process.platform !== 'linux')
    throw Error('Die Teststimme erfordert macOS oder Linux.')
  const dir = await mkdtemp(join(tmpdir(), 'glide-speech-'))
  try {
    const wav = join(dir, 'title.wav')
    if (process.platform === 'linux') {
      const input = execFileSync('espeak-ng', ['-v', 'de', '-s', '155', '--stdout', phrase], {
        timeout: 10000,
      })
      execFileSync(
        'ffmpeg',
        ['-loglevel', 'error', '-i', 'pipe:0', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav],
        { input, timeout: 10000 },
      )
    } else
      execFileSync('/usr/bin/say', ['-v', 'Anna', '-o', wav, '--data-format=LEI16@16000', phrase], {
        timeout: 10000,
      })
    const data = await readFile(wav)
    for (let i = 12; i + 8 <= data.length; ) {
      const size = data.readUInt32LE(i + 4)
      if (data.toString('ascii', i, i + 4) === 'data') {
        const pcm = new Float32Array(size / 2)
        for (let n = 0; n < pcm.length; n++) pcm[n] = data.readInt16LE(i + 8 + n * 2) / 32768
        const end = pcm.findLastIndex((v) => Math.abs(v) > 0.005) + 1
        if (end) return pcm.subarray(0, end)
      }
      i += 8 + size + (size % 2)
    }
    throw Error('Keine Teststimme.')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function speechTurn(gatewayKey: string) {
  const audio = await synthesize()
  const chunk = 800 // 50 ms of 16 kHz PCM
  let final = '',
    failure = '',
    speechEnd = 0,
    received = 0
  const stream = new Transcription(gatewayKey, (event) => {
    if (event.kind === 'error') failure = event.text
    if (event.kind === 'final' && !final) {
      final = event.text
      received = performance.now()
    }
  })
  try {
    await stream.open()
    for (let i = 0; i < audio.length + 16_000 * 8 && !failure && !final; i += chunk) {
      const samples = audio.subarray(i, i + chunk)
      await delay(samples.length ? samples.length / 16 : 50)
      if (samples.length) speechEnd = performance.now()
      stream.push(samples.length ? samples : new Float32Array(chunk))
    }
    if (failure || !final || received < speechEnd) throw Error(failure || 'Unvollständiges Testtranskript.')
    return { task: final, speechEnd, transcriptMs: received - speechEnd }
  } finally {
    stream.close()
  }
}
