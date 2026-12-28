import { buildRecentNewsEvents } from '../newsSnapshotService'
import { expect, it } from 'vitest'
import { avoidanceCounts, deriveRiskSelection, reconcileAvoidance, replaceVisibleSelection } from '../riskSelection'
import { isCriticalEvent, lanes } from '../scenarioCatalog'
import type { RiskEvent } from '../../types'

const events = buildRecentNewsEvents(lanes)

it('retains feed order and the strongest exposure for each lane and mode', () => {
  const feed: RiskEvent[] = [
    {
      ...events[0],
      id: 'a',
      avoidance: ['x'],
      lanes: [
        { id: 'one', mode: 'air', exposure: 'shared' },
        { id: 'two', mode: 'sea', exposure: 'main' },
      ],
    },
    {
      ...events[1],
      id: 'b',
      avoidance: ['y', 'x'],
      lanes: [
        { id: 'one', mode: 'air', exposure: 'must' },
        { id: 'one', mode: 'sea', exposure: 'alt_only' },
      ],
    },
  ]
  expect(deriveRiskSelection(feed, ['b', 'a', 'b', 'unknown'])).toEqual({
    selectedEvents: feed,
    impacts: [feed[1].lanes[0], feed[0].lanes[1], feed[1].lanes[1]],
    laneIds: ['one', 'two'],
    avoidance: ['x', 'y'],
  })
  expect(deriveRiskSelection(feed, [])).toEqual({
    selectedEvents: [],
    impacts: [],
    laneIds: [],
    avoidance: [],
  })
})

it('selects all critical risks regardless of position and allows an empty selection', () => {
  const feed = [84, 63, 85, 99, 91].map(score => ({ ...events[0], score, direction: 'negative' as const }))
  expect(feed.filter(isCriticalEvent).map(event => event.score)).toEqual([85, 99, 91])
  expect([...feed.slice(0, 2), { ...events[0], score: 99, direction: 'positive' as const }].filter(isCriticalEvent)).toEqual([])
})

it('shares one node across cards and removes automatic defaults with their last source', () => {
  const manual = { ...events[0], id: 'a', avoidance: [], suggestions: [], manualAvoidance: ['x'] }
  const auto = { ...manual, id: 'b', avoidance: ['x'], manualAvoidance: [] }
  const suggestion = { ...manual, id: 'c', suggestions: ['x'], manualAvoidance: [] }
  const all = [manual, auto, suggestion]
  expect(avoidanceCounts(all).get('x')).toBe(3)
  expect(reconcileAvoidance([manual], all, [], []).avoidedAnchors).toEqual(['x'])
  expect(reconcileAvoidance(all, [manual, suggestion], ['x'], []).avoidedAnchors).toEqual([])
  expect(reconcileAvoidance(all, [manual], ['x'], ['x']).avoidedAnchors).toEqual(['x'])
  expect(reconcileAvoidance([manual], all, [], ['x']).avoidedAnchors).toEqual([])
  expect(reconcileAvoidance(all, [], ['x', 'other'], ['x'])).toEqual({
    avoidedAnchors: ['other'], avoidanceOverrides: [],
  })
})

it('replaces only visible selections and avoids duplicates when selecting all', () => {
  const visible = events.slice(0, 2)
  const initial = ['hidden', visible[0].id]
  const all = replaceVisibleSelection(initial, visible, visible)
  expect(all).toEqual([...initial, visible[1].id])
  expect(replaceVisibleSelection(all, visible, [visible[1]])).toEqual(['hidden', visible[1].id])
  expect(replaceVisibleSelection(initial, [], [])).toEqual(initial)
})
