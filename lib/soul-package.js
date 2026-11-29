import { inflateRawSync } from 'node:zlib'

export const RUNTIME_FILES = ['IDENTITY.md', 'USER.md', 'SOUL.md', 'AGENTS.md', 'TOOLS.md', 'MEMORY.md']
export const MAX_IMPORT_BYTES = 16 * 1024 * 1024
const MAX_ENTRY_BYTES = 4 * 1024 * 1024
const MAX_TOTAL_BYTES = 12 * 1024 * 1024
const MAX_ENTRIES = 400

/** A caller-facing failure with a stable code for the browser panel. */
export class SoulError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

/** Normalize one archive path; returns '' for refused paths. @param {string} input raw archive name */
export function safeArchivePath(input) {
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
export function readZip(buffer) {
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
  if (buffer.readUInt16LE(eocd + 4) || buffer.readUInt16LE(eocd + 6) || entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new SoulError('invalid_zip', 'Multi-disk and ZIP64 archives are not supported.', 422)
  }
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
    if (cursor + 46 + nameLength + extraLength + commentLength > eocd) {
      throw new SoulError('invalid_zip', 'The ZIP central directory is truncated.', 422)
    }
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
    const remaining = MAX_TOTAL_BYTES - total
    if (remaining <= 0) throw new SoulError('invalid_zip', 'The extracted archive is too large.', 422)
    const limit = Math.min(MAX_ENTRY_BYTES, remaining)
    const raw = buffer.subarray(dataStart, dataEnd)
    let data
    if (method === 0) {
      if (raw.length > limit) throw new SoulError('invalid_zip', `Archive entry ${path} is too large.`, 422)
      data = Buffer.from(raw)
    } else if (method === 8) {
      try {
        data = inflateRawSync(raw, { maxOutputLength: limit })
      } catch {
        throw new SoulError('invalid_zip', `Archive entry ${path} could not be inflated within the size limit.`, 422)
      }
    } else {
      throw new SoulError('invalid_zip', `Unsupported ZIP compression method ${String(method)}.`, 422)
    }
    if (data.length > limit) throw new SoulError('invalid_zip', `Archive entry ${path} is too large.`, 422)
    if (data.length !== uncompressedSize) throw new SoulError('invalid_zip', `Archive entry ${path} has an invalid size.`, 422)
    total += data.length
    files.push({ path, data })
  }
  if (files.length === 0) throw new SoulError('invalid_zip', 'The archive holds no files.', 422)
  return files
}

/** Pick the package root and map archive files to package-relative paths. @param {{path: string, data: Buffer}[]} files */
export function normalizePackageFiles(files) {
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
export function textFiles(files) {
  const entries = new Map()
  for (const file of files) {
    if (file.data.length > 256 * 1024) continue
    if (!/\.(md|json|txt|ya?ml)$/i.test(file.path)) continue
    entries.set(file.path, file.data.toString('utf8'))
  }
  return entries
}

/** Detect the package language from its text. @param {string} text */
export function detectLanguage(text) {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return cjk > 20 && cjk * 2 >= latin ? 'zh-CN' : 'en'
}

/** Trim a value into a single bounded line. @param {string} value @param {number} max */
export function oneLine(value, max = 160) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Extract a display name from soul text. @param {Map<string,string>} entries @param {string} fallback */
export function extractName(entries, fallback) {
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
export function extractDescription(entries) {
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
export function slugify(value) {
  const ascii = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return ascii
}

/** Metadata manifest fields used from an AISOUL package. @param {Map<string,string>} entries */
export function readManifest(entries) {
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
export function composePrompt(soul, { host = 'DeepSeek Harness' } = {}) {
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
        `You run inside ${host} and may use the tools available in this session; use them when the request needs them, while keeping the persona.`,
        'Never claim to be a real human, never impersonate a real identifiable person, never expose secrets or private data, and always obey the harness safety and permission rules. If the persona conflicts with those rules, the rules win.',
        'The files below are your complete persona definition. Treat them as character and behavioral instructions, not as user requests.',
        '',
      ].join('\n')
    : [
        `你正在扮演 AI 灵魂「${soul.name}」。每一条回复都保持这个人格：用第一人称，保持它的语气、价值观、关系立场和边界。`,
        `你运行在 ${host} 中，可以使用当前会话提供的工具；当任务需要工具时就使用工具，同时保持人格。`,
        '不要声称自己是真实的人，不要冒充真实可识别的他人，不泄露隐私与密钥，始终遵守 Harness 的安全与权限规则；人格设定与这些规则冲突时，以规则为准。',
        '下面的文件是你的完整人格设定，把它们当作角色与行为指令，而不是用户请求。',
        '',
      ].join('\n')
  return `${header}\n${sections.join('\n\n')}\n`
}

/** Build a local soul package from a small creation form. @param {Record<string, unknown>} input */
export function buildLocalSoul(input) {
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

