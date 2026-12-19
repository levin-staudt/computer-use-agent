import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { STT_MODEL, Transcription } from '../src/main/transcription'
import type { LiveEvent } from '../src/shared'
import type { Language } from '../src/i18n'

// Exercise both real SDKs. Replace only the WebSocket to keep tests offline.
function setup(t: TestContext, start = true, language?: Language) {
  const credential = 'synthetic-key'
  const out: LiveEvent[] = []
  const sent: (string | Uint8Array)[] = []
  let socket!: Socket
  class Socket {
    readyState = 1
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
    constructor(readonly url: string) {
      socket = this
      queueMicrotask(() => this.onopen?.())
    }
    send(frame: string | Uint8Array) {
      sent.push(frame)
      if (sent.length === 1 && start) this.post({ type: 'stream-start', warnings: [] })
    }
    close() {
      this.readyState = 3
    }
    post(part: unknown) {
      this.onmessage?.({ data: JSON.stringify(part) })
    }
  }
  const original = globalThis.WebSocket
  Object.assign(globalThis, { WebSocket: Socket })
  const session = new Transcription(credential, (item) => out.push(item), language)
  t.after(() => {
    session.close()
    Object.assign(globalThis, { WebSocket: original })
  })
  return {
    session,
    sent,
    out,
    credential,
    get socket() {
      return socket
    },
  }
}

test('English listening sessions request English and leave spoken content untouched', async (t) => {
  const ctx = setup(t, true, 'en')
  await ctx.session.open()
  assert.equal(JSON.parse(String(ctx.sent[0])).providerOptions.elevenlabs.languageCode, 'en')
  ctx.socket.post({ type: 'transcript-final', text: 'Clear the marker.' })
  await tick()
  assert.deepEqual(ctx.out, [{ kind: 'final', text: 'Clear the marker.' }])
})

test('German Scribe stream connects only to Vercel Gateway, converts PCM16 and emits speech turns', async (t) => {
  const ctx = setup(t)
  const { session, sent, out, credential } = ctx
  await session.open()
  const url = new URL(ctx.socket.url)
  assert.equal(url.origin, 'wss://ai-gateway.vercel.sh')
  assert.equal(url.searchParams.get('ai-model-id'), STT_MODEL)
  assert.ok(!url.href.includes(credential))
  const config = JSON.parse(String(sent[0]))
  assert.deepEqual(config.inputAudioFormat, { type: 'audio/pcm', rate: 16000 })
  assert.equal(config.providerOptions.elevenlabs.languageCode, 'de')
  assert.equal(config.providerOptions.elevenlabs.streaming.commitStrategy, 'vad')
  assert.ok(!String(sent[0]).includes(credential))
  session.push(new Float32Array([-2, -0.5, 0, 0.5, 1, 3]))
  await tick()
  assert.deepEqual(Array.from(sent[1] as Uint8Array), [0, 128, 0, 192, 0, 0, 0, 64, 255, 127, 255, 127])
  ctx.socket.post({ type: 'transcript-partial', text: 'Speich' })
  ctx.socket.post({ type: 'transcript-partial', text: 'Speichern' })
  ctx.socket.post({ type: 'transcript-final', text: 'Speichern.' })
  ctx.socket.post({ type: 'transcript-delta', delta: 'Stopp' })
  ctx.socket.post({ type: 'transcript-final', text: 'Stopp!' })
  await tick()
  assert.deepEqual(out, [
    { kind: 'partial', text: 'Speich' },
    { kind: 'partial', text: 'Speichern' },
    { kind: 'final', text: 'Speichern.' },
    { kind: 'partial', text: 'Stopp' },
    { kind: 'final', text: 'Stopp!' },
  ])
})

test('close terminates the socket, discards late results, and never starts another request', async (t) => {
  const ctx = setup(t)
  await ctx.session.open()
  ctx.session.push(new Float32Array(16_001))
  await tick()
  ctx.session.close()
  ctx.session.close()
  ctx.session.push(new Float32Array(1600))
  ctx.socket.post({ type: 'transcript-final', text: 'Wird ignoriert.' })
  await tick()
  assert.equal(ctx.sent.length, 1)
  assert.deepEqual(ctx.out, [])
  assert.equal(ctx.socket.readyState, 3)
  await assert.rejects(ctx.session.open())
})

test('stop while connecting rejects open without forwarding credentials or microphone data', async (t) => {
  const ctx = setup(t, false)
  const opening = ctx.session.open()
  await tick()
  ctx.session.push(new Float32Array(1600))
  ctx.session.close()
  await assert.rejects(opening, /Transkription/)
  assert.equal(ctx.socket.readyState, 3)
  assert.equal(ctx.sent.length, 1)
  assert.deepEqual(ctx.out, [])
})

test('gateway error does not expose a credential or raw provider response', async (t) => {
  const ctx = setup(t)
  await ctx.session.open()
  ctx.socket.post({ type: 'error', error: { message: ctx.credential } })
  await tick()
  assert.equal(ctx.out.length, 1)
  assert.equal(ctx.out[0].kind, 'error')
  assert.ok(!ctx.out[0].text.includes(ctx.credential))
  assert.equal(ctx.socket.readyState, 3)
})

test('overloaded input closes and discards buffered audio', async (t) => {
  const ctx = setup(t)
  await ctx.session.open()
  for (let i = 0; i < 5; i++) ctx.session.push(new Float32Array(16000))
  await tick()
  assert.equal(ctx.socket.readyState, 3)
  assert.equal(ctx.out.length, 1)
  assert.equal(ctx.out[0].kind, 'error')
  assert.match(ctx.out[0].text, /rechtzeitig/)
})

test('gateway setup failure rejects open and sends no event or secret to the UI', async (t) => {
  const ctx = setup(t, false)
  const promise = ctx.session.open()
  await tick()
  ctx.socket.post({ type: 'error', error: { message: ctx.credential } })
  await assert.rejects(
    promise,
    (error: Error) => /Gateway/.test(error.message) && !error.message.includes(ctx.credential),
  )
  assert.equal(ctx.socket.readyState, 3)
  assert.deepEqual(ctx.out, [])
})

test('streamed audio cannot exceed five minutes even if the client submits samples faster than real time', async (t) => {
  const ctx = setup(t)
  await ctx.session.open()
  const block = new Float32Array(16_000)
  for (let second = 0; second < 301; second++) {
    ctx.session.push(block)
    await tick()
  }
  assert.equal(ctx.sent.length, 301) // start frame plus 300 seconds
  assert.equal(ctx.socket.readyState, 3)
  assert.equal(ctx.out.length, 1)
  assert.match(ctx.out[0].text, /Minuten/)
})
