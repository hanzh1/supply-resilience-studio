import type { Exposure, LaneImpact, RiskEvent } from '../types'

export const exposureRank: Record<Exposure, number> = { must: 4, main: 3, shared: 2, alt_only: 1 }
export const uniqueLanes = (items: LaneImpact[]) => [...new Set(items.map((item) => item.id))]

export function optionalAvoidance(event: RiskEvent) {
  return [...(event.suggestions ?? []), ...(event.manualAvoidance ?? [])]
}

export function deriveRiskSelection(events: RiskEvent[], selectedEventIds: string[]) {
  const ids = new Set(selectedEventIds)
  const selectedEvents = events.filter((event) => ids.has(event.id))
  const unique = new Map<string, LaneImpact>()
  for (const event of selectedEvents) {
    for (const impact of event.lanes) {
      const key = `${impact.id}:${impact.mode}`
      const existing = unique.get(key)
      if (!existing || exposureRank[existing.exposure] < exposureRank[impact.exposure]) {
        unique.set(key, impact)
      }
    }
  }
  const impacts = [...unique.values()].sort((a, b) => exposureRank[b.exposure] - exposureRank[a.exposure])
  const avoidance = [...new Set(selectedEvents.flatMap((event) => event.avoidance))]
  return { selectedEvents, impacts, laneIds: uniqueLanes(impacts), avoidance }
}

export function avoidanceCounts(events: RiskEvent[]) {
  const counts = new Map<string, number>()
  for (const event of events) {
    for (const id of new Set([...event.avoidance, ...optionalAvoidance(event)])) {
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  return counts
}

// Explicit choices survive changes in the mix of automatic and optional sources
// until the last selected event referencing the node is removed.
export function reconcileAvoidance(previous: RiskEvent[], next: RiskEvent[], avoided: string[], overrides: string[]) {
  const before = avoidanceCounts(previous)
  const after = avoidanceCounts(next)
  const manual = new Set(overrides.filter(id => after.has(id)))
  const active = new Set(avoided.filter(id => !before.has(id) || manual.has(id)))
  for (const event of next) {
    for (const id of event.avoidance) if (!manual.has(id)) active.add(id)
  }
  return { avoidedAnchors: [...active], avoidanceOverrides: [...manual] }
}

export function replaceVisibleSelection(selected: string[], visible: RiskEvent[], chosen: RiskEvent[]) {
  const visibleIds = new Set(visible.map(event => event.id))
  return [...selected.filter(id => !visibleIds.has(id)), ...chosen.map(event => event.id)]
}
