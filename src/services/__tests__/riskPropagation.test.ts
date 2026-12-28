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
