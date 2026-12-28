import { deriveRiskSelection } from './riskSelection'
import bundle from '../generated/referenceBundle.json'
import type { Anchor, Localized, RiskEvent, RiskFeedWindow } from '../types'

const anchors: Record<string, Anchor> = bundle.anchors

const regionMap = new Map<string, Localized>(
  bundle.regions.map(region => [region.id, region.name as Localized])
)

export function deriveSignals(events: RiskEvent[]) {
  return events
    .flatMap(event => event.evidence.map(evidence => ({ ...evidence, eventId: event.id, score: event.score })))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export const deriveSelectedImpacts = (events: RiskEvent[], ids: string[]) =>
  deriveRiskSelection(events, ids).impacts

export const deriveAvoidanceAnchors = (events: RiskEvent[], ids: string[]) =>
  deriveRiskSelection(events, ids).avoidance

export function eventDateKey(iso: string): string {
  return iso.slice(0, 10)
}

export function deriveTimelineDates(window: RiskFeedWindow): string[] {
  const start = new Date(`${window.start}T00:00:00Z`)
  const end = new Date(`${window.end}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [window.end || window.start].filter(Boolean)
  }
  const dates: string[] = []
  const cursor = new Date(Math.max(start.getTime(), end.getTime() - 30 * 86400000))
  while (cursor <= end && dates.length < 31) {
    dates.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dates
}

export function filterEventsByPeriod<T extends Pick<RiskEvent, 'date'>>(
  events: T[], window: RiskFeedWindow, days: number,
): T[] {
  // The timeline is capped at 31 days. “All” must include the entire loaded feed.
  if (days === Infinity) return events
  const dates = deriveTimelineDates(window)
  const start = dates[Math.max(0, dates.length - days)] ?? window.start
  const end = dates[dates.length - 1] ?? window.end
  return events.filter(event => {
    const date = eventDateKey(event.date)
    return date >= start && date <= end
  })
}

export interface RegionRankingEntry {
  id: string
  name: Localized
  score: number
  laneCount: number
}

export function deriveRegionRankings(events: RiskEvent[], visibleEventIds: string[]): RegionRankingEntry[] {
  const visibleSet = new Set(visibleEventIds)
  const grouped = new Map<string, { name: Localized; events: RiskEvent[] }>()

  for (const event of events) {
    const regionId = event.region ?? anchors[event.anchors[0]]?.region ?? 'global'
    const regionName = regionMap.get(regionId) ?? { zh: regionId, en: regionId }
    const bucket = grouped.get(regionId) ?? { name: regionName, events: [] }
    if (visibleSet.has(event.id)) {
      bucket.events.push(event)
    }
    grouped.set(regionId, bucket)
  }

  return [...grouped.entries()]
    .map(([id, { name, events: related }]) => {
      const score = Math.max(0, ...related.map(event => event.score))
      const laneCount = new Set(related.flatMap(event => event.lanes.map(lane => lane.id))).size
      return { id, name, score, laneCount }
    })
    .sort((a, b) => b.score - a.score || b.laneCount - a.laneCount)
}
