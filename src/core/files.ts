import { constants } from 'node:fs'
import { lstat, mkdir, open, opendir, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import type { Tool } from './types'

const PAGE = 12_000
const MAX_TEXT = 1_048_576
const MAX_PDF = 12 * MAX_TEXT
const textExtension = /\.(txt|csv|tsv|md|log|json)$/i
class FileError extends Error {}

function validName(name: string) {
  return (
    name.length > 0 &&
    name.trim() === name &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *([.]|$)/i.test(name) &&
    Buffer.byteLength(name) <= 240
  )
}

const pathSchema = z.string().min(1).max(512).describe('Relative workspace path with / separators')

// The root is private to the app. Never follow links, even inside the workspace.
async function locate(root: string, path: string, create = false) {
  const parts = path === '.' ? [] : path.split('/')
  if (parts.length > 16 || !parts.every(validName) || (create && !parts.length))
    throw new FileError('Nur relative Pfade im Arbeitsordner ohne versteckte Namen sind zulässig.')
  const base = await realpath(root)
  if (!(await lstat(root)).isDirectory()) throw new FileError('Ungültiger Arbeitsordner.')
  let current = base
  for (const [i, name] of parts.entries()) {
    current = join(current, name)
    const last = i === parts.length - 1
    if (last && create) break
    const info = await lstat(current)
    if (!info.isDirectory() && !(last && info.isFile() && info.nlink === 1))
      throw new FileError('Verknüpfungen und Spezialdateien sind gesperrt.')
  }
  return current
}

async function readBytes(root: string, path: string, limit: number, signal: AbortSignal) {
  const file = await locate(root, path)
  signal.throwIfAborted()
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.nlink !== 1) throw new FileError('Keine reguläre Datei.')
    if (stat.size > limit) throw new FileError('Die Datei überschreitet das Größenlimit.')
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < stat.size) {
      signal.throwIfAborted()
      const { bytesRead } = await handle.read(bytes, offset, stat.size - offset, offset)
      if (!bytesRead) throw new FileError('Datei während des Lesens geändert.')
      offset += bytesRead
    }
    return bytes
  } finally {
    await handle.close()
  }
}

// Never parse potentially expensive PDFs on Electron's main thread. The worker
// receives bytes, never a path/URL, and exits after extracting one page.
async function pdfPage(bytes: Buffer, page: number, signal: AbortSignal) {
  if (bytes.toString('ascii', 0, 5) !== '%PDF-') throw new FileError('Kein PDF-Dokument.')
  const pkg = createRequire(typeof __filename === 'string' ? __filename : resolve('package.json'))
  const url = pathToFileURL(pkg.resolve('unpdf')).href
  signal.throwIfAborted()
  const worker = new Worker(
    `
    const { parentPort, workerData: { url, bytes, page, limit } } = require('node:worker_threads')
    import(url).then(async ({ extractText }) => {
      const { totalPages, text } = await extractText(bytes, { pages: [page], mergePages: true })
      if (page > totalPages) throw Error()
      parentPort.postMessage({ totalPages, content: text.slice(0, limit), truncated: text.length > limit })
    }).catch(() => parentPort.postMessage(null))
  `,
    {
      eval: true,
      execArgv: [],
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: 128 },
      workerData: { url, bytes, page, limit: PAGE },
    },
  )
  const timeout = AbortSignal.timeout(10_000)
  const stop = AbortSignal.any([signal, timeout])
  const fail = new FileError('PDF-Seite nicht lesbar. Bitte Seitenzahl und PDF prüfen.')
  try {
    return await new Promise<{ totalPages: number; content: string; truncated: boolean }>((ok, reject) => {
      worker.once('message', (data) => (data ? ok(data) : reject(fail)))
      worker.once('error', () => reject(fail))
      worker.once('exit', () => reject(fail))
      stop.addEventListener('abort', () => reject(new FileError('PDF-Lesezeit überschritten.')), {
        once: true,
      })
    })
  } finally {
    await worker.terminate()
  }
}

