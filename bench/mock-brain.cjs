// Loaded only by the Boat interaction harness inside the real brain process.
const assert = require('node:assert/strict')
const name = process.env.FIXTURE_NAME
const hold = process.env.FIXTURE_HOLD === 'true'
process.once('message', (credentials) => {
  assert.deepEqual(Object.keys(credentials).sort(), ['key', 'session', 'token'])
})
globalThis.fetch = async (url, init) => {
  assert.equal(url, 'https://api.deepseek.com/chat/completions')
  const usage = { prompt_tokens: 1000, prompt_cache_hit_tokens: 400, completion_tokens: 100 }
  const { messages, model, thinking, reasoning_effort } = JSON.parse(init.body)
  assert.equal(model, 'deepseek-flash')
  assert.equal(thinking.type, 'enabled')
  assert.equal(reasoning_effort, 'high')
  const data = messages.at(-1).role === 'tool' ? messages.at(-1).content : messages.at(-2).content
  if (messages.at(-1).content === 'What did you just do?') {
    assert.ok(messages.some((m) => m.role === 'user' && m.content === 'Please confirm the test'))
    assert.ok(messages.some((m) => m.role === 'assistant' && m.content === 'The button confirmed the click.'))
    const context = messages.find((m) => m.content?.includes('Letztes bestätigtes Fenster'))
    const hint = JSON.parse(context.content.split('\n')[1])
    assert.equal(hint.app, name)
    assert.ok(data.includes(JSON.stringify([hint.window, name]).slice(0, -1)))
    return Response.json({
      usage,
      choices: [{ message: { content: 'ANSWER: I confirmed the test.' }, finish_reason: 'stop' }],
    })
  }
  if (data.includes('Visible windows')) {
    const row = data.split('\n').find((line) => line.startsWith('["w') && line.includes(name))
    assert.ok(row)
    process.send({ initialFocus: JSON.parse(row)[3] })
    const message = {
      tool_calls: [
        {
          id: 'switch',
          type: 'function',
          function: {
            name: 'desktop_switch',
            arguments: JSON.stringify({
              window: JSON.parse(row)[0],
              goals: [{ label: 'Confirm the test', kind: 'change' }],
            }),
          },
        },
      ],
    }
    return Response.json({ usage, choices: [{ message, finish_reason: 'tool_calls' }] })
  }
  assert.ok(messages.at(-1).content.some((part) => part.type === 'image_url'), 'Expected a current frame')
  if (hold) {
    process.send({ waiting: true })
    return new Promise((_, reject) =>
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }),
    )
  }
  const ref = data.match(/^\["(@[^"]+:e\d+)","button","Test bestätigen"/m)?.[1]
  assert.ok(data.includes(name), data)
  const message = data.includes('Bestätigt')
    ? {
        tool_calls: [
          {
            id: 'check',
            type: 'function',
            function: {
              name: 'task_check',
              arguments: JSON.stringify({
                goal: 1,
                evidence: 'Bestätigt',
                answer: 'The button confirmed the click.',
              }),
            },
          },
        ],
      }
    : {
        tool_calls: [
          {
            id: 'one',
            type: 'function',
            function: { name: 'desktop_click', arguments: JSON.stringify({ ref }) },
          },
        ],
      }
  return Response.json({
    usage,
    choices: [{ message, finish_reason: message.content ? 'stop' : 'tool_calls' }],
  })
}
