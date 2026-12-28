import type { Anchor } from '../types'

export function inferNodeAnchors(
  node: { type?: string; props?: object },
  anchorsCatalog: Record<string, Anchor>,
): string[] {
  const props = (node.props ?? {}) as unknown as Record<string, unknown>
  const candidates: string[] = []
  for (const key of ['source_id', 'code', 'hub_code', 'warehouse_code']) {
    const val = props[key]
    if (typeof val === 'string' && val.trim()) candidates.push(val.trim())
  }
  if (Array.isArray(props.legacy_ids)) {
    for (const id of props.legacy_ids) {
      if (typeof id === 'string' && id.trim()) candidates.push(id.trim())
    }
  }

  const matched: string[] = []
  for (const raw of candidates) {
    for (const candidate of [raw, `port:${raw}`, `airport:${raw}`, `city:${raw}`]) {
      if (anchorsCatalog[candidate] && !matched.includes(candidate)) {
        matched.push(candidate)
      }
    }
  }
  // Only accept an unambiguous name in the matching geographic class.
  const kind = node.type === '海峡运河' ? 'chokepoint' : node.type === '空域' ? 'airspace' : undefined
  if (kind && !matched.length && typeof props.name === 'string') {
    const key = (value: string) => value.toLowerCase().replace(/fir|飞行情报区|空域|airspace|[\s-]/g, '')
    const name = key(props.name)
    const hits = Object.values(anchorsCatalog).filter(
      (a) => a.kind === kind && name && [a.name.zh, a.name.en].some((label) => key(label) === name),
    )
    if (hits.length === 1) matched.push(hits[0].id)
  }
  return matched
}
