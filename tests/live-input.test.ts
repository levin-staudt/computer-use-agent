import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiveInput } from '../src/ui/live-input'

function audio(input: LiveInput, ms: number, peak: number) {
  const block = Float32Array.from({ length: 1600 }, (_, i) => peak * Math.sin((i * Math.PI) / 40))
  for (let i = 0; i < ms; i += 100) input.audio(block)
}

test('live input ignores a quiet room, a short knock and spurious final transcripts', () => {
  const input = new LiveInput()
  audio(input, 1000, 0.003)
  audio(input, 100, 0.6)
  audio(input, 800, 0.002)
  assert.equal(input.accept('partial', 'Open'), false)
  assert.equal(input.accept('final', 'Open.'), false)
})

test('interim words cannot interrupt a task, but spoken stop takes effect immediately', () => {
  const input = new LiveInput()
  assert.equal(input.accept('partial', 'Glide, stopp!'), true)
  assert.equal(input.accept('final', 'Cancel.'), true)
  audio(input, 500, 0.05)
  assert.equal(input.accept('partial', 'Öffne'), false)
  assert.equal(input.accept('partial', 'Öffne den Kalender'), false)
  audio(input, 900, 0)
  assert.equal(input.accept('final', 'Öffne den Kalender.'), true)
  assert.equal(input.accept('final', 'Danke.'), false)
})

test('noise annotations, fillers and punctuation do not count as commands even at high volume', () => {
  const input = new LiveInput()
  for (const text of ['...', '[Musik]', '(noise)', 'Äh, hm.', 'Umm...', 'Mhm!', '♪']) {
    audio(input, 400, 0.1)
    assert.equal(input.accept('final', text), false, text)
  }
})

test('short, quiet real commands pass, but old speech cannot arm a later noise event', () => {
  const input = new LiveInput()
  for (const text of ['Zurück!', 'Go', 'GitHub', '42']) {
    audio(input, 300, 0.012)
    audio(input, 800, 0)
    assert.equal(input.accept('final', text), true, text)
  }
  audio(input, 400, 0.08)
  audio(input, 5000, 0)
  assert.equal(input.accept('final', 'Back.'), false)
})
