import { MAX_IMPORT_BYTES, SoulError, oneLine } from '../lib/soul-package.js'

export class SoulHub {
  constructor({ origin = 'https://aisoulhub.io', fetchImpl = globalThis.fetch } = {}) {
    const url = new URL(origin)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new SoulError('invalid_origin', 'Use an http(s) origin without credentials, a path, query or fragment.')
    }
    this.origin = url.origin
    this.fetch = fetchImpl
  }

  async request(path, limit, json = false) {
    const response = await this.fetch(`${this.origin}${path}`, {
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
      headers: { accept: json ? 'application/json' : 'application/zip', 'user-agent': 'ai-souls-workbuddy/0.2.1' },
    })
    if (!response.ok) throw new SoulError('hub_error', `AISoulHub returned HTTP ${response.status}. Download or authorization restrictions were not bypassed.`, 502)
    if (Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel()
      throw new SoulError('payload_too_large', 'AISoulHub response is too large.', 413)
    }
    const parts = []
    let size = 0
    const reader = response.body?.getReader()
    if (!reader) throw new SoulError('hub_error', 'AISoulHub returned an empty body.', 502)
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > limit) throw new SoulError('payload_too_large', 'AISoulHub response is too large.', 413)
        parts.push(value)
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    const data = Buffer.concat(parts)
    return json ? JSON.parse(data.toString('utf8')) : data
  }

  async search(query = '') {
    const result = await this.request('/api/souls', 4 * 1024 * 1024, true)
    const items = result?.data?.items
    if (!Array.isArray(items)) throw new SoulError('hub_error', 'AISoulHub returned an unexpected catalog.', 502)
    const needle = query.trim().toLowerCase()
    return items.filter((item) => item?.type === 'AISOUL' && typeof item.slug === 'string')
      .filter((item) => !needle || `${item.slug} ${item.name} ${item.summary} ${item.tags || ''}`.toLowerCase().includes(needle))
      .slice(0, 80).map((item) => ({
        slug: item.slug, name: item.name, summary: oneLine(item.summary, 220),
        url: `${this.origin}/souls/${encodeURIComponent(item.slug)}`,
      }))
  }

  async install(slug, library) {
    if (!slug.trim()) throw new SoulError('invalid_input', 'Specify an AISoulHub slug.')
    const result = await this.request(`/api/souls/${encodeURIComponent(slug)}`, 4 * 1024 * 1024, true)
    const item = result?.data?.item
    if (!item || item.type !== 'AISOUL') throw new SoulError('invalid_soul', 'Only published AISOUL items can be installed.', 422)
    const versionId = item.currentVersionId || item.versions?.[0]?.id
    if (!versionId) throw new SoulError('hub_error', 'This soul has no downloadable version.', 422)
    const buffer = await this.request(`/api/versions/${encodeURIComponent(versionId)}/download?target=generic&format=zip`, MAX_IMPORT_BYTES)
    return library.importZip(buffer, {
      name: item.name, summary: item.summary, slugHint: item.slug || slug,
      version: item.versions?.find((version) => version.id === versionId)?.version,
      filename: `${slug}.zip`,
      source: { kind: 'hub', ref: `${this.origin}/souls/${encodeURIComponent(slug)}`, versionId },
    })
  }
}
