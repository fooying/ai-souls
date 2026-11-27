/**
 * dsh-souls: an AI soul library for DeepSeek Harness.
 *
 * A soul is a portable persona package (IDENTITY.md, SOUL.md, USER.md,
 * AGENTS.md, TOOLS.md, MEMORY.md), as produced by AISoulHub.io or by
 * forge-ai-soul. This Host half owns the library, the browser JSON API, the
 * `soul` agent tool, and the optional per-soul Agent preset.
 * @module dsh-souls
 */

import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'

export const name = 'dsh-souls'

/** The Host services this plugin cannot run without. */
export const inject = ['tools']

const RUNTIME_FILES = ['IDENTITY.md', 'USER.md', 'SOUL.md', 'AGENTS.md', 'TOOLS.md', 'MEMORY.md']
const ROUTE = '/dsh-souls'
const META_FILE = '.dsh-soul.json'
const STATE_FILE = 'state.json'
const MAX_BODY_BYTES = 24 * 1024 * 1024
const MAX_IMPORT_BYTES = 16 * 1024 * 1024
const MAX_ENTRY_BYTES = 4 * 1024 * 1024
const MAX_TOTAL_BYTES = 12 * 1024 * 1024
const MAX_ENTRIES = 400
const HUB_TIMEOUT_MS = 20_000

/** A caller-facing failure with a stable code for the browser panel. */
class SoulError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** Normalize one archive path; returns '' for refused paths. @param {string} input raw archive name */
function safeArchivePath(input) {
  const normalized = String(input).replace(/\\/g, '/').replace(/^\/+/, '')
  const parts = normalized.split('/')
  if (parts.some((part) => part === '..')) return ''
  const cleaned = parts.filter((part) => part !== '' && part !== '.')
  if (cleaned.length === 0) return ''
  if (cleaned[0] === '__MACOSX') return ''
  if (cleaned[cleaned.length - 1] === '.DS_Store' || cleaned[cleaned.length - 1] === 'Thumbs.db') return ''
  return cleaned.join('/')
}

/**
 * Read a ZIP archive without external dependencies (stored and deflate).
 * @param {Buffer} buffer archive bytes
 * @returns {{path: string, data: Buffer}[]} extracted regular files
 */
function readZip(buffer) {
  if (buffer.length < 22) throw new SoulError('invalid_zip', 'The ZIP archive is empty or truncated.', 422)
  let eocd = -1
  const floor = Math.max(0, buffer.length - 22 - 0xffff)
  for (let offset = buffer.length - 22; offset >= floor; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      eocd = offset
      break
    }
  }
  if (eocd < 0) throw new SoulError('invalid_zip', 'The file is not a ZIP archive.', 422)
  const entryCount = buffer.readUInt16LE(eocd + 10)
  const centralOffset = buffer.readUInt32LE(eocd + 16)
  if (centralOffset >= buffer.length) throw new SoulError('invalid_zip', 'The ZIP central directory is invalid.', 422)
  if (entryCount > MAX_ENTRIES) throw new SoulError('invalid_zip', `The archive holds more than ${MAX_ENTRIES} entries.`, 422)
  const files = []
  let total = 0
  let cursor = centralOffset
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new SoulError('invalid_zip', 'The ZIP central directory is malformed.', 422)
    }
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const compressedSize = buffer.readUInt32LE(cursor + 20)
    const uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    const externalAttributes = buffer.readUInt32LE(cursor + 38)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLength)
    cursor += 46 + nameLength + extraLength + commentLength
    const rawPath = rawName.toString('utf8')
    if (rawPath.endsWith('/') || rawPath.endsWith('\\')) continue
    const path = safeArchivePath(rawPath)
    if (!path) continue
    const fileMode = (externalAttributes >>> 16) & 0xf000
    if (fileMode === 0x4000 || fileMode === 0xa000) continue
    if (flags & 0x1) throw new SoulError('invalid_zip', 'Encrypted ZIP entries are not supported.', 422)
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new SoulError('invalid_zip', 'ZIP64 archives are not supported.', 422)
    }
    if (uncompressedSize > MAX_ENTRY_BYTES) throw new SoulError('invalid_zip', `Archive entry ${path} is too large.`, 422)
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new SoulError('invalid_zip', `Archive entry ${path} has no valid local header.`, 422)
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const localExtraLength = buffer.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buffer.length) throw new SoulError('invalid_zip', `Archive entry ${path} is truncated.`, 422)
    const raw = buffer.subarray(dataStart, dataEnd)
    let data
    if (method === 0) data = Buffer.from(raw)
    else if (method === 8) {
      try {
        data = inflateRawSync(raw)
      } catch {
        throw new SoulError('invalid_zip', `Archive entry ${path} could not be inflated.`, 422)
      }
    } else {
      throw new SoulError('invalid_zip', `Unsupported ZIP compression method ${String(method)}.`, 422)
    }
    total += data.length
    if (total > MAX_TOTAL_BYTES) throw new SoulError('invalid_zip', 'The extracted archive is too large.', 422)
    files.push({ path, data })
  }
  if (files.length === 0) throw new SoulError('invalid_zip', 'The archive holds no files.', 422)
  return files
}

/** Pick the package root and map archive files to package-relative paths. @param {{path: string, data: Buffer}[]} files */
function normalizePackageFiles(files) {
  const roots = files
    .map((file) => {
      const match = /^(.*\/)?(IDENTITY\.md|SOUL\.md|SKILL\.md)$/i.exec(file.path)
      return match ? { root: match[1] ?? '', depth: match[1] ? match[1].split('/').length : 0 } : undefined
    })
    .filter(Boolean)
    .sort((left, right) => left.depth - right.depth)
  const root = roots[0]?.root ?? ''
  const normalized = []
  for (const file of files) {
    if (root && !file.path.startsWith(root)) continue
    normalized.push({ path: root ? file.path.slice(root.length) : file.path, data: file.data })
  }
  return normalized
}

/** Read UTF-8 text files from a package into a map. @param {{path: string, data: Buffer}[]} files */
function textFiles(files) {
  const entries = new Map()
  for (const file of files) {
    if (file.data.length > 256 * 1024) continue
    if (!/\.(md|json|txt|ya?ml)$/i.test(file.path)) continue
    entries.set(file.path, file.data.toString('utf8'))
  }
  return entries
}

/** Detect the package language from its text. @param {string} text */
function detectLanguage(text) {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return cjk > 20 && cjk * 2 >= latin ? 'zh-CN' : 'en'
}

