import type { RiskEvent, RiskFeedWindow } from '../types'
import { deriveTimelineDates, eventDateKey } from './riskIntelligenceService'
import { severity } from './scenarioCatalog'

type Entry = Pick<RiskEvent, 'date' | 'score' | 'direction'>

export function eventWindow(events: Pick<Entry, 'date'>[]) {
  if (!events.length) return null
  let start = eventDateKey(events[0].date)
  let end = start
  for (const event of events) {
    const day = eventDateKey(event.date)
    if (day < start) start = day
    if (day > end) end = day
  }
  return { start, end }
}

export function timelineBins(events: Entry[], range: RiskFeedWindow) {
  const dates = deriveTimelineDates(range)
  const step = dates.length > 56 ? 7 : 1
  const bins: (RiskFeedWindow & { total: number; high: number; critical: number })[] = []
  for (let i = 0; i < dates.length; i += step) {
    bins.push({ start: dates[i], end: dates[Math.min(i + step, dates.length) - 1],
      total: 0, high: 0, critical: 0 })
  }
  const byDate = new Map(dates.map((day, i) => [day, bins[Math.floor(i / step)]]))
  for (const event of events) {
    const bin = byDate.get(eventDateKey(event.date))
    if (!bin) continue
    bin.total++
    const level = severity(event.score)
    if (event.direction !== 'positive' && level !== 'guarded') bin[level]++
  }
  return bins
}

export function eventsInRange<T extends Entry>(events: T[], range: RiskFeedWindow | null) {
  return events.filter(event => {
    const day = eventDateKey(event.date)
    return !range || (day >= range.start && day <= range.end)
  }).sort((a, b) => eventDateKey(b.date).localeCompare(eventDateKey(a.date))
    || Number(a.direction === 'positive') - Number(b.direction === 'positive')
    || b.score - a.score || b.date.localeCompare(a.date))
}
