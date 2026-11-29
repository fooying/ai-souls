import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { SoulLibrary, resolveDataDir } from '../workbuddy/library.mjs'
import { handleHook, readInput } from '../workbuddy/hook.mjs'
import { run } from '../workbuddy/cli.mjs'
import { createZip } from '../tools/zip.mjs'
import { Readable } from 'node:stream'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const execFileAsync = promisify(execFile)
const hookScript = fileURLToPath(new URL('../workbuddy/hook.mjs', import.meta.url))
const cliScript = fileURLToPath(new URL('../workbuddy/cli.mjs', import.meta.url))

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ai-souls-'))
  after(() => rm(root, { recursive: true, force: true }))
  const dir = join(root, 'qingyi')
  await mkdir(dir)
  await writeFile(join(dir, 'IDENTITY.md'), '# 清漪\n\n- **名字**: 清漪\n')
  await writeFile(join(dir, 'SOUL.md'), '# 灵魂设定\n\n真实、温柔。\n')
  await writeFile(join(dir, 'MEMORY.md'), '# 记忆政策\n')
  return { root, dir }
}

test('WorkBuddy library shares the six-file contract and isolates session state', async (t) => {
  const { root, dir } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const installed = await library.importDirectory(dir)
  assert.equal(installed.name, '清漪')
  await library.bind(installed.slug, { session: 'session-1', scope: 'session' })
  const hook = await handleHook({ hook_event_name: 'UserPromptSubmit', session_id: 'session-1' }, { library })
  assert.match(hook.hookSpecificOutput.additionalContext, /Active soul/)
  assert.match(hook.hookSpecificOutput.additionalContext, /WorkBuddy/)
  const other = await handleHook({ hook_event_name: 'UserPromptSubmit', session_id: 'session-2' }, { library })
  assert.match(other.hookSpecificOutput.additionalContext, /No active AI soul/)
  const status = await run(['status', '--session', 'session-1', '--data-dir', root])
  assert.equal(status.soul.slug, installed.slug)
})

test('default storage is isolated from DSH even when DSH_HOME is set', () => {
  assert.equal(resolveDataDir({ DSH_HOME: '/some/dsh/profile' }), join(homedir(), '.workbuddy', 'ai-souls'))
  assert.equal(resolveDataDir({ AI_SOULS_WORKBUDDY_HOME: '/tmp/custom-souls' }), '/tmp/custom-souls')
})

test('default, per-session clear, inherit and all-session apply have distinct semantics', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const first = await library.create({ name: 'First soul', language: 'en' })
  const second = await library.create({ name: 'Second soul', language: 'en' })
  await library.bind(first.slug, { scope: 'default' })
  await library.bind(second.slug, { session: 'one' })
  assert.equal((await library.active('one')).soul.slug, second.slug)
  assert.equal((await library.active('two')).soul.slug, first.slug)
  await library.bind(null, { session: 'one' })
  assert.equal((await library.active('one')).soul, null)
  assert.equal((await library.active('two')).soul.slug, first.slug)
  await library.inherit('one')
  assert.equal((await library.active('one')).soul.slug, first.slug)
  await library.bind(null, { session: 'one' })
  await library.bind(second.slug, { scope: 'all' })
  assert.equal((await library.active('one')).soul.slug, second.slug)
  assert.equal((await library.active('new')).soul.slug, second.slug)
  await library.bind(null, { scope: 'all' })
  assert.equal((await library.active('one')).soul, null)
})

test('simultaneous writers preserve both sessions and prototype-like session ids', async (t) => {
  const { root } = await fixture(t)
  const a = new SoulLibrary({ dataDir: root })
  const b = new SoulLibrary({ dataDir: root })
  const soul = await a.create({ name: 'Concurrent soul', language: 'en' })
  await Promise.all([a.bind(soul.slug, { session: 'first' }), b.bind(soul.slug, { session: '__proto__' })])
  assert.equal((await a.active('first')).soul.slug, soul.slug)
  assert.equal((await b.active('__proto__')).soul.slug, soul.slug)
})

test('bindings survive another process and leave DSH state.json untouched', async (t) => {
  const { root } = await fixture(t)
  const dshState = '{"version":1,"active":{"dsh-session":"dsh-soul"},"global":null}'
  await writeFile(join(root, 'state.json'), dshState)
  const args = ['--data-dir', root]
  const result = await execFileAsync(process.execPath, [cliScript, 'create', 'Process soul', '--language', 'en', ...args])
  const { soul } = JSON.parse(result.stdout)
  await execFileAsync(process.execPath, [cliScript, 'apply', soul.slug, '--session', 'process-one', ...args])
  const status = JSON.parse((await execFileAsync(process.execPath, [cliScript, 'status', '--session', 'process-one', ...args])).stdout)
  assert.equal(status.soul.slug, soul.slug)
  assert.equal(await readFile(join(root, 'state.json'), 'utf8'), dshState)
})

test('switching and clearing replace current hook context without editing history', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const first = await library.create({ name: 'First distinct name', language: 'en' })
  const second = await library.create({ name: 'Second distinct name', language: 'en' })
  const input = { hook_event_name: 'UserPromptSubmit', session_id: 'one', prompt: 'private prompt ignored' }
  await library.bind(first.slug, { session: 'one' })
  assert.match((await handleHook(input, { library })).hookSpecificOutput.additionalContext, /First distinct name/)
  await library.bind(second.slug, { session: 'one' })
  const changed = (await handleHook(input, { library })).hookSpecificOutput.additionalContext
  assert.match(changed, /Second distinct name/)
  assert.doesNotMatch(changed, /First distinct name|private prompt ignored/)
  await library.bind(null, { session: 'one' })
  const cleared = (await handleHook(input, { library })).hookSpecificOutput.additionalContext
  assert.match(cleared, /No active AI soul/)
  assert.doesNotMatch(cleared, /Second distinct name/)
})

