import { expect, it } from 'vitest'
import { buildRecentNewsEvents } from '../newsSnapshotService'
import { buildRiskPropagation, filterPropagationView, traceConnectedChain } from '../riskPropagation'
import { lanes } from '../scenarioCatalog'
import { fixtureCatalog } from './simulationFixture'

const events = buildRecentNewsEvents(lanes)
const build = (selection: typeof events) =>
  buildRiskPropagation(selection, lanes, fixtureCatalog.ontology, undefined, 'zh')

it('keeps every matched route in the overview and when filtering by event', () => {
  const combined = build(events)
  const ids = (rows: { id: string }[]) => new Set(rows.map(row => row.id))
  expect(ids(combined.lanes)).toEqual(ids(events.flatMap(event => event.lanes)))
  expect(combined.lanes.length).toBeGreaterThan(5)
  for (const event of events) {
    const scope = build([event])
    const chain = traceConnectedChain(scope, { column: 'event', id: event.id })!
    const filtered = filterPropagationView(scope, chain)
    expect(ids(filtered.lanes)).toEqual(ids(event.lanes))
    for (const key of ['lanes', 'midNodes', 'outcomes'] as const) {
      for (const row of filtered[key]) expect(ids(combined[key]).has(row.id)).toBe(true)
    }
  }
})

it('excludes downstream impacts belonging to other events on shared routes', () => {
  const combined = build(events)
  let excluded = 0
  for (const event of events) {
    const scope = build([event])
    const focus = { column: 'event' as const, id: event.id }
    const filtered = filterPropagationView(scope, traceConnectedChain(scope, focus)!)
    const merged = filterPropagationView(combined, traceConnectedChain(combined, focus)!)
    for (const key of ['midNodes', 'outcomes'] as const) {
      const unrelated = merged[key].filter(row => !scope[key].some(item => item.id === row.id))
      for (const row of unrelated) expect(filtered[key].some(item => item.id === row.id)).toBe(false)
      excluded += unrelated.length
    }
  }
  expect(excluded).toBeGreaterThan(0)
})

it('traces warehouse exposure through a named port without inventing a route', () => {
  const graph = fixtureCatalog.ontology
  const port = graph.nodes.find(node => node.type === 'port' && graph.edges.some(edge =>
    edge.source === node.id && edge.type === 'SUPPLIES' && graph.nodes.some(n => n.id === edge.target && n.type === 'warehouse')))!
  const event = { ...events[0], entityIds: [port.id], anchors: [], avoidance: [], lanes: [],
    transportModes: [], direction: 'negative' as const, channel: 'maritime' as const }
  const model = build([event])
  const outcome = model.midToOutcome.find(link => link.from === port.id)!.to
  for (const focus of [{ column: 'mid', id: port.id }, { column: 'outcome', id: outcome },
    { column: 'event', id: event.id }] as const) {
    const chain = traceConnectedChain(model, focus)!
    expect(chain.events).toEqual(new Set([event.id]))
    expect(chain.lanes.size).toBe(0)
    expect(chain.eventToMid.has(`${event.id}->${port.id}`)).toBe(true)
    expect(chain.outcomes.has(outcome)).toBe(true)
  }
})

it('separates downstream markets and traces only the selected supply relationship', () => {
  const model = build(events)
  expect(model.outcomes.some(item => item.node.type === 'market')).toBe(false)
  expect(model.markets.map(item => item.id)).toContain('MKT_UAE')
  const chain = traceConnectedChain(model, { column: 'market', id: 'MKT_UAE' })!
  expect(chain.outcomes).toEqual(new Set(['WH_UAE_DXB']))
  expect(chain.markets).toEqual(new Set(['MKT_UAE']))
  expect(chain.events.size).toBeGreaterThan(0)
  expect(chain.mids.size).toBeGreaterThan(0)
  expect(chain.lanes.size).toBeGreaterThan(0)
  const warehouse = traceConnectedChain(model, { column: 'outcome', id: 'WH_UAE_DXB' })!
  expect(warehouse.markets).toEqual(chain.markets)
  expect(warehouse.events).toEqual(chain.events)
})

it('keeps a direct market event independent from warehouse supply links', () => {
  const event = { ...events[0], channel: 'market' as const, entityIds: ['MKT_EG'], lanes: [] }
  const model = build([event])
  const chain = traceConnectedChain(model, { column: 'market', id: 'MKT_EG' })!
  expect(chain.events).toEqual(new Set([event.id]))
  expect(chain.outcomes.size).toBe(0)
  expect(chain.eventToMarket.size).toBe(1)
})
