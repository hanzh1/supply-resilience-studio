import { useMemo } from 'react'
import {
  ArrowDownToLine,
  Box,
  CircleDollarSign,
  Clock,
  MapPin,
  Network,
  Route,
  Shield,
} from 'lucide-react'
import { anchors, computeResilience, strategies } from '../../services/scenarioCatalog'
import { multimodalDataService } from '../../services/multimodalDataService'
import { useMapResource, useRouteParamOverrides } from '../../hooks/useMapResource'
import { activeBranch } from '../../services/simulationContext'
import { nodeScenarioBaseline } from '../../services/nodeScenarioBaseline'
import { decisionSignature } from '../../services/routeDecisions'
import { recheckBusinessRoute } from '../../services/businessBackupEvaluation'
import { anchorGraphNode } from '../../services/laneRoutes'
import { pair, translator } from '../../i18n'
import { routeSignature } from '../../map/compare-model'
import type { AirspaceGeometry, CompareRoute, GraphLink, GraphNode, RouteQuery } from '../../map/types'
import type { AppState, Coordinates, Language, ReferenceLane } from '../../types'
import { Badge, Metric, Tabs, Toggle } from '../ui'
import { MultimodalMapCanvas, type MapOverlay } from '../MultimodalMapCanvas'
import { RouteLab } from './RouteLab'

const compactMoney = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
function point(id: string): Coordinates {
  const anchor = anchors[id]
  if (anchor?.lon == null || anchor.lat == null) throw new Error(`Missing warehouse coordinates for ${id}`)
  return [anchor.lon, anchor.lat]
}
const emptyGraphNodes: GraphNode[] = []
const emptyAirspaces: AirspaceGeometry[] = []
const fetchAirspaces = () => multimodalDataService.layer('airspace')
const sameAvoidance = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id))

async function recheckRoute(
  query: RouteQuery,
  option: CompareRoute,
  avoid: string[],
  lanes: ReferenceLane[],
  nodes: GraphNode[],
  spaces: AirspaceGeometry[],
  language: Language,
) {
  if (option.businessMeta || option.catalogPathId) {
    return recheckBusinessRoute(option, lanes, nodes, avoid, spaces, language)
  }
  const comparison = await multimodalDataService.compare({ ...query, avoid }).catch(() => undefined)
  if (!comparison) return 'unconfirmed'
  const candidates = query.via.length
    ? (comparison.viaRoutes ?? [])
    : [...comparison.alternatives, ...comparison.landSubstitutions]
  const signature = decisionSignature(option)
  if (candidates.some((route) => routeSignature(route) === signature)) return 'available'
  return comparison.affected.some((route) => routeSignature(route) === signature) ? 'affected' : 'unconfirmed'
}

