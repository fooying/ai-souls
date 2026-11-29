import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isEntrypoint } from '../lib/entrypoint.js'
import { createZip } from './zip.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

export async function buildWorkbuddy(output) {
  const manifest = JSON.parse(await readFile(join(root, '.codebuddy-plugin/plugin.json'), 'utf8'))
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  if (manifest.version !== pkg.version) throw new Error('Plugin and package versions must match.')
  const files = []
  async function collect(path) {
    for (const entry of (await readdir(join(root, path), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = `${path}/${entry.name}`
      if (relative === '.codebuddy-plugin/marketplace.json') continue
      if (entry.isDirectory()) await collect(relative)
      else if (entry.isFile()) files.push({ path: relative, data: await readFile(join(root, relative)) })
    }
  }
  for (const path of ['.codebuddy-plugin', 'lib', 'workbuddy']) await collect(path)
  for (const path of ['LICENSE', 'README.md', 'docs/WORKBUDDY.md']) files.push({ path, data: await readFile(join(root, path)) })
  files.push({ path: 'package.json', data: JSON.stringify({
    name: 'ai-souls-workbuddy', version: pkg.version, type: 'module', private: true,
    description: manifest.description, license: pkg.license,
    files: ['.codebuddy-plugin', 'lib', 'workbuddy', 'docs', 'README.md', 'LICENSE'],
  }, null, 2) + '\n' })
  const target = output || join(root, 'dist', `ai-souls-workbuddy-${pkg.version}.zip`)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, createZip(files))
  return { file: target, files: files.length }
}

if (isEntrypoint(import.meta.url)) {
  console.log(JSON.stringify(await buildWorkbuddy()))
}
