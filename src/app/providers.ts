import { createFileSource } from '../adapters/mirofish/files'
import { HttpMirofishProvider } from '../adapters/mirofish/gateway'
import type { CatalogLoader, SimulationEngine } from '../contracts/simulation'
import { MockSimulationEngine } from '../mocks/simulation/engine'
import { adaptMirofishDataset, linkOntologyLanes } from '../services/mirofishAdapter'
import { anchors, sites } from '../services/scenarioCatalog'
import type { OntologyGraph, ReferenceLane } from '../types'
import { projectEventGraph } from '../contracts/mirofishDataset.mjs'
import { evidence as feedEvidence, eventGraph } from '../generated/scenarioBundle.json'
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

const loadPublishedFiles = createFileSource()
export const simulation = createSimulationServices(clientConfig, async (signal) => {
  const files = await loadPublishedFiles(signal)
  if (JSON.stringify(files.evidence) !== JSON.stringify(feedEvidence) ||
      JSON.stringify(projectEventGraph(files.graph.graph)) !== JSON.stringify(eventGraph)) {
    throw new Error('事件卡片与推演的证据或图谱版本不一致，请重新同步数据并刷新页面。')
  }
  return files
})

import type { RiskIntelligenceProvider } from '../contracts/risk'
import { createHttpRiskIntelligenceProvider } from '../services/httpRiskIntelligenceService'
import { snapshotRiskIntelligenceProvider } from '../services/newsSnapshotService'

export function createRiskIntelligenceService(
  config: typeof clientConfig & { riskFeedBase?: string } = clientConfig,
): RiskIntelligenceProvider {
  const base = config.riskFeedBase?.trim()
  return base
    ? createHttpRiskIntelligenceProvider(base, snapshotRiskIntelligenceProvider)
    : snapshotRiskIntelligenceProvider
}

export const riskIntelligenceService = createRiskIntelligenceService()