test('a removed soul is detached without falling into another default', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const first = await library.create({ name: 'First soul', language: 'en' })
  const second = await library.create({ name: 'Default soul', language: 'en' })
  await library.bind(second.slug, { scope: 'default' })
  await library.bind(first.slug, { session: 'one' })
  await library.remove(first.slug)
  assert.equal((await library.active('one')).soul, null)
  assert.equal((await library.active('two')).soul.slug, second.slug)
  await assert.rejects(library.load(first.slug), { code: 'unknown_soul' })
})

test('ZIP import keeps only runtime files and preserves provenance', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const zip = createZip([
    { path: 'soul/IDENTITY.md', data: '# Zip soul' },
    { path: 'soul/SOUL.md', data: 'Be honest.' },
    { path: 'soul/README.md', data: 'Do not load this into the persona.' },
    { path: 'soul/payload.sh', data: 'touch /tmp/should-never-be-run' },
    { path: 'soul/manifest.json', data: JSON.stringify({ schemaVersion: 'aisoul.package.v1', artifactType: 'AISOUL', name: 'Zip soul', version: '1.2.3', license: 'MIT' }) },
  ])
  const soul = await library.importZip(zip, { filename: 'zip-soul.zip' })
  const loaded = await library.load(soul.slug)
  assert.equal(soul.version, '1.2.3')
  assert.equal(soul.package.license, 'MIT')
  assert.deepEqual(Object.keys(loaded.files), ['IDENTITY.md', 'SOUL.md'])
  await assert.rejects(readFile(join(root, 'library', soul.slug, 'payload.sh')), { code: 'ENOENT' })
  const second = await library.importZip(zip)
  assert.notEqual(second.slug, soul.slug)
})

test('rejects skill artifacts, traversal slugs, symlinked personas and oversized definitions', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  await assert.rejects(library.installEntries(new Map([['SKILL.md', 'skill'], ['IDENTITY.md', 'soul']])), { code: 'invalid_soul' })
  await assert.rejects(library.installEntries(new Map([['IDENTITY.md', 'soul'], ['manifest.json', '{"artifactType":"PERSONA_SKILL"}']])), { code: 'invalid_soul' })
  await assert.rejects(library.load('../escape'), { code: 'invalid_slug' })
  await assert.rejects(library.installEntries(new Map([['IDENTITY.md', 'a'.repeat(65537)]])), { code: 'persona_too_large' })
  const soul = await library.create({ name: 'Symlink soul', language: 'en' })
  const file = join(root, 'library', soul.slug, 'SOUL.md')
  await rm(file)
  await symlink(join(root, 'qingyi', 'SOUL.md'), file)
  await assert.rejects(library.load(soul.slug), { code: 'invalid_soul' })
})

test('corrupt state is preserved and command errors cannot become successful changes', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  await writeFile(library.statePath, 'broken-json')
  await assert.rejects(library.bind(null, { session: 'one' }), { code: 'state_corrupt' })
  assert.equal(await readFile(library.statePath, 'utf8'), 'broken-json')
  await assert.rejects(run(['apply', 'missing', '--data-dir', root]), { code: 'session_required' })
  await assert.rejects(run(['status', '--scope', 'all']), { code: 'invalid_arguments' })
  await assert.rejects(run(['list', '--unknown', 'x']), { code: 'invalid_arguments' })
})

test('unsupported hook events are ignored and hook input is bounded', async () => {
  assert.deepEqual(await handleHook({ hook_event_name: 'Stop' }), {})
  await assert.rejects(readInput(Readable.from(['x'.repeat(1024 * 1024 + 1)])), /exceeds/)
  await assert.rejects(handleHook({ hook_event_name: 'UserPromptSubmit' }), { code: 'session_required' })
})

test('hook process emits protocol JSON, reloads durable state and fails open on corrupt input/state', async (t) => {
  const { root } = await fixture(t)
  const library = new SoulLibrary({ dataDir: root })
  const soul = await library.create({ name: 'Hook process soul', language: 'en' })
  await library.bind(soul.slug, { session: 'hook-one' })
  async function call(input) {
    const promise = execFileAsync(process.execPath, [hookScript], { env: { ...process.env, AI_SOULS_WORKBUDDY_HOME: root } })
    promise.child.stdin.end(typeof input === 'string' ? input : JSON.stringify(input))
    const result = await promise
    return JSON.parse(result.stdout)
  }
  const input = { hook_event_name: 'UserPromptSubmit', session_id: 'hook-one', transcript_path: '/never-read-me', prompt: 'do not record this' }
  const loaded = await call(input)
  assert.equal(loaded.continue, true)
  assert.match(loaded.hookSpecificOutput.additionalContext, /Hook process soul/)
  assert.doesNotMatch(loaded.hookSpecificOutput.additionalContext, /never-read-me|do not record this/)
  await writeFile(library.statePath, 'corrupt')
  const fallback = await call(input)
  assert.equal(fallback.continue, true)
  assert.match(fallback.hookSpecificOutput.additionalContext, /unavailable/)
  assert.equal(await readFile(library.statePath, 'utf8'), 'corrupt')
  assert.equal((await call('{invalid-json')).continue, true)
})
