import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import {
  RUNTIME_FILES, MAX_IMPORT_BYTES, SoulError, readZip, normalizePackageFiles, textFiles,
  readManifest, extractName, extractDescription, detectLanguage, slugify, oneLine,
  buildLocalSoul, composePrompt,
} from '../lib/soul-package.js'

const META_FILE = '.dsh-soul.json'
const STATE_FILE = '.workbuddy-state.json'
const MAX_PERSONA_BYTES = 64 * 1024
const MAX_STATE_BYTES = 1024 * 1024

function validSlug(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(value)) {
    throw new SoulError('invalid_slug', 'Use a soul slug returned by list or search.')
  }
  return value
}

export function validSession(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f]/.test(value)) {
    throw new SoulError('session_required', 'Pass --session with the session_id from the current AI Souls hook. Do not guess it.')
  }
  return value
}

export function resolveDataDir(env = process.env) {
  return resolve(env.AI_SOULS_WORKBUDDY_HOME || join(homedir(), '.workbuddy', 'ai-souls'))
}

function personaFiles(entries) {
  const files = Object.fromEntries(RUNTIME_FILES.flatMap((name) => {
    const text = entries.get(name)
    return typeof text === 'string' && text.trim() ? [[name, text]] : []
  }))
  if (!Object.keys(files).length || entries.has('SKILL.md')) {
    throw new SoulError('invalid_soul', 'Import an AISOUL package, not a Skill or a persona-skill package.', 422)
  }
  if (Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0) > MAX_PERSONA_BYTES) {
    throw new SoulError('persona_too_large', 'The six runtime files must fit within 64 KiB for WorkBuddy hooks.', 422)
  }
  return files
}

