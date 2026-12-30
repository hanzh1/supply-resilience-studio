import { expect, it, vi } from 'vitest'
import { createHttpRiskIntelligenceProvider } from '../httpRiskIntelligenceService'
import { lanes } from '../scenarioCatalog'
import type { RiskFeedSnapshot } from '../../types'

it('loads live risk events over HTTP, sanitizes unknown anchors, infers ontology entities, and recomputes lanes', async () => {
  const payload: RiskFeedSnapshot = {
    sourceMode: 'live',
    window: { start: '2026-12-28', end: '2026-12-30' },
    sources: [
      { name: 'GDELT 2.0 GKG (Global)', url: 'https://data.gdeltproject.org/gdeltv2/', category: 'world', enabled: true },
    ],
    watchlist: [],
    events: [
      {
        id: 'ev-live-hormuz',
        evidenceIndex: 1,
        title: { zh: '霍尔木兹海峡封锁预警', en: 'Strait of Hormuz closure warning' },
        summary: { zh: '多源报道霍尔木兹海峡通航受限。', en: 'Multiple outlets report Hormuz transit disruption.' },
        score: 76,
        scoreBreakdown: {
          H: { value: 76, rationale: { zh: '高危', en: 'High' } },
          C_event: { value: 1.08, rationale: { zh: '3源', en: '3 sources' } },
          T: { value: 1.0, rationale: { zh: '实时', en: 'Live' } },
          E: { value: 1.0, rationale: { zh: '默认', en: 'Default' } },
          rawScore: 82.08,
          score: 82,
        },
        channel: 'maritime',
        date: '2026-12-30T00:15:00.000Z',
        region: 'middle-east',
        anchors: ['chokepoint:strait-of-hormuz', 'unknown:bad-anchor'],
        primaryAnchor: 'chokepoint:strait-of-hormuz',
        avoidance: ['chokepoint:strait-of-hormuz', 'unknown:bad-anchor'],
        suggestions: ['unknown:bad-suggestion'],
        manualAvoidance: ['port:AEJEA', 'unknown:not-avoidable'],
        coordinates: [56.25, 26.56],
        mapped: true,
        direction: 'negative',
        transportModes: ['sea', 'sea-land', 'sea-air'],
        impact: { direction: 'negative', severity: 'high' },
        evidence: [
          {
            headline: 'Strait of Hormuz closure warning',
            source: 'Reuters https://reuters.com/hormuz',
            date: '2026-12-30T00:15:00.000Z',
            channel: 'maritime',
          },
        ],
        lanes: [],
      },
    ],
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe('/api/risk/v1/studio/risk-feed')
    expect(init?.method).toBe('POST')
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })

  const provider = createHttpRiskIntelligenceProvider('/api/risk', undefined, fetchMock as typeof fetch)
  const snapshot = await provider.loadSnapshot!(lanes)

  expect(snapshot.sourceMode).toBe('live')
  expect(snapshot.events).toHaveLength(1)
  const ev = snapshot.events[0]
  expect(ev.anchors).toEqual(['chokepoint:strait-of-hormuz'])
  expect(ev.avoidance).toEqual(['chokepoint:strait-of-hormuz'])
  expect(ev.suggestions).toEqual([])
  expect(ev.manualAvoidance).toEqual(['port:AEJEA'])
  expect(ev.lanes.length).toBeGreaterThan(0)
  expect(ev.entityIds).toContain('CP_HORMUZ')
  expect(ev.scoreBreakdown!.E.value).toBeGreaterThan(0.9)
  expect(snapshot.watchlist.find((w) => w.id === 'hormuz')?.count).toBe(1)

  const recomputed = provider.recomputeLanes!(snapshot, [])
  expect(recomputed.events[0].lanes).toEqual([])
  expect(recomputed.events[0].scoreBreakdown!.E.value).toBe(0.5)
})

it('uses /v1/studio/risk-feed/refresh when refresh=true', async () => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    expect(String(input)).toBe('/api/risk/v1/studio/risk-feed/refresh')
    return new Response(
      JSON.stringify({
        cycle: { matched: 1, inserted: 1 },
        feed: { events: [], sources: [], watchlist: [], window: { start: '2026-12-30', end: '2026-12-30' }, sourceMode: 'live' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  })
  const provider = createHttpRiskIntelligenceProvider('/api/risk', undefined, fetchMock as typeof fetch)
  const snapshot = await provider.loadSnapshot!(lanes, { refresh: true })
  expect(snapshot.sourceMode).toBe('live')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
