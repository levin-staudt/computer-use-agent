import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import type { Args, Tool } from './types'

type Invoke = (argv: string[], signal: AbortSignal, input?: string) => Promise<Args>

export interface Marker {
  x: number
  y: number
  width: number
  height: number
  label: string
}
type Guide = (marker: Marker) => void | Promise<void>

// Invoke the native executable directly. The npm launcher may spawn a second
// process, costing a Node startup and complicating cancellation.
function nativeCommand() {
  const local = createRequire(typeof __filename === 'string' ? __filename : process.argv[1])
  const dir = dirname(local.resolve('agent-desktop/package.json')).replace(
    /\.asar([/\\])/,
    '.asar.unpacked$1',
  )
  const suffix = process.platform + '-' + process.arch
  const binary = join(dir, 'bin', 'agent-desktop-' + suffix + (process.platform === 'win32' ? '.exe' : ''))
  const env: NodeJS.ProcessEnv = {}
  for (const name of [
    'HOME',
    'USER',
    'PATH',
    'LANG',
    'TMPDIR',
    'TMP',
    'TEMP',
    'USERPROFILE',
    'SystemRoot',
    'APPDATA',
    'LOCALAPPDATA',
    'DISPLAY',
    'WAYLAND_DISPLAY',
    'XAUTHORITY',
    'DBUS_SESSION_BUS_ADDRESS',
    'XDG_RUNTIME_DIR',
    'XDG_SESSION_TYPE',
    'XDG_CURRENT_DESKTOP',
    'XDG_STATE_HOME',
    'XDG_CONFIG_HOME',
  ]) {
    if (process.env[name]) env[name] = process.env[name]
  }
  if (process.platform === 'darwin') {
    env.AGENT_DESKTOP_MACOS_HELPER_PATH = join(dir, 'bin', 'agent-desktop-macos-helper-' + suffix)
  }
  return { binary, env }
}

const errors: Record<string, string> = {
  PERM_DENIED: 'Berechtigung fehlt. Bitte die Bedienungshilfen und ggf. Bildschirmaufnahme prüfen.',
  AMBIGUOUS_TARGET: 'Mehrere mögliche Ziele. Bitte nur ein Fenster der gewählten App offen lassen.',
  STALE_REF: 'Ansicht geändert. Bitte neu einlesen.',
  APP_NOT_FOUND: 'Bitte die App öffnen und ihren genauen Namen prüfen.',
  WINDOW_NOT_FOUND: 'Kein Fenster gefunden. Bitte die App öffnen.',
  PLATFORM_NOT_SUPPORTED: 'Diese Aktion ist auf diesem Desktop nicht verfügbar.',
}

