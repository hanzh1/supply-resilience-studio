import { useRiskSelection } from '../../hooks/useRiskSelection'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  FlaskConical,
  GitFork,
  Globe,
  Network,
  Route,
  Warehouse,
} from 'lucide-react'
import { pair as p, translator } from '../../i18n'
import {
  activeBranch,
  formatDelay,
  entityTypeLabels,
  inventoryLabels,
  networkExposure,
} from '../../services/simulationContext'
import {
  buildRiskPropagation,
  filterPropagationView,
  traceConnectedChain,
  type PropagationLink,
} from '../../services/riskPropagation'
import type { AppState, InventoryLevel } from '../../types'
import { Badge } from '../ui'

type ColumnKey = 'event' | 'lane' | 'mid' | 'outcome' | 'market'
type FocusTarget = { column: ColumnKey; id: string }

interface DrawnCurve {
  key: string
  d: string
  tone: PropagationLink['tone']
  highlighted: boolean
  dimmed: boolean
}

const inventoryTones: Record<InventoryLevel | 'exposed', string> = {
  healthy: 'good',
  warning: 'high',
  redline: 'critical',
  exposed: 'guarded',
}

function countLabel(visible: number, total: number) {
  return visible === total ? total : `${visible} / ${total}`
}

export function RiskPropagationFlow({
  state,
  hoveredEventId,
  hoveredLaneId,
  onHoverEvent,
  onHoverLane,
  onOptimizeLane,
  onOpenSimulation,
  onOpenDecisionLab,
}: {
  state: AppState
  hoveredEventId: string | null
  hoveredLaneId: string | null
  onHoverEvent: (id: string | null) => void
  onHoverLane: (id: string | null) => void
  onOptimizeLane: (laneId: string) => void
  onOpenSimulation: () => void
  onOpenDecisionLab: () => void
}) {
  const lang = state.language
  const t = translator(lang)
  const [pinned, setPinned] = useState<FocusTarget | null>(null)
  const [hoveredNode, setHoveredNode] = useState<FocusTarget | null>(null)
  const [curves, setCurves] = useState<DrawnCurve[]>([])
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 })

  const boardRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map())

  const { selectedEvents } = useRiskSelection(state)
  const readyBranch = state.simulationStatus === 'ready' ? activeBranch(state.simulation, state.branchId) : undefined
  // Keep events and warehouse estimates from the same run until the next result arrives.
  const [snapshot, setSnapshot] = useState({ selectedEvents, branch: readyBranch })
  useLayoutEffect(() => {
    if (!selectedEvents.length || state.simulationStatus !== 'loading') setSnapshot({ selectedEvents, branch: readyBranch })
  }, [selectedEvents, readyBranch, state.simulationStatus])
  const refreshing = state.simulationStatus === 'loading' && selectedEvents.length > 0 && snapshot.selectedEvents.length > 0 && !!snapshot.branch
  const displayedEvents = refreshing ? snapshot.selectedEvents : selectedEvents
  const branch = refreshing ? snapshot.branch : readyBranch

  const model = useMemo(
    () =>
      buildRiskPropagation(
        displayedEvents,
        state.lanes,
        state.ontology,
        branch,
        lang,
      ),
    [displayedEvents, state.lanes, state.ontology, branch, lang],
  )

  const outsideGraph = branch?.warehouses.filter(warehouse =>
    warehouse.level !== 'healthy' && !model.outcomes.some(item => item.id === warehouse.entityId),
  ) ?? []

  // Sync external hover from map or event list (memoized so chain/useLayoutEffect do not loop)
  const effectiveFocus: FocusTarget | null = useMemo(() => {
    if (pinned) return pinned
    if (hoveredNode) return hoveredNode
    if (hoveredLaneId && model.lanes.some(l => l.id === hoveredLaneId)) {
      return { column: 'lane', id: hoveredLaneId }
    }
    if (hoveredEventId && model.events.some(e => e.id === hoveredEventId)) {
      return { column: 'event', id: hoveredEventId }
    }
    return null
  }, [hoveredNode, pinned, hoveredLaneId, hoveredEventId, model.lanes, model.events])

  // Shared lanes in the combined graph must not carry another event's impacts.
  const scope = useMemo(() => {
    const graph = state.ontology
    if (!effectiveFocus || !graph || displayedEvents.length < 2 || effectiveFocus.column === 'lane') return model
    const { column, id } = effectiveFocus
    // A shared route alone does not prove that an event reaches the selected warehouse.
    const suppliers = column === 'market'
      ? model.outcomeToMarket.filter(link => link.to === id).map(link => link.from)
      : []
    const relevant = displayedEvents.filter(event => {
      if (column === 'event') return event.id === id
      const exposure = networkExposure(graph, [event])
      return column === 'market'
        ? exposure.direct.has(id) || suppliers.some(source => exposure.affected.has(source))
        : exposure.affected.has(id)
    })
    return relevant.length === displayedEvents.length ? model
      : buildRiskPropagation(relevant, state.lanes, graph, branch, lang)
  }, [effectiveFocus, displayedEvents, state.lanes, state.ontology, branch, lang, model])
  const chain = useMemo(() => traceConnectedChain(scope, effectiveFocus), [scope, effectiveFocus])

  // Clear stale pinned item when selection changes
  useLayoutEffect(() => {
    if (!pinned) return
    const exists =
      (pinned.column === 'event' && model.events.some(item => item.id === pinned.id)) ||
      (pinned.column === 'lane' && model.lanes.some(item => item.id === pinned.id)) ||
      (pinned.column === 'mid' && model.midNodes.some(item => item.id === pinned.id)) ||
      (pinned.column === 'market' && model.markets.some(item => item.id === pinned.id)) ||
      (pinned.column === 'outcome' && model.outcomes.some(item => item.id === pinned.id))
    if (!exists) setPinned(null)
  }, [model, pinned])

  const visible = pinned && chain ? filterPropagationView(scope, chain) : model
  const links = pinned ? scope : model
  const { events: visibleEvents, lanes: visibleLanes, midNodes: visibleMids, outcomes: visibleOutcomes } = visible
  const riskCount = visibleOutcomes.filter(item => item.level === 'warning' || item.level === 'redline').length

  const registerRef = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) itemRefs.current.set(key, el)
      else itemRefs.current.delete(key)
    },
    [],
  )

  const recomputeCurves = useCallback(() => {
    const board = boardRef.current
    if (!board) {
      setCurves(prev => (prev.length === 0 ? prev : []))
      return
    }
    const boardRect = board.getBoundingClientRect()
    if (!boardRect.width || !boardRect.height) return
    const rects = new Map<HTMLElement, DOMRect>()
    const measure = (element: HTMLElement) => {
      let rect = rects.get(element)
      if (!rect) {
        rect = element.getBoundingClientRect()
        rects.set(element, rect)
      }
      return rect
    }
    setSvgSize(prev =>
      prev.width === boardRect.width && prev.height === boardRect.height
        ? prev
        : { width: boardRect.width, height: boardRect.height },
    )

    const nextCurves: DrawnCurve[] = []
    const addLinks = (
      links: PropagationLink[],
      fromPrefix: string,
      toPrefix: string,
      activeSet: Set<string> | undefined,
    ) => {
      for (const link of links) {
        const fromEl = itemRefs.current.get(`${fromPrefix}:${link.from}`)
        const toEl = itemRefs.current.get(`${toPrefix}:${link.to}`)
        if (!fromEl || !toEl) continue
        const fromRect = measure(fromEl)
        const toRect = measure(toEl)
        const x1 = fromRect.right - boardRect.left
        const y1 = fromRect.top + fromRect.height / 2 - boardRect.top
        const x2 = toRect.left - boardRect.left
        const y2 = toRect.top + toRect.height / 2 - boardRect.top
        const dx = Math.max(24, (x2 - x1) * 0.48)
        const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
        const linkKey = `${link.from}->${link.to}`
        const highlighted = Boolean(activeSet?.has(linkKey))
        const dimmed = Boolean(chain && !highlighted)
        nextCurves.push({
          key: `${fromPrefix}:${linkKey}`,
          d,
          tone: link.tone,
          highlighted,
          dimmed,
        })
      }
    }

    addLinks(links.eventToMarket, 'event', 'market', chain?.eventToMarket)
    addLinks(links.outcomeToMarket, 'outcome', 'market', chain?.outcomeToMarket)
    addLinks(links.eventToOutcome, 'event', 'outcome', chain?.eventToOutcome)
    addLinks(links.eventToMid, 'event', 'mid', chain?.eventToMid)
    addLinks(links.eventToLane, 'event', 'lane', chain?.eventToLane)
    addLinks(links.laneToMid, 'lane', 'mid', chain?.laneToMid)
    addLinks(links.midToOutcome, 'mid', 'outcome', chain?.midToOutcome)

    // Draw highlighted curves last so they sit on top
    nextCurves.sort((a, b) => Number(a.highlighted) - Number(b.highlighted))
    setCurves(prev => {
      if (
        prev.length === nextCurves.length &&
        prev.every((c, i) => {
          const n = nextCurves[i]
          return c.key === n.key && c.d === n.d && c.tone === n.tone && c.highlighted === n.highlighted && c.dimmed === n.dimmed
        })
      ) {
        return prev
      }
      return nextCurves
    })
  }, [links, chain])

  useLayoutEffect(() => {
    recomputeCurves()
  }, [recomputeCurves, pinned])

  useEffect(() => {
    const board = boardRef.current
    if (!board) return
    const observer = new ResizeObserver(() => recomputeCurves())
    observer.observe(board)
    return () => observer.disconnect()
  }, [recomputeCurves])

  const togglePin = (target: FocusTarget | null) => {
    setHoveredNode(null)
    onHoverEvent(null)
    onHoverLane(null)
    const head = boardRef.current?.parentElement?.previousElementSibling
    if (head && head.getBoundingClientRect().top < 72) head.scrollIntoView({ block: 'start' })
    setPinned(current =>
      current && target && current.column === target.column && current.id === target.id ? null : target,
    )
  }

  const isHighlighted = (column: ColumnKey, id: string) => {
    if (!chain) return false
    if (column === 'event') return chain.events.has(id)
    if (column === 'lane') return chain.lanes.has(id)
    if (column === 'mid') return chain.mids.has(id)
    if (column === 'market') return chain.markets.has(id)
    return chain.outcomes.has(id)
  }

  const isDimmed = (column: ColumnKey, id: string) => Boolean(chain && !isHighlighted(column, id))

  const hasSelection = selectedEvents.length > 0

  return (
    <section className="surface propagation-card">
      <div className="section-head propagation-head">
        <div className="section-title">
          <Network size={16} className="section-head-icon" />
          <h2>{p('已选事件的风险传导', 'Risk → Existing Routes → Graph Propagation')[lang]}</h2>
          {refreshing && <span className="muted" role="status">{p('重算中 · 显示上次结果', 'Updating · Previous result')[lang]}</span>}
        </div>
        {hasSelection && (
          <div className="propagation-head-actions">
            {pinned ? (
              <button type="button" className="text-button" onClick={() => togglePin(null)}>
                清除筛选
              </button>
            ) : (
              <span className="muted">悬停查看关联，点击筛选链路</span>
            )}
            {pinned && scope !== model && displayedEvents.length > 1 && branch && (
              <span className="muted">库存与延误取自多事件联合推演</span>
            )}
          </div>
        )}
      </div>

      {!hasSelection ? (
        <div className="empty propagation-empty">
          {p('请在上方选择至少一条风险事件，立即查看「事件 → 现有路线 → 图谱传导」全景。', 'Select at least one risk event above to trace its route and ontology graph propagation.')[lang]}
        </div>
      ) : (
        <div className="propagation-board-wrap">
          <div className="propagation-board" ref={boardRef}>
            {svgSize.width > 0 && svgSize.height > 0 && (
              <svg
                className="propagation-svg"
                width={svgSize.width}
                height={svgSize.height}
                viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
                aria-hidden="true"
              >
                {curves.map(curve => (
                  <path
                    key={curve.key}
                    d={curve.d}
                    className={`prop-curve tone-${curve.tone} ${curve.highlighted ? 'highlighted' : ''} ${curve.dimmed ? 'dimmed' : ''}`}
                  />
                ))}
              </svg>
            )}

            {/* Column 1: Risk Events */}
            <div className="prop-column">
              <header className="prop-col-head">
                <h3>
                  <AlertTriangle size={14} />
                  {p('风险事件源', 'Risk events')[lang]}
                </h3>
                <span className="prop-col-count tnum">{countLabel(visibleEvents.length, model.events.length)}</span>
              </header>
              <div className="prop-list">
                {visibleEvents.map(item => {
                  const active = isHighlighted('event', item.id)
                  const dim = isDimmed('event', item.id)
                  const isPinned = pinned?.column === 'event' && pinned.id === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`event:${item.id}`)}
                      className={`prop-node tone-${item.tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => {
                        setHoveredNode({ column: 'event', id: item.id })
                        onHoverEvent(item.id)
                      }}
                      onMouseLeave={() => {
                        setHoveredNode(null)
                        onHoverEvent(null)
                      }}
                      onClick={() => togglePin({ column: 'event', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">
                          {item.event.title[lang]}
                        </strong>
                        <Badge tone={item.tone}>
                          {item.event.score} · {t(item.tone)}
                        </Badge>
                      </div>
                      {item.anchorNames.length > 0 && (
                        <div className="prop-node-meta">{item.anchorNames.join(' · ')}</div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Column 2: Impacted Existing Routes */}
            <div className="prop-column">
              <header className="prop-col-head">
                <h3>
                  <Route size={14} />
                  {p('受影响现有路线', 'Existing routes')[lang]}
                </h3>
                <span className="prop-col-count tnum">{countLabel(visibleLanes.length, model.lanes.length)}</span>
              </header>
              <div className="prop-list">
                {!visibleLanes.length && <p className="prop-empty">当前未匹配到受影响线路</p>}
                {visibleLanes.map(lane => {
                  const active = isHighlighted('lane', lane.id)
                  const dim = isDimmed('lane', lane.id)
                  const isPinned = pinned?.column === 'lane' && pinned.id === lane.id
                  const tone = lane.topExposure === 'must' ? 'critical' : lane.topExposure === 'main' ? 'high' : 'guarded'
                  return (
                    <div
                      key={lane.id}
                      ref={registerRef(`lane:${lane.id}`)}
                      role="button"
                      tabIndex={0}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => {
                        setHoveredNode({ column: 'lane', id: lane.id })
                        onHoverLane(lane.id)
                      }}
                      onMouseLeave={() => {
                        setHoveredNode(null)
                        onHoverLane(null)
                      }}
                      onClick={() => togglePin({ column: 'lane', id: lane.id })}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          togglePin({ column: 'lane', id: lane.id })
                        }
                      }}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{lane.label}</strong>
                        <button
                          type="button"
                          className="prop-inline-action"
                          disabled={refreshing && displayedEvents !== selectedEvents}
                          title={p('去预案模拟优化此路线', 'Optimize this lane in Decision Lab')[lang]}
                          onClick={event => {
                            event.stopPropagation()
                            onOptimizeLane(lane.id)
                          }}
                        >
                          {p('绕行试算', 'Reroute')[lang]}
                          <ArrowUpRight size={12} />
                        </button>
                      </div>
                      <div className="chip-row prop-node-badges">
                        {lane.modes.slice(0, 2).map(item => (
                          <Badge key={item.mode} tone={item.exposure === 'must' ? 'critical' : item.exposure === 'main' ? 'high' : 'plain'}>
                            {t(item.mode)} · {t(item.exposure)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>

            </div>

            {/* Column 3: Graph Hubs, Bottlenecks & Carriers */}
            <div className="prop-column">
              <header className="prop-col-head">
                <h3>
                  <GitFork size={14} />
                  {p('关键枢纽与承运商', 'Hubs & carriers')[lang]}
                </h3>
                <span className="prop-col-count tnum">{countLabel(visibleMids.length, model.midNodes.length)}</span>
              </header>
              <div className="prop-list">
                {!visibleMids.length && <p className="prop-empty">当前未匹配到关联枢纽或承运商</p>}
                {visibleMids.map(item => {
                  const active = isHighlighted('mid', item.id)
                  const dim = isDimmed('mid', item.id)
                  const isPinned = pinned?.column === 'mid' && pinned.id === item.id
                  const tone = item.direct ? 'critical' : 'high'
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`mid:${item.id}`)}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => setHoveredNode({ column: 'mid', id: item.id })}
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() => togglePin({ column: 'mid', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{item.node.name[lang]}</strong>
                        <Badge tone={tone}>
                          {item.direct ? p('直接暴露', 'Direct')[lang] : p('传导波及', 'Propagated')[lang]}
                        </Badge>
                      </div>
                      <div className="prop-node-meta">
                        {entityTypeLabels[item.node.type][lang]} · {item.node.country[lang]}
                      </div>
                    </button>
                  )
                })}
              </div>

            </div>

            {/* Column 4: Warehouses & inventory */}
            <div className="prop-column">
              <header className="prop-col-head">
                <h3>
                  <Warehouse size={14} />
                  {p('仓网与库存', 'Warehouses & inventory')[lang]}
                </h3>
                {lang === 'zh' && visibleOutcomes.length > 0 && (
                  <span className="prop-breakdown">{branch?.warehouses.length ? `风险仓 ${riskCount}` : state.simulationStatus === 'loading' ? '库存评估中…' : '暂无库存评估'}</span>
                )}
                <span className="prop-col-count tnum">{countLabel(visibleOutcomes.length, model.outcomes.length)}</span>
              </header>
              <div className="prop-list">
                {!visibleOutcomes.length && <p className="prop-empty">暂无可推导的仓网影响</p>}
                {visibleOutcomes.map(item => {
                  const active = isHighlighted('outcome', item.id)
                  const dim = isDimmed('outcome', item.id)
                  const isPinned = pinned?.column === 'outcome' && pinned.id === item.id
                  const estimate = item.inventoryEstimate
                  const tone = inventoryTones[item.level]
                  const statusLabel =
                    item.level === 'exposed'
                      ? p('风险已传导', 'Exposed')[lang]
                      : inventoryLabels[item.level][lang]
                  return (
                    <button
                      key={item.id}
                      type="button"
                      ref={registerRef(`outcome:${item.id}`)}
                      className={`prop-node tone-${tone} ${active ? 'active' : ''} ${dim ? 'dimmed' : ''} ${isPinned ? 'pinned' : ''}`}
                      onMouseEnter={() => setHoveredNode({ column: 'outcome', id: item.id })}
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() => togglePin({ column: 'outcome', id: item.id })}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{item.node.name[lang]}</strong>
                        <Badge tone={tone}>{statusLabel}</Badge>
                      </div>
                      {estimate && lang === 'zh' && !isPinned ? (
                        <div className="prop-inventory tnum">
                          <span>预计库存覆盖 <b>{estimate.coverageDays} 天</b> · 安全线 {estimate.safetyDays} 天</span>
                          {estimate.weeklyDemand != null && <span>已记录商品周需求 {estimate.weeklyDemand} {estimate.unit}</span>}
                          {estimate.delay && <span>补货预计延误 {formatDelay(estimate.delay, lang)}</span>}
                        </div>
                      ) : (
                        <p className="prop-node-sub">{item.reason?.[lang] ?? item.node.constraint[lang]}</p>
                      )}
                    </button>
                  )
                })}
              </div>

            </div>

            <div className="prop-column">
              <header className="prop-col-head">
                <h3><Globe size={14} />市场与交付</h3>
                <span className="prop-col-count tnum">{countLabel(visible.markets.length, model.markets.length)}</span>
              </header>
              <div className="prop-list">
                {!visible.markets.length && <p className="prop-empty">未匹配到下游市场</p>}
                {visible.markets.map(market => {
                  const sources = visibleOutcomes.filter(item =>
                    links.outcomeToMarket.some(link => link.to === market.id && link.from === item.id))
                  const redline = sources.some(item => item.level === 'redline')
                  const warning = sources.some(item => item.level === 'warning')
                  const tone = redline ? 'critical' : warning ? 'high' : 'guarded'
                  const target = { column: 'market' as const, id: market.id }
                  const selected = pinned?.column === 'market' && pinned.id === market.id
                  return (
                    <button
                      key={market.id}
                      type="button"
                      ref={registerRef(`market:${market.id}`)}
                      className={`prop-node tone-${tone} ${isHighlighted('market', market.id) ? 'active' : ''} ${isDimmed('market', market.id) ? 'dimmed' : ''} ${selected ? 'pinned' : ''}`}
                      onMouseEnter={() => setHoveredNode(target)}
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() => togglePin(target)}
                    >
                      <div className="prop-node-top">
                        <strong className="prop-node-title">{market.name[lang]}</strong>
                        <Badge tone={tone}>{redline ? '交付风险' : warning ? '供应承压' : sources.length ? '关联供货' : '直接暴露'}</Badge>
                      </div>
                      {sources.map(item => (
                        <p key={item.id} className="prop-node-sub">
                          {item.node.name[lang]} · {item.level === 'exposed' ? '上游暴露' : inventoryLabels[item.level][lang]}
                        </p>
                      ))}
                      {!sources.length && <p className="prop-node-sub">事件直接涉及该市场</p>}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="propagation-footer">
            {lang === 'zh' && !pinned && outsideGraph.length > 0 && (
              <span className="prop-outside">
                推演另计 {outsideGraph.length} 个风险仓（未匹配图中传导链） · {outsideGraph.map(item => item.warehouse[lang]).join('、')}
              </span>
            )}
            <div className="propagation-footer-actions">
              <button type="button" className="button" onClick={onOpenDecisionLab}>
                <FlaskConical size={14} />
                {p('在预案沙盒中试算', 'Try in Playground')[lang]}
              </button>
              <button type="button" className="button primary" onClick={onOpenSimulation}>
                <GitFork size={14} />
                {p('进入网络影响评估', 'Run network impact')[lang]}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
