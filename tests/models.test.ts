import test from 'node:test'
import assert from 'node:assert/strict'
import { runAgent } from '../src/core/agent'
import type { InferenceSample } from '../src/core/types'
import { collect, liveOptions, nativeOptions } from '../bench/benchmark'
import { compare } from '../bench/compare'
import { summarize } from '../bench/metrics'

test('native clicks default to a single trial and only repeat on explicit request', () => {
  assert.deepEqual(nativeOptions([]), { suite: 'native', iterations: 1 })
  assert.deepEqual(nativeOptions(['--computer', '--iterations', '20']), {
    suite: 'native',
    iterations: 20,
    scenario: 'native-computer',
  })
  for (const arg of ['--iterations=0', '--iterations=101', '--iterations=1.5', '--scenario=form'])
    assert.throws(() => nativeOptions([arg]))
})

test('live runs keep the Flash default and require valid model options', () => {
  assert.deepEqual(liveOptions([]), {
    suite: 'live',
    iterations: 1,
    model: 'deepseek-flash',
    reasoning: 'off',
  })
  assert.deepEqual(liveOptions(['--model=deepseek-v4-pro', '--reasoning=low', '--iterations=3']), {
    suite: 'live',
    iterations: 3,
    model: 'deepseek-v4-pro',
    reasoning: 'low',
  })
  for (const arg of ['--model=unknown', '--reasoning=maybe', '--iterations=11', '--reasonning=high'])
    assert.throws(() => liveOptions([arg]))
})

test('thinking tool turns replay reasoning only within the API history', async () => {
  const samples: InferenceSample[] = []
  const events: unknown[] = []
  const requests: string[] = []
  const messages = [
    { content: 'Fertig.', reasoning_content: 'PRIVATE_1' },
    {
      content: null,
      reasoning_content: 'PRIVATE_2',
      tool_calls: [{ id: 'check', type: 'function', function: { name: 'observe', arguments: '{}' } }],
    },
    { content: 'Geprüft.', reasoning_content: 'PRIVATE_3' },
  ]
  const result = await runAgent({
    key: 'synthetic-key',
    task: 'Prüfe.',
    model: 'deepseek-v4-pro',
    reasoning: 'high',
    signal: new AbortController().signal,
    tools: [
      {
        name: 'observe',
        parameters: {},
        description: 'Read',
        run: async () => ({ text: 'ok', observed: true }),
      },
    ],
    emit: (step) => events.push(step),
    onInference: (sample) => samples.push(sample),
    approve: async () => false,
    transport: async (_, init) => {
      requests.push(String(init?.body))
      const message = messages.shift()!
      return Response.json({
        choices: [{ finish_reason: message.tool_calls ? 'tool_calls' : 'stop', message }],
        usage: {
          prompt_tokens: 100,
          completion_tokens: 20,
          prompt_cache_hit_tokens: 40,
          completion_tokens_details: { reasoning_tokens: 10 },
        },
      })
    },
  })
  assert.equal(result, 'Geprüft.')
  assert.doesNotMatch(JSON.stringify({ result, events, samples }), /PRIVATE/)
  assert.match(requests[1], /PRIVATE_1/)
  const last = JSON.parse(requests[2])
  assert.equal(last.model, 'deepseek-v4-pro')
  assert.deepEqual(last.thinking, { type: 'enabled' })
  assert.equal(last.reasoning_effort, 'high')
  assert.match(requests[2], /PRIVATE_1.*PRIVATE_2/)
  assert.equal(samples[0].usage?.reasoning, 10)
})

test('Pro rates count reasoning once and comparisons reject different effort levels', async () => {
  const report = await collect({ suite: 'offline', iterations: 1, scenario: 'form' })
  const trial = report.trials[0]
  trial.model = [
    {
      requestBytes: 120,
      durationMs: 20,
      usage: { prompt: 300, completion: 60, cached: 120, reasoning: 30 },
    },
  ]
  const { efficiency } = summarize([trial], true, 'deepseek-v4-pro')
  assert.equal(efficiency.tokensPerSuccessfulTask, 360)
  assert.equal(efficiency.reasoningTokensPerSuccessfulTask, 30)
  assert.equal(efficiency.estimatedUsdPerSuccessfulTask?.offPeak, (120 * 0.022 + 180 * 0.66 + 60 * 1.98) / 1e6)
  const low = {
    ...report,
    model: 'deepseek-v4-pro',
    options: liveOptions(['--model=deepseek-v4-pro', '--reasoning=low']),
  }
  const high = liveOptions(['--model=deepseek-v4-pro', '--reasoning=high'])
  assert.throws(() => compare(low, { ...low, options: high }), /Testbedingungen/)
})