async function atomicJson(path, value) {
  const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

export class SoulLibrary {
  constructor({ dataDir = resolveDataDir() } = {}) {
    this.dataDir = resolve(dataDir)
    this.libraryDir = join(this.dataDir, 'library')
    // Use a host-specific filename even when a custom data directory is used.
    this.statePath = join(this.dataDir, STATE_FILE)
  }

  // Hooks and shell commands run in separate processes; serialize read-modify-write operations.
  async mutate(operation) {
    await mkdir(this.libraryDir, { recursive: true, mode: 0o700 })
    const lock = join(this.dataDir, '.write-lock')
    const deadline = Date.now() + 3000
    while (true) {
      try {
        await mkdir(lock, { mode: 0o700 })
        break
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        if (Date.now() >= deadline) throw new SoulError('library_locked', 'Another writer owns .write-lock. Retry; remove a stale lock only after verifying no AI Souls command is running.', 409)
        await delay(25)
      }
    }
    try {
      return await operation()
    } finally {
      await rm(lock, { recursive: true, force: true })
    }
  }

  async readState() {
    try {
      if ((await stat(this.statePath)).size > MAX_STATE_BYTES) throw new Error('state is too large')
      const parsed = JSON.parse(await readFile(this.statePath, 'utf8'))
      if (parsed?.version !== 1 || !parsed.active || Array.isArray(parsed.active) || typeof parsed.active !== 'object') throw new Error('invalid state')
      const active = Object.create(null)
      for (const [session, slug] of Object.entries(parsed.active)) {
        validSession(session)
        active[session] = slug === null ? null : validSlug(slug)
      }
      return { version: 1, active, global: parsed.global === null ? null : validSlug(parsed.global) }
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, active: Object.create(null), global: null }
      throw new SoulError('state_corrupt', 'AI Souls .workbuddy-state.json is invalid. It was not overwritten; restore it from a backup.', 422)
    }
  }

  async soulDir(slug) {
    const path = join(this.libraryDir, validSlug(slug))
    const canonical = await realpath(path)
    const library = await realpath(this.libraryDir)
    if (canonical !== join(library, slug)) throw new SoulError('invalid_soul', 'Symlinked soul directories are not supported.', 422)
    return path
  }

  async load(slug) {
    let path
    try {
      path = await this.soulDir(slug)
    } catch (error) {
      if (error.code === 'ENOENT') throw new SoulError('unknown_soul', `No installed soul named "${slug}".`, 404)
      throw error
    }
    const meta = JSON.parse(await readFile(join(path, META_FILE), 'utf8'))
    if (meta.slug !== slug) throw new SoulError('invalid_soul', 'Soul metadata does not match its directory.', 422)
    const entries = new Map()
    for (const name of RUNTIME_FILES) {
      try {
        const file = join(path, name)
        if (await realpath(file) !== join(await realpath(path), name)) throw new SoulError('invalid_soul', 'Symlinked persona files are not supported.', 422)
        if ((await stat(file)).size > MAX_PERSONA_BYTES) throw new SoulError('persona_too_large', `${name} exceeds the WorkBuddy persona limit.`, 422)
        entries.set(name, await readFile(file, 'utf8'))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    return { ...meta, files: personaFiles(entries) }
  }

  async list() {
    let entries
    try {
      entries = await readdir(this.libraryDir, { withFileTypes: true })
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
    const items = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(entry.name)) continue
      const { files, ...meta } = await this.load(entry.name)
      items.push(meta)
    }
    return items.sort((a, b) => a.name.localeCompare(b.name))
  }

  async installEntries(entries, hints = {}) {
    const manifest = readManifest(entries)
    if (manifest?.artifactType && manifest.artifactType !== 'AISOUL') throw new SoulError('invalid_soul', 'Only AISOUL artifacts can be installed.', 422)
    const files = personaFiles(entries)
    const fallback = String(hints.filename || 'imported-soul').replace(/\.zip$/i, '')
    const name = oneLine(hints.name || manifest?.name || extractName(entries, fallback), 80)
    const base = slugify(hints.slugHint || manifest?.slug || name) || `soul-${randomBytes(4).toString('hex')}`
    return this.mutate(async () => {
      // Keep installed versions immutable; a duplicate import receives a new slug.
      let slug = base
      for (let suffix = 2; ; suffix += 1) {
        try { await stat(join(this.libraryDir, slug)) } catch (error) {
          if (error.code === 'ENOENT') break
          throw error
        }
        slug = `${base}-${suffix}`
      }
      const now = new Date().toISOString()
      const meta = {
        schemaVersion: 1, slug, name,
        description: oneLine(hints.summary || manifest?.description || extractDescription(entries), 200),
        language: manifest?.language || hints.language || detectLanguage(Object.values(files).join('\n')),
        version: String(hints.version || manifest?.version || '1.0.0'),
        source: hints.source || { kind: 'zip', ref: hints.filename || '' },
        runtimeFiles: Object.keys(files),
        package: manifest ? { schemaVersion: manifest.schemaVersion, artifactType: manifest.artifactType, license: manifest.license, generator: manifest.generator } : undefined,
        preset: false, createdAt: now, updatedAt: now,
      }
      const staging = join(this.dataDir, `.staging-${randomBytes(6).toString('hex')}`)
      await mkdir(staging, { mode: 0o700 })
      try {
        for (const [name, text] of Object.entries(files)) await writeFile(join(staging, name), text, { mode: 0o600 })
        await atomicJson(join(staging, META_FILE), meta)
        await rename(staging, join(this.libraryDir, slug))
      } finally {
        await rm(staging, { recursive: true, force: true })
      }
      return meta
    })
  }

  async importZip(buffer, hints = {}) {
    if (buffer.length > MAX_IMPORT_BYTES) throw new SoulError('payload_too_large', 'ZIP exceeds 16 MiB.', 413)
    return this.installEntries(textFiles(normalizePackageFiles(readZip(buffer))), hints)
  }

  async importFile(file) {
    const path = resolve(file)
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_IMPORT_BYTES) throw new SoulError('invalid_soul', 'Select a ZIP file no larger than 16 MiB.', 422)
    return this.importZip(await readFile(path), { filename: basename(path), source: { kind: 'zip', ref: path } })
  }

  async importDirectory(directory) {
    const path = resolve(directory)
    const entries = new Map()
    for (const name of [...RUNTIME_FILES, 'manifest.json', 'SKILL.md']) {
      try {
        const file = join(path, name)
        if ((await stat(file)).size > MAX_PERSONA_BYTES) throw new SoulError('persona_too_large', `${name} is too large.`, 422)
        entries.set(name, await readFile(file, 'utf8'))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    return this.installEntries(entries, { filename: basename(path), source: { kind: 'directory', ref: path } })
  }

  async create(input) {
    const built = buildLocalSoul(input)
    return this.installEntries(new Map(Object.entries(built.files)), {
      name: built.name, summary: built.description, language: built.language,
      source: { kind: 'local', ref: 'created in WorkBuddy' },
    })
  }

  async active(session) {
    const state = await this.readState()
    const overridden = session && Object.hasOwn(state.active, session)
    const slug = overridden ? state.active[session] : state.global
    return { soul: slug ? await this.load(slug) : null, scope: overridden ? 'session' : 'default', defaultSoul: state.global }
  }

  async bind(slug, { session, scope = 'session' } = {}) {
    if (!['session', 'default', 'all'].includes(scope)) throw new SoulError('invalid_scope', 'Scope must be session, default or all.')
    if (scope === 'session') validSession(session)
    return this.mutate(async () => {
      if (slug !== null) await this.load(slug)
      const state = await this.readState()
      if (scope === 'session') state.active[session] = slug
      else {
        state.global = slug
        if (scope === 'all') state.active = Object.create(null)
      }
      if (Buffer.byteLength(JSON.stringify(state, null, 2)) + 1 > MAX_STATE_BYTES) throw new SoulError('state_full', 'Too many saved session bindings. Clear all bindings before adding more.', 409)
      await atomicJson(this.statePath, state)
      return { scope, session: scope === 'session' ? session : undefined, slug }
    })
  }

  async inherit(session) {
    validSession(session)
    return this.mutate(async () => {
      const state = await this.readState()
      delete state.active[session]
      await atomicJson(this.statePath, state)
      return { session, slug: state.global }
    })
  }

  async remove(slug) {
    return this.mutate(async () => {
      const soul = await this.load(slug)
      const state = await this.readState()
      if (state.global === slug) state.global = null
      for (const [session, value] of Object.entries(state.active)) {
        if (value === slug) state.active[session] = null
      }
      await atomicJson(this.statePath, state)
      await rm(await this.soulDir(slug), { recursive: true })
      return { slug: soul.slug, name: soul.name }
    })
  }
}

export function workbuddyPrompt(soul) {
  return composePrompt(soul, { host: 'WorkBuddy' })
}
