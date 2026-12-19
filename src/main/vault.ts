import { app, safeStorage } from 'electron'
import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'

const keyPath = () => path.join(app.getPath('userData'), 'deepseek.enc')

export async function saveKey(value: string) {
  const key = value.trim()
  if (!/^\S{12,512}$/.test(key)) throw new Error('Ungültiger API-Schlüssel.')
  if (
    !(await safeStorage.isAsyncEncryptionAvailable()) ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  ) {
    throw new Error('Kein sicherer Schlüsselspeicher verfügbar.')
  }
  const encrypted = await safeStorage.encryptStringAsync(key)
  await mkdir(path.dirname(keyPath()), { recursive: true, mode: 0o700 })
  const temp = keyPath() + '.tmp'
  await writeFile(temp, encrypted, { mode: 0o600 })
  await rename(temp, keyPath())
}

export async function getKey(): Promise<string> {
  const override = process.env.DEEPSEEK_API_KEY?.trim()
  if (override) return override
  try {
    return (await safeStorage.decryptStringAsync(await readFile(keyPath()))).result
  } catch {
    return ''
  }
}

export const forgetKey = () => rm(keyPath(), { force: true })

export async function importKey() {
  let value = ''
  for await (const chunk of process.stdin) value += chunk
  await saveKey(value)
  if ((await getKey()) !== value.trim()) throw new Error('Schlüsselprüfung fehlgeschlagen.')
  console.log('Encrypted credential saved and verified.')
}
