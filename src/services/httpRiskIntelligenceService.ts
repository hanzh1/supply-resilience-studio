import type { RiskFeedLoadOptions, RiskIntelligenceProvider } from '../contracts/risk'
import bundle from '../generated/referenceBundle.json'
import scenarioBundle from '../generated/scenarioBundle.json'
import type {
  Anchor,
  Exposure,
  NewsSource,
  ReferenceLane,
  RiskEvent,
  RiskFeedSnapshot,
  RiskScoreFactor,
  WatchlistKeyword,
} from '../types'
import { inferNodeAnchors } from './nodeAnchors'
import {
  buildWatchlistFromEvents,
  computeAnchorImpacts,
  snapshotRiskIntelligenceProvider,
} from './newsSnapshotService'
import { computeRiskScore } from './riskScoring'

const anchors: Record<string, Anchor> = bundle.anchors
const avoidable = new Set<string>(bundle.avoidableAnchors)
const watchlistTemplates = scenarioBundle.watchlist as Array<{
  id: string
  label: WatchlistKeyword['label']
  anchor?: string
  terms: string[]
}>

// Map Studio anchor IDs -> MiroFish ontology node IDs so live news lights up RiskPropagationFlow & Stage 2.
const entitiesByAnchor = new Map<string, string[]>()
for (const node of scenarioBundle.eventGraph.nodes) {
  for (const anchorId of inferNodeAnchors(node, anchors)) {
    const list = entitiesByAnchor.get(anchorId) ?? []
    if (!list.includes(node.id)) list.push(node.id)
    entitiesByAnchor.set(anchorId, list)
  }
}

function inferEntityIds(anchorIds: string[]): string[] {
  const seen = new Set<string>()
  for (const id of anchorIds) {
    for (const entityId of entitiesByAnchor.get(id) ?? []) seen.add(entityId)
  }
  return [...seen]
}

function exposureFactorForLanes(lanes: RiskEvent['lanes']): RiskScoreFactor {
  if (!lanes.length) {
    return {
      value: 0.5,
      rationale: {
        zh: '未命中当前在途 OD 线路的关键锚点，业务暴露度较低。',
        en: 'No direct hit on active OD lane anchors; low immediate business exposure.',
      },
    }
  }
  const uniqueCount = new Set(lanes.map((l) => l.id)).size
  const top: Exposure = lanes[0].exposure
  const raw =
    top === 'must'
      ? Math.min(1.25, 1.18 + Math.min(0.07, (uniqueCount - 1) * 0.02))
      : top === 'main'
        ? Math.min(1.15, 1.06 + Math.min(0.06, (uniqueCount - 1) * 0.02))
        : top === 'shared'
          ? 0.96
          : 0.7
  const value = Math.round(raw * 100) / 100
  const labelZh: Record<Exposure, string> = {
    must: '必经节点',
    main: '主路径节点',
    shared: '共用节点',
    alt_only: '仅备选路径',
  }
  return {
    value,
    rationale: {
      zh: `波及 ${uniqueCount} 条业务 OD 线路（最高暴露层级：${labelZh[top]}）。`,
      en: `Impacts ${uniqueCount} active OD lane${uniqueCount === 1 ? '' : 's'} (highest exposure: ${top}).`,
    },
  }
}

