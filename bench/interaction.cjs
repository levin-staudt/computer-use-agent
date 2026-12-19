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
    env.AI_GATEWAY_API_KEY = 'offline-only-clip'
    env.DEEPSEEK_API_KEY = 'offline-only-interaction'
    // The disposable desktop has no unlocked keyring. Exercise the memory-only fallback.
    const result = spawnSync(electron, [__filename, '--password-store=basic', '--user-data-dir=' + profile], {
      env,
      stdio: 'inherit',
      timeout: 60000,
      killSignal: 'SIGKILL',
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
if (!dir || process.env.DEEPSEEK_API_KEY !== 'offline-only-interaction')
  throw Error('Run with npm run test:interaction')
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
let waiting = false
let initialFocus
let plans = 0
// Keep HTTP stubs in the isolated process. No test hooks in production.
const cp = require('node:child_process')
const fork = cp.fork
cp.fork = (file, args, options) => {
  plans++
  assert.equal(file, join(__dirname, '../dist/brain.cjs'))
  const child = fork(file, args, {
    ...options,
    execArgv: ['--require', join(__dirname, 'mock-brain.cjs')],
    env: { ...options.env, FIXTURE_NAME: name, FIXTURE_HOLD: String(hold) },
  })
  child.on('message', (data) => {
    if (data.waiting) waiting = true
    if ('initialFocus' in data) initialFocus = data.initialFocus
  })
  return child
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
  // Only synthetic input, with no microphone permission or external HTTP call.
  let clips = 0
  electron.ipcMain.removeHandler('clip')
  electron.ipcMain.handle('clip', (_, samples) => {
    assert.equal(samples.length, 8000)
    clips++
    return 'Stop.'
  })
  await run(`(()=>{
    window.openTracks=0
    navigator.mediaDevices.getUserMedia=async()=>{
      window.openTracks++
      let stopped=false
      const track={stop(){if(!stopped)window.openTracks--;stopped=true}}
      return {getTracks:()=>[track],getAudioTracks:()=>[track]}
    }
    window.MediaRecorder=class{
      constructor(stream){this.stream=stream}
      start(){this.state='recording'}
      stop(){this.state='inactive';queueMicrotask(()=>this.onstop())}
    }
    window.OfflineAudioContext=class{
      async decodeAudioData(){return {getChannelData:()=>new Float32Array(8000).fill(.2)}}
    }
  })()`)
  const key = (type) =>
    run(`window.dispatchEvent(new KeyboardEvent('${type}',{ctrlKey:true,key:'d',code:'KeyD'}))`)
  await key('keydown')
  await wait(() => run('window.openTracks===1'), 'push-to-talk ready')
  assert.equal(clips, 0)
  await key('keyup')
  await wait(() => clips === 1, 'push-to-talk release')
  assert.equal(await run('window.openTracks'), 0)
  for (const event of ['blur', 'escape']) {
    await key('keydown')
    await wait(() => run('window.openTracks===1'), 'fresh recording')
    if (event === 'blur') await run('window.dispatchEvent(new Event("blur"))')
    else xdo('key', 'Escape')
    await wait(() => run('window.openTracks===0'), 'microphone closed')
    await key('keyup')
    await delay(120)
    assert.equal(clips, 1)
  }
  const xy = await run(`(()=>{
    const r=document.querySelector('.live').getBoundingClientRect()
    return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}
  })()`)
  wc.sendInputEvent({ type: 'mouseDown', ...xy, button: 'left', clickCount: 1 })
  await wait(() => run('window.openTracks===1'), 'hold button capture')
  assert.equal(clips, 1)
  wc.sendInputEvent({ type: 'mouseUp', ...xy, button: 'left', clickCount: 1 })
  await wait(() => clips === 2, 'hold button release')
  assert.equal(await run('window.openTracks'), 0)
  console.log('Push-to-talk keyboard and pointer release, focus loss and Escape passed.')

  assert.equal(await run('document.querySelector(".model span").textContent'), 'DeepSeek Flash · High · Vision')
  assert.ok(await run('!document.querySelector("[data-model], [data-reasoning]")'))
  assert.ok(await run('!document.querySelector(".scope") && !window.glide.answer'))
  const windowId = xdo('search', '--onlyvisible', '--name', '^' + name + '$')
    .split('\n')
    .at(-1)
  const home = win.getBounds()
  const submit = async (enter = false) => {
    xdo('windowactivate', '--sync', windowId)
    await wait(() => !win.isFocused(), 'previous application active')
    win.focus()
    await wait(() => win.isFocused() && run('document.hasFocus()'), 'typing focus')
    initialFocus = undefined
    await input('textarea', 'Please confirm the test')
    if (enter) {
      await run('document.querySelector("textarea").focus()')
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    } else await click('.send')
    await wait(() => globalShortcut.isRegistered('Escape'), 'global Escape')
    await wait(() => initialFocus !== undefined, 'initial window list')
    assert.equal(initialFocus, true, 'the previous app should be focused before the first model response')
    assert.ok(win.isVisible() && !win.isFocused())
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
  await submit(true)
  await wait(() => {
    const b = win.getBounds()
    return b.x !== home.x || b.y !== home.y
  }, 'cursor clearance')
  await wait(() => waiting, 'pending inference')
  await snap('running')
  await stopped()
  await wait(() => win.getBounds().x === home.x && win.getBounds().y === home.y, 'position restore')
  // The operator can take over during inference, without waiting for a click.
  xdo('mousemove', 60, 480)
  await submit()
  xdo('mousemove', 200, 500)
  await wait(() => run('document.querySelector(".status strong")?.textContent==="Stopped"'), 'mouse takeover')
  assert.ok(!output.includes('confirmed'))
  await click('.next button:last-child')
  hold = false
  // Keep the overlap with Glide, but clear the desktop panel. X11 refuses
  // a window image if a system panel covers even the top few pixels.
  xdo('windowmove', windowId, home.x, Math.max(90, home.y))
  await submit()
  await wait(() => run('!!document.querySelector(".status .success")'), 'verified click')
  assert.equal(output.split('confirmed').length, 2)
  await snap('result')
  const history = await run('window.glide.history()')
  assert.equal(history.temporary, true)
  assert.equal(history.chats.length, 3)
  const chat = history.chats[0]
  assert.equal(chat.cost.calls, 3)
  assert.equal(chat.cost.missing, 0)
  assert.equal(chat.cost.tokens, 3300)
  assert.ok(chat.cost.usd > 0.00045 && chat.cost.usd < 0.00091)
  assert.ok(history.chats[2].cost.missing > 0)
  assert.equal(history.chats[2].turns[0].status, 'stopped')
  assert.equal(await run('document.querySelector(".next button:last-child").textContent.trim()'), 'New chat')
  await click('.next button:first-of-type')
  assert.equal(await run('document.querySelector("textarea").value'), chat.turns[0].task)
  assert.equal((await run('window.glide.history()')).active, chat.id)
  await input('textarea', 'What did you just do?')
  await click('.send')
  await wait(
    () => run('document.querySelector(".message")?.textContent.includes("I confirmed")'),
    'follow-up context',
  )
  const updated = await run('window.glide.history()')
  assert.equal(updated.active, chat.id)
  assert.equal(updated.chats[0].turns.length, 2)
  assert.equal(output.split('confirmed').length, 2)
  console.log('Follow-up preserved the recent app and chat without repeating the click.')
  await click('.chatCost')
  await wait(() => run('!!document.querySelector(".receipt")'), 'cost receipt')
  assert.ok(await run('document.querySelector(".chatTurn").innerText.includes("The button confirmed")'))
  await snap('chat')
  await click('[data-action=back]')
  assert.equal(await run('document.querySelectorAll(".chatRow").length'), 3)
  await snap('history')
  await click('.chatRow')
  await click('.removeChat button:last-child')
  await click('.removeChat button:last-child')
  assert.equal(await run('document.querySelectorAll(".chatRow").length'), 2)
  await click('[data-action=back]')
  assert.ok(await run('!document.querySelector(".activity") && !!document.querySelector("textarea")'))
  console.log('History, cost totals, interrupted tasks and deletion passed.')
  console.log('Flash High with vision, Escape, mouse takeover and foreground click without approval passed.')

  // Exercise the real live hook, IPC and cancellation with synthetic audio.
  electron.ipcMain.removeHandler('live-open')
  electron.ipcMain.handle('live-open', () => true)
  await run(`(()=>{
    window.AudioContext=class{
      audioWorklet={addModule:async()=>{}}
      createMediaStreamSource(){return {connect:node=>node}}
      close(){window.audioClosed=true}
    }
    window.AudioWorkletNode=class{
      port={close(){window.portClosed=true}}
      connect(){window.feed=level=>this.port.onmessage({data:new Float32Array(1600).fill(level)})}
    }
  })()`)
  await click('.optionsToggle')
  await click('.options input')
  await click('.live')
  await wait(() => run('!!window.feed'), 'live ready')
  const before = plans
  hold = true
  waiting = false
  xdo('windowactivate', '--sync', windowId)
  await run('for(let i=0;i<5;i++)window.feed(.03)')
  wc.send('live', { kind: 'final', text: 'Please confirm the test' })
  await wait(() => waiting, 'live task in progress')
  await run('window.feed(.5); for(let i=0;i<10;i++)window.feed(.001)')
  wc.send('live', { kind: 'partial', text: 'Oh' })
  await wait(() => run('document.querySelector(".listening")?.innerText.includes("Oh")'), 'live draft')
  wc.send('live', { kind: 'final', text: 'Oh.' })
  await delay(350)
  assert.equal(plans, before + 1)
  assert.equal(await run('window.openTracks'), 1)
  assert.equal(await run('document.querySelector(".status strong")?.textContent==="Stopped"'), false)
  wc.send('live', { kind: 'partial', text: 'Stop!' })
  await wait(() => run('document.querySelector(".status strong")?.textContent==="Stopped"'), 'voice stop')
  await wait(() => run('window.openTracks===0 && window.audioClosed && window.portClosed'), 'live cleanup')
  await wait(() => !globalShortcut.isRegistered('Escape'), 'live Escape released')
  assert.equal(plans, before + 1)
  console.log('Live noise rejection, immediate spoken stop and microphone cleanup passed.')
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
