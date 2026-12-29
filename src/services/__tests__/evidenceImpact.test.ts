import { expect, it } from 'vitest'
import { MockSimulationEngine } from '../../mocks/simulation/engine'
import { scenarioFacts } from '../../mocks/simulation/branches'
import { adaptMirofishDataset } from '../mirofishAdapter'
import { buildRecentNewsEvents } from '../newsSnapshotService'
import { anchors, lanes, sites, hormuz, mandeb, suez, fir } from '../scenarioCatalog'
import { networkExposure } from '../simulationContext'
import { warehouseStocks } from '../warehouseCatalog'
import { fixtureFiles, fixtureCatalog } from './simulationFixture'

const events = buildRecentNewsEvents(lanes, fixtureFiles.evidence.items)
const bare = adaptMirofishDataset({ ...fixtureFiles, overlay: {} }, { anchors, sites, lanes })
const { ontology, personas } = fixtureCatalog

it.each(events.map((event, index) => ({ event, index })))(
  'runs $event.id with and without node overrides',
  async ({ event, index }) => {
    const results = await Promise.all(
      [fixtureCatalog, bare].map(async (catalog) => {
        const graph = catalog.ontology
        const exposure = networkExposure(graph, [event])
        const facts = scenarioFacts([event], graph)
        const run = await new MockSimulationEngine().runSimulation(
          { events: [event], personas: catalog.personas },
          { ontology: graph, lanes },
        )
        expect(run.rounds).toHaveLength(3)
        const baseline = run.rounds[0].branches.find((branch) => branch.track === 'baseline')!
        const direct = [...exposure.direct].sort()
        const affected = [...exposure.affected].sort()
        const resources = [...exposure.resources].sort()
        const warehouses = baseline.warehouses
          .filter((w) => facts.warehouseAffected(w.entityId))
          .map((w) => [w.entityId, w.inventoryEstimate])
        return { direct, affected, resources, warehouses, delay: baseline.delayDays }
      }),
    )
    expect(results[1]).toEqual(results[0])
    expect(results[0].affected.filter(id => id.startsWith('MKT_'))).toHaveLength([1, 2, 1, 0, 0][index])
    expect(results[0].affected.filter(id => !id.startsWith('MKT_'))).toHaveLength([10, 11, 13, 0, 11][index])
    const days = [6, 14, 3, 0, 0][index]
    expect(event.avoidance).toEqual([])
    expect(event.suggestions).toEqual([[hormuz], [mandeb, suez], [fir], [], []][index])
    expect(results[0].direct).toHaveLength([7, 7, 6, 0, 6][index])
    expect(results[0].warehouses).toHaveLength([1, 2, 1, 0, 2][index])
    expect(results[0].delay).toEqual([days, days])
    if (index === 2) {
      expect(results[0].direct).toContain('AIR_ME_FIR')
      expect(results[0].affected).not.toContain('PORT_YTN')
      expect(results[0].affected).not.toContain('LSP_SEA_MAIN')
    }
    if (index === 3) {
      expect(results[0].resources).toHaveLength(7)
      expect(results[0].affected).toHaveLength(0)
    }
    if (index === 4) {
      expect(event.lanes).toHaveLength(0)
      expect(results[0].warehouses).toHaveLength(2)
      expect(results[0].affected).not.toContain('PORT_HKG_AIR')
    }
  },
)

it('keeps simultaneous delays and demand scoped to their warehouses', async () => {
  const run = await new MockSimulationEngine().runSimulation({ events, personas }, { ontology, lanes })
  const branch = run.rounds[0].branches[0]
  const estimates = new Map(branch.warehouses.map((w) => [w.entityId, w.inventoryEstimate]))
  expect(branch.delayDays).toEqual([14, 14])
  expect(estimates.get('WH_UAE_DXB')?.delay).toEqual([6, 6])
  expect(estimates.get('WH_EG_CAI')?.delay).toEqual([14, 14])
  expect(estimates.get('WH_GCC_OMN')?.delay).toBeUndefined()
  const demand = warehouseStocks(ontology).get('WH_UAE_DXB')!.weeklyDemand
  expect(estimates.get('WH_UAE_DXB')?.weeklyDemand).toBe(Math.round(demand * 1.18))
})
