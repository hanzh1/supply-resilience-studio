import { severity } from './scenarioCatalog'
import { createEventMatcher } from './eventMatcher'
import type { MirofishEvidenceItem } from '../types/mirofish'
import { mockRiskFactors } from '../mocks/riskFactors'
import type { RiskFactorProvider, RiskIntelligenceProvider } from '../contracts/risk'
import { exposureRank } from './riskSelection'
import bundle from '../generated/referenceBundle.json'
import scenarioBundle from '../generated/scenarioBundle.json'
import { computeRiskScore } from './riskScoring'
import type {
  Anchor,
  Exposure,
  LaneImpact,
  Mode,
  NewsSource,
  ReferenceLane,
  RiskEvent,
  RiskFeedWindow,
  WatchlistKeyword,
} from '../types'

const { evidence, watchlist, sources: defaultNewsSources } = scenarioBundle
const anchors: Record<string, Anchor> = bundle.anchors

export function computeAnchorImpacts(lanes: ReferenceLane[], targets: string[], modes?: Mode[]): LaneImpact[] {
  return lanes
    .flatMap(lane =>
      (Object.entries(lane.modes) as [Mode, NonNullable<ReferenceLane['modes'][Mode]>][]).flatMap(([mode, data]) => {
        if (modes && !modes.includes(mode)) return []
        const best = targets
          .map(id => data.anchor_exposure[id])
          .filter((exposure): exposure is Exposure => Boolean(exposure))
          .sort((a, b) => exposureRank[b] - exposureRank[a])[0]
        return best ? [{ id: lane.id, mode, exposure: best }] : []
      }),
    )
    .sort((a, b) => exposureRank[b.exposure] - exposureRank[a.exposure])
}

const avoidable = new Set<string>(bundle.avoidableAnchors)
const matchEvent = createEventMatcher(scenarioBundle.eventGraph, anchors)
const items = evidence.items as unknown as MirofishEvidenceItem[]
const dates = items.map(item => item.event_date).sort()
export const snapshotWindow: RiskFeedWindow = {
  start: dates[0] ?? '',
  end: dates.at(-1) ?? '',
}
const extraSources: NewsSource[] = items.map(item => ({
  name: item.source_ref,
  url: item.source_ref,
  category: 'regional',
  enabled: true,
}))
const watchlistTemplates = watchlist as WatchlistKeywordTemplate[]
interface WatchlistKeywordTemplate {
  id: string
  label: WatchlistKeyword['label']
  anchor?: string
  terms: string[]
}

const localized = (text: string) => ({ zh: text, en: text })
const factor = (value: number, reason: string) => ({ value, rationale: localized(reason) })

export const buildRecentNewsEvents = (
  lanes: ReferenceLane[],
  records = items,
  getFactors: RiskFactorProvider = mockRiskFactors,
): RiskEvent[] =>
  records.map((item, index) => {
    const { impact, event_date: date, source_ref: source } = item
    const adverse = impact.direction === 'negative'
    const { targets, primary, channel, avoidance, suggestions, modes, entityIds } = matchEvent(item)
    const hazard = adverse ? { high: 90, medium: 65, low: 35 }[impact.severity] : 0
    const scoreBreakdown = computeRiskScore({
      H: factor(hazard, adverse ? '演示分值按负向影响程度取高 90、中 65、低 35。' : '正向或中性信息不计入危害。'),
      ...getFactors(item.evidence_id),
    })
    const critical = severity(scoreBreakdown.score) === 'critical'
    return {
      id: item.evidence_id,
      evidenceIndex: index + 1,
      mapped: primary?.lon != null && primary.lat != null,
      direction: impact.direction,
      title: localized(item.title),
      summary: localized(item.summary),
      date, channel, scoreBreakdown, score: scoreBreakdown.score,
      region: primary?.region ?? undefined,
      entityIds, suggestions: critical ? [] : suggestions, impact, transportModes: modes,
      anchors: targets,
      manualAvoidance: adverse
        ? [...new Set([...(primary ? [primary.id] : []), ...targets])].filter(id =>
            avoidable.has(id) && !avoidance.includes(id) && !suggestions.includes(id))
        : [],
      primaryAnchor: primary?.id,
      avoidance: critical ? [...avoidance, ...suggestions] : avoidance,
      evidence: [{ headline: item.title, source, date, channel }],
      coordinates: primary?.lon != null && primary.lat != null ? [primary.lon, primary.lat] : [45, 22],
      lanes: computeAnchorImpacts(lanes, targets, modes),
    }
  })

const seenSources = new Set<string>()
export const snapshotNewsSources: NewsSource[] = [
  ...defaultNewsSources.map(source => ({ ...source, category: source.category as NewsSource['category'], enabled: true })),
  ...extraSources,
].filter(source => {
  const key = source.name.toLowerCase()
  if (seenSources.has(key)) return false
  seenSources.add(key)
  return true
})

export function buildWatchlistFromEvents(events: RiskEvent[]): WatchlistKeyword[] {
  return watchlistTemplates.map(template => {
    const matched = events.filter(event => {
      if (template.anchor && event.anchors.includes(template.anchor)) return true
      const haystack = [
        event.title.zh,
        event.title.en,
        event.summary.zh,
        event.summary.en,
        ...event.evidence.map(e => e.headline),
      ]
        .join(' ')
        .toLowerCase()
      return template.terms.some(term => haystack.includes(term.toLowerCase()))
    })
    const eventIds = matched.map(event => event.id)
    return {
      id: template.id,
      label: template.label,
      anchor: template.anchor,
      enabled: true,
      eventIds,
      count: eventIds.length,
    }
  })
}

export const snapshotRiskIntelligenceProvider: RiskIntelligenceProvider = {
  getSnapshot(lanes) {
    const events = buildRecentNewsEvents(lanes)
    return {
      events,
      sources: snapshotNewsSources,
      watchlist: buildWatchlistFromEvents(events),
      window: snapshotWindow,
      sourceMode: 'snapshot',
    }
  },
}
