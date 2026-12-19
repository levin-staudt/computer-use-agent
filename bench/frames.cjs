// Exercise Electron's actual resize, pixel format and JPEG encoder. No desktop capture or model.
const { app, nativeImage } = require('electron')
const assert = require('node:assert/strict')
require('tsx/cjs')
const { observeWindow } = require('../src/main/frames.ts')

function image(rects, width = 1440, height = 900) {
  const pixels = Buffer.alloc(width * height * 4, 255)
  for (const [x, y, w, h, shade] of rects) {
    for (let row = y; row < y + h; row++)
      for (let col = x; col < x + w; col++) {
        const offset = (row * width + col) * 4
        pixels.fill(shade, offset, offset + 3)
      }
  }
  return nativeImage.createFromBitmap(pixels, { width, height }).toDataURL()
}

async function check() {
  const blank = image([])
  const cursor = image([[222, 90, 2, 22, 0]])
  const box = image([[250, 158, 16, 16, 40]])
  const menu = image([[320, 125, 300, 360, 165]])
  const sequence = [
    ['first', blank, true],
    ['cursor', cursor, false],
    ['blink', blank, false],
    ['spinner', image([[54, 100, 26, 26, 30]]), false],
    ['spinner moved', image([[85, 100, 26, 26, 30]]), false],
    ['small change', box, false],
    ['stable checkbox', box, true],
    ['menu', menu, true],
    ['unchanged', menu, false],
    ['resized', image([], 900, 600), true],
  ]
  const controller = new AbortController()
  let index = 0
  let bytes = 0
  const forwarded = []
  const warnings = []
  const pending = Promise.withResolvers()
  const delayed = observeWindow(
    () => pending.promise,
    controller.signal,
    (text) => warnings.push(text),
  )
  delayed.close()
  pending.resolve(blank)
  await delayed.first
  assert.equal(delayed.take(), undefined)
  const previous = new AbortController()
  const queued = observeWindow(
    async () => blank,
    previous.signal,
    (text) => warnings.push(text),
  )
  await queued.first
  previous.abort()
  assert.equal(queued.take(), undefined)
  const capture = async () => sequence[index++][1]
  const observer = observeWindow(capture, controller.signal, (text) => warnings.push(text))
  try {
    await observer.first
    for (let i = 0; i < sequence.length; i++) {
      const deadline = Date.now() + 4000
      while (index <= i && !warnings.length && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 10))
      assert.deepEqual(warnings, [])
      assert.equal(index, i + 1)
      const frame = observer.take()
      if (frame) {
        forwarded.push(sequence[i][0])
        const jpeg = Buffer.from(frame.split(',')[1], 'base64')
        bytes += jpeg.byteLength
        const { width, height } = nativeImage.createFromBuffer(jpeg).getSize()
        assert.ok(width > 0 && height > 0 && width <= 1152 && height <= 900)
      }
      assert.equal(observer.take(), undefined)
    }
    console.log(JSON.stringify({ samples: index, forwarded, bytes }))
    assert.deepEqual(
      forwarded,
      sequence.filter((s) => s[2]).map((s) => s[0]),
    )
  } finally {
    controller.abort()
    observer.close()
  }
}
app
  .whenReady()
  .then(check)
  .then(
    () => app.exit(0),
    (error) => {
      console.error(error)
      app.exit(1)
    },
  )
