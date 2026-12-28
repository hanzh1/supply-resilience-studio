import type { MapLeg } from './types'

type DistributionFlags = Partial<Pick<MapLeg, 'kind' | 'schematicArrow'>>

export function isDistributionLeg(leg: DistributionFlags) {
  return Boolean(leg.schematicArrow || leg.kind === 'distribution')
}

// Match complete, directed geometries. A path traversing a leg twice counts once.
export function countPathsByLeg<T extends Pick<MapLeg, 'geometry'> & DistributionFlags>(routes: readonly { legs: T[] }[]) {
  const groups = new Map<string, Set<T>>()
  const counts = new Map<string, number>()
  for (const route of routes) {
    const seen = new Set<string>()
    for (const leg of route.legs) {
      if (isDistributionLeg(leg)) continue
      if (!leg.geometry || leg.geometry.length < 2) continue
      const key = JSON.stringify(leg.geometry)
      const group = groups.get(key) ?? new Set<T>()
      group.add(leg)
      groups.set(key, group)
      if (!seen.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1)
      seen.add(key)
    }
  }
  const usage = new Map<T, number>()
  for (const [key, legs] of groups) {
    for (const leg of legs) usage.set(leg, counts.get(key)!)
  }
  return usage
}
