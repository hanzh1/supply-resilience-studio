import { eventsInRange, eventWindow, timelineBins } from '../riskTimeline'
import { expect, it } from 'vitest'
import { filterEventsByPeriod } from '../riskIntelligenceService'

it('restores events beyond the 31-day timeline and feed window when clearing filters', () => {
  const window = { start: '2026-01-01', end: '2026-03-31' }
  const events = ['2026-01-15', '2026-03-29', '2026-03-31', '2026-04-01']
    .map(date => ({ date: date + 'T12:00:00Z' }))
  expect(filterEventsByPeriod(events, window, 1)).toEqual([events[2]])
  expect(filterEventsByPeriod(events, window, 3)).toEqual(events.slice(1, 3))
  expect(filterEventsByPeriod(events, window, Infinity)).toEqual(events)
})

it('covers the whole archive including empty weeks and partial final weeks', () => {
  const events = ['2026-04-01', '2026-02-01', '2026-02-07', '2026-02-08']
    .map((date, i) => ({ date, score: i === 1 ? 80 : 90, direction: i === 2 ? 'positive' as const : 'negative' as const }))
  const range = eventWindow(events)!
  expect(range).toEqual({ start: '2026-02-01', end: '2026-04-01' })
  const bins = timelineBins(events, range)
  expect(bins).toHaveLength(9)
  expect(bins[0]).toMatchObject({ total: 2, high: 1, critical: 0 })
  expect(bins[1].critical).toBe(1)
  expect(bins[2].total).toBe(0)
  expect(bins.at(-1)).toMatchObject({ end: range.end, total: 1 })
  expect(timelineBins(events, bins[0])).toHaveLength(7)
  expect(eventsInRange(events, bins[0])).toEqual([events[2], events[1]])
  expect(eventWindow([])).toBeNull()
})
