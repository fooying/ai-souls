import test from 'node:test'
import assert from 'node:assert/strict'
import { createZip } from './helpers/zip.mjs'
import { composePrompt, normalizePackageFiles, readZip } from '../lib/soul-package.js'
import { deflateRawSync } from 'node:zlib'

const files = [
  ['IDENTITY.md', '# Identity\n\n- **Name**: Qingyi'],
  ['SOUL.md', '# Soul\n\nBe honest and warm.'],
  ['USER.md', '# User\n'],
]

test('soul package parser handles stored ZIPs and composes the DSH persona', () => {
  const zip = createZip(files.map(([path, text]) => ({ path: `qingyi/${path}`, data: text })))
  const normalized = normalizePackageFiles(readZip(zip))
  assert.deepEqual(normalized.map((item) => item.path), files.map(([path]) => path))
  for (const language of ['zh-CN', 'en']) {
    assert.match(composePrompt({ name: 'Qingyi', language, files: Object.fromEntries(files) }), /DeepSeek Harness/)
  }
})

test('ZIP parser rejects encrypted and ZIP64 markers', () => {
  const zip = createZip([{ path: 'IDENTITY.md', data: '# Identity' }])
  const encrypted = Buffer.from(zip)
  // The central-directory entry's general-purpose flag is at offset 8.
  const centralOffset = encrypted.readUInt32LE(encrypted.length - 22 + 16)
  encrypted.writeUInt16LE(1, centralOffset + 8)
  assert.throws(() => readZip(encrypted), /Encrypted|Multi-disk|ZIP64/)
  const zip64 = Buffer.from(zip)
  zip64.writeUInt32LE(0xffffffff, zip64.length - 6)
  assert.throws(() => readZip(zip64), /ZIP64/)
})

function deflatedZip(data, advertisedSize = data.length) {
  const zip = createZip([{ path: 'IDENTITY.md', data }])
  const offset = zip.readUInt32LE(zip.length - 6)
  const prefix = Buffer.from(zip.subarray(0, 30 + Buffer.byteLength('IDENTITY.md')))
  const directory = Buffer.from(zip.subarray(offset, -22))
  const end = Buffer.from(zip.subarray(-22))
  const compressed = deflateRawSync(data)
  prefix.writeUInt16LE(8, 8)
  prefix.writeUInt32LE(compressed.length, 18)
  prefix.writeUInt32LE(advertisedSize, 22)
  directory.writeUInt16LE(8, 10)
  directory.writeUInt32LE(compressed.length, 20)
  directory.writeUInt32LE(advertisedSize, 24)
  end.writeUInt32LE(prefix.length + compressed.length, 16)
  return Buffer.concat([prefix, compressed, directory, end])
}

test('ZIP parser supports deflated ZIPs and bounds actual inflation, not just metadata', () => {
  const text = Buffer.from('# Deflated soul\n'.repeat(20))
  assert.deepEqual(readZip(deflatedZip(text))[0].data, text)
  assert.throws(() => readZip(deflatedZip(Buffer.alloc(5 * 1024 * 1024, 65), 1)), /could not be inflated/)
  assert.throws(() => readZip(deflatedZip(text, text.length - 1)), /invalid size/)
})

test('ZIP parser bounds the total extracted output across entries', () => {
  const files = Array.from({ length: 4 }, (_, index) => ({
    path: `part-${index}.md`,
    data: Buffer.alloc(3.2 * 1024 * 1024, 65),
  }))
  assert.throws(() => readZip(createZip(files)), /too large/)
})

test('archive traversal entries never become persona files', () => {
  const zip = createZip([
    { path: '../IDENTITY.md', data: 'unsafe' },
    { path: 'safe/IDENTITY.md', data: 'safe' },
  ])
  assert.deepEqual(normalizePackageFiles(readZip(zip)).map((file) => file.data.toString()), ['safe'])
})
