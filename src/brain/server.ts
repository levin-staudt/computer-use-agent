import { Unverified } from '../core/observation'
import { WebSocketServer, WebSocket } from 'ws'
import { z } from 'zod'
import { channel, config, limit, path } from './protocol'
import { runAgent } from '../core/agent'
import { Meter } from '../core/cost'
import { reviewer } from '../core/decisions'
import type { Tool, ToolResult } from '../core/types'

// Boot only over our parent's private IPC channel. Neither the command line
// nor the WebSocket protocol carries provider keys.
if (!process.send) throw Error('Missing client')
process.once('disconnect', () => process.exit())
process.once('message', (raw) => {
  const { key, gateway, token, session } = z
    .strictObject({
      key: z.string(),
      gateway: z.string(),
      token: z.string().length(64),
      session: z.string(),
    })
    .parse(raw)
  let connected = false
  const server = new WebSocketServer({
    host: '127.0.0.1',
    port: 0,
    path,
    maxPayload: limit,
    perMessageDeflate: false,
    verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) =>
      !connected && !req.headers.origin && req.headers.authorization === 'Bearer ' + token,
  })
  server.once('listening', () => {
    const address = server.address()
    if (typeof address !== 'object' || !address) process.exit(1)
    process.send!({ port: address.port })
  })
  server.on('connection', (socket) => {
    if (connected) return socket.terminate()
    connected = true
    server.close()
    const wire = channel(session)
    const stop = new AbortController()
    const { signal } = stop
    const shutdown = () => {
      stop.abort()
      socket.terminate()
    }
    socket.once('close', () => {
      stop.abort()
      process.exit()
    })
    socket.once('error', shutdown)
    let started = false,
      sequence = 0
    let frame: string | undefined
    let pending:
      | { request: number; resolve: (value: ToolResult) => void; reject: (error: Error) => void }
      | undefined
    const proxy = (descriptor: z.infer<typeof config>['tools'][number]): Tool => ({
      ...descriptor,
      approval: descriptor.name === 'desktop_screenshot' ? () => 'Fensterbild' : undefined,
      async run(args, action) {
        action.throwIfAborted()
        if (pending) throw Error('Busy')
        const request = ++sequence
        const cancel = () => {
          if (socket.readyState === WebSocket.OPEN)
            socket.send(wire.encode('computer.input.cancel', { request }))
        }
        action.addEventListener('abort', cancel, { once: true })
        try {
          return await new Promise<ToolResult>((resolve, reject) => {
            pending = { request, resolve, reject }
            socket.send(wire.encode('computer.input', { request, name: descriptor.name, args }))
          })
        } finally {
          action.removeEventListener('abort', cancel)
          pending = undefined
        }
      },
    })
    socket.on('message', (raw, binary) => {
      try {
        if (binary) {
          if (!started || !Buffer.isBuffer(raw) || raw.length > 4 * 1024 * 1024) return shutdown()
          frame = raw.length ? 'data:image/jpeg;base64,' + raw.toString('base64') : undefined
          return
        }
        const { type, data } = wire.decode(raw.toString())
        if (!started && type === 'session.create') {
          const options = config.parse(data)
          if (options.platform !== process.platform) return shutdown()
          started = true
          socket.send(wire.encode('session.created', {}))
          let startedAt = 0
          const meter = new Meter((cost) => {
            if (socket.readyState === WebSocket.OPEN) socket.send(wire.encode('task.cost', cost))
          })
          void runAgent({
            onInferenceStart() {
              startedAt = Date.now()
              meter.begin()
            },
            onInference: ({ usage }) => meter.inference(options.model, usage, startedAt),
            ...options,
            key,
            signal,
            tools: options.tools.map(proxy),
            review: gateway ? reviewer(gateway, options.task, signal, meter, options.continuation) : undefined,
            approve: async () => true,
            emit: (progress) => socket.send(wire.encode('task.progress', progress)),
            takeFrame() {
              const current = frame
              frame = undefined
              return current
            },
          }).then(
            (message) => socket.send(wire.encode('task.done', { message })),
            (error) =>
              socket.send(
                wire.encode('task.error', {
                  unverified: error instanceof Unverified,
                  message: error instanceof Error ? error.message : 'Auftrag fehlgeschlagen.',
                }),
              ),
          )
          return
        }
        if (!pending || data.request !== pending.request) return shutdown()
        if (type === 'computer.input.nack') pending.reject(Error(z.string().parse(data.error)))
        else if (type === 'computer.input.ack')
          pending.resolve(
            z
              .strictObject({
                text: z.string(),
                observed: z.boolean().optional(),
                image: z.string().optional(),
                selectedApp: z.string().optional(),
              })
              .parse(data.result),
          )
        else shutdown()
      } catch {
        shutdown()
      }
    })
  })
})