export function DecisionLabView({
  state,
  setView,
  setLane,
  setRouteSelection,
  toggleAvoid,
  adopt,
  toggleStrategy,
}: {
  state: AppState
  setView: (view: AppState['decisionView']) => void
  setLane: (id: string) => void
  setRouteSelection: (changes: Partial<AppState['routeSelection']>) => void
  toggleAvoid: (id: string) => void
  adopt: (query: RouteQuery, option: CompareRoute) => void
  toggleStrategy: (id: string) => void
}) {
  const lang = state.language
  const t = translator(lang)
  const view = state.decisionView
  const branch = activeBranch(state.simulation, state.branchId)
  const planningBaseline = useMemo(() => nodeScenarioBaseline(state.ontology, branch), [state.ontology, branch])
  const { warehouses } = planningBaseline
  const result = computeResilience(warehouses, state.strategies, planningBaseline.dos, planningBaseline.delay)
  const dosScale = Math.max(36, ...Object.values(result.before), ...Object.values(result.after), ...warehouses.map(w => w.safetyStock))
  const planningBasis = branch
    ? pair(
        '试算取延误区间中点。仓网水位按常态库存、预警（安全线 +2 天）和红线（安全线）映射为 DOS。',
        'Planning uses the midpoint of the delay range. Days of stock use baseline stock, safety stock +2 days for warnings, and safety stock for redlines.',
      )
    : pair('当前使用常态库存与时效基线。', 'Planning uses normal stock and no disruption delay.')
  const overrides = useRouteParamOverrides()
  const graphNodes = useMapResource(multimodalDataService.nodes)
  const airspaces = useMapResource(fetchAirspaces)
  const entries = useMemo(() => Object.entries(state.adoptedRoutes), [state.adoptedRoutes])
  const avoid = state.avoidedAnchors
  const loadChecks = useMemo(
    () =>
      entries.some(([, decision]) => !sameAvoidance(decision.query.avoid, avoid))
        ? async () =>
            new Map(
              await Promise.all(
                entries.map(
                  async ([lane, { query, option }]) =>
                    [
                      lane,
                      sameAvoidance(query.avoid, avoid)
                        ? 'available'
                        : await recheckRoute(
                            query,
                            option,
                            avoid,
                            state.lanes,
                            graphNodes?.data ?? emptyGraphNodes,
                            airspaces?.data ?? emptyAirspaces,
                            lang,
                          ),
                    ] as const,
                ),
              ),
            )
        : undefined,
    [entries, avoid, overrides, state.lanes, graphNodes?.data, airspaces?.data, lang],
  )
  const checks = useMapResource(loadChecks)
  const allAdopted = entries.map(([lane, decision]) => ({
    lane,
    ...decision,
    status: sameAvoidance(decision.query.avoid, avoid)
      ? 'available'
      : (checks?.data?.get(lane) ?? 'checking'),
  }))
  const checkingRoutes = allAdopted.some((route) => route.status === 'checking')
  const exportPackage = () => {
    const payload = {
      scenario: t('scenario'),
      asOf: state.feedWindow.end,
      units: { currency: 'USD' },
      selectedEvents: state.selectedEventIds,
      branch,
      planningBaseline,
      avoidedAnchors: state.avoidedAnchors,
      routes: allAdopted,
      strategies: warehouses.length ? strategies.filter((strategy) => state.strategies.includes(strategy.id)) : [],
      resilience: warehouses.length ? result : null,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'resilflow-decision-package.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const coverageLinks = useMemo(
    () =>
      strategies
        .filter((strategy) => state.strategies.includes(strategy.id))
        .flatMap((strategy) =>
          Object.keys(strategy.coverage).filter(id => warehouses.some(w => w.anchor === id)).map((anchor): GraphLink => ({
            mode: 'local',
            from: strategy.anchor,
            to: anchor,
            coords: [point(strategy.anchor), point(anchor)],
            corridor: strategy.title[lang],
          })),
        ),
    [state.strategies, lang, warehouses],
  )
  const nodeMarkers: MapOverlay[] = [
    ...warehouses.map((w): MapOverlay => ({
      id: w.id,
      point: point(w.anchor),
      offset: w.anchor === 'city:AEDXB' ? [-16, -12] : undefined,
      label: w.name[lang],
      node: anchorGraphNode(anchors[w.anchor]),
      kind: 'warehouse',
      tone:
        result.after[w.id] <= w.safetyStock
          ? 'critical'
          : result.after[w.id] < w.safetyStock + 4
            ? 'high'
            : 'good',
      content: (
        <>
          <p>
            {t('inventory')}{' '}
            <strong className="code">
              {result.before[w.id]} → {result.after[w.id]} DOS
            </strong>
          </p>
          <p>
            {t('safety')} {w.safetyStock} DOS{w.exposure != null && ` · ${t('exposure')} ${w.exposure}%`}
          </p>
        </>
      ),
    })),
    ...strategies.map((strategy): MapOverlay => ({
      id: strategy.id,
      point: point(strategy.anchor),
      label: strategy.title[lang],
      node: anchorGraphNode(anchors[strategy.anchor]),
      kind: 'candidate',
      tone: 'good',
      selected: state.strategies.includes(strategy.id),
      content: (
        <>
          <p>{strategy.description[lang]}</p>
          <button className="button" onClick={() => toggleStrategy(strategy.id)}>
            {t(state.strategies.includes(strategy.id) ? 'deselect' : 'select')}
          </button>
        </>
      ),
    })),
  ]
  const resilienceMetrics = (
    <div className="resilience-metrics">
      <Metric
        label={t('resilience')}
        value={`${result.score} → ${result.afterScore}`}
        tone={result.afterScore > result.score ? 'good' : 'plain'}
        icon={<Shield size={16} />}
      />
      <Metric
        label={t('delayReduction')}
        value={`${result.delay}${t('days')}`}
        tone="plain"
        icon={<Clock size={16} />}
      />
      <Metric label={t('stockout')} value={`${result.stockout}%`} tone="plain" icon={<Box size={16} />} />
      <Metric label={t('sla')} value={`${result.sla}% → ${result.afterSla}%`} tone="plain" />
      <Metric
        label={t('roi')}
        value={`${result.roi}%`}
        tone={result.roi < 0 ? 'critical' : result.roi > 0 ? 'good' : 'plain'}
        icon={<CircleDollarSign size={16} />}
      />
      <Metric
        label={t('payback')}
        value={result.payback === null ? '–' : `${result.payback}${t('months')}`}
      />
    </div>
  )
  return (
    <div className="stage-view">
      <div className="page-heading lab-heading">
        <h1>{t('playground')}</h1>
        <Tabs
          className="decision-tabs"
          value={view}
          onChange={setView}
          items={[
            {
              id: 'routes',
              label: (
                <>
                  <Route size={15} />
                  {t('routeLab')}
                </>
              ),
            },
            {
              id: 'nodes',
              label: (
                <>
                  <Network size={15} />
                  {t('nodeLab')}
                </>
              ),
            },
          ]}
        />
        <span className="muted" role="status">{lang === 'zh'
          ? `本次试算 · 已采纳 ${entries.length} 条线路${warehouses.length ? ` · ${warehouses.length} 个仓库参与试算 · 已启用 ${state.strategies.length} 项节点策略` : ''}`
          : `Scenario · ${entries.length} adopted routes · ${state.strategies.length} active strategies`}</span>
      </div>
      {view === 'routes' && (
        <RouteLab
          state={state}
          setLane={setLane}
          setRouteSelection={setRouteSelection}
          toggleAvoid={toggleAvoid}
          adopt={adopt}
        />
      )}
      {view === 'nodes' && !warehouses.length && <div className="surface empty">MiroFish 暂无可试算的仓库。需要可定位的仓库及商品在手量、安全库存和周需求。</div>}
      {view === 'nodes' && warehouses.length > 0 && (
        <div className="node-lab-layout">
          <div className="decision-main">
            <div className="surface map-card">
              <div className="section-head">
                <div className="section-title">
                  <MapPin size={16} className="section-head-icon" />
                  <h2>{t('resilienceMap')}</h2>
                </div>
                <Badge tone="good">
                  {state.strategies.length} / {strategies.length}
                </Badge>
              </div>
              <MultimodalMapCanvas
                language={lang}
                markers={nodeMarkers}
                links={{ land: coverageLinks }}
                height={343}
              >
                <div className="map-legend">
                  <span>
                    <i className="legend-warehouse" />
                    {t('currentWarehouses')}
                  </span>
                  <span>
                    <i className="legend-candidate" />
                    {t('candidate')}
                  </span>
                  <span><i className="legend-dot critical" />{lang === 'zh' ? '触及安全线' : 'At safety floor'}</span>
                  <span><i className="legend-dot high" />{lang === 'zh' ? '库存预警' : 'Warning'}</span>
                </div>
              </MultimodalMapCanvas>
            </div>
            <section className="surface dos-card">
              <div className="section-head">
                <h2 title={planningBasis[lang]}>{t('warehouseWater')}</h2>
                <div className="chip-row">
                  <span className="safety-key">{lang === 'zh' ? '安全库存线' : 'Safety stock'}</span>
                  <Badge>{lang === 'zh' ? '基准库存' : 'Baseline stock'}</Badge>
                  <Badge tone="good">{t('whatIf')}</Badge>
                </div>
              </div>
              <p className="muted" style={{ margin: '0 16px' }}>仅统计 MiroFish 已记录商品，按周需求折算日均出库量。风险情景下的库存天数为试算值。</p>
              <div className="dos-chart">
                {warehouses.map((w) => (
                  <div className="dos-row" key={w.id}>
                    <strong>{w.name[lang]}
                      <small>{lang === 'zh' ? '安全线' : 'Floor'} {w.safetyStock} {t('days')}</small>
                    </strong>
                    <div className="dos-bars">
                      <i style={{ width: `${(result.before[w.id] / dosScale) * 100}%` }} />
                      <i className={result.after[w.id] <= w.safetyStock ? 'at-floor' : undefined} style={{ width: `${(result.after[w.id] / dosScale) * 100}%` }} />
                      <b style={{ left: `${(w.safetyStock / dosScale) * 100}%` }} aria-hidden="true" />
                    </div>
                    <span className="code">
                      {result.before[w.id]} → {result.after[w.id]} <small>DOS</small>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <aside className="node-work">
            <section className="surface">
              <div className="section-head">
                <h2>{t('whatIf')}</h2>
                <Badge tone="good">
                  {state.strategies.length} {t('active')}
                </Badge>
              </div>
              <div className="strategy-list">
                {strategies.map((strategy) => (
                  <article
                    key={strategy.id}
                    className={state.strategies.includes(strategy.id) ? 'selected' : ''}
                  >
                    <div>
                      <strong>{strategy.title[lang]}</strong>
                      <Toggle
                        label={strategy.title[lang]}
                        checked={state.strategies.includes(strategy.id)}
                        onChange={() => toggleStrategy(strategy.id)}
                      />
                    </div>
                    <small className="code">
                      {compactMoney.format(strategy.quarterlyCost)} / Q
                    </small>
                    <p>{strategy.description[lang]}</p>
                  </article>
                ))}
              </div>
            </section>
            <section className="surface resilience-card">
              <div className="section-head">
                <h2>{t('beforeAfter')}</h2>
              </div>
              <p className="trial-note">{lang === 'zh'
                ? '仅估算节点策略的影响，已采纳路线不计入下列指标。'
                : 'Node strategy estimates only. Adopted routes are excluded.'}</p>
              {resilienceMetrics}
              <button className="button primary" onClick={exportPackage} disabled={checkingRoutes}>
                <ArrowDownToLine size={16} />
                {t('export')}
              </button>
            </section>
          </aside>
        </div>
      )}
    </div>
  )
}
