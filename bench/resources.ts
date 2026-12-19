import { spawn } from 'node:child_process'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { ResourceReport } from './resources-electron'

// Logical file sizes. Don't follow links or include nested packages twice.
function bytes(dir: string, exclude: string[] = []): number {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) total += bytes(path)
    if (entry.isFile()) total += statSync(path).size
  }
  return total
}

async function diskUsage(profile: string) {
  const distBytes = bytes('dist', ['resources-electron.cjs', 'benchmark.cjs'])
  const electronRuntimeBytes = bytes(process.env.ELECTRON_OVERRIDE_DIST_PATH || 'node_modules/electron/dist')
  const lock: { packages: Record<string, { dev?: boolean }> } = JSON.parse(
    await readFile('package-lock.json', 'utf8'),
  )
  let productionDependenciesBytes = 0
  for (const [path, metadata] of Object.entries(lock.packages)) {
    if (!path || metadata.dev || !statSync(path, { throwIfNoEntry: false })?.isDirectory()) continue
    productionDependenciesBytes += bytes(path, ['node_modules'])
  }
  return {
    distBytes,
    productionDependenciesBytes,
    electronRuntimeBytes,
    unpackedAppBytes: distBytes + productionDependenciesBytes + electronRuntimeBytes,
    profileBytes: bytes(profile, ['report.json']),
  }
}

export async function runResources({ idleSeconds = 5, activeSeconds = 8 } = {}) {
  for (const seconds of [idleSeconds, activeSeconds]) {
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 86400)
      throw new Error('Resource interval must be 1–86400 seconds')
  }
  for (const file of ['resources-electron.cjs', 'main.cjs', 'index.html', 'preload.cjs'])
    await access(join('dist', file))
  const electron = (await import('electron')).default as unknown as string
  const profile = await mkdtemp(join(tmpdir(), 'glide-resources-'))
  try {
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.AI_GATEWAY_API_KEY
    env.DEEPSEEK_API_KEY = 'offline-resource-fixture'
    const args = [
      resolve('dist/resources-electron.cjs'),
      '--bench-resources',
      '--user-data-dir=' + profile,
      '--idle-ms=' + idleSeconds * 1000,
      '--active-ms=' + activeSeconds * 1000,
      '--launched=' + Date.now(),
    ]
    await new Promise<void>((ok, fail) => {
      const child = spawn(electron, args, {
        env,
        stdio: ['ignore', 'ignore', 'inherit'],
        windowsHide: true,
        timeout: (idleSeconds + activeSeconds + 60) * 1000,
        killSignal: 'SIGKILL',
      })
      const stop = () => child.kill('SIGKILL')
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
      child.once('error', fail)
      child.once('close', (code, signal) => {
        process.off('SIGINT', stop)
        process.off('SIGTERM', stop)
        if (code === 0) ok()
        else fail(new Error('Glide resource benchmark failed: ' + (signal ?? code)))
      })
    })
    const metrics: ResourceReport = JSON.parse(await readFile(join(profile, 'report.json'), 'utf8'))
    return { ...metrics, disk: await diskUsage(profile) }
  } finally {
    await rm(profile, { force: true, recursive: true, maxRetries: 5 })
  }
}