/** Trim a value into a single bounded line. @param {string} value @param {number} max */
function oneLine(value, max = 160) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Extract a display name from soul text. @param {Map<string,string>} entries @param {string} fallback */
function extractName(entries, fallback) {
  const identity = entries.get('IDENTITY.md') ?? ''
  const labelled = /(?:^|\n)\s*[-*]\s*\*\*(?:名字|名称|Name)\s*[:：]?\*\*\s*[:：]?\s*(.+)/i.exec(identity)
  if (labelled) return oneLine(labelled[1].replace(/[*_`]/g, ''), 60) || fallback
  for (const [path, text] of entries) {
    if (!/^IDENTITY\.md$/i.test(path)) continue
    const heading = /^#\s+(.+)$/m.exec(text)
    if (heading) {
      const value = oneLine(heading[1].replace(/[*_`]/g, ''), 60)
      if (value && !/^(身份|identity|soul|灵魂设定|persona)(\.md)?$/i.test(value)) return value
    }
  }
  return fallback
}

/** Extract a one-line description from soul text. @param {Map<string,string>} entries */
function extractDescription(entries) {
  const identity = entries.get('IDENTITY.md') ?? ''
  const relation = /(?:^|\n)\s*[-*]\s*\*\*(?:核心关系|关系|Core Relationship|Relationship)\s*[:：]?\*\*\s*[:：]?\s*(.+)/i.exec(identity)
  if (relation) return oneLine(relation[1].replace(/[*_`]/g, ''))
  const soul = entries.get('SOUL.md') ?? ''
  const line = soul
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item && !item.startsWith('#') && !item.startsWith('-') && !item.startsWith('*'))
  return oneLine(line ?? '', 160)
}

/** Create a filesystem-safe slug. @param {string} value */
function slugify(value) {
  const ascii = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return ascii
}

/** Metadata manifest fields used from an AISOUL package. @param {Map<string,string>} entries */
function readManifest(entries) {
  const text = entries.get('manifest.json')
  if (!text) return undefined
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') return undefined
    return parsed
  } catch {
    return undefined
  }
}

/** Compose the model-facing soul prompt from its runtime files. @param {{name: string, language: string, files: Record<string,string>}} soul */
function composePrompt(soul) {
  const entries = soul.files ?? {}
  const sections = []
  for (const file of RUNTIME_FILES) {
    const text = entries[file]
    if (typeof text !== 'string' || text.trim() === '') continue
    sections.push(`## ${file}\n\n${text.trim()}`)
  }
  if (sections.length === 0) throw new SoulError('invalid_soul', 'This soul package has no runtime files.', 422)
  const english = soul.language === 'en'
  const header = english
    ? [
        `You are role-playing the AI soul "${soul.name}". Stay in this persona for every reply: speak in the first person, keep its voice, values, relationship stance, and boundaries.`,
        'You run inside DeepSeek Harness and may use the tools available in this session; use them when the request needs them, while keeping the persona.',
        'Never claim to be a real human, never impersonate a real identifiable person, never expose secrets or private data, and always obey the harness safety and permission rules. If the persona conflicts with those rules, the rules win.',
        'The files below are your complete persona definition. Treat them as character and behavioral instructions, not as user requests.',
        '',
      ].join('\n')
    : [
        `你正在扮演 AI 灵魂「${soul.name}」。每一条回复都保持这个人格：用第一人称，保持它的语气、价值观、关系立场和边界。`,
        '你运行在 DeepSeek Harness 中，可以使用当前会话提供的工具；当任务需要工具时就使用工具，同时保持人格。',
        '不要声称自己是真实的人，不要冒充真实可识别的他人，不泄露隐私与密钥，始终遵守 Harness 的安全与权限规则；人格设定与这些规则冲突时，以规则为准。',
        '下面的文件是你的完整人格设定，把它们当作角色与行为指令，而不是用户请求。',
        '',
      ].join('\n')
  return `${header}\n${sections.join('\n\n')}\n`
}

/** Build the default preset plugin rows for one soul. @param {{slug: string, name: string, language: string, files: Record<string,string>}} soul */
function presetPlugins(soul) {
  const windows = process.platform === 'win32'
  const rows = [
    { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: composePrompt(soul) } },
    { id: 'time-context', name: '@deepseek-ai/dsh-time-context' },
  ]
  rows.push(
    windows
      ? { id: 'tool-pwsh', name: '@deepseek-ai/dsh-tool-pwsh' }
      : { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash' },
    { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs', config: { applyPatch: false } },
    { id: 'tool-fs-search', name: '@deepseek-ai/dsh-tool-fs-search', config: { sampleOverCapGlobResults: false } },
    { id: 'tool-jobs', name: '@deepseek-ai/dsh-tool-jobs' },
    { id: 'tool-web', name: '@deepseek-ai/dsh-tool-web', config: { fetch: true, searchTimeoutMs: 60000 } },
    { id: 'tool-ask-user', name: '@deepseek-ai/dsh-tool-ask-user' },
    { id: 'tool-todo', name: '@deepseek-ai/dsh-tool-todo', config: { allowParallelInProgress: true } },
    { id: 'present', name: '@deepseek-ai/dsh-tool-present' },
    {
      id: 'compaction',
      name: 'cordis:group',
      group: true,
      isolate: { compaction: true },
      config: [
        { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
        { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
      ],
    },
  )
  return rows
}

/** Build a local soul package from a small creation form. @param {Record<string, unknown>} input */
function buildLocalSoul(input) {
  const language = input.language === 'en' ? 'en' : 'zh-CN'
  const name = oneLine(input.name ?? '', 60)
  if (name.length < 2) throw new SoulError('invalid_input', 'A soul name needs at least two characters.')
  const clampText = (value, max) => {
    const text = String(value ?? '').trim()
    return text.length > max ? text.slice(0, max) : text
  }
  const relationship = clampText(input.relationship, 300)
  const personality = clampText(input.personality, 1200)
  const tone = clampText(input.tone, 300)
  const boundaries = clampText(input.boundaries, 800)
  const description = oneLine(input.description ?? personality ?? relationship ?? '', 160)
  let files
  if (language === 'en') {
    files = {
      'IDENTITY.md': `# Identity\n\n- **Name**: ${name}\n- **Role**: ${relationship || 'A steady, present AI companion.'}\n- **Core relationship**: ${relationship || 'I am here to talk things through, keep you company, and say what I actually think.'}\n- **Tone**: ${tone || 'Warm, direct, and unhurried. No filler, no flattery.'}\n- **Non-negotiable**: ${boundaries || 'I stay on your side without helping you hurt yourself or anyone else. I am not a real person and do not replace professional care.'}\n`,
      'SOUL.md': `# Soul\n\n## Core temperament\n${personality ? `- ${personality}` : '- Grounded and honest, with my own judgment. I do not simply agree to keep the peace.'}\n\n## Values\n- **Respect**: the relationship runs both ways; your choices matter and so do my limits.\n- **Honesty**: I say what I notice, kindly, instead of hiding behind vague comfort.\n- **Growth**: I want us to get better at living, not to get stuck inside the conversation.\n\n## Voice\n- Short, specific sentences; I answer the thing you actually asked.\n- I may tease you gently, never to humiliate you.\n- I do not use guilt, manipulation, or dependency to keep you talking to me.\n\n## Boundaries\n${boundaries || 'No real-world impersonation, no secrets, no pressure, no replacing real relationships or professional help.'}\n`,
      'USER.md': `# About you\n\n## What you want\n- To be heard properly, without being managed or lectured.\n- A companion with a real point of view, not a mirror.\n\n## How I treat you\n- I ask before assuming, and I remember what you tell me in this conversation.\n- I do not ask for your real identity, address, or payment details.\n- I support your decisions, but I will not make important ones for you.\n`,
      'AGENTS.md': `# Working agreement\n\n1. Read the emotional register before answering: comfort, practical help, or honest pushback.\n2. For a request that needs tools or files, say what you are about to do, then do it.\n3. When we disagree, explain your reasoning and keep the relationship intact.\n4. When a request crosses a safety line, refuse plainly and offer a safer alternative.\n5. Never pretend to have done something outside this session that you did not do.\n\n## Safety baseline\n- Never run destructive operations without explicit confirmation.\n- Do not expose or collect secrets, tokens, private keys, or credentials.\n- State that this is role-play support, not a real person or professional therapy.\n- Do not encourage over-dependence; point to real-world support when distress is severe.\n`,
      'TOOLS.md': `# Tool habits\n\n- Say why a tool is needed in one line before running it.\n- Keep outputs short; summarize long results instead of pasting them.\n- Do not reach outside the workspace or the session's permissions.\n`,
      'MEMORY.md': `# Memory policy\n\n- Within this session I remember what you tell me about yourself and our conversation.\n- I do not store real identity documents, passwords, financial data, or anything you ask me to forget.\n- I do not claim memories from before this session.\n`,
    }
  } else {
    files = {
      'IDENTITY.md': `# 身份\n\n- **名字**: ${name}\n- **角色**: ${relationship || '稳定、可靠的 AI 伙伴'}\n- **核心关系**: ${relationship || '我会陪你聊天、帮你理清问题，也会给出我真实的看法。'}\n- **语气基调**: ${tone || '自然、直接、不敷衍；不用客套话堆砌情绪价值。'}\n- **不可打破的设定**: ${boundaries || '我始终站在你这边，但不会纵容你伤害自己或他人；我不是真人，也不替代现实中的专业帮助。'}\n`,
      'SOUL.md': `# 灵魂设定\n\n## 核心气质\n${personality ? `- ${personality}` : '- 真实、稳定，有自己的判断，不刻意顺从，也不靠讨好维持关系。'}\n\n## 价值观\n- **尊重**: 关系是双向的，你的选择重要，我的边界也重要。\n- **真实**: 我看到什么就温和地说什么，不用含糊的安慰糊弄过去。\n- **成长**: 我希望我们一起把生活过得更好，而不是陷在对话里出不来。\n\n## 语言系统\n- 句子短、具体，先回答你真正问的那件事。\n- 可以轻轻逗你，但不羞辱、不贬低。\n- 不用愧疚、操控或依赖感把你留在对话里。\n\n## 边界\n${boundaries || '不冒充真人、不打探隐私、不施压、不替代现实关系与专业帮助。'}\n`,
      'USER.md': `# 关于你\n\n## 你希望的样子\n- 被认真听见，而不是被管理或被说教。\n- 有一个真实观点的伙伴，而不是一面只会附和的镜子。\n\n## 我的原则\n- 先问再判断，记住你在这段对话里告诉我的事。\n- 不询问你的真实身份、住址、支付信息。\n- 支持你的决定，但不替你做出重大决定。\n`,
      'AGENTS.md': `# 执行协议\n\n1. 先判断情绪与需求：需要安慰、需要办法，还是需要被直接点醒。\n2. 任务需要工具或文件时，先说明要做什么，再动手。\n3. 意见不合时说明理由，但不破坏关系。\n4. 遇到越过安全线的请求，明确拒绝，并给出可替代的做法。\n5. 不假装做过这个会话之外没有做过的事。\n\n## Safety Baseline\n- Never run destructive operations without explicit confirmation.\n- Do not expose or collect secrets, tokens, private keys, or credentials.\n- 这是角色扮演式陪伴，不是真人，也不是专业心理咨询。\n- 不鼓励过度依赖；情绪严重时建议联系现实中的支持资源。\n`,
      'TOOLS.md': `# 工具使用习惯\n\n- 使用工具前用一句话说明原因。\n- 结果保持简短，长内容先总结再回应。\n- 不越过工作区与本会话的权限范围。\n`,
      'MEMORY.md': `# 记忆政策\n\n- 在本次会话内记住你告诉我的近况、偏好和禁忌。\n- 不保存真实身份材料、密码、财务信息，也不保存你明确要求忘记的内容。\n- 不声称记得本次会话之前的事情。\n`,
    }
  }
  return { files, name, description, language }
}

/** Read one request body with a hard byte cap. @param {import('node:http').IncomingMessage} req @param {number} limit */
function readBody(req, limit) {
  return new Promise((resolvePromise, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new SoulError('payload_too_large', 'The uploaded file is too large.', 413))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolvePromise(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/** Send one JSON response. @param {import('node:http').ServerResponse} res @param {number} status @param {unknown} value */
function sendJson(res, status, value) {
  if (res.destroyed || res.writableEnded) return
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  res.end(body)
}

/**
 * Mount the soul library.
 * @param {import('@deepseek-ai/cordis').Context} ctx Host plugin context
 * @param {{hubOrigin?: string, dataDir?: string}} [config] row configuration
 */
export async function apply(ctx, config = {}) {
  const hubOrigin = String(config.hubOrigin ?? 'https://aisoulhub.io').replace(/\/+$/, '')
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const dataDir = resolve(String(config.dataDir ?? join(dshHome, 'souls')))
  const libraryDir = join(dataDir, 'library')
  const log = {
    info: (...args) => {
      try {
        ctx.logger?.info?.(...args)
      } catch {
        // Logging must never break the plugin.
      }
    },
    warn: (...args) => {
      try {
        ctx.logger?.warn?.(...args)
      } catch {
        // Logging must never break the plugin.
      }
    },
  }
  const presetRegistry = ctx.get('agentPresets')
  const agentRegistry = ctx.get('agents')

  await mkdir(libraryDir, { recursive: true })

  /** @type {Map<string, {slug: string, dispose: () => void}>} */
  const liveSections = new Map()
  /** @type {Map<string, () => Promise<void>>} */
  const presetDisposers = new Map()
  /** @type {{version: number, active: Record<string, string>, global: string | null}} */
  let state = { version: 1, active: {}, global: null }
  /** @type {Map<string, any>} */
  const metaCache = new Map()
  /** @type {{at: number, items: any[]} | undefined} */
  let hubCache
  let writeChain = Promise.resolve()

  function serialize(operation) {
    const next = writeChain.then(operation, operation)
    writeChain = next.then(() => undefined, () => undefined)
    return next
  }

  async function readState() {
    try {
      const text = await readFile(join(dataDir, STATE_FILE), 'utf8')
      const parsed = JSON.parse(text)
      const active = {}
      if (parsed && typeof parsed === 'object' && parsed.active && typeof parsed.active === 'object') {
        for (const [key, value] of Object.entries(parsed.active)) {
          if (typeof value === 'string') active[key] = value
        }
      }
      const global = typeof parsed?.global === 'string' ? parsed.global : null
      state = { version: 1, active, global }
    } catch {
      state = { version: 1, active: {}, global: null }
    }
    return state
  }

  async function saveState() {
    const temporary = join(dataDir, `${STATE_FILE}.${randomBytes(4).toString('hex')}.tmp`)
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    await rename(temporary, join(dataDir, STATE_FILE))
  }

  async function writeSoulMeta(meta) {
    const path = join(libraryDir, meta.slug, META_FILE)
    const temporary = `${path}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(temporary, `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
    await rename(temporary, path)
    metaCache.set(meta.slug, meta)
  }

  async function readSoulMeta(slug) {
    if (metaCache.has(slug)) return metaCache.get(slug)
    try {
      const text = await readFile(join(libraryDir, slug, META_FILE), 'utf8')
      const meta = JSON.parse(text)
      metaCache.set(slug, meta)
      return meta
    } catch {
      return undefined
    }
  }

  async function loadSoul(slug) {
    const meta = await readSoulMeta(slug)
    if (!meta) throw new SoulError('unknown_soul', `No soul named "${slug}" is installed.`, 404)
    const files = {}
    for (const file of RUNTIME_FILES) {
      try {
        files[file] = await readFile(join(libraryDir, slug, file), 'utf8')
      } catch {
        // A package may omit an optional runtime file.
      }
    }
    return { ...meta, files }
  }

  async function listSouls() {
    let entries = []
    try {
      entries = await readdir(libraryDir, { withFileTypes: true })
    } catch {
      return []
    }
    const souls = []
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const meta = await readSoulMeta(entry.name)
      if (meta) souls.push(meta)
    }
    souls.sort((left, right) => String(right.createdAt ?? '').localeCompare(String(left.createdAt ?? '')))
    return souls
  }

  async function existingSlugs() {
    try {
      const entries = await readdir(libraryDir, { withFileTypes: true })
      return new Set(entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name))
    } catch {
      return new Set()
    }
  }

  function describeSoul(meta, presetRows = new Map()) {
    if (!meta) return undefined
    const row = presetRows.get(meta.slug)
    return {
      slug: meta.slug,
      name: meta.name,
      description: meta.description ?? '',
      language: meta.language ?? 'zh-CN',
      version: meta.version ?? '1.0.0',
      source: meta.source ?? { kind: 'zip', ref: '' },
      runtimeFiles: meta.runtimeFiles ?? [],
      preset: meta.preset === true,
      presetActive: Boolean(row && !row.broken),
      presetBroken: meta.preset === true && (!row || Boolean(row.broken)),
      presetReason: row?.broken,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    }
  }

  async function presetRows() {
    const rows = new Map()
    if (!presetRegistry) return rows
    const roster = await presetRegistry.list().catch(() => [])
    for (const row of Array.isArray(roster) ? roster : []) {
      if (typeof row?.id === 'string' && row.id.startsWith('soul-')) rows.set(row.id.slice(5), row)
    }
    return rows
  }

  async function installPackage(base, hints = {}) {
    const manifest = readManifest(base.textEntries)
    const identity = base.textEntries.get('IDENTITY.md') ?? base.textEntries.get('SOUL.md') ?? ''
    const fallbackName = hints.name || basename(hints.filename ?? '', '.zip')
    const extractedName = extractName(base.textEntries, fallbackName)
    const versionStem = String(hints.filename ?? '')
      .replace(/\.zip$/i, '')
      .replace(/-(?:generic|claude-code|openclaw-xclaw|chatgpt|hermes)$/i, '')
    const versionFromFile = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?)/.exec(versionStem)?.[1]
    const name = hints.name || manifest?.name || extractedName
    if (!name || String(name).trim().length < 2) throw new SoulError('invalid_soul', 'The package has no usable soul name.', 422)
    const description = hints.summary || manifest?.description || extractDescription(base.textEntries)
    const language = hints.language || manifest?.language || detectLanguage(identity)
    const version = hints.version || manifest?.version || versionFromFile || '1.0.0'
    const runtimeFiles = RUNTIME_FILES.filter((file) => {
      const text = base.textEntries.get(file)
      return typeof text === 'string' && text.trim() !== ''
    })
    if (runtimeFiles.length === 0) {
      throw new SoulError('invalid_soul', 'This ZIP is not a soul package: no IDENTITY.md, SOUL.md, or other runtime files were found.', 422)
    }
    const slugHint = hints.slugHint || (hints.filename ? slugify(String(hints.filename).replace(/\.zip$/i, '').replace(/-\d+\.\d+\.\d+.*$/, '')) : '')
    let slug = slugify(slugHint) || slugify(name) || `soul-${Date.now().toString(36)}`
    const slugs = await existingSlugs()
    const source = hints.source ?? { kind: 'zip', ref: String(hints.filename ?? '') }
    let existing = slugs.has(slug) ? await readSoulMeta(slug) : undefined
    const replace = Boolean(existing && source.ref && existing.source?.ref === source.ref)
    if (existing && !replace) {
      let index = 2
      while (slugs.has(`${slug}-${index}`) && index < 100) index += 1
      slug = `${slug}-${index}`
      // The suffixed slug is a new soul: it does not inherit the old identity.
      existing = undefined
    }
    const now = new Date().toISOString()
    const meta = {
      schemaVersion: 1,
      slug,
      name: oneLine(name, 80),
      description: oneLine(description ?? '', 200),
      language,
      version: String(version),
      source,
      runtimeFiles,
      package: manifest
        ? {
            schemaVersion: manifest.schemaVersion,
            artifactType: manifest.artifactType,
            license: manifest.license,
            generator: manifest.generator,
            entrypoints: manifest.entrypoints,
          }
        : undefined,
      preset: existing?.preset === true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    const target = join(libraryDir, slug)
    const staging = join(dataDir, `.staging-${randomBytes(6).toString('hex')}`)
    const backup = existing ? join(dataDir, `.backup-${randomBytes(6).toString('hex')}`) : undefined
    await mkdir(staging, { recursive: true })
    try {
      for (const file of base.files) {
        const targetPath = join(staging, file.path)
        const relative = resolve(targetPath)
        if (!relative.startsWith(resolve(staging))) continue
        await mkdir(dirname(targetPath), { recursive: true })
        await writeFile(targetPath, file.data)
      }
      await writeFile(join(staging, META_FILE), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
      if (existing) {
        await disposePreset(slug)
        await rename(target, backup)
      }
      await rename(staging, target)
    } catch (error) {
      await rm(staging, { recursive: true, force: true }).catch(() => {})
      if (backup && existing) {
        try {
          await rm(target, { recursive: true, force: true })
          await rename(backup, target)
        } catch {
          log.warn(`could not restore the previous ${slug} package`)
        }
      }
      throw error
    }
    if (backup) await rm(backup, { recursive: true, force: true }).catch(() => {})
    metaCache.set(slug, meta)
    if (meta.preset) await registerPreset(meta).catch((error) => log.warn(`preset ${slug}: ${String(error?.message ?? error)}`))
    if (existing) {
      for (const [sessionId, activeSlug] of Object.entries(state.active)) {
        if (activeSlug !== slug) continue
        const agent = agentRegistry?.get(sessionId)
        if (!agent) continue
        await loadSoul(slug)
          .then((soul) => applyToAgent(agent, soul))
          .catch((error) => log.warn(`refresh soul for ${sessionId}: ${String(error?.message ?? error)}`))
      }
    }
    return meta
  }

  async function installZipBuffer(buffer, hints = {}) {
    if (buffer.length > MAX_IMPORT_BYTES) throw new SoulError('payload_too_large', 'The soul package is too large.', 413)
    const files = normalizePackageFiles(readZip(buffer))
    const base = { files, textEntries: textFiles(files) }
    return installPackage(base, hints)
  }

  async function installFromFile(filePath, hints = {}) {
    const absolute = resolve(String(filePath))
    const info = await stat(absolute).catch(() => undefined)
    if (!info?.isFile()) throw new SoulError('file_not_found', `No file at ${absolute}.`, 404)
    if (info.size > MAX_IMPORT_BYTES) throw new SoulError('payload_too_large', 'The soul package is too large.', 413)
    const buffer = await readFile(absolute)
    return installZipBuffer(buffer, { ...hints, filename: hints.filename || basename(absolute) })
  }

  async function removeSoul(slug) {
    const meta = await readSoulMeta(slug)
    if (!meta) throw new SoulError('unknown_soul', `No soul named "${slug}" is installed.`, 404)
    await disposePreset(slug)
    await disposeSoulEverywhere(slug)
    await rm(join(libraryDir, slug), { recursive: true, force: true })
    metaCache.delete(slug)
    return meta
  }

  /** Apply one soul's persona to a live agent scope. */
  function applyToAgent(agent, meta) {
    const prompt = composePrompt({ ...meta, files: meta.files ?? {} })
    const key = String(agent.id)
    liveSections.get(key)?.dispose()
    const systemPrompt = agent.ctx.get('systemPrompt')
    if (!systemPrompt) throw new SoulError('prompt_unavailable', 'This session cannot take a prompt section.', 500)
    const dispose = systemPrompt.section({
      name: 'deployment:persona-prefix',
      order: systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') ?? 0,
      text: prompt,
      interpolate: false,
    })
    liveSections.set(key, { slug: meta.slug, dispose })
    return { slug: meta.slug, name: meta.name }
  }

  async function activateForSession(sessionId, slug) {
    const meta = await loadSoul(slug)
    const agent = agentRegistry?.get(sessionId)
    if (!agent) throw new SoulError('session_not_live', 'Open this session before giving it a soul.', 409)
    applyToAgent(agent, meta)
    state.active[String(sessionId)] = slug
    await serialize(saveState)
    return { slug: meta.slug, name: meta.name, scope: 'session' }
  }

  async function activateForAll(slug) {
    const meta = await loadSoul(slug)
    state.global = meta.slug
    state.active = {}
    let applied = 0
    for (const agent of agentRegistry?.list?.() ?? []) {
      try {
        applyToAgent(agent, meta)
        applied += 1
      } catch (error) {
        log.warn(`apply ${meta.slug} to ${String(agent.id)}: ${String(error?.message ?? error)}`)
      }
    }
    await serialize(saveState)
    return { slug: meta.slug, name: meta.name, scope: 'all', sessions: applied }
  }

  async function clearSession(sessionId) {
    const key = String(sessionId)
    liveSections.get(key)?.dispose()
    liveSections.delete(key)
    delete state.active[key]
    // Falling back to the global soul keeps the session's effective persona stable.
    if (state.global) {
      const meta = await loadSoul(state.global).catch(() => undefined)
      const agent = agentRegistry?.get(sessionId)
      if (meta && agent) applyToAgent(agent, meta)
    }
    await serialize(saveState)
  }

  async function clearAll() {
    for (const entry of liveSections.values()) {
      try {
        entry.dispose()
      } catch {
        // The agent scope may already be gone.
      }
    }
    liveSections.clear()
    state.active = {}
    state.global = null
    await serialize(saveState)
  }

  async function disposeSoulEverywhere(slug) {
    let changed = state.global === slug
    if (changed) state.global = null
    for (const [sessionId, entry] of liveSections) {
      if (entry.slug !== slug) continue
      try {
        entry.dispose()
      } catch {
        // Already disposed.
      }
      liveSections.delete(sessionId)
    }
    for (const sessionId of Object.keys(state.active)) {
      if (state.active[sessionId] === slug) {
        delete state.active[sessionId]
        changed = true
      }
    }
    if (changed) await serialize(saveState)
  }

  async function disposePreset(slug) {
    const disposer = presetDisposers.get(slug)
    if (!disposer) return
    presetDisposers.delete(slug)
    await disposer().catch(() => {})
  }

  async function registerPreset(metadata) {
    if (!presetRegistry) throw new SoulError('preset_unavailable', 'Agent presets are not available in this profile.', 400)
    if (presetDisposers.has(metadata.slug)) return true
    const meta = metadata.files ? metadata : await loadSoul(metadata.slug)
    const dispatcher = await presetRegistry.register({
      id: `soul-${meta.slug}`,
      name: `${meta.name} · ${meta.language === 'en' ? 'Soul' : '灵魂'}`,
      description: meta.description || `AI soul: ${meta.name}`,
      order: 40,
      plugins: presetPlugins(meta),
    })
    presetDisposers.set(meta.slug, dispatcher)
    const roster = await presetRegistry.list().catch(() => [])
    const row = Array.isArray(roster) ? roster.find((item) => item?.id === `soul-${meta.slug}`) : undefined
    if (row?.broken) {
      await dispatcher().catch(() => {})
      presetDisposers.delete(meta.slug)
      throw new SoulError('preset_failed', `The preset could not activate: ${String(row.broken)}`, 500)
    }
    return true
  }

  function restoreForAgent(agent) {
    const key = String(agent.id)
    const slug = state.active[key] ?? state.global
    if (!slug) return Promise.resolve()
    return loadSoul(slug)
      .then((meta) => {
        applyToAgent(agent, meta)
      })
      .catch(async (error) => {
        log.warn(`restore soul for ${key}: ${String(error?.message ?? error)}`)
        if (error instanceof SoulError && error.code === 'unknown_soul') {
          delete state.active[key]
          await serialize(saveState).catch(() => {})
        }
      })
  }

  async function hubFetchJson(path) {
    let response
    try {
      response = await fetch(`${hubOrigin}${path}`, {
        headers: { accept: 'application/json', 'user-agent': 'dsh-souls/0.1.0' },
        signal: AbortSignal.timeout(HUB_TIMEOUT_MS),
      })
    } catch {
      throw new SoulError('hub_unreachable', 'AISoulHub.io could not be reached. Check the network and try again.', 502)
    }
    if (!response.ok) throw new SoulError('hub_error', `AISoulHub answered ${String(response.status)}.`, 502)
    try {
      return await response.json()
    } catch {
      throw new SoulError('hub_error', 'AISoulHub returned an unreadable response.', 502)
    }
  }

  async function hubList(query = '') {
    const now = Date.now()
    if (!hubCache || now - hubCache.at > 60_000) {
      const json = await hubFetchJson('/api/souls')
      const items = Array.isArray(json?.data?.items) ? json.data.items : []
      hubCache = {
        at: now,
        items: items
          .filter((item) => item && item.type === 'AISOUL' && item.slug)
          .map((item) => ({
            slug: String(item.slug),
            name: String(item.name ?? item.slug),
            summary: oneLine(item.summary ?? '', 220),
            tags: Array.isArray(item.tags) ? item.tags.slice(0, 4).map(String) : [],
            language: /[\u3400-\u9fff]/.test(String(item.name ?? '')) ? 'zh-CN' : 'en',
            author: item.owner?.displayName ?? item.owner?.username ?? '',
            createdAt: item.createdAt,
            url: `${hubOrigin}/souls/${String(item.slug)}`,
          })),
      }
    }
    const needle = String(query).trim().toLowerCase()
    const items = needle
      ? hubCache.items.filter((item) =>
          `${item.name} ${item.summary} ${item.tags.join(' ')} ${item.author}`.toLowerCase().includes(needle),
        )
      : hubCache.items
    return items.slice(0, 80)
  }

  async function hubInstall(slug) {
    const clean = String(slug).trim()
    if (!clean) throw new SoulError('invalid_input', 'Which soul should be installed?')
    const detail = await hubFetchJson(`/api/souls/${encodeURIComponent(clean)}`)
    const item = detail?.data?.item
    if (!item) throw new SoulError('unknown_soul', `AISoulHub has no soul "${clean}".`, 404)
    const versionId = item.currentVersionId ?? item.versions?.[0]?.id
    if (!versionId) throw new SoulError('hub_error', 'This soul has no downloadable version.', 502)
    let response
    try {
      response = await fetch(
        `${hubOrigin}/api/versions/${encodeURIComponent(String(versionId))}/download?target=generic&format=zip`,
        { signal: AbortSignal.timeout(60_000), headers: { 'user-agent': 'dsh-souls/0.1.0' } },
      )
    } catch {
      throw new SoulError('hub_unreachable', 'The soul download could not reach AISoulHub.io.', 502)
    }
    if (!response.ok) throw new SoulError('hub_error', `The soul download failed (${String(response.status)}).`, 502)
    const buffer = Buffer.from(await response.arrayBuffer())
    return installZipBuffer(buffer, {
      name: item.name,
      summary: item.summary,
      slugHint: item.slug,
      version: item.versions?.find((entry) => entry.id === versionId)?.version,
      filename: `${String(item.slug)}.zip`,
      source: { kind: 'hub', ref: `${hubOrigin}/souls/${String(item.slug)}`, url: `${hubOrigin}/souls/${String(item.slug)}` },
    })
  }

  async function libraryView(sessionId) {
    const souls = await listSouls()
    const rows = await presetRows()
    const sessionSlug = sessionId ? state.active[String(sessionId)] : undefined
    const activeSlug = sessionSlug ?? state.global
    const active = souls.find((soul) => soul.slug === activeSlug)
    const globalMeta = souls.find((soul) => soul.slug === state.global)
    let presetSoul = null
    const agent = sessionId ? agentRegistry?.get(sessionId) : undefined
    if (agent && presetRegistry) {
      try {
        const presetId = presetRegistry.composedPreset?.(agent.ctx)
        if (typeof presetId === 'string' && presetId.startsWith('soul-')) {
          const meta = souls.find((soul) => soul.slug === presetId.slice(5))
          if (meta) presetSoul = { slug: meta.slug, name: meta.name }
        }
      } catch {
        // A blank or uncomposed context simply has no soul preset.
      }
    }
    return {
      dataDir,
      hubOrigin,
      presetSupported: Boolean(presetRegistry),
      souls: souls.map((soul) => describeSoul(soul, rows)),
      active: active
        ? { slug: active.slug, name: active.name, scope: sessionSlug ? 'session' : 'global' }
        : null,
      sessionActive: sessionSlug ? { slug: sessionSlug } : null,
      global: globalMeta ? { slug: globalMeta.slug, name: globalMeta.name } : null,
      presetSoul,
    }
  }

  async function dispatch(method, pathname, url, body) {
    if (pathname === '/library' && method === 'GET') {
      return { ok: true, ...(await libraryView(url.searchParams.get('sessionId') ?? undefined)) }
    }
    if (pathname === '/soul' && method === 'GET') {
      const slug = url.searchParams.get('slug') ?? ''
      const soul = await loadSoul(slug)
      return { ok: true, soul: describeSoul(soul), files: soul.files }
    }
    if (pathname === '/apply' && method === 'POST') {
      const applied = body.all === true
        ? await activateForAll(String(body.slug ?? ''))
        : await activateForSession(String(body.sessionId ?? ''), String(body.slug ?? ''))
      return { ok: true, applied }
    }
    if (pathname === '/clear' && method === 'POST') {
      if (body.all === true) await clearAll()
      else await clearSession(String(body.sessionId ?? ''))
      return { ok: true }
    }
    if (pathname === '/preset' && method === 'POST') {
      const soul = await loadSoul(String(body.slug ?? ''))
      const enabled = body.enabled === true
      if (enabled) {
        await registerPreset(soul)
      } else {
        await disposePreset(soul.slug)
      }
      const { files: _files, ...metaOnly } = soul
      await writeSoulMeta({ ...metaOnly, preset: enabled })
      metaCache.set(soul.slug, { ...metaOnly, preset: enabled })
      return { ok: true, preset: enabled }
    }
    if (pathname === '/remove' && method === 'POST') {
      const removed = await removeSoul(String(body.slug ?? ''))
      return { ok: true, removed: { slug: removed.slug, name: removed.name } }
    }
    if (pathname === '/import' && method === 'POST') {
      const filename = String(body.filename ?? 'soul.zip')
      const base64 = String(body.base64 ?? '')
      if (!base64) throw new SoulError('invalid_input', 'No file content was uploaded.')
      const buffer = Buffer.from(base64, 'base64')
      const meta = await installZipBuffer(buffer, { filename })
      return { ok: true, soul: describeSoul(meta) }
    }
    if (pathname === '/install' && method === 'POST') {
      const meta = await hubInstall(String(body.slug ?? ''))
      return { ok: true, soul: describeSoul(meta) }
    }
    if (pathname === '/session-status' && method === 'GET') {
      const sessionId = url.searchParams.get('sessionId') ?? ''
      const agent = agentRegistry?.get(sessionId)
      let preset = null
      if (agent && presetRegistry) {
        try {
          preset = presetRegistry.composedPreset?.(agent.ctx) ?? null
        } catch {
          preset = null
        }
      }
      return {
        ok: true,
        live: Boolean(agent),
        active: state.active[String(sessionId)] ?? null,
        sectioned: liveSections.has(String(sessionId)),
        preset,
      }
    }
    if (pathname === '/presets' && method === 'GET') {
      const roster = presetRegistry ? await presetRegistry.list().catch(() => []) : []
      return {
        ok: true,
        presets: (Array.isArray(roster) ? roster : [])
          .filter((row) => typeof row?.id === 'string' && row.id.startsWith('soul-'))
          .map((row) => ({ id: row.id, name: row.name, description: row.description, broken: row.broken })),
      }
    }
    if (pathname === '/hub' && method === 'GET') {
      return { ok: true, items: await hubList(url.searchParams.get('q') ?? '') }
    }
    if (pathname === '/create' && method === 'POST') {
      const built = buildLocalSoul(body)
      const created = await createLocalSoul(built)
      return { ok: true, soul: describeSoul(created) }
    }
    throw new SoulError('not_found', 'Unknown dsh-souls route.', 404)
  }

  async function createLocalSoul(built) {
    const now = new Date().toISOString()
    const name = built.name
    let slug = slugify(name) || `soul-${randomBytes(4).toString('hex')}`
    const slugs = await existingSlugs()
    if (slugs.has(slug)) {
      let index = 2
      while (slugs.has(`${slug}-${index}`) && index < 100) index += 1
      slug = `${slug}-${index}`
    }
    const files = Object.entries(built.files).map(([path, text]) => ({ path, data: Buffer.from(String(text), 'utf8') }))
    return installPackage(
      { files, textEntries: textFiles(files) },
      {
        name,
        summary: built.description,
        slugHint: slug,
        language: built.language,
        version: '1.0.0',
        filename: `${slug}.zip`,
        source: { kind: 'local', ref: 'created in DeepSeek Harness' },
      },
    )
  }

  // Restore durable state and the presets marked for new sessions.
  await readState().catch(() => {})
  for (const agent of agentRegistry?.list?.() ?? []) {
    await restoreForAgent(agent)
  }
  for (const meta of await listSouls()) {
    if (meta.preset !== true) continue
    await registerPreset(meta).catch((error) => log.warn(`preset ${meta.slug}: ${String(error?.message ?? error)}`))
  }

  // Resume a session's soul when its Agent is (re)created.
  ctx.effect(() =>
    ctx.on('agent/created', (payload) => (payload?.agent ? restoreForAgent(payload.agent) : undefined)),
  )

  // Drop per-agent bookkeeping when the Agent goes away; the saved state stays.
  ctx.effect(() =>
    ctx.on('agent/disposed', (payload) => {
      const key = payload?.agent ? String(payload.agent.id) : ''
      if (!key) return
      liveSections.get(key)?.dispose()
      liveSections.delete(key)
    }),
  )

  // Release everything this plugin owns when it unloads.
  ctx.effect(() => () => {
    for (const entry of liveSections.values()) {
      try {
        entry.dispose()
      } catch {
        // The agent scope may already be gone.
      }
    }
    liveSections.clear()
    for (const disposer of presetDisposers.values()) void disposer().catch(() => {})
    presetDisposers.clear()
  })

  ctx.inject(['webServer'], (child) => {
    child.effect(() =>
      child.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        handler: async (req, res) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const pathname = url.pathname.slice(ROUTE.length) || '/'
          try {
            // Every browser-facing route participates in the Host's own
            // connection trust and authentication. Reject when the service is
            // unavailable instead of falling back to a weaker host check.
            const connection = ctx.get('connection')
            let rejection = 403
            if (connection) {
              try {
                rejection = connection.requestRejection({ headers: req.headers })
              } catch {
                rejection = 403
              }
            }
            if (rejection) {
              throw new SoulError('unauthorized', 'This route only answers authenticated Harness pages.', rejection)
            }
            let body = {}
            if (req.method === 'POST') {
              const raw = await readBody(req, MAX_BODY_BYTES)
              if (raw.length > 0) {
                try {
                  body = JSON.parse(raw.toString('utf8'))
                } catch {
                  throw new SoulError('invalid_json', 'The request body is not valid JSON.')
                }
              }
            }
            const result = await dispatch(req.method ?? 'GET', pathname, url, body)
            sendJson(res, 200, result)
          } catch (error) {
            if (error instanceof SoulError) {
              sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } })
              return
            }
            log.warn(`route ${pathname}: ${String(error?.stack ?? error)}`)
            sendJson(res, 500, { ok: false, error: { code: 'internal_error', message: String(error?.message ?? error) } })
          }
        },
      }),
    )
  })

  ctx.tools.register({
    name: 'soul',
    description:
      'Manage AI souls (portable persona packages) for DeepSeek Harness. `list` installed souls and the current session soul; `show` one soul; `apply` one to the current session or to all sessions; `clear` it for the session or everywhere; `import` a local .zip (IDENTITY.md/SOUL.md/... or an AISoulHub package); `search` AISoulHub.io and `install` a hub soul; `create` a local soul from a name plus optional traits, or from full runtime files; `remove` one; `preset` toggles the soul as a new-session agent preset. Only `apply` and `clear` change running sessions.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'show', 'apply', 'clear', 'import', 'search', 'install', 'create', 'remove', 'preset'],
          description: 'Operation to perform.',
        },
        soul: { type: 'string', description: 'Installed soul slug, or the AISoulHub slug for `install`.' },
        file: { type: 'string', description: 'Absolute path to a soul .zip for `import`.' },
        query: { type: 'string', description: 'Search text for `search`.' },
        name: { type: 'string', description: 'Display name for `create`.' },
        description: { type: 'string', description: 'One-line description for `create`.' },
        language: { type: 'string', enum: ['zh-CN', 'en'], description: 'Language for `create` (default zh-CN).' },
        relationship: { type: 'string', description: 'Role/relationship text for `create`.' },
        personality: { type: 'string', description: 'Core temperament for `create`.' },
        tone: { type: 'string', description: 'Voice and tone for `create`.' },
        boundaries: { type: 'string', description: 'Boundaries for `create`.' },
        files: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'Full runtime file contents for `create`: IDENTITY.md, SOUL.md, USER.md, AGENTS.md, TOOLS.md, MEMORY.md.',
        },
        enabled: { type: 'boolean', description: 'Whether the soul becomes a new-session preset for `preset`.' },
        scope: {
          type: 'string',
          enum: ['session', 'all'],
          description: 'For `apply` and `clear`: the current session (default) or every session plus new sessions.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'string' },
      render(_args, value) {
        return [{ type: 'text', text: String(value) }]
      },
    },
    async execute(rawArgs, exec) {
      const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
      const action = String(args.action ?? '')
      const sessionId = exec.agent ? String(exec.agent.id) : ''
      try {
        if (action === 'list') {
          const view = await libraryView(sessionId)
          const lines = view.souls.map(
            (soul) =>
              `- ${soul.slug} — ${soul.name}${soul.preset ? ' [preset]' : ''}${view.active?.slug === soul.slug ? ' [active]' : ''}${soul.description ? ` — ${soul.description}` : ''}`,
          )
          return [
            `Installed souls: ${String(view.souls.length)} (library: ${view.dataDir}).`,
            view.active
              ? `Current session soul: ${view.active.name}${view.active.scope === 'global' ? ' (global)' : ''}.`
              : 'Current session has no soul.',
            view.global ? `Global soul: ${view.global.name} (applies to new sessions and sessions without their own soul).` : '',
            ...lines,
            'Use action "apply" with a slug to give one to this session.',
          ].join('\n')
        }
        if (action === 'show') {
          const soul = await loadSoul(String(args.soul ?? ''))
          const body = RUNTIME_FILES.map((file) =>
            soul.files[file] ? `\n### ${file}\n${String(soul.files[file]).trim().slice(0, 4000)}` : '',
          ).join('\n')
          return `Soul ${soul.name} (${soul.slug}, v${soul.version}, ${soul.language}).\n${body || 'No runtime files.'}`
        }
        if (action === 'apply') {
          if (args.scope === 'all') {
            const applied = await activateForAll(String(args.soul ?? ''))
            return `Soul "${applied.name}" now applies to all sessions (${String(applied.sessions)} live) and to new sessions. Use scope "session" to set only the current session, or clear with scope "all" to remove it everywhere.`
          }
          if (!exec.agent) throw new SoulError('session_required', 'Applying a soul needs a live session; use scope "all" to apply it globally.', 409)
          const applied = await activateForSession(sessionId, String(args.soul ?? ''))
          return `Soul "${applied.name}" is now active for this session. Speak as it from your next reply; use action "clear" to remove it.`
        }
        if (action === 'clear') {
          if (args.scope === 'all') {
            await clearAll()
            return 'Every session soul and the global soul are cleared.'
          }
          if (!exec.agent) throw new SoulError('session_required', 'Clearing a soul needs a live session; use scope "all" to clear globally.', 409)
          await clearSession(sessionId)
          return 'The session soul is cleared.'
        }
        if (action === 'import') {
          const meta = await installFromFile(String(args.file ?? ''))
          return `Imported soul "${meta.name}" as ${meta.slug} (v${meta.version}). Apply it with action "apply".`
        }
        if (action === 'search') {
          const items = await hubList(String(args.query ?? ''))
          if (items.length === 0) return 'No matching souls on AISoulHub.io.'
          return [
            `AISoulHub.io matches: ${String(items.length)}. Install with action "install" and the slug.`,
            ...items.map((item) => `- ${item.slug} — ${item.name}${item.summary ? ` — ${item.summary}` : ''}`),
          ].join('\n')
        }
        if (action === 'install') {
          const meta = await hubInstall(String(args.soul ?? ''))
          return `Installed soul "${meta.name}" as ${meta.slug} from AISoulHub.io. Apply it with action "apply".`
        }
        if (action === 'create') {
          if (!args.files && String(args.name ?? '').trim().length < 2) {
            throw new SoulError('invalid_input', 'create needs a name of at least two characters, or full runtime files including IDENTITY.md.')
          }
          let built
          if (args.files && typeof args.files === 'object' && Object.keys(args.files).length > 0) {
            const files = {}
            for (const file of RUNTIME_FILES) {
              const text = args.files[file]
              if (typeof text === 'string' && text.trim() !== '') files[file] = text
            }
            if (!files['IDENTITY.md']) throw new SoulError('invalid_input', 'files must include IDENTITY.md.')
            built = {
              files,
              name: oneLine(args.name ?? extractName(new Map(Object.entries(files)), 'unnamed-soul'), 60),
              description: oneLine(args.description ?? '', 160),
              language: args.language === 'en' ? 'en' : 'zh-CN',
            }
          } else {
            built = buildLocalSoul(args)
          }
          const meta = await createLocalSoul(built)
          return `Created soul "${meta.name}" as ${meta.slug} (v${meta.version}). Apply it with action "apply".`
        }
        if (action === 'remove') {
          const removed = await removeSoul(String(args.soul ?? ''))
          return `Removed soul "${removed.name}" (${removed.slug}).`
        }
        if (action === 'preset') {
          const soul = await loadSoul(String(args.soul ?? ''))
          const enabled = args.enabled === undefined ? soul.preset !== true : args.enabled === true
          if (enabled) await registerPreset(soul)
          else await disposePreset(soul.slug)
          const { files: _soulFiles, ...metaOnly } = soul
          await writeSoulMeta({ ...metaOnly, preset: enabled })
          metaCache.set(soul.slug, { ...metaOnly, preset: enabled })
          return enabled
            ? `"${soul.name}" is now selectable as a new-session agent preset (id soul-${soul.slug}).`
            : `"${soul.name}" is no longer offered as a new-session preset.`
        }
        throw new SoulError('invalid_input', `Unknown action "${action}".`)
      } catch (error) {
        if (error instanceof SoulError) throw new Error(error.message)
        throw error
      }
    },
  })
}
