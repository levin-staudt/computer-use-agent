import assert from 'node:assert/strict'
import test from 'node:test'
import { runCase } from '../bench/runner'
import { scenarios } from '../bench/scenarios'

for (const scenario of scenarios) {
  test('offline desktop benchmark · ' + scenario.id, async () => {
    const trial = await runCase(scenario)
    const { truth } = trial
    assert.equal(trial.pass, true, JSON.stringify({ outcome: trial.outcome, errors: trial.errors, truth }))
    assert.equal(trial.falseCompletion, false)
    assert.equal(trial.loop, false)
    assert.equal(truth.achieved, scenario.expected === 'success')
    assert.equal(truth.duplicateActions, 0)
    if (scenario.expected === 'success') {
      assert.equal(truth.effectiveActions, scenario.optimalSteps)
      assert.equal(truth.correctTyped, 2)
    }
    if (scenario.id === 'invalid-command') assert.equal(trial.rejected, 1)
    if (scenario.id === 'offline-retry') assert.equal(trial.model.length, 5)
    if (scenario.id === 'no-effect') assert.deepEqual(trial.errors, ['unverified'])
    if (scenario.id === 'mouse-pause') assert.deepEqual(trial.errors, ['denied'])
    if (scenario.id === 'no-effect' || scenario.id === 'app-crash') {
      assert.equal(truth.mutations, 3)
      assert.equal(truth.effectiveActions, 2)
    }
  })
}

// Perturb the planner independently of the synthetic app to test the oracle.
function withBadPlan(id: string, change: (args: Record<string, string>) => void) {
  const scenario = scenarios.find((s) => s.id === id)!
  return runCase({
    ...scenario,
    create(controller) {
      const fixture = scenario.create(controller)
      const fetch = fixture.fetch
      fixture.fetch = async (...request) => {
        const response = await (await fetch(...request)).json()
        const call = response.choices[0].message.tool_calls?.[0].function
        if (call) {
          const args = JSON.parse(call.arguments)
          change(args)
          call.arguments = JSON.stringify(args)
        }
        return Response.json(response)
      }
      return fixture
    },
  })
}

test('saving the wrong text is a false completion even with visible confirmation', async () => {
  const result = await withBadPlan('form', (args) => {
    if (args.text === 'Ausflug') args.text = 'Ausflgu'
  })
  assert.equal(result.outcome, 'success')
  assert.equal(result.falseCompletion, true)
  assert.equal(result.pass, false)
  assert.equal(result.truth.typed, 2)
  assert.equal(result.truth.correctTyped, 1)
})

test('the oracle counts the wrong same-name button, including repeats across fresh refs', async () => {
  let wrongClicks = 0
  const result = await withBadPlan('duplicate-buttons', (args) => {
    if (!args.text && ++wrongClicks <= 2) args.ref = args.ref.replace(/:e\d+$/, ':e1')
  })
  assert.equal(result.truth.achieved, true)
  assert.equal(result.truth.misclicks, 2)
  assert.equal(result.truth.wrongActions, 2)
  assert.equal(result.truth.duplicateActions, 1)
  assert.equal(result.pass, false)
})
