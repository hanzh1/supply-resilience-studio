import { createFileSource } from '../adapters/mirofish/files'
import { HttpMirofishProvider } from '../adapters/mirofish/gateway'
import type { CatalogLoader, SimulationEngine } from '../contracts/simulation'
import { MockSimulationEngine } from '../mocks/simulation/engine'
import { adaptMirofishDataset, linkOntologyLanes } from '../services/mirofishAdapter'
import { anchors, sites } from '../services/scenarioCatalog'
import type { OntologyGraph, ReferenceLane } from '../types'
import { clientConfig } from './config'

interface SimulationServices {
  loadCatalog: CatalogLoader
  bindLanes: (graph: OntologyGraph, lanes: ReferenceLane[]) => OntologyGraph
  engine: SimulationEngine
}

export function createSimulationServices(
  config = clientConfig,
  loadFiles = createFileSource(),
): SimulationServices {
  const gateway = config.simulationGateway && new HttpMirofishProvider(config.simulationGateway)
  const engine = gateway || new MockSimulationEngine()
  if (gateway && config.catalogSource !== 'files') {
    return {
      loadCatalog: (signal) => gateway.loadCatalog(signal),
      // Gateway DTOs contain their own edge assignments.
      bindLanes: (graph) => graph,
      engine,
    }
  }
  return {
    async loadCatalog(signal) {
      const files = await loadFiles(signal)
      const catalog = adaptMirofishDataset(files, { anchors, sites, lanes: [] })
      return { ...catalog, impactReport: files.impactReport }
    },
    bindLanes: (graph, lanes) => linkOntologyLanes(graph, { sites, lanes }),
    engine,
  }
}

export const simulation = createSimulationServices()

export { snapshotRiskIntelligenceProvider as riskIntelligenceService } from '../services/newsSnapshotService'