function sanitizeEvent(raw: RiskEvent, lanes: ReferenceLane[], index: number): RiskEvent {
  // CompactEventCard indexes `anchors[id].name[language]` directly for all avoidance checkboxes;
  // drop any ID absent from referenceBundle.anchors so an external feed can never crash the UI.
  const nonAdverse =
    raw.direction === 'positive' ||
    raw.direction === 'neutral' ||
    raw.triage?.status === 'irrelevant'
  const safeAnchors = nonAdverse ? [] : (raw.anchors ?? []).filter((id) => Boolean(anchors[id]))
  const safeAvoidance = nonAdverse ? [] : (raw.avoidance ?? []).filter((id) => Boolean(anchors[id]))
  const avoidSet = new Set(safeAvoidance)
  const safeSuggestions = nonAdverse
    ? []
    : (raw.suggestions ?? []).filter((id) => Boolean(anchors[id]) && !avoidSet.has(id))
  const suggestSet = new Set(safeSuggestions)
  const safeManual = nonAdverse
    ? []
    : (raw.manualAvoidance ?? []).filter(
        (id) => Boolean(anchors[id]) && avoidable.has(id) && !avoidSet.has(id) && !suggestSet.has(id),
      )

  const primary = raw.primaryAnchor && anchors[raw.primaryAnchor]
    ? anchors[raw.primaryAnchor]
    : safeAnchors.map((id) => anchors[id]).find((a) => a?.lon != null && a.lat != null)

  const computedLanes = nonAdverse ? [] : computeAnchorImpacts(lanes, safeAnchors, raw.transportModes)
  const entityIds = raw.entityIds?.length
    ? raw.entityIds
    : inferEntityIds(
        safeAnchors.length ? safeAnchors : primary ? [primary.id] : [],
      )

  const scoreBreakdown = raw.scoreBreakdown
    ? computeRiskScore({
        H: nonAdverse ? { ...raw.scoreBreakdown.H, value: 0 } : raw.scoreBreakdown.H,
        C_event: raw.scoreBreakdown.C_event,
        T: raw.scoreBreakdown.T,
        E: exposureFactorForLanes(computedLanes),
      })
    : undefined

  return {
    ...raw,
    evidenceIndex: raw.evidenceIndex ?? index + 1,
    anchors: safeAnchors,
    primaryAnchor: primary?.id ?? raw.primaryAnchor,
    region: raw.region ?? primary?.region ?? undefined,
    coordinates:
      raw.mapped && Array.isArray(raw.coordinates) && raw.coordinates.length === 2
        ? raw.coordinates
        : primary?.lon != null && primary.lat != null
          ? [primary.lon, primary.lat]
          : [45, 22],
    mapped:
      raw.mapped === true ||
      (primary?.lon != null && primary.lat != null),
    avoidance: safeAvoidance,
    suggestions: safeSuggestions,
    manualAvoidance: safeManual,
    entityIds,
    lanes: computedLanes,
    scoreBreakdown,
    score: nonAdverse ? 0 : (scoreBreakdown ? scoreBreakdown.score : raw.score),
  }
}

function hydrateSnapshot(raw: RiskFeedSnapshot, lanes: ReferenceLane[]): RiskFeedSnapshot {
  const events = (raw.events ?? []).map((ev, i) => sanitizeEvent(ev, lanes, i))
  const filteredEvents = (raw.filteredEvents ?? []).map((ev, i) => sanitizeEvent(ev, [], i))
  const seenSources = new Set<string>()
  const sources: NewsSource[] = (raw.sources ?? []).filter((src) => {
    const key = src.name.toLowerCase()
    if (seenSources.has(key)) return false
    seenSources.add(key)
    return true
  })
  const watchlist = raw.watchlist?.length ? raw.watchlist : buildWatchlistFromEvents(events)
  const dates = events.map((e) => e.date.slice(0, 10)).filter(Boolean).sort()
  const window =
    raw.window?.start && raw.window?.end
      ? raw.window
      : { start: dates[0] ?? '', end: dates.at(-1) ?? '' }

  return {
    events,
    ...(filteredEvents.length ? { filteredEvents } : {}),
    ...(raw.triage ? { triage: raw.triage } : {}),
    sources,
    watchlist,
    window,
    sourceMode: raw.sourceMode ?? 'live',
  }
}

export function createHttpRiskIntelligenceProvider(
  baseUrl: string,
  fallback: RiskIntelligenceProvider = snapshotRiskIntelligenceProvider,
  fetchImpl: typeof fetch = fetch,
): RiskIntelligenceProvider {
  const normalizedBase = baseUrl.replace(/\/+$/, '')

  return {
    getSnapshot(lanes) {
      return fallback.getSnapshot(lanes)
    },

    async loadSnapshot(lanes: ReferenceLane[], options: RiskFeedLoadOptions = {}): Promise<RiskFeedSnapshot> {
      const path = options.refresh ? '/v1/studio/risk-feed/refresh' : '/v1/studio/risk-feed'
      const triage = options.triage ?? 'auto'
      const body = options.refresh
        ? {
            hours: 6,
            briefHours: options.hours ?? 168,
            limit: options.limit ?? 60,
            triage,
            lanes,
            watchlist: watchlistTemplates,
            avoidableAnchors: bundle.avoidableAnchors,
          }
        : {
            hours: options.hours ?? 168,
            limit: options.limit ?? 60,
            triage,
            lanes,
            watchlist: watchlistTemplates,
            avoidableAnchors: bundle.avoidableAnchors,
          }

      const res = await fetchImpl(`${normalizedBase}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: options.signal,
      })
      if (!res.ok) {
        throw new Error(`Risk feed API returned HTTP ${res.status}`)
      }
      const payload = (await res.json()) as RiskFeedSnapshot | { feed: RiskFeedSnapshot }
      const feed = 'feed' in payload ? payload.feed : payload
      return hydrateSnapshot(feed, lanes)
    },

    recomputeLanes(snapshot: RiskFeedSnapshot, lanes: ReferenceLane[]): RiskFeedSnapshot {
      const events = snapshot.events.map((ev, i) => sanitizeEvent(ev, lanes, i))
      return {
        ...snapshot,
        events,
        watchlist: buildWatchlistFromEvents(events),
      }
    },
  }
}
