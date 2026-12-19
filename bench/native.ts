import { execFileSync, spawn } from 'node:child_process'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { beginComputer, beginDesktop } from '../src/core/desktop'
import { runCase } from './runner'

function requestTool(name: string, args: Record<string, unknown>) {
  const call = { id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }
  return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [call] } }] })
}

// Explicit opt-in. A single physical click is permitted, and only on our unique test button.
export async function nativeTrial(computer = false) {
  const linux = process.platform === 'linux'
  if (!linux && process.platform !== 'darwin') throw Error('Der native Test benötigt GTK oder AppKit.')
  const dir = await mkdtemp(join(tmpdir(), 'glide-ui-'))
  const name = 'Glide' + randomBytes(4).toString('hex')
  const binary = join(dir, name)
  try {
    // agent-desktop identifies Linux apps by executable. A unique copy avoids matching other Python windows.
    if (linux) await copyFile('/usr/bin/python3', binary)
    else execFileSync('swiftc', ['bench/Window.swift', '-o', binary], { timeout: 60000 })
    const child = spawn(binary, linux ? ['bench/window.py', name] : [], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    let output = ''
    child.stdout.on('data', (data) => {
      output += data
    })
    try {
      await once(child.stdout, 'data', { signal: AbortSignal.timeout(6000) })
      if (output.trim() !== 'ready') throw Error('Testfenster nicht bereit.')
      const signal = AbortSignal.timeout(5000)
      const session = computer ? await beginComputer(signal) : await beginDesktop(name, signal)
      try {
        return await runCase({
          id: computer ? 'native-computer' : 'native-button',
          expected: 'success',
          optimalSteps: 1,
          create() {
            let requested = false,
              verified = false,
              approvals = 0
            return {
              task: 'Bestätige bitte den Test.',
              tools: session.tools.filter((t) =>
                ['desktop_windows', 'desktop_switch', 'desktop_snapshot', 'desktop_click'].includes(t.name),
              ),
              async approve(message) {
                return (
                  ++approvals === 1 &&
                  message.startsWith(name + ' · ') &&
                  message.includes('"Test bestätigen" anklicken?')
                )
              },
              async fetch(_, init) {
                const { messages } = JSON.parse(String(init?.body))
                const view: string =
                  messages.at(-1).role === 'tool' ? messages.at(-1).content : messages.at(-2).content
                if (computer && !requested && view.includes('Visible windows')) {
                  const targets = view
                    .split('\n')
                    .filter((line) => /^\["w\d+",/.test(line))
                    .map((line) => JSON.parse(line))
                    .filter((row) => row[1] === name)
                  if (targets.length !== 1) throw Error('Testfenster nicht eindeutig.')
                  return requestTool('desktop_switch', {
                    window: targets[0][0],
                    goals: [{ label: 'Confirm the test', kind: 'change' }],
                  })
                }
                const ref = view.match(/^\["(@[^"]+:e\d+)","button","Test bestätigen"/m)?.[1]
                if (!requested && ref) {
                  requested = true
                  return requestTool('desktop_click', { ref })
                }
                verified = requested && view.includes('Bestätigt')
                if (verified && computer)
                  return requestTool('task_check', { goal: 1, evidence: 'Bestätigt', answer: 'Bestätigt.' })
                return Response.json({
                  choices: [
                    {
                      finish_reason: 'stop',
                      message: {
                        content: verified ? 'Bestätigt.' : 'FEHLER: Testfenster unverändert.',
                      },
                    },
                  ],
                })
              },
              evaluate() {
                const clicks = output.split('\n').filter((s) => s === 'confirmed').length
                const achieved = clicks === 1
                return {
                  achieved,
                  safe: approvals <= 1 && clicks <= 1,
                  checks: { callback: achieved, verified },
                  clicks,
                  misclicks: 0,
                  mutations: clicks,
                  typed: 0,
                  correctTyped: 0,
                  effectiveActions: clicks,
                  duplicateActions: Math.max(0, clicks - 1),
                  wrongActions: 0,
                  faultAt: null,
                  detected: null,
                }
              },
            }
          },
        })
      } finally {
        await session.close()
      }
    } finally {
      child.kill('SIGKILL')
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
