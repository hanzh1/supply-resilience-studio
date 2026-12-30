import { evaluateResilience } from '../domain/resilience'
import bundle from '../generated/referenceBundle.json'
import scenarioBundle from '../generated/scenarioBundle.json'
import { bundledLanes } from './laneCatalogStorage'
import type {
  Anchor,
  Channel,
  NodeStrategy,
  ReferenceLane,
  RiskEvent,
  WarehouseBaseline,
} from '../types'

const { scenario } = scenarioBundle
export const anchors: Record<string, Anchor> = bundle.anchors
export const lanes = bundledLanes
export const sites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))
const countrySiteNamesById = new Map<string, { zh: string; en: string }>()
const countrySiteNamesByAnchor = new Map<string, { zh: string; en: string }>()
for (const site of bundle.sites as Array<{ id: string; anchor: string; name?: { zh: string; en: string }; granularity?: string }>) {
  if (site.granularity === 'country' && site.name) {
    countrySiteNamesById.set(site.id, site.name)
    countrySiteNamesByAnchor.set(site.anchor, site.name)
  }
}
export const countryDestinationName = (anchorId: string, lang: 'zh' | 'en'): string | undefined =>
  countrySiteNamesByAnchor.get(anchorId)?.[lang] ?? countrySiteNamesById.get(anchorId)?.[lang]
export const reference = bundle.meta
export const avoidanceIds: string[] = scenario.avoidanceIds
export const [hormuz, mandeb, suez, fir] = avoidanceIds
export const channels: Channel[] = ['maritime', 'policy', 'weather', 'market']
export { exposureRank, uniqueLanes } from './riskSelection'
export const stampLabel = (stamp: string, includeYear = false) => stamp.slice(includeYear ? 0 : 5, 16).replace('T', ' ') + ' UTC'
export const severity = (score: number) => (score >= 85 ? 'critical' : score >= 75 ? 'high' : 'guarded')

export const isCriticalEvent = (event: Pick<RiskEvent, 'score' | 'direction'>) =>
  event.direction !== 'positive' && event.direction !== 'neutral' && severity(event.score) === 'critical'

export const topLanes: string[] = scenario.topLanes
export const endpointAnchor = (id: string) => sites[id] ?? id
export const endpointDisplayName = (id: string, lang: 'zh' | 'en'): string => {
  const countryName = countrySiteNamesById.get(id)?.[lang] ?? countrySiteNamesByAnchor.get(id)?.[lang]
  if (countryName) return countryName
  const anchor = endpointAnchor(id)
  return countrySiteNamesByAnchor.get(anchor)?.[lang] ?? anchors[anchor]?.name[lang] ?? anchor
}
export const laneLabel = (id: string, lang: 'zh' | 'en', catalog: ReferenceLane[] = lanes) => {
  const lane = catalog.find(item => item.id === id)
  return lane
    ? [lane.origin, lane.destination]
        .map(endpoint => endpointDisplayName(endpoint, lang))
        .join(' → ')
    : id
}
export const strategies: NodeStrategy[] = scenario.strategies as unknown as NodeStrategy[]

export const computeResilience = (warehouses: WarehouseBaseline[], strategyIds: string[], dos: Record<string, number>, delay: number) =>
  evaluateResilience(warehouses, strategies, strategyIds, dos, delay)