const invoke: Invoke = async (argv, signal, input) => {
  signal.throwIfAborted()
  const { binary, env } = nativeCommand()
  return new Promise((resolve, reject) => {
    const group = process.platform !== 'win32'
    const child = spawn(binary, argv, {
      env,
      detached: group,
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    let stopped = false
    const stop = (error: Error) => {
      if (stopped) return
      stopped = true
      if (child.pid && child.exitCode == null && child.signalCode == null) {
        try {
          if (group) process.kill(-child.pid, 'SIGKILL')
          else child.kill('SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
      }
      reject(error)
    }
    const timer = setTimeout(() => stop(new Error('Zeitlimit für die Desktop-Aktion erreicht.')), 12_000)
    const abort = () => stop(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    const chunks: Buffer[] = []
    let size = 0
    const maxBytes = argv[0] === 'screenshot' ? 8 * 1024 * 1024 : 2 * 1024 * 1024
    child.stdout.on('data', (data: Buffer) => {
      size += data.length
      if (size > maxBytes) stop(new Error('Fensterinhalt zu groß. Bitte das Fenster verkleinern.'))
      else chunks.push(data)
    })
    child.on('error', () => stop(new Error('agent-desktop konnte nicht gestartet werden.')))
    // An early CLI refusal may close the pipe before reading the value.
    child.stdin.on('error', () => stop(new Error('Eingabe konnte nicht übermittelt werden.')))
    child.stdin.end(input)
    child.on('close', (code) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      if (stopped) return
      try {
        const response = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (code === 0 && response.ok === true && response.command === argv[0] && response.data) {
          resolve(response.data)
          return
        }
        const reason = response.error?.code
        if (typeof reason === 'string' && /^[A-Z_]{1,60}$/.test(reason)) {
          reject(new Error(errors[reason] ?? 'Desktop-Aktion fehlgeschlagen (' + reason + ').'))
          return
        }
      } catch {
        /* Never send raw stdout, stderr or private CLI diagnostics to the model. */
      }
      reject(new Error('Keine gültige Antwort von agent-desktop.'))
    })
  })
}

export async function desktopStatus(run: Invoke = invoke): Promise<string> {
  try {
    const result = await run(['permissions'], new AbortController().signal)
    const state = z.object({ state: z.string() }).parse(result.accessibility).state
    if (state === 'denied') return 'Bedienungshilfen in den Systemeinstellungen erlauben'
    if (state === 'granted' || state === 'not_required') return 'Desktop-Steuerung bereit'
    return 'Desktop-Berechtigung ungeklärt'
  } catch {
    return 'agent-desktop nicht erreichbar'
  }
}

const appName = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[^-\/\\\p{C}][^\/\\\p{C}]*$/u)
const ref = z.string().regex(/^@[a-zA-Z0-9_-]{3,64}:e[1-9]\d{0,9}$/)
const value = z
  .string()
  .max(4096)
  .refine((v) => !v.includes('\0'))
const click = z.strictObject({ ref })
const setValue = z.strictObject({ ref, value })
const snapshot = z.strictObject({ includeText: z.boolean().optional() })
const empty = z.strictObject({})
const point = z.strictObject({
  ref,
  label: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u),
})
const liveBounds = z.object({
  live: z.literal(true),
  property: z.literal('bounds'),
  ref,
  value: z.object({
    x: z.number().min(-100000).max(100000),
    y: z.number().min(-100000).max(100000),
    width: z.number().positive().max(32768),
    height: z.number().positive().max(32768),
  }),
})
const node = z.object({
  role: z.string(),
  ref_id: z.string().optional(),
  name: z.string().optional(),
  value: z.string().optional(),
  states: z.array(z.string()).default([]),
  available_actions: z.array(z.string()).default([]),
  children: z.array(z.unknown()).default([]),
})

function summarize(data: Args, app: string, refs: Map<string, string>) {
  const result = z
    .object({
      app: z.string(),
      snapshot_id: z.string(),
      complete: z.boolean(),
      tree: z.unknown(),
    })
    .parse(data)
  const normalize = (s: string) =>
    s
      .normalize()
      .toLowerCase()
      .replace(/\.exe$/, '')
  if (normalize(result.app) !== normalize(app)) throw new Error('Ziel-App stimmt nicht überein.')
  const rows: string[] = []
  let length = 0
  let truncated = !result.complete
  function visit(raw: unknown) {
    if (length >= 10000) {
      truncated = true
      return
    }
    const n = node.parse(raw)
    if (/password|secure|protected|passwort/i.test([n.role, n.name, ...n.states].join(' '))) return
    const id = n.ref_id
    if (id && (!ref.safeParse(id).success || !id.startsWith('@' + result.snapshot_id + ':e'))) {
      throw new Error('Ungültiger Elementverweis.')
    }
    if (id || n.name || n.value) {
      const row = JSON.stringify([
        id,
        n.role,
        n.name?.slice(0, 120),
        n.value?.slice(0, 600),
        ...n.states,
        ...n.available_actions,
      ])
      if (id) refs.set(id, n.role + ' ' + JSON.stringify(n.name?.slice(0, 120) ?? id))
      rows.push(row)
      length += row.length
    }
    n.children.forEach(visit)
  }
  visit(result.tree)
  return [
    app + (truncated ? ' (Ausschnitt)' : ''),
    '[ref, Rolle, Name, Wert, Zustände/Aktionen]',
    ...rows,
  ].join('\n')
}

function parameters(properties: Args, required: string[] = []) {
  return { type: 'object', properties, required, additionalProperties: false }
}

// One fresh adapter per run. Only refs returned to this agent for its most
// recent observation can be used, even if the native CLI caches older refs.
export function desktopTools(target: string, run: Invoke = invoke, guide?: Guide): Tool[] {
  const parsed = appName.safeParse(target)
  if (!parsed.success) throw new Error('Bitte einen gültigen App-Namen eingeben.')
  const app = parsed.data
  let refs = new Map<string, string>()
  let last: { state: string; includeText: boolean } | undefined
  async function observe(includeText: boolean, signal: AbortSignal) {
    refs.clear()
    const data = await run(['snapshot', '--app', app, '--compact', ...(includeText ? [] : ['-i'])], signal)
    signal.throwIfAborted()
    const next = new Map<string, string>()
    const text = summarize(data, app, next)
    refs = next
    // Snapshot IDs are fresh on every call, even when the controls have not changed.
    last = { state: text.replace(/^\["@[^"]+:e\d+",/gm, '['), includeText }
    return { text, observed: true }
  }
  function lookup(id: string) {
    const label = refs.get(id)
    if (!label) throw new Error('Unbekannter oder veralteter Verweis. Bitte Fenster neu einlesen.')
    return label
  }
  function mutation(write: boolean): Tool {
    const parse = (args: Args) => (write ? setValue.parse(args) : { ...click.parse(args), value: undefined })
    const field = { ref: { type: 'string', description: 'Exact ref from the latest desktop_snapshot' } }
    return {
      name: write ? 'desktop_set_value' : 'desktop_click',
      description: write ? 'Replace the value of an editable control in ' + app : 'Click a control in ' + app,
      parameters: write
        ? parameters({ ...field, value: { type: 'string', maxLength: 4096 } }, ['ref', 'value'])
        : parameters(field, ['ref']),
      approval(args) {
        const { ref, value } = parse(args)
        const label = lookup(ref)
        return (
          app + ' · ' + label + (write ? ' durch ' + JSON.stringify(value) + ' ersetzen?' : ' anklicken?')
        )
      },
      async run(args, signal) {
        const { ref, value } = parse(args)
        lookup(ref)
        refs.clear()
        await run(write ? ['set-value', ref, '--stdin'] : ['click', ref], signal, value)
        return { text: 'Aktion ausgeführt. Ergebnis im neuen Fensterzustand prüfen.' }
      },
    }
  }
  const tools: Tool[] = [
    {
      name: 'desktop_snapshot',
      description:
        'Read the open ' +
        app +
        ' window. Use includeText to include static text. Refs expire after any mutation or new snapshot.',
      parameters: parameters({ includeText: { type: 'boolean' } }),
      async run(args, signal) {
        const { includeText } = snapshot.parse(args)
        return observe(includeText ?? false, signal)
      },
    },
    {
      name: 'desktop_wait_for_change',
      description:
        'Wait briefly for a pending UI change in ' +
        app +
        '. Returns a fresh snapshot with new refs. Do not loop on a timeout.',
      parameters: parameters({}),
      async run(args, signal) {
        empty.parse(args)
        const baseline = last
        if (!baseline) return observe(true, signal)
        const until = performance.now() + 3000
        let current
        do {
          await delay(350, undefined, { signal })
          current = await observe(baseline.includeText, signal)
          if (last?.state !== baseline.state) return current
        } while (performance.now() < until)
        return { ...current, text: 'Keine Änderung erkannt.\n' + current.text }
      },
    },
    mutation(false),
    mutation(true),
    {
      name: 'desktop_screenshot',
      description:
        'Read one window of ' +
        app +
        ' visually if accessibility text is insufficient. Requires explicit permission.',
      parameters: parameters({}),
      approval: () => 'Ein Fenster von ' + app + ' als Bild an DeepSeek senden?',
      async run(args, signal) {
        empty.parse(args)
        const result = await run(['screenshot', '--app', app], signal)
        if (
          result.format !== 'png' ||
          typeof result.data !== 'string' ||
          !result.data.startsWith('iVBORw0KGgo')
        ) {
          throw new Error('Kein PNG-Fensterbild verfügbar.')
        }
        return {
          text: 'Fensterbild von ' + app,
          image: 'data:image/png;base64,' + result.data,
          observed: true,
        }
      },
    },
  ]
  if (guide) {
    tools.push({
      name: 'desktop_point',
      description:
        'Show a temporary pointer on a visible element in ' +
        app +
        ' without clicking or changing it. Use a short German instruction.',
      parameters: parameters(
        {
          ref: { type: 'string', description: 'Current desktop_snapshot element ref' },
          label: { type: 'string', minLength: 1, maxLength: 64 },
        },
        ['ref', 'label'],
      ),
      async run(args, signal) {
        const { ref: id, label } = point.parse(args)
        lookup(id)
        const bounds = liveBounds.safeParse(await run(['get', id, '--property', 'bounds'], signal))
        if (!bounds.success || bounds.data.ref !== id) {
          throw new Error(
            'Das Element hat keine aktuelle Bildschirmposition. Bitte beschreibe den Weg im Text.',
          )
        }
        signal.throwIfAborted()
        lookup(id)
        await guide({ ...bounds.data.value, label })
        return { text: 'Element markiert. Keine Eingabe ausgeführt.', observed: true }
      },
    })
  }
  return tools
}

// Give every task a separate ref namespace and show the CLI's cursor where supported.
// The model cannot opt into tracing, swap sessions, or change the selected app.
export async function beginDesktop(target: string, signal: AbortSignal, run: Invoke = invoke, guide?: Guide) {
  if (!appName.safeParse(target).success) throw new Error('Ungültiger App-Name.')
  const session = await run(['session', 'start', '--no-trace', '--cursor', '--name', 'Glide'], signal)
  const id = session.session_id
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,120}$/.test(id))
    throw new Error('Desktop-Sitzung ungültig.')
  let ended = false
  return {
    tools: desktopTools(
      target,
      (argv, stop, input) => {
        if (ended) throw new Error('Desktop-Sitzung beendet.')
        return run([...argv, '--session', id], stop, input)
      },
      guide,
    ),
    async close() {
      if (ended) return
      ended = true
      await run(['session', 'end', id], AbortSignal.timeout(2500))
    },
  }
}

// These names are for the local picker only. Never include a process list in a model request.
export async function listTargets(run: Invoke = invoke) {
  try {
    const data = await run(['list-apps'], AbortSignal.timeout(4000))
    const { apps } = z
      .object({
        apps: z.array(
          z.object({
            name: z.string().optional(),
            presentation: z.string().nullish(),
            pid: z.number().optional(),
          }),
        ),
      })
      .parse(data)
    const visible = apps
      .filter((item) => item.pid !== process.pid && item.presentation !== 'background')
      .map((item) => item.name?.trim())
      .filter((name): name is string => !!name && appName.safeParse(name).success)
    return [...new Set(visible)].sort((a, b) => a.localeCompare(b)).slice(0, 100)
  } catch {
    return []
  }
}
