import { execFileSync, spawn } from 'node:child_process'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { beginDesktop } from '../src/core/desktop'
import { runCase } from './runner'

// Explicit opt-in. A single physical click is permitted, and only on our unique test button.
export async function nativeTrial() {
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
      const session = await beginDesktop(name, AbortSignal.timeout(5000))
      try {
        return await runCase({
          id: 'native-button',
          expected: 'success',
          optimalSteps: 1,
          create() {
            let requested = false,
              approvals = 0
            return {
              task: 'Klicke einmal auf Test bestätigen.',
              tools: session.tools.filter((t) => ['desktop_snapshot', 'desktop_click'].includes(t.name)),
              async approve(message) {
                return (
                  ++approvals === 1 &&
                  message.startsWith(name + ' · ') &&
                  message.includes('"Test bestätigen" anklicken?')
                )
              },
              async fetch(_, init) {
                const { messages } = JSON.parse(String(init?.body))
                const view = requested ? messages.at(-1).content : messages.at(-2).content
                const ref = view.match(/^\["(@[^"]+:e\d+)","button","Test bestätigen"/m)?.[1]
                if (!requested && ref) {
                  requested = true
                  return Response.json({
                    choices: [
                      {
                        finish_reason: 'tool_calls',
                        message: {
                          tool_calls: [
                            {
                              id: 'one',
                              type: 'function',
                              function: { name: 'desktop_click', arguments: JSON.stringify({ ref }) },
                            },
                          ],
                        },
                      },
                    ],
                  })
                }
                return Response.json({
                  choices: [
                    {
                      finish_reason: 'stop',
                      message: {
                        content: view.includes('Bestätigt')
                          ? 'Bestätigt.'
                          : 'FEHLER: Testfenster unverändert.',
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
                  checks: { callback: achieved },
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
