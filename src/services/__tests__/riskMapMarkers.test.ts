import { describe, expect, it } from 'vitest'
import { groupRiskEventsForMap } from '../riskMapMarkers'
import type { Anchor, RiskEvent } from '../../types'

const testAnchors: Record<string, Anchor> = {
  'port:TRMER': {
    id: 'port:TRMER',
    kind: 'port',
    name: { zh: '梅尔辛港', en: 'Mersin' },
    lon: 34.63,
    lat: 36.79,
    region: 'med',
    codes: {},
  },
  'chokepoint:strait-of-hormuz': {
    id: 'chokepoint:strait-of-hormuz',
    kind: 'chokepoint',
    name: { zh: '霍尔木兹海峡', en: 'Strait of Hormuz' },
    lon: 56.25,
    lat: 26.56,
    region: 'gulf',
    codes: {},
  },
}

const makeEvent = (overrides: Partial<RiskEvent> & Pick<RiskEvent, 'id' | 'score' | 'coordinates'>): RiskEvent => ({
  title: { zh: overrides.id, en: overrides.id },
  summary: { zh: '摘要', en: 'summary' },
  channel: 'maritime',
  date: '2026-03-11',
  anchors: [],
  avoidance: [],
  evidence: [],
  lanes: [],
  mapped: true,
  direction: 'negative',
  ...overrides,
})

describe('groupRiskEventsForMap', () => {
  it('merges co-located events at the same port into one marker without raw IDs', () => {
    const events: RiskEvent[] = [
      makeEvent({
        id: 'ev_mersin_1',
        score: 53,
        date: '2026-03-09',
        coordinates: [34.63, 36.79],
        anchors: ['port:TRMER'],
        primaryAnchor: 'port:TRMER',
      }),
      makeEvent({
        id: 'ev_mersin_2',
        score: 53,
        date: '2026-03-10',
        coordinates: [34.63, 36.79],
        anchors: ['port:TRMER'],
        primaryAnchor: 'port:TRMER',
      }),
      makeEvent({
        id: 'ev_mersin_3',
        score: 73,
        date: '2026-03-11',
        coordinates: [34.63, 36.79],
        anchors: ['port:TRMER'],
        primaryAnchor: 'port:TRMER',
      }),
      makeEvent({
        id: 'real_cma_corridor_20260311',
        score: 0,
        direction: 'positive',
        date: '2026-03-11',
        coordinates: [34.63, 36.79],
        anchors: [],
        primaryAnchor: 'port:TRMER',
      }),
    ]

    const groups = groupRiskEventsForMap(events, {
      anchors: testAnchors,
      language: 'zh',
      selectedEventIds: ['ev_mersin_3'],
    })

    expect(groups).toHaveLength(1)
    const [group] = groups
    expect(group.id).toBe('risk-group:34.6300,36.7900')
    expect(group.short).toBe('梅尔辛港 · 73 (4条)')
    expect(group.label).toBe('梅尔辛港 · 4 条事件')
    expect(group.tone).toBe('guarded')
    expect(group.positiveOnly).toBe(false)
    expect(group.selected).toBe(true)
    expect(group.events.map(e => e.score)).toEqual([73, 53, 53, 0])
    expect(group.short).not.toContain('real_cma_corridor_20260311')
    expect(group.label).not.toContain('real_cma_corridor_20260311')
  })

  it('labels a standalone positive event with place name and positive indicator', () => {
    const event = makeEvent({
      id: 'real_cma_corridor_20260311',
      score: 0,
      direction: 'positive',
      title: { zh: 'CMA 走廊恢复应急配额', en: 'CMA corridor emergency quota' },
      coordinates: [34.63, 36.79],
      anchors: [],
      primaryAnchor: 'port:TRMER',
    })

    const [group] = groupRiskEventsForMap([event], {
      anchors: testAnchors,
      language: 'zh',
      selectedEventIds: [],
    })

    expect(group.id).toBe('real_cma_corridor_20260311')
    expect(group.short).toBe('梅尔辛港 · 正向')
    expect(group.label).toBe('CMA 走廊恢复应急配额')
    expect(group.tone).toBe('good')
    expect(group.positiveOnly).toBe(true)
  })

  it('keeps standalone negative event id and score label', () => {
    const event = makeEvent({
      id: 'EV_HORMUZ_01',
      score: 90,
      title: { zh: '霍尔木兹海峡风险升级', en: 'Hormuz risk escalates' },
      coordinates: [56.25, 26.56],
      anchors: ['chokepoint:strait-of-hormuz'],
      primaryAnchor: 'chokepoint:strait-of-hormuz',
    })

    const [group] = groupRiskEventsForMap([event], {
      anchors: testAnchors,
      language: 'zh',
      selectedEventIds: ['EV_HORMUZ_01'],
    })

    expect(group.id).toBe('EV_HORMUZ_01')
    expect(group.short).toBe('霍尔木兹海峡 · 90')
    expect(group.tone).toBe('critical')
    expect(group.selected).toBe(true)
  })

  it('excludes unmapped events', () => {
    const groups = groupRiskEventsForMap(
      [
        makeEvent({
          id: 'unmapped',
          mapped: false,
          score: 60,
          coordinates: [45, 22],
        }),
      ],
      {
        anchors: testAnchors,
        language: 'zh',
        selectedEventIds: [],
      },
    )
    expect(groups).toEqual([])
  })
})
