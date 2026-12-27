import type {
  AgentPersona,
  AgentToolCall,
  ImpactReportDocument,
  Localized,
  OntologyGraph,
  ReferenceLane,
  RiskEvent,
  SimulationResult,
} from '../types'

export interface SimulationCatalog {
  ontology: OntologyGraph
  personas: AgentPersona[]
  impactReport: ImpactReportDocument | null
}

export type CatalogLoader = (signal?: AbortSignal) => Promise<SimulationCatalog>

export interface SimulationRequest {
  events: RiskEvent[]
  personas: AgentPersona[]
  scenarioBrief?: string
}

export interface SimulationRunOptions {
  ontology: OntologyGraph
  lanes: ReferenceLane[]
  signal?: AbortSignal
  onProgress?: (completedRounds: number) => void
}

export interface AgentInterview {
  answer: Localized
  toolCall?: AgentToolCall
}
export interface SimulationEngine {
  runSimulation(request: SimulationRequest, options: SimulationRunOptions): Promise<SimulationResult>
}

export interface SimulationJobCreated {
  sessionId: string
}
export type SimulationJobStatus =
  | { status: 'running'; completedRounds: number }
  | { status: 'completed'; result: SimulationResult }
  | { status: 'failed'; message: string }
export interface AgentInterviewRequest {
  question: string
}
