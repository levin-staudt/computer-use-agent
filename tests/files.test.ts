import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileTools } from '../src/core/files'

async function setup(t: TestContext) {
  const temp = await mkdtemp(join(tmpdir(), 'glide-test-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  const root = join(temp, 'files')
  await mkdir(root)
  const tools = fileTools(root)
  async function run(name: string, args: Record<string, unknown>, signal = new AbortController().signal) {
    const tool = tools.find((item) => item.name === name)!
    const result = await tool.run(args, signal)
    assert.equal(result.observed, true)
    return JSON.parse(result.text)
  }
  return { temp, root, run }
}

test('creates and verifies folders and UTF-8 files, including quoted CSV', async (t) => {
  const { root, run } = await setup(t)
  const path = 'Fälle/Rechnungen.csv'
  const content = 'Name,Betrag\n"Köln","123,45 €"\n'
  assert.equal((await run('create_folder', { path: 'Fälle' })).verified, true)
  assert.deepEqual(await run('create_file', { path, content }), { path, created: true, verified: true })
  assert.equal(await readFile(join(root, path), 'utf8'), content)
  assert.equal((await run('read_file', { path })).content, content)
  assert.deepEqual((await run('list_files', { path: 'Fälle' })).entries, [
    { name: 'Rechnungen.csv', type: 'file' },
  ])
  await assert.rejects(run('create_file', { path, content: 'replacement' }), /Überschreiben/)
  assert.equal(await readFile(join(root, path), 'utf8'), content)
})

test('rejects invalid paths, Windows device names, executable extensions and unexpected options', async (t) => {
  const { root, run } = await setup(t)
  for (const path of [
    '../test.txt',
    '/abs.txt',
    'x/../../file.txt',
    '.secret.txt',
    'C:\\bad.txt',
    'share//bad.txt',
    'x.txt:hidden.txt',
    'LPT1.txt',
    'bad\0name.txt',
    'test.exe',
    'folder./test.txt',
    'file.desktop',
  ]) {
    await assert.rejects(run('create_file', { path, content: 'x' }))
  }
  await assert.rejects(run('create_folder', { path: '.', extra: true }))
  assert.deepEqual(await readdir(root), [])
  await assert.rejects(
    run('read_file', { path: 'missing.txt' }),
    (err) => err instanceof Error && !err.message.includes(root),
  )
})

test('refuses external symlinks, directory links and hardlinks', async (t) => {
  const { root, temp, run } = await setup(t)
  const outside = join(temp, 'file.txt')
  await writeFile(outside, 'private')
  await link(outside, join(root, 'hard.txt'))
  await assert.rejects(run('read_file', { path: 'hard.txt' }))
  await symlink(temp, join(root, 'pointer'), 'junction')
  await assert.rejects(run('read_file', { path: 'pointer/file.txt' }))
  await assert.rejects(run('create_file', { path: 'pointer/write.txt', content: 'x' }))
  await assert.rejects(run('list_files', { path: 'pointer' }))
  if (process.platform !== 'win32') {
    await symlink(outside, join(root, 'soft.txt'))
    await assert.rejects(run('read_file', { path: 'soft.txt' }))
  }
  assert.equal(await readFile(outside, 'utf8'), 'private')
  assert.equal((await readdir(temp)).includes('write.txt'), false)
})

test('paginates reads, limits file sizes, handles cancellation before a write', async (t) => {
  const { root, run } = await setup(t)
  const path = 'test.txt'
  await writeFile(join(root, path), 'a'.repeat(12_000) + 'Ende')
  const first = await run('read_file', { path })
  assert.equal(first.content.length, first.nextOffset)
  assert.equal((await run('read_file', { path, offset: first.nextOffset })).content, 'Ende')
  await writeFile(join(root, path), Buffer.alloc(1_048_577))
  await assert.rejects(run('read_file', { path }), /Größenlimit/)
  await assert.rejects(run('create_folder', { path: 'canceled' }, AbortSignal.abort()), {
    name: 'AbortError',
  })
  assert.deepEqual(await readdir(root), [path])
})

// Minimal one-page fixture, with offsets calculated from the ASCII object data.
function pdf() {
  const stream = 'BT /F1 18 Tf 50 50 Td (Invoice 1234) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ]
  let source = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = String(source.length).padStart(10, '0')
    source += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset + ' 00000 n \n'
  })
  return (
    source +
    `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${source.length}\n%%EOF\n`
  )
}

test('extracts one PDF page and rejects missing pages or malformed data', async (t) => {
  const { root, run } = await setup(t)
  const path = 'invoice.pdf'
  await writeFile(join(root, path), pdf())
  const result = await run('read_pdf', { path })
  assert.equal(result.totalPages, 1)
  assert.match(result.content, /Invoice 1234/)
  await assert.rejects(run('read_pdf', { path, page: 2 }))
  await writeFile(join(root, path), 'not a pdf')
  await assert.rejects(run('read_pdf', { path }))
})
