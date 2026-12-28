import { expect, it } from 'vitest'
import { buildRecentNewsEvents } from '../newsSnapshotService'
import { buildRiskPropagation, keyPropagation } from '../riskPropagation'
import { lanes } from '../scenarioCatalog'
import { fixtureCatalog } from './simulationFixture'

const events = buildRecentNewsEvents(lanes)

it('keeps matched events and visible downstream nodes connected in the preview', () => {
  for (const selection of [events, events.slice(0, 2), ...events.map(event => [event])]) {
    const model = buildRiskPropagation(selection, lanes, fixtureCatalog.ontology, undefined, 'zh')
    const view = keyPropagation(model)
    for (const event of selection) {
      const routes = model.eventToLane.filter(link => link.from === event.id)
      if (routes.length) expect(view.lanes.some(lane => routes.some(link => link.to === lane.id))).toBe(true)
    }
    for (const mid of view.midNodes) {
      expect(model.laneToMid.some(link => link.to === mid.id && view.lanes.some(lane => lane.id === link.from))).toBe(true)
    }
    for (const outcome of view.outcomes) {
      expect(model.midToOutcome.some(link => link.to === outcome.id && view.midNodes.some(mid => mid.id === link.from))
        || model.eventToOutcome.some(link => link.to === outcome.id && view.events.some(item => item.id === link.from))).toBe(true)
    }
  }
})

it('shows all five default outcomes and keeps the fifth event’s downstream preview populated', () => {
  const preview = (selection: typeof events) =>
    keyPropagation(buildRiskPropagation(selection, lanes, fixtureCatalog.ontology, undefined, 'zh'))
  expect(preview(events.slice(0, 2)).outcomes).toHaveLength(5)
  expect(preview(events.slice(4, 5)).outcomes.length).toBeGreaterThanOrEqual(4)
})
