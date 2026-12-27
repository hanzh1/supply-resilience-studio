import type { AgentPersona, OntologyGraph, SimulationResult } from '../../types'
import type {
  AgentInterview,
  AgentInterviewRequest,
  SimulationEngine,
  SimulationJobCreated,
  SimulationJobStatus,
  SimulationRequest,
  SimulationRunOptions,
} from '../../contracts/simulation'
import { wait } from '../../services/wait'

export class HttpMirofishProvider implements SimulationEngine {
  private readonly baseUrl: string

  constructor(
    baseUrl: string,
    private readonly pollIntervalMs = 750,
    private readonly timeoutMs = 300_000,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  async loadCatalog(signal?: AbortSignal) {
    const [ontology, personas] = await Promise.all([
      this.getOntologyGraph(signal),
      this.getAgentPersonas(signal),
    ])
    return { ontology, personas, impactReport: null }
  }

  getOntologyGraph(signal?: AbortSignal) {
    return this.json<OntologyGraph>('/ontology', { signal })
  }
  getAgentPersonas(signal?: AbortSignal) {
    return this.json<AgentPersona[]>('/personas', { signal })
  }

  async runSimulation(request: SimulationRequest, options: SimulationRunOptions): Promise<SimulationResult> {
    const timeout = AbortSignal.timeout(this.timeoutMs)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    const { sessionId } = await this.post<SimulationJobCreated>('/simulations', request, signal)
    const path = `/simulations/${encodeURIComponent(sessionId)}`
    for (;;) {
      const job = await this.json<SimulationJobStatus>(path, { signal })
      switch (job.status) {
        case 'completed':
          options.onProgress?.(job.result.rounds.length)
          return job.result
        case 'failed':
          throw new Error(job.message)
        case 'running':
          options.onProgress?.(job.completedRounds)
          await wait(this.pollIntervalMs, signal)
          break
        default:
          throw new Error('Invalid simulation job status')
      }
    }
  }

  interrogateAgent(sessionId: string, agentId: string, question: string, signal?: AbortSignal) {
    const body: AgentInterviewRequest = { question }
    return this.post<AgentInterview>(
      `/simulations/${encodeURIComponent(sessionId)}/agents/${encodeURIComponent(agentId)}/interview`,
      body,
      signal,
    )
  }

  private post<T>(path: string, body: object, signal?: AbortSignal) {
    return this.json<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  }

  private async json<T>(path: string, init: RequestInit): Promise<T> {
    const signal = init.signal ?? AbortSignal.timeout(this.timeoutMs)
    const response = await fetch(this.baseUrl + path, { ...init, signal })
    if (!response.ok) throw new Error(`Simulation API returned HTTP ${response.status} for ${path}`)
    return response.json() as Promise<T>
  }
}
