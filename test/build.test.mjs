import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { buildWorkbuddy } from '../tools/build-workbuddy.mjs'
import { readZip } from '../lib/soul-package.js'

test('WorkBuddy ZIP contains a runnable standalone plugin and no DSH loader', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ai-souls-build-'))
  after(() => rm(root, { recursive: true, force: true }))
  const zip = join(root, 'plugin.zip')
  await buildWorkbuddy(zip)
  const files = readZip(await readFile(zip))
  const paths = files.map((file) => file.path)
  for (const required of ['.codebuddy-plugin/plugin.json', 'workbuddy/hooks/hooks.json', 'workbuddy/commands/soul.md', 'lib/soul-package.js', 'package.json']) assert.ok(paths.includes(required))
  assert.ok(!paths.includes('index.js'))
  const pkg = JSON.parse(files.find((file) => file.path === 'package.json').data.toString())
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh, undefined)
  for (const file of files) {
    const path = join(root, 'extracted', file.path)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, file.data)
  }
  const { stdout } = await promisify(execFile)(process.execPath, [join(root, 'extracted/workbuddy/cli.mjs'), 'list', '--data-dir', join(root, 'souls')])
  assert.deepEqual(JSON.parse(stdout), { ok: true, items: [] })
})
