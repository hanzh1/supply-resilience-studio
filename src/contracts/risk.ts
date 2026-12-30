import type { ReferenceLane, RiskFeedSnapshot } from '../types'

export interface RiskFeedLoadOptions {
  signal?: AbortSignal
  refresh?: boolean
  hours?: number
  limit?: number
  triage?: 'off' | 'cache' | 'auto' | 'llm'
}

export interface RiskIntelligenceProvider {
  getSnapshot(lanes: ReferenceLane[]): RiskFeedSnapshot
  loadSnapshot?(lanes: ReferenceLane[], options?: RiskFeedLoadOptions): Promise<RiskFeedSnapshot>
  recomputeLanes?(snapshot: RiskFeedSnapshot, lanes: ReferenceLane[]): RiskFeedSnapshot
}

export type RiskFactorProvider = (
  evidenceId: string,
) => Pick<import('../types').RiskScoreBreakdown, 'C_event' | 'T' | 'E'>
