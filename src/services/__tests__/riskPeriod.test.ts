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
