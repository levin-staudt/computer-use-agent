import { Unverified } from '../core/observation'
import { costSchema, type Cost } from '../core/cost'
import { fork } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { z } from 'zod'
import { permitted } from '../core/session'
import type { AgentOptions, Tool } from '../core/types'
import { channel, command, limit, path, step } from './protocol'

export function capabilities(tools: Tool[], vision: boolean, review: boolean) {
  const allowed = permitted(tools).filter(({ name }) => {
    if (name === 'desktop_screenshot') return vision
    if (name.startsWith('desktop_visual_')) return vision && review
    return true
  })
  return new Map(allowed.map((tool) => [tool.name, tool]))
}

type Task = Pick<
  AgentOptions,
  | 'task'
  | 'signal'
  | 'tools'
  | 'emit'
  | 'key'
  | 'model'
  | 'reasoning'
  | 'language'
  | 'initialWindow'
  | 'takeFrame'
  | 'history'
  | 'continuation'
> & { gateway?: string; vision: boolean; cost?: (cost: Cost) => void }

// One isolated planner per model-backed task. Local commands and idle UI
// never spawn a planner. The desktop client is the sole owner of OS actions.
export function plan(task: Task): Promise<string> {
  const { signal, key, gateway = '', vision, takeFrame, tools, emit, cost, ...goal } = task
  signal.throwIfAborted()
  const registry = capabilities(tools, vision, !!gateway)
  const session = randomUUID()
  const token = randomBytes(32).toString('hex')
  const wire = channel(session)
  const failure = () => Error('Verbindung zur Planung unterbrochen.')
  return new Promise((resolve, reject) => {
    const child = fork(join(__dirname, 'brain.cjs'), [], {
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ELECTRON_RUN_AS_NODE: '1', SystemRoot: process.env.SystemRoot },
    })
    let socket: WebSocket | undefined
    let ready = false,
      ended = false,
      sequence = 0
    let active: AbortController | undefined
    let frames: NodeJS.Timeout | undefined
    const timer = setTimeout(() => finish(failure()), 10000)
    function finish(error?: Error, message?: string) {
      if (ended) return
      ended = true
      clearTimeout(timer)
      clearInterval(frames)
      signal.removeEventListener('abort', abort)
      active?.abort()
      socket?.terminate()
      if (child.exitCode === null) child.kill()
      if (error) reject(error)
      else resolve(message!)
    }
    const abort = () => finish(signal.reason ?? failure())
    signal.addEventListener('abort', abort, { once: true })
    child.on('error', () => finish(failure()))
    child.once('exit', () => finish(failure()))
    child.once('message', (raw) => {
      if (ended) return
      const endpoint = z.strictObject({ port: z.int().min(1).max(65535) }).safeParse(raw)
      if (!endpoint.success) return finish(failure())
      const ws = new WebSocket('ws://127.0.0.1:' + endpoint.data.port + path, {
        headers: { Authorization: 'Bearer ' + token },
        maxPayload: limit,
        perMessageDeflate: false,
      })
      socket = ws
      ws.on('error', () => finish(failure()))
      ws.once('close', () => finish(failure()))
      ws.once('open', () =>
        ws.send(
          wire.encode('session.create', {
            ...goal,
            platform: process.platform,
            tools: [...registry.values()].map(({ name, description, parameters }) => ({
              name,
              description,
              parameters,
            })),
          }),
        ),
      )
      ws.on('message', async (raw, binary) => {
        if (ended) return
        try {
          if (binary) throw failure()
          const { type, data } = wire.decode(raw.toString())
          if (!ready) {
            if (type !== 'session.created') throw failure()
            ready = true
            clearTimeout(timer)
            if (vision && takeFrame)
              frames = setInterval(() => {
                if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount || active) return
                const image = takeFrame()
                if (image?.startsWith('data:image/jpeg;base64,'))
                  ws.send(Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'))
              }, 100)
            return
          }
          if (type === 'task.cost') return cost?.(costSchema.parse(data))
          if (type === 'task.progress') return emit(step.parse(data))
          if (type === 'computer.input.cancel') {
            if (data.request === sequence) active?.abort()
            return
          }
          if (active) throw failure()
          if (type === 'task.done') return finish(undefined, z.string().parse(data.message))
          if (type === 'task.error') {
            const message = z.string().parse(data.message)
            return finish(data.unverified === true ? new Unverified(message) : Error(message))
          }
          if (type !== 'computer.input') throw failure()
          const { request, name, args } = command.parse(data)
          const tool = registry.get(name)
          if (!tool || request !== ++sequence) throw failure()
          if (name === 'desktop_scroll' && !('ref' in args) && !(vision && gateway)) throw failure()
          active = new AbortController()
          try {
            if (vision && ['desktop_switch', 'desktop_open'].includes(name)) ws.send(Buffer.alloc(0))
            const result = await tool.run(args, AbortSignal.any([signal, active.signal]))
            if (!ended) ws.send(wire.encode('computer.input.ack', { request, result }))
          } catch (error) {
            if (!ended)
              ws.send(
                wire.encode('computer.input.nack', {
                  request,
                  error: error instanceof Error ? error.message : 'Aktion fehlgeschlagen.',
                }),
              )
          } finally {
            active = undefined
          }
        } catch {
          finish(failure())
        }
      })
    })
    child.send({ key, gateway, token, session })
  })
}
