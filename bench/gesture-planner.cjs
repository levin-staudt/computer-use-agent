// Preloaded by test:gestures only. Give the CLI's actual planner process
// offline HTTP replies, and expose its PID to the harness for crash injection.
const assert = require('node:assert/strict')
const cp = require('node:child_process')
const name = process.env.GLIDE_GESTURE_FIXTURE
assert.match(name, /^Glide[0-9a-f]{8}$/)
if (process.env.GLIDE_GESTURE_PLANNER !== '1') {
  const fork = cp.fork
  cp.fork = (file, args, options) => {
    const child = fork(file, args, {
      ...options,
      execArgv: ['--require', __filename],
      env: { ...options.env, GLIDE_GESTURE_FIXTURE: name, GLIDE_GESTURE_PLANNER: '1' },
    })
    process.send({ brain: child.pid })
    return child
  }
} else {
  let turn = 0
  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    const { messages, tools } = JSON.parse(init.body)
    const view = messages.at(-1).role === 'tool' ? messages.at(-1).content : messages.at(-2).content
    const call = (name, args) =>
      Response.json({
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [
                {
                  id: 'tool-' + turn,
                  type: 'function',
                  function: { name, arguments: JSON.stringify(args) },
                },
              ],
            },
          },
        ],
      })
    if (++turn === 1) {
      const row = view.split('\n').find((line) => line.startsWith('["w') && line.includes(name))
      return call('desktop_switch', {
        window: JSON.parse(row)[0],
        goals: [{ label: 'Move the item', kind: 'change' }],
      })
    }
    assert.equal(turn, 2)
    assert.ok(tools.some((t) => t.function.name === 'desktop_drag'))
    assert.ok(tools.some((t) => t.function.name === 'desktop_scroll'))
    assert.ok(tools.some((t) => t.function.name === 'desktop_visual_drag'))
    assert.ok(messages.at(-1).content.some((part) => part.type === 'image_url'))
    assert.ok(view.includes(name))
    const ref = (label) =>
      JSON.parse(
        view.split('\n').find((line) => line.startsWith('["@') && line.includes('"' + label + '"')),
      )[0]
    return call('desktop_drag', { from: ref('Left'), to: ref('Right'), duration: 1800 })
  }
}
