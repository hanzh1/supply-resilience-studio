import type { ReferenceLane, RiskFeedSnapshot } from '../types'

export interface RiskIntelligenceProvider {
  getSnapshot(lanes: ReferenceLane[]): RiskFeedSnapshot
}

export type RiskFactorProvider = (
  evidenceId: string,
) => Pick<import('../types').RiskScoreBreakdown, 'C_event' | 'T' | 'E'>
