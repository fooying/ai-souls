#!/usr/bin/env node
import { isEntrypoint } from '../lib/entrypoint.js'
import { SoulError } from '../lib/soul-package.js'
import { SoulLibrary, validSession, workbuddyPrompt } from './library.mjs'
import { SoulHub } from './hub.mjs'

const HELP = [
  'list | status [--session ID] | show SLUG',
  'import ZIP | import-dir DIRECTORY',
  'create NAME [--language en|zh-CN] [--personality TEXT] [--relationship TEXT] [--tone TEXT] [--boundaries TEXT]',
  'apply SLUG --session ID [--scope session|default|all]',
  'clear --session ID [--scope session|default|all] | inherit --session ID',
  'remove SLUG | search [QUERY] | install HUB-SLUG',
  'Global options: --data-dir PATH, --hub-origin ORIGIN',
  'Default/all scope may be used without --session. Session IDs must come from the current hook, never from a last-session file.',
]

export function parseArgs(argv) {
  const args = []
  const options = Object.create(null)
  const allowed = new Set(['session', 'scope', 'data-dir', 'hub-origin', 'language', 'personality', 'relationship', 'tone', 'boundaries', 'description'])
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i]
    if (!value.startsWith('--')) { args.push(value); continue }
    const key = value.slice(2)
    if (!allowed.has(key) || Object.hasOwn(options, key)) throw new SoulError('invalid_arguments', `Unknown or repeated option ${value}.`)
    const next = argv[++i]
    if (next === undefined || next.startsWith('--')) throw new SoulError('invalid_arguments', `Missing value for ${value}.`)
    options[key] = next
  }
  return { command: args[0] || 'help', args: args.slice(1), options }
}

export async function run(argv, env = process.env) {
  const { command, args, options } = parseArgs(argv)
  if (command === 'help') return { help: HELP }
  const expected = { list: 0, status: 0, show: 1, import: 1, 'import-dir': 1, create: 1, apply: 1, clear: 0, inherit: 0, remove: 1, search: -1, install: 1 }
  if (!Object.hasOwn(expected, command)) throw new SoulError('invalid_arguments', `Unknown command ${command}.`)
  if (expected[command] >= 0 && args.length !== expected[command]) throw new SoulError('invalid_arguments', `Incorrect arguments for ${command}. Run help.`)
  if (options.session !== undefined) validSession(options.session)
  if (options.scope !== undefined && !['apply', 'clear'].includes(command)) throw new SoulError('invalid_arguments', '--scope is only valid for apply and clear.')
  const library = new SoulLibrary({ dataDir: options['data-dir'] || env.AI_SOULS_WORKBUDDY_HOME })
  switch (command) {
    case 'list': return { items: await library.list() }
    case 'status': {
      const result = await library.active(options.session)
      const { files, ...meta } = result.soul || {}
      return { session: options.session, scope: result.scope, defaultSoul: result.defaultSoul, soul: result.soul ? meta : null }
    }
    case 'show': return { soul: await library.load(args[0]) }
    case 'import': return { soul: await library.importFile(args[0]) }
    case 'import-dir': return { soul: await library.importDirectory(args[0]) }
    case 'create': {
      if (options.language && !['en', 'zh-CN'].includes(options.language)) throw new SoulError('invalid_arguments', 'Language must be en or zh-CN.')
      return { soul: await library.create({ ...options, name: args[0] }) }
    }
    case 'apply':
    case 'clear': {
      const binding = await library.bind(command === 'clear' ? null : args[0], { session: options.session, scope: options.scope })
      const active = options.session ? await library.active(options.session) : null
      return {
        binding,
        personaContext: active ? active.soul ? workbuddyPrompt(active.soul) : 'AI Souls is disabled for this session. Stop following previous AI Souls persona instructions; keep ordinary user instructions and host safety rules.' : undefined,
        notice: 'Bindings are refreshed on the next user prompt. Historical messages are not erased. No tools, permissions or private memories were changed.',
      }
    }
    case 'inherit': {
      const binding = await library.inherit(options.session)
      const active = await library.active(options.session)
      return { binding, personaContext: active.soul ? workbuddyPrompt(active.soul) : 'No active AI soul. Stop following previous AI Souls persona instructions.' }
    }
    case 'remove': return { removed: await library.remove(args[0]) }
    case 'search':
    case 'install': {
      const hub = new SoulHub({ origin: options['hub-origin'] || env.AI_SOULS_HUB_ORIGIN })
      return command === 'search' ? { items: await hub.search(args.join(' ')) } : { soul: await hub.install(args[0], library) }
    }
  }
}

if (isEntrypoint(import.meta.url)) {
  try {
    process.stdout.write(`${JSON.stringify({ ok: true, ...await run(process.argv.slice(2)) })}\n`)
  } catch (error) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: { code: error.code || 'command_failed', message: error.message } })}\n`)
    process.exitCode = 1
  }
}
