import { planningWarehouses } from './warehouseCatalog'
import type { OntologyGraph, SimulationBranch } from '../types'

/** Translate qualitative states to representative inputs for the existing Stage 3 planning model. */
export function nodeScenarioBaseline(graph: OntologyGraph | null | undefined, branch?: SimulationBranch) {
  const warehouses = planningWarehouses(graph)
  const levels = new Map(branch?.warehouses.map(impact => [impact.entityId, impact.level]))
  const dos = Object.fromEntries(warehouses.map(warehouse => {
    const level = levels.get(warehouse.id)
    const estimate = level === 'redline' ? warehouse.safetyStock : level === 'warning' ? warehouse.safetyStock + 2 : warehouse.dos
    return [warehouse.id, estimate]
  }))
  const delay = branch ? (branch.delayDays[0] + branch.delayDays[1]) / 2 : 0
  return { warehouses, dos, delay }
}
