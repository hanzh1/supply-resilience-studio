import type { ReferenceLane, RiskFeedSnapshot } from '../types'

export interface RiskIntelligenceProvider {
  getSnapshot(lanes: ReferenceLane[]): RiskFeedSnapshot
}
