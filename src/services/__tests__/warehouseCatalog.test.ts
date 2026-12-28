import { describe, expect, it } from 'vitest'
import { fixtureCatalog } from './simulationFixture'
import { planningWarehouses, warehouseStocks } from '../warehouseCatalog'
import { runNodeResilienceTool } from '../agentToolsService'
import { nodeScenarioBaseline } from '../nodeScenarioBaseline'

const graph = fixtureCatalog.ontology

describe('MiroFish warehouse inputs', () => {
  it('uses the same products for inventory, safety stock and demand', () => {
    const stocks = warehouseStocks(graph)
    expect(stocks.size).toBe(4)
    expect(stocks.get('WH_UAE_DXB')).toEqual({ dos: 20.5, safetyStock: 10.5, weeklyDemand: 150 })
    expect(stocks.get('WH_GCC_OMN')).toEqual({ dos: 29.6, safetyStock: 10.9, weeklyDemand: 45 })
  })

  it('does not backfill from scenario or node-level demand when stock edges are absent', () => {
    const empty = { ...graph, edges: graph.edges.filter(edge => edge.type !== 'STOCKS') }
    expect(nodeScenarioBaseline(empty).dos).toEqual({})
    expect(runNodeResilienceTool(empty, ['salalah'])).toBeUndefined()
    expect(planningWarehouses(null)).toEqual([])
    expect(planningWarehouses({ ...graph, nodes: [] })).toEqual([])
  })

  it('keeps zero on-hand stock and excludes invalid or incomplete rows', () => {
    const edge = graph.edges.find(item => item.type === 'STOCKS')!
    const edges = [
      { on_hand: 0, safety_stock: 10, weekly_demand: 7 },
      { on_hand: 50, safety_stock: 0, weekly_demand: 0 },
      { on_hand: 50, weekly_demand: 100 },
      { on_hand: -10, safety_stock: 5, weekly_demand: 6 },
    ].map(props => ({ ...edge, props }))
    expect(warehouseStocks({ ...graph, edges }).get(edge.source)).toEqual({
      dos: 0, safetyStock: 10, weeklyDemand: 7,
    })
  })
})
