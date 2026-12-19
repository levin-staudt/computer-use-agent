import { app, safeStorage } from 'electron'
import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'

const keyPath = (gateway: boolean) =>
  path.join(app.getPath('userData'), gateway ? 'gateway.enc' : 'deepseek.enc')

export async function saveKey(value: string, gateway = false) {
  const key = value.trim()
  if (!/^\S{12,512}$/.test(key)) throw new Error('Ungültiger API-Schlüssel.')
  await requireEncryption()
  const encrypted = await safeStorage.encryptStringAsync(key)
  await mkdir(path.dirname(keyPath(gateway)), { recursive: true, mode: 0o700 })
  const temp = keyPath(gateway) + '.tmp'
  await writeFile(temp, encrypted, { mode: 0o600 })
  await rename(temp, keyPath(gateway))
}

export async function getKey(gateway = false): Promise<string> {
  const override = (gateway ? process.env.AI_GATEWAY_API_KEY : process.env.DEEPSEEK_API_KEY)?.trim()
  if (override) return override
  try {
    return (await safeStorage.decryptStringAsync(await readFile(keyPath(gateway)))).result
  } catch {
    return ''
  }
}

export const forgetKey = (gateway = false) => rm(keyPath(gateway), { force: true })

export async function importKey(gateway = false) {
  let value = ''
  for await (const chunk of process.stdin) value += chunk
  await saveKey(value, gateway)
  if ((await getKey(gateway)) !== value.trim()) throw new Error('Schlüsselprüfung fehlgeschlagen.')
  console.log('Encrypted credential saved and verified.')
}

const archivePath = () => path.join(app.getPath('userData'), 'chats-v1.enc')

async function requireEncryption() {
  if (
    !(await safeStorage.isAsyncEncryptionAvailable()) ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  )
    throw Error('Kein sicherer Schlüsselspeicher verfügbar.')
}

// A locked desktop keyring may never answer. Give up before writing any
// file, rather than delaying cancellation or blocking the next task.
async function bounded<T>(operation: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Keyring unavailable')), 1200)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export const encryptedChats = {
  async load() {
    await bounded(requireEncryption())
    try {
      const bytes = await readFile(archivePath())
      return (await bounded(safeStorage.decryptStringAsync(bytes))).result
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
      throw error
    }
  },
  async save(data: string) {
    await bounded(requireEncryption())
    const file = archivePath()
    const encrypted = await bounded(safeStorage.encryptStringAsync(data))
    const temp = file + '.' + process.pid + '.tmp'
    try {
      await writeFile(temp, encrypted, { mode: 0o600 })
      await rename(temp, file)
    } finally {
      await rm(temp, { force: true }).catch(() => {})
    }
  },
}