function tool<T extends z.ZodObject>(
  name: string,
  description: string,
  schema: T,
  execute: (args: z.infer<T>, signal: AbortSignal) => Promise<object>,
): Tool {
  return {
    name,
    description,
    parameters: z.toJSONSchema(schema),
    async run(args, signal) {
      signal.throwIfAborted()
      const parsed = schema.safeParse(args)
      if (!parsed.success) throw new FileError('Ungültige Parameter für das Dateiwerkzeug.')
      try {
        const result = await execute(parsed.data, signal)
        signal.throwIfAborted()
        return { observed: true, text: JSON.stringify(result) }
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof FileError) throw error
        const code = (error as NodeJS.ErrnoException).code
        if (code === 'EEXIST')
          throw new FileError('Der Name ist bereits vergeben. Überschreiben ist gesperrt.')
        if (code === 'ENOENT') throw new FileError('Datei oder übergeordneter Ordner fehlt.')
        throw new FileError('Zugriff fehlgeschlagen. Prüfe Dateityp und Pfad im Arbeitsordner.')
      }
    },
  }
}

export function fileTools(root: string): Tool[] {
  return [
    tool(
      'list_files',
      'List a workspace folder (default "."). Up to 200 visible entries.',
      z.strictObject({ path: pathSchema.optional() }),
      async ({ path = '.' }, signal) => {
        const dir = await opendir(await locate(root, path))
        const entries: { name: string; type: string }[] = []
        let scanned = 0
        let remaining = PAGE
        let truncated = false
        for await (const item of dir) {
          signal.throwIfAborted()
          if (++scanned > 1000 || entries.length >= 200) {
            truncated = true
            break
          }
          if (!validName(item.name) || !(item.isDirectory() || item.isFile())) continue
          remaining -= item.name.length + 32
          if (remaining < 0) {
            truncated = true
            break
          }
          entries.push({ name: item.name, type: item.isDirectory() ? 'folder' : 'file' })
        }
        return { path, entries, truncated }
      },
    ),
    tool(
      'read_file',
      'Read UTF-8 text or CSV (max 1 MiB). Continue at nextOffset when present.',
      z.strictObject({ path: pathSchema, offset: z.number().int().min(0).optional() }),
      async ({ path, offset = 0 }, signal) => {
        const bytes = await readBytes(root, path, MAX_TEXT, signal)
        if (bytes.includes(0)) throw new FileError('Binärdatei statt UTF-8-Text.')
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        if (offset > text.length) throw new FileError('Startposition liegt hinter dem Textende.')
        let end = offset + PAGE
        if (/[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--
        return {
          path,
          offset,
          content: text.slice(offset, end),
          nextOffset: end < text.length ? end : undefined,
        }
      },
    ),
    tool(
      'read_pdf',
      'Extract text from one PDF page (default 1, max 12 MiB, no OCR).',
      z.strictObject({ path: pathSchema, page: z.number().int().positive().optional() }),
      async ({ path, page = 1 }, signal) => {
        const bytes = await readBytes(root, path, MAX_PDF, signal)
        return { path, page, ...(await pdfPage(bytes, page, signal)) }
      },
    ),
    tool(
      'create_folder',
      'Create one new folder in an existing parent. Verifies existence after creation.',
      z.strictObject({ path: pathSchema }),
      async ({ path }, signal) => {
        const folder = await locate(root, path, true)
        signal.throwIfAborted()
        await mkdir(folder, { mode: 0o700 })
        if (!(await lstat(folder)).isDirectory()) throw new FileError('Ordner konnte nicht bestätigt werden.')
        return { path, created: true, verified: true }
      },
    ),
    tool(
      'create_file',
      'Create a new UTF-8 file (.txt, .csv, .tsv, .md, .log, .json). Existing parent required. Reads back and verifies exact bytes. Never overwrites.',
      z.strictObject({ path: pathSchema, content: z.string().max(MAX_TEXT) }),
      async ({ path, content }, signal) => {
        if (!textExtension.test(path) || content.includes('\0') || Buffer.byteLength(content) > MAX_TEXT)
          throw new FileError('Nur Textdateien mit erlaubter Endung bis 1 MiB.')
        const file = await locate(root, path, true)
        signal.throwIfAborted()
        const handle = await open(file, 'wx', 0o600)
        const bytes = Buffer.from(content)
        try {
          await handle.writeFile(bytes)
        } finally {
          await handle.close()
        }
        const check = await readBytes(root, path, MAX_TEXT, signal)
        if (!check.equals(bytes)) throw new FileError('Dateiinhalt weicht nach dem Speichern ab.')
        return { path, created: true, verified: true }
      },
    ),
  ]
}
