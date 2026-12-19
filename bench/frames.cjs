// Exercise production comparison and encoding with Electron-generated PNGs. No desktop capture or model.
const { app, nativeImage } = require('electron')
const assert = require('node:assert/strict')
require('tsx/cjs')
const { electronFrames } = require('../src/main/frames.ts')
const { WindowFrames } = require('../src/core/frames.ts')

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
  const observer = new WindowFrames(electronFrames)
  let bytes = 0
  const forwarded = []
  for (const [name, png, expected] of sequence) {
    const data = png.split(',')[1]
    const frame = require('node:crypto').createHash('sha256').update(data).digest('hex').slice(0, 20)
    const result = await observer.read(frame, data, controller.signal)
    assert.equal(result.changed, expected, name)
    if (!result.changed) continue
    forwarded.push(name)
    const jpeg = Buffer.from(result.image.split(',')[1], 'base64')
    bytes += jpeg.byteLength
    const { width, height } = nativeImage.createFromBuffer(jpeg).getSize()
    assert.ok(width > 0 && height > 0 && width <= 1152 && height <= 900)
  }
  const last = sequence.at(-1)[1].split(',')[1]
  const id = require('node:crypto').createHash('sha256').update(last).digest('hex').slice(0, 20)
  const detail = await observer.inspect(id, { x: 100, y: 100, width: 100, height: 100 }, controller.signal)
  assert.deepEqual(nativeImage.createFromDataURL(detail).getSize(), { width: 360, height: 240 })
  controller.abort()
  await assert.rejects(observer.read('late', blank, controller.signal), { name: 'AbortError' })
  console.log(JSON.stringify({ samples: sequence.length, forwarded, bytes }))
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
