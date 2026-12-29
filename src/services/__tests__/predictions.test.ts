import { historyPoints, yesToken } from '../../../scripts/market-history'
import { expect, test } from 'vitest'
import { fromKalshi, fromPoly } from '../../../scripts/prediction-api'
import { dailyTrend, groupQuotes, marketPathMatches, matchTopic, midpoint } from '../predictions'
import type { OntologyGraph, ReferenceLane } from '../../types'

const now = new Date('2026-12-29T08:00:00Z')
const kalshi = {
  ticker: 'KXHORMUZWEEKLY-27JAN03-T17',
  status: 'active',
  title: 'Above 17?',
  yes_sub_title: 'Above 17',
  rules_primary: 'above 17 from Dec 28, 2026 to Jan 3, 2027',
  yes_bid_dollars: '0.55',
  yes_ask_dollars: '0.59',
  volume_24h_fp: '0.00',
  close_time: '2027-01-05T14:00:00Z',
}
const poly = {
  slug: 'ship-traffic-through-the-strait-of-hormuz-week-of-december-28',
  closed: false,
  markets: [
    {
      id: '1',
      closed: false,
      acceptingOrders: true,
      question: '18+?',
      description: 'from December 28, 2026 to January 3, 2027',
      groupItemTitle: '18+',
      bestBid: 0.54,
      bestAsk: 0.59,
      endDate: '2027-01-04T05:00:00Z',
    },
  ],
}

test('groups identical weeks across platforms, preserving distinct rules and volume availability', () => {
  const [a] = fromPoly([poly], now)
  const [b] = fromKalshi('KXHORMUZWEEKLY', [kalshi], now)
  expect(groupQuotes([a, b, { ...a, window: 'next' }]).map((g) => g.list.length)).toEqual([2, 1])
  expect(a.condition).toBe('≥18 次')
  expect(b.condition).toBe('＞17 次')
  expect(a.volume).toBeNull()
  expect(b.volume).toBe(0)
  expect(midpoint(a)).toBeCloseTo(0.565)
  expect(midpoint({ ...a, bid: 0 })).toBeNull()
})
test('excludes pending settlement and unrelated searches', () => {
  expect(fromPoly([{ ...poly, slug: 'unrelated' }], now)).toEqual([])
  expect(
    fromKalshi('KXHORMUZWEEKLY', [{ ...kalshi, rules_primary: 'above 17 from Dec 21, 2026 to Dec 27, 2026' }], now),
  ).toEqual([])
  expect(fromKalshi('KXHORMUZZERO', [{ ...kalshi, rules_primary: 'before December 22, 2026' }], now)).toEqual([])
})
test('matches current graph aliases, edges and only the exposed route variant', () => {
  const graph = {
    nodes: [{ id: 'custom', name: { zh: '苏伊士运河', en: '' }, anchors: ['chokepoint:custom'] }],
    edges: [{ source: 'custom', target: 'other', lanes: ['B'] }],
  } as OntologyGraph
  const lanes = ['A', 'B'].map((id) => ({
    id,
    modes: { sea: { paths: id === 'A' ? [{ id: 'via', anchors: ['chokepoint:custom'] }] : [], anchor_exposure: {} } },
  })) as ReferenceLane[]
  const { nodes, links } = matchTopic('suez', graph, lanes, {})
  expect(nodes).toHaveLength(1)
  expect(links.map((l) => l.id)).toEqual(['A', 'B'])
  expect(marketPathMatches(links[0], { catalogPathId: 'via' })).toBe(true)
  expect(marketPathMatches(links[0], { catalogPathId: 'other' })).toBe(false)
  expect(matchTopic('suez', null, lanes, {}).links).toEqual([])
})
test('does not infer Iran transit from regional airspace', () => {
  const lanes = [
    {
      id: 'A',
      origin: 'start',
      destination: 'end',
      modes: { air: { confidence: 'high', paths: [], anchor_exposure: { 'airspace:middle-east': 'must' } } },
    },
  ] as ReferenceLane[]
  expect(matchTopic('iran', null, lanes, {}).links).toEqual([])
})

test('selects the actual Yes token even if outcomes are reversed', () => {
  expect(yesToken('["No","Yes"]', '["123","456"]')).toBe('456')
  expect(yesToken('["A","B"]', '["123","456"]')).toBeUndefined()
  expect(yesToken('invalid')).toBeUndefined()
})
test('keeps only valid Polymarket prices in the seven day window without filling gaps', () => {
  const data = [
    { timestamp: 800000, price: 0.7 },
    { timestamp: 700000, price: 0.45 },
    { timestamp: 1, price: 0.1 },
    { timestamp: 770000, price: 1.2 },
    { timestamp: 900001, price: 0.6 },
  ]
  expect(historyPoints('Polymarket', { data }, 900000)).toEqual([
    { time: 700000, value: 0.45 },
    { time: 800000, value: 0.7 },
  ])
})
test('uses valid two-sided Kalshi hour closes only', () => {
  const candlesticks = [
    { end_period_ts: 3600, yes_bid: { close_dollars: '0.45' }, yes_ask: { close_dollars: '0.55' } },
    { end_period_ts: 7200, yes_bid: { close_dollars: '0.42' } },
    { end_period_ts: 10800, yes_bid: { close_dollars: '0.54' }, yes_ask: { close_dollars: '0.43' } },
    { end_period_ts: 14400, yes_bid: { close_dollars: '0' }, yes_ask: { close_dollars: '0.54' } },
  ]
  expect(historyPoints('Kalshi', { candlesticks }, 15000)).toEqual([{ time: 3600, value: 0.5 }])
})

test('card change compares matching hourly records across midnight, in percentage points', () => {
  const end = Date.parse('2026-12-29T00:00:00Z') / 1000
  const points = [
    { time: end - 90000, value: 0.12 },
    { time: end - 86400, value: 0.53 },
    { time: end, value: 0.505 },
    { time: end + 500, value: 0.8 },
  ]
  const trend = dailyTrend({ end: end + 600, points })
  expect(trend.change).toBe(-2.5)
  expect(trend.points).toEqual(points.slice(1, 3))
})

test('card change distinguishes flat prices from incomplete or stale history', () => {
  const end = 172800
  const start = { time: end - 86400, value: 0.4 }
  const last = { time: end, value: 0.4 }
  expect(dailyTrend({ end, points: [start, last] }).change).toBe(0)
  expect(dailyTrend({ end, points: [start, { ...last, value: 0.435 }] }).change).toBe(3.5)
  expect(dailyTrend({ end, points: [last] }).change).toBeNull()
  expect(dailyTrend({ end, points: [start] }).change).toBeNull()
  expect(dailyTrend({ end, points: [] }).change).toBeNull()
})
