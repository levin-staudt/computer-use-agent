// Linux/Boat only. Exercise the packaged main process against one disposable GTK
// window and a scripted planner. No external API or existing desktop target.
const electron = require('electron')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { randomBytes } = require('node:crypto')
const { mkdtempSync, copyFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { setTimeout: delay } = require('node:timers/promises')
const assert = require('node:assert/strict')
if (process.platform !== 'linux' || !process.env.DISPLAY) throw Error('Run on the Boat Linux desktop')
// The launcher owns the profile until Chromium has finished flushing its cache.
if (!process.versions.electron) {
  const profile = mkdtempSync(join(tmpdir(), 'glide-interaction-'))
  let code = 1
  try {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.AI_GATEWAY_API_KEY
    env.DEEPSEEK_API_KEY = 'offline-only-interaction'
    const result = spawnSync(electron, [__filename, '--user-data-dir=' + profile], {
      env, stdio: 'inherit', timeout: 60000, killSignal: 'SIGKILL',
    })
    if (result.error) throw result.error
    code = result.status ?? 1
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
  process.exit(code)
}
const { app, globalShortcut } = electron
const dir = app.commandLine.getSwitchValue('user-data-dir')
if (!dir || process.env.DEEPSEEK_API_KEY !== 'offline-only-interaction') throw Error('Run with npm run test:interaction')
const name = 'Glide' + randomBytes(4).toString('hex')
const executable = join(dir, name)
copyFileSync('/usr/bin/python3', executable)
app.setPath('userData', dir)
app.setPath('sessionData', dir)
const target = spawn(executable, ['bench/window.py', name], { stdio: ['ignore', 'pipe', 'inherit'] })
let output = ''
target.stdout.on('data', (data) => {
  output += data
})
const xdo = (...args) => execFileSync('xdotool', args.map(String), { encoding: 'utf8' }).trim()
const wait = async (check, label) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return
    await delay(80)
  }
  throw Error('Timed out waiting for ' + label)
}
let hold = false
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  if (hold)
    return new Promise((_, reject) =>
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }),
    )
  const { messages } = JSON.parse(init.body)
  const data = messages.at(-1).role === 'tool' ? messages.at(-1).content : messages.at(-2).content
  const ref = data.match(/^\["(@[^"]+:e\d+)","button","Test bestätigen"/m)?.[1]
  assert.ok(data.includes(name), data)
  const message = data.includes('Bestätigt')
    ? { content: 'The button confirmed the click.' }
    : {
        tool_calls: [
          {
            id: 'one',
            type: 'function',
            function: { name: 'desktop_click', arguments: JSON.stringify({ ref }) },
          },
        ],
      }
  return Response.json({ choices: [{ message, finish_reason: message.content ? 'stop' : 'tool_calls' }] })
}

async function test(win) {
  const wc = win.webContents
  const run = (script) => wc.executeJavaScript(script)
  const click = async (selector) => {
    await run(`document.querySelector('${selector}').click()`)
    await delay(150)
  }
  const input = (selector, value) =>
    run(`(()=>{
    const field=document.querySelector('${selector}')
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value').set.call(field,${JSON.stringify(value)})
    field.dispatchEvent(new Event('input',{bubbles:true}))
  })()`)
  const snap = async (label) => {
    await delay(200)
    if (process.env.GLIDE_UI_SHOTS)
      writeFileSync(
        join(process.env.GLIDE_UI_SHOTS, 'glide-' + label + '.png'),
        (await wc.capturePage()).toPNG(),
      )
  }
  await wait(
    () => output.includes('ready') && win.isVisible() && run('!!document.querySelector("textarea")'),
    'startup',
  )
  await snap('de')
  await click('[data-action=settings]')
  await click('[data-lang=en]')
  await snap('settings')
  await click('[data-action=back]')
  await snap('idle')
  await click('.scope')
  await input('.picker input', name)
  await snap('scope')
  await click('.picker .primary')
  assert.equal(await run('document.querySelector(".scope span").textContent'), name)
  const windowId = xdo('search', '--onlyvisible', '--name', '^' + name + '$')
    .split('\n')
    .at(-1)
  const home = win.getBounds()
  const submit = async () => {
    await input('textarea', 'Click the test button')
    await click('.send')
    await wait(() => globalShortcut.isRegistered('Escape'), 'global Escape')
    await wait(() => xdo('getactivewindow') === windowId, 'GTK focus')
  }
  const stopped = async () => {
    assert.equal(xdo('getactivewindow'), windowId)
    xdo('key', 'Escape')
    await wait(() => run('document.querySelector(".status strong")?.textContent==="Stopped"'), 'halt')
    await wait(() => !globalShortcut.isRegistered('Escape'), 'key release')
    assert.ok(!output.includes('confirmed'))
    await click('.next button:last-child')
  }
  // With the GTK window focused, even a stalled model can be interrupted.
  hold = true
  xdo('mousemove', home.x + 50, home.y + 20)
  await submit()
  await wait(() => {
    const b = win.getBounds()
    return b.x !== home.x || b.y !== home.y
  }, 'cursor clearance')
  await snap('running')
  await stopped()
  await wait(() => win.getBounds().x === home.x && win.getBounds().y === home.y, 'position restore')
  hold = false
  xdo('mousemove', 60, 480)
  await submit()
  await wait(() => run('!!document.querySelector(".approval")'), 'approval')
  await snap('approval')
  await stopped()
  // Place the button beneath Glide, then make sure delivery still hits only GTK.
  xdo('windowmove', windowId, home.x, 0)
  await submit()
  await wait(() => run('!!document.querySelector(".approval")'), 'second approval')
  win.focus()
  await wait(() => win.isFocused(), 'manual approval focus')
  await click('.approval .primary')
  await wait(() => run('!!document.querySelector(".status .success")'), 'verified click')
  assert.equal(output.split('confirmed').length, 2)
  await snap('result')
  console.log(
    'English UI, focus-independent Escape during inference and approval, position restore and foreground click passed.',
  )
}
app.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', async () => {
    let code = 0
    try {
      await test(win)
    } catch (error) {
      code = 1
      console.error(error.message)
      console.error(
        await win.webContents.executeJavaScript('document.querySelector(".workspace")?.innerText'),
      )
    } finally {
      target.kill('SIGKILL')
      app.exit(code)
    }
  })
})

require('../dist/main.cjs')
