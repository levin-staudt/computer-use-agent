import { app, safeStorage } from 'electron'
import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'

const keyPath = (gateway: boolean) =>
  path.join(app.getPath('userData'), gateway ? 'gateway.enc' : 'deepseek.enc')

export async function saveKey(value: string, gateway = false) {
  const key = value.trim()
  if (!/^\S{12,512}$/.test(key)) throw new Error('Ungültiger API-Schlüssel.')
  if (
    !(await safeStorage.isAsyncEncryptionAvailable()) ||
    (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  ) {
    throw new Error('Kein sicherer Schlüsselspeicher verfügbar.')
  }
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
