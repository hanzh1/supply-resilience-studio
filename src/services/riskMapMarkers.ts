import { severity } from './scenarioCatalog'
import type { Anchor, Coordinates, Language, RiskEvent } from '../types'

export interface RiskMapMarkerGroup {
  id: string
  point: Coordinates
  events: RiskEvent[]
  maxScore: number
  positiveOnly: boolean
  tone: 'critical' | 'high' | 'guarded' | 'good'
  selected: boolean
  place: string
  label: string
  short: string
}

function resolvePlace(
  event: RiskEvent,
  anchors: Record<string, Anchor>,
  language: Language,
): string | undefined {
  return (
    event.shortLabel?.[language] ??
    (event.primaryAnchor ? anchors[event.primaryAnchor]?.name[language] : undefined) ??
    (event.anchors[0] ? anchors[event.anchors[0]]?.name[language] : undefined)
  )
}

export function groupRiskEventsForMap(
  events: RiskEvent[],
  options: {
    anchors: Record<string, Anchor>
    language: Language
    selectedEventIds: string[]
  },
): RiskMapMarkerGroup[] {
  const { anchors, language, selectedEventIds } = options
  const selectedSet = new Set(selectedEventIds)
  const buckets = new Map<string, RiskEvent[]>()

  for (const event of events) {
    if (event.mapped === false) continue
    const key = `${event.coordinates[0].toFixed(4)},${event.coordinates[1].toFixed(4)}`
    const list = buckets.get(key)
    if (list) list.push(event)
    else buckets.set(key, [event])
  }

  const zh = language === 'zh'
  const groups: RiskMapMarkerGroup[] = []

  for (const [key, group] of buckets) {
    const sorted = [...group].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const selDiff = Number(selectedSet.has(b.id)) - Number(selectedSet.has(a.id))
      if (selDiff !== 0) return selDiff
      return b.date.localeCompare(a.date)
    })
    const topEvent = sorted[0]
    const place =
      sorted
        .map(event => resolvePlace(event, anchors, language))
        .find((name): name is string => Boolean(name)) ?? topEvent.title[language]

    const maxScore = Math.max(0, ...sorted.map(e => e.score))
    const positiveOnly =
      sorted.every(e => e.direction === 'positive') ||
      (maxScore === 0 && sorted.every(e => e.score === 0))
    const tone: RiskMapMarkerGroup['tone'] = positiveOnly ? 'good' : severity(maxScore)
    const selected = sorted.some(e => selectedSet.has(e.id))
    const count = sorted.length

    const label =
      count === 1
        ? topEvent.title[language]
        : `${place} · ${count} ${zh ? '条事件' : 'events'}`

    const short =
      count === 1
        ? positiveOnly
          ? `${place} · ${zh ? '正向' : 'Positive'}`
          : `${place} · ${topEvent.score}`
        : positiveOnly
          ? `${place} · ${zh ? '正向' : 'Positive'} (${count}${zh ? '条' : ''})`
          : `${place} · ${maxScore} (${count}${zh ? '条' : ''})`

    groups.push({
      id: count === 1 ? topEvent.id : `risk-group:${key}`,
      point: topEvent.coordinates,
      events: sorted,
      maxScore,
      positiveOnly,
      tone,
      selected,
      place,
      label,
      short,
    })
  }

  return groups
}
