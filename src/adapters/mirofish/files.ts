import { validateDataset } from '../../contracts/mirofishDataset.mjs'
import type { ImpactReportDocument } from '../../types'
import type { MirofishDatasetInput } from '../../services/mirofishAdapter'

export type MirofishFiles = MirofishDatasetInput & { impactReport: ImpactReportDocument | null }

// Static hosts may return the SPA shell for absent optional files.
export async function readMirofishFiles(
  base = `${import.meta.env.BASE_URL}data/mirofish`,
  fetchImpl = fetch,
): Promise<MirofishFiles> {
  async function read(file: string, optional = false) {
    const res = await fetchImpl(`${base}/${file}`, { cache: 'no-store' })
    if (optional && res.status === 404) return null
    if (!res.ok) throw new Error(`MiroFish ${file}: HTTP ${res.status}`)
    const text = await res.text()
    if (
      optional &&
      (res.headers.get('content-type')?.includes('text/html') || /^\s*<!doctype html/i.test(text))
    )
      return null
    return text
  }
  async function json(file: string, optional = false) {
    const text = await read(file, optional)
    if (text === null) return null
    try {
      return JSON.parse(text)
    } catch {
      throw new Error(`MiroFish ${file}: invalid JSON`)
    }
  }
  const [evidence, graph, snapshot, overlay, content, meta] = await Promise.all([
    json('evidence.json'),
    json('graph.json'),
    json('snapshot.json'),
    json('studio-overlay.json', true),
    read('report.md', true),
    json('report-meta.json', true),
  ])
  validateDataset({ evidence, graph, snapshot })
  const impactReport = content?.trim() ? { filename: meta?.filename || 'report.md', content } : null
  return { evidence, graph, snapshot, overlay: overlay ?? {}, impactReport }
}

// Share the in-flight read across React StrictMode mounts. A failed load remains retryable.
export function createFileSource(readFiles = readMirofishFiles) {
  let pending: Promise<MirofishFiles> | undefined
  return async (signal?: AbortSignal) => {
    signal?.throwIfAborted()
    pending ??= readFiles().finally(() => {
      pending = undefined
    })
    const files = await pending
    signal?.throwIfAborted()
    return files
  }
}
