import test from 'node:test'
import assert from 'node:assert/strict'
import { SoulHub } from '../workbuddy/hub.mjs'

const response = (value) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })

test('Hub only searches AISOUL catalog and uses public generic download route', async () => {
  const requests = []
  const hub = new SoulHub({ fetchImpl: async (url) => {
    requests.push(url)
    if (url.endsWith('/api/souls')) return response({ data: { items: [
      { type: 'AISOUL', slug: 'honest', name: 'Honest soul', summary: 'Warm' },
      { type: 'PERSONA_SKILL', slug: 'not-a-soul', name: 'Honest skill' },
    ] } })
    if (url.endsWith('/api/souls/honest')) return response({ data: { item: {
      type: 'AISOUL', slug: 'honest', name: 'Honest soul', currentVersionId: 'version1', versions: [{ id: 'version1', version: '1.2.0' }],
    } } })
    return new Response('zip bytes')
  } })
  assert.deepEqual((await hub.search('honest')).map((soul) => soul.slug), ['honest'])
  let installed
  await hub.install('honest', { async importZip(buffer, hints) { installed = { buffer, hints } } })
  assert.equal(installed.buffer.toString(), 'zip bytes')
  assert.equal(installed.hints.version, '1.2.0')
  assert.equal(installed.hints.source.versionId, 'version1')
  assert.equal(requests.at(-1), 'https://aisoulhub.io/api/versions/version1/download?target=generic&format=zip')
  assert.ok(requests.every((url) => !url.includes('/api/public/')))
})

test('Hub refuses non-soul details and authorization failures without alternate downloads', async () => {
  const hub = new SoulHub({ fetchImpl: async () => response({ data: { item: { type: 'PERSONA_SKILL' } } }) })
  await assert.rejects(hub.install('skill', {}), { code: 'invalid_soul' })
  const denied = new SoulHub({ fetchImpl: async () => new Response('denied', { status: 403 }) })
  await assert.rejects(denied.search(), /HTTP 403/)
})

test('Hub bounds streaming responses even without a content-length header', async () => {
  const hub = new SoulHub({ fetchImpl: async () => new Response('too big') })
  await assert.rejects(hub.request('/bounded', 2), { code: 'payload_too_large' })
  assert.throws(() => new SoulHub({ origin: 'https://user:password@example.com' }), { code: 'invalid_origin' })
  assert.throws(() => new SoulHub({ origin: 'file:///etc/passwd' }), { code: 'invalid_origin' })
})
