import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, inject, name } from '../index.js'

test('DSH tool, live persona sections, global bindings, presets and restore still work', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ai-souls-dsh-'))
  after(() => rm(dataDir, { recursive: true, force: true }))
  const sections = new Map()
  const agents = new Map()
  for (const id of ['one', 'two']) {
    agents.set(id, { id, ctx: { get: () => ({
      getSectionOrder: () => 0,
      section(options) { sections.set(id, options); return () => sections.delete(id) },
    }) } })
  }
  const presets = new Map()
  const cleanups = []
  const events = new Map()
  let tool
  let globalAnswer = '确认 / Confirm'
  const registry = {
    register: async (preset) => { presets.set(preset.id, preset); return async () => presets.delete(preset.id) },
    list: async () => [...presets.values()],
  }
  const userQuestions = {
    async ask({ questions }) {
      return { answers: [{ id: questions[0].id, selected: [globalAnswer] }] }
    },
  }
  const ctx = {
    get(key) {
      if (key === 'agents') return { get: (id) => agents.get(id), list: () => [...agents.values()] }
      if (key === 'agentPresets') return registry
      if (key === 'userQuestions') return userQuestions
      return undefined
    },
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup) },
    on(event, callback) { events.set(event, callback); return () => events.delete(event) },
    inject() {},
    tools: { register(value) { tool = value } },
  }
  assert.equal(name, 'ai-souls')
  assert.deepEqual(inject, ['tools'])
  await apply(ctx, { dataDir })
  const exec = { agent: agents.get('one') }
  await tool.execute({ action: 'create', name: 'Regression soul', language: 'en' }, exec)
  assert.match(await tool.execute({ action: 'list' }, exec), /regression-soul/)
  await tool.execute({ action: 'apply', soul: 'regression-soul' }, exec)
  assert.equal(sections.get('one').name, 'deployment:persona-prefix')
  assert.match(sections.get('one').text, /DeepSeek Harness/)
  assert.doesNotMatch(sections.get('one').text, /WorkBuddy/)
  assert.equal(sections.has('two'), false)
  await tool.execute({ action: 'apply', soul: 'regression-soul', scope: 'all' }, exec)
  assert.equal(sections.has('two'), true)
  globalAnswer = '取消 / Cancel'
  const cancelled = await tool.execute({ action: 'clear', scope: 'all' }, exec)
  assert.match(cancelled, /cancelled/)
  assert.equal(sections.has('two'), true)
  globalAnswer = '确认 / Confirm'
  await tool.execute({ action: 'preset', soul: 'regression-soul', enabled: true }, exec)
  assert.match(presets.get('soul-regression-soul').plugins[0].config.prefix, /Regression soul/)
  const saved = JSON.parse(await readFile(join(dataDir, 'state.json'), 'utf8'))
  assert.equal(saved.global, 'regression-soul')
  for (const cleanup of cleanups) cleanup()
  assert.equal(sections.size, 0)
  await apply(ctx, { dataDir })
  assert.match(sections.get('one').text, /Regression soul/)
  await tool.execute({ action: 'clear', scope: 'all' }, exec)
  assert.equal(sections.size, 0)
  assert.equal(JSON.parse(await readFile(join(dataDir, 'state.json'), 'utf8')).global, null)
  for (const cleanup of cleanups) cleanup()
})
