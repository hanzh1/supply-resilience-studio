import { pair as p } from '../../i18n'
import { fir, hormuz, mandeb, suez } from '../../services/scenarioCatalog'
import { warehouseStocks } from '../../services/warehouseCatalog'
import { formatDelay, networkExposure } from '../../services/simulationContext'
import type {
  AgentPersona,
  AgentStance,
  CostPressure,
  Likelihood,
  OntologyGraph,
  RiskEvent,
  SimulationBranch,
  SimulationTrack,
  WarehouseImpact,
} from '../../types'
import type { SimulationRequest } from '../../contracts/simulation'

export const stanceIndex: Record<AgentStance, number> = {
  opposing: 0,
  observer: 0,
  neutral: 1,
  supportive: 2,
}

export function scenarioFacts(events: RiskEvent[], graph: OntologyGraph) {
  const negative = events.filter((e) => e.direction !== 'positive' && e.direction !== 'neutral')
  const operational = negative.filter((e) => e.channel !== 'market')
  const closures = new Set(operational.flatMap((e) => e.avoidance))
  const exposure = networkExposure(graph, events)
  const delayByNode = new Map<string, number>()
  const demandByNode = new Map<string, number>()
  const basis: string[] = []
  let delay = 0
  for (const event of events) {
    const impact = event.impact
    if (!impact) continue
    if (event.direction === 'positive') {
      const ports = graph.nodes
        .filter(
          (node) =>
            node.type === 'port' && event.entityIds?.includes(node.id) && !exposure.affected.has(node.id),
        )
        .map((node) => node.name.zh)
      if (ports.length) basis.push('候选保障口岸 ' + ports.join('、'))
      basis.push(
        `保障资源涉及 ${event.entityIds?.length ?? 0} 个节点${impact.duration_days ? '，持续 ' + impact.duration_days + ' 天' : ''}，未假定兑现或抵扣延误`,
      )
      continue
    }
    if (event.direction === 'neutral') continue
    const { affected } = networkExposure(graph, [event])
    if (event.channel === 'market') {
      const pct = impact.demand_delta_pct ?? 0
      if (pct > 0) {
        basis.push(`关联仓按周需求增加 ${pct}% 试算，库存数量不变`)
        for (const id of affected) demandByNode.set(id, Math.max(pct, demandByNode.get(id) ?? 0))
      }
      continue
    }
    const multiplier = impact.capacity_multiplier
    let days = impact.delay_days ?? (impact.delay_weeks != null ? impact.delay_weeks * 7 : undefined)
    if (days != null) basis.push(`${event.id} 给定延误 ${days} 天`)
    else if (multiplier != null && multiplier > 0 && multiplier < 1) {
      days = Math.ceil(7 / multiplier - 7)
      basis.push(
        `运力降至 ${Math.round(multiplier * 100)}%，假设原本满载的一周货量按剩余运力清完，额外用时向上取整为 ${days} 天`,
      )
    }
    if (days != null) {
      delay = Math.max(delay, days)
      for (const id of affected) delayByNode.set(id, Math.max(days, delayByNode.get(id) ?? 0))
    }
  }
  const evidenceBasis =
    basis.join('。') + (delay && operational.length > 1 ? '。多项延误取最大值，不累加' : '')
  return {
    delay,
    delayByNode,
    demandByNode,
    evidenceBasis,
    hasTransport: operational.length > 0,
    resources: exposure.resources,
    redSea: closures.has(suez) || closures.has(mandeb),
    gulf: closures.has(hormuz),
    air: closures.has(fir) || operational.some((e) => e.anchors.includes(fir)),
    port: operational.some(
      (event) =>
        event.channel === 'maritime' ||
        (event.channel === 'weather' && event.anchors.some((anchor) => anchor.startsWith('port:'))),
    ),
    market: negative.some((event) => event.channel === 'market'),
    exposed: (id: string) => exposure.affected.has(id),
    warehouseAffected: (id: string) => exposure.affected.has(id),
    fallbackOpen: (portId: string) =>
      graph.nodes.some(
        (node) =>
          node.id === portId &&
          node.type === 'port' &&
          node.props?.outside_hormuz === true &&
          !exposure.affected.has(node.id),
      ),
    outsideHormuzOpen: () =>
      graph.nodes.some(
        (node) =>
          node.type === 'port' && node.props?.outside_hormuz === true && !exposure.affected.has(node.id),
      ),
  }
}
export type ScenarioFacts = ReturnType<typeof scenarioFacts>

function timing(
  facts: ScenarioFacts,
  track: SimulationTrack,
  proactive: boolean,
): Pick<SimulationBranch, 'delayDays' | 'delayBasis'> {
  if (facts.delay && (track === 'baseline' || !(facts.gulf || facts.redSea))) {
    return { delayDays: [facts.delay, facts.delay], delayBasis: p(facts.evidenceBasis, facts.evidenceBasis) }
  }
  if (!facts.hasTransport && facts.evidenceBasis) {
    return { delayDays: [0, 0], delayBasis: p(facts.evidenceBasis, facts.evidenceBasis) }
  }
  if (facts.redSea && !(track === 'proactive' && proactive))
    return track === 'compound'
      ? {
          delayDays: [14, 18],
          delayBasis: p(
            '好望角绕航叠加卸港班期或泊位错失。',
            'Cape diversion compounded by a missed discharge window or berth.',
          ),
        }
      : {
          delayDays: [8, 12],
          delayBasis: p(
            '绕行好望角增加远洋航程，采用额外航行天数的情景区间。',
            'Scenario range for additional sailing time around the Cape of Good Hope.',
          ),
        }
  if (facts.gulf || (facts.redSea && proactive))
    return track === 'compound'
      ? {
          delayDays: [5, 9],
          delayBasis: p(
            '改靠湾外码头，叠加车队排队与跨境查验。',
            'Outside-Gulf discharge plus truck queues and border inspections.',
          ),
        }
      : {
          delayDays: [2, 5],
          delayBasis: facts.redSea
            ? p(
                '核心批次转用有舱位的空运与保税接驳；常规海运仍走绕航。',
                'Priority cargo uses available air and bonded relay capacity. Regular ocean freight still diverts.',
              )
            : p(
                '改靠湾外港后安排卸货、转关与公路接驳。',
                'Allows for discharge, customs transit and trucking from an outside-Gulf port.',
              ),
        }
  if (facts.air || facts.port)
    return {
      delayDays: track === 'compound' ? [3, 6] : [1, 3],
      delayBasis: facts.air
        ? p(
            '空域绕飞与改订货班，区间含候补时隙等待。',
            'Airspace detours and rebooking, including wait time for alternate slots.',
          )
        : p(
            '港口拥堵下等待可用靠泊窗口和下一班接驳。',
            'Port congestion pushes cargo to the next berth and feeder window.',
          ),
    }
  return {
    delayDays: [0, 0],
    delayBasis: p(
      '现有事件未触发具体改航或换班。',
      'The current inputs trigger no diversion or schedule change.',
    ),
  }
}

function warehouseImpacts(
  graph: OntologyGraph,
  facts: ScenarioFacts,
  track: SimulationTrack,
  round: number,
  secured: boolean,
  branchDelay: [number, number],
) {
  const stocks = warehouseStocks(graph)
  const unit = graph.meta?.units?.quantity || ''
  return graph.nodes
    .filter((node) => stocks.has(node.id))
    .map((node): WarehouseImpact => {
      const affected = facts.warehouseAffected(node.id)
      const pct = facts.demandByNode.get(node.id) ?? 0
      const localDelay = facts.delayByNode.get(node.id) ?? 0
      const delayDays: [number, number] =
        facts.delay && (track === 'baseline' || !(facts.gulf || facts.redSea))
          ? [localDelay, localDelay]
          : branchDelay
      const level = !affected
        ? 'healthy'
        : (round === 1 && track !== 'compound') || (track === 'proactive' && secured && round === 3)
          ? 'healthy'
          : round === 3 && (track === 'compound' || (!secured && (facts.gulf || facts.redSea)))
            ? 'redline'
            : 'warning'
      const baseline = stocks.get(node.id)!
      const weeklyDemand = Math.round(baseline.weeklyDemand * (1 + pct / 100))
      if (pct || (affected && localDelay && track === 'baseline')) {
        const coverageDays = Math.round(10 * Math.max(0, baseline.dos / (1 + pct / 100) - delayDays[1])) / 10
        const safetyDays = baseline.safetyStock
        const reason = `按已记录商品试算，预计水位 ${coverageDays} 天（安全红线 ${safetyDays} 天，周需求 ${weeklyDemand} ${unit}，增加 ${pct}%），补货预计延误 ${delayDays[1]} 天。`
        return {
          entityId: node.id,
          inventoryAnchor: node.inventoryAnchor,
          warehouse: node.name,
          inventoryEstimate: {
            coverageDays,
            safetyDays,
            weeklyDemand,
            unit,
            delay: delayDays[1] ? delayDays : undefined,
          },
          level:
            coverageDays <= safetyDays ? 'redline' : coverageDays <= safetyDays + 2 ? 'warning' : 'healthy',
          reason: p(
            reason,
            `Est. ${coverageDays}d DOS (safety floor ${safetyDays}d, ${weeklyDemand}/wk demand), replenishment delay ${delayDays[1]}d.`,
          ),
        }
      }
      const estDos =
        level === 'redline'
          ? baseline.safetyStock
          : level === 'warning'
            ? baseline.safetyStock + 2
            : baseline.dos

      let metricsZh = `按已记录商品试算，预计水位 ${estDos} 天（安全红线 ${baseline.safetyStock} 天，周需求 ${weeklyDemand} ${unit}）`
      let metricsEn = `Est. ${estDos}d DOS (safety floor ${baseline.safetyStock}d, ${weeklyDemand}/wk demand)`
      if (affected && delayDays[1] > 0) {
        metricsZh = `${metricsZh ? `${metricsZh}，` : ''}补货预计延误 ${formatDelay(delayDays, 'zh')}`
        metricsEn = `${metricsEn ? `${metricsEn}, ` : ''}replenishment delay ${formatDelay(delayDays, 'en')}`
      }

      const baseReason = !affected
        ? p('当前冲击未传导至其补货通道。', 'The selected disruptions do not reach its replenishment links.')
        : level === 'redline'
          ? p(
              '连续错失补货窗口，开始限制常规分拨。',
              'Repeated missed replenishment windows force limits on routine distribution.',
            )
          : level === 'warning'
            ? p('到货窗口后移，消耗现有缓冲库存。', 'Slipped arrivals draw down the available buffer.')
            : round === 1
              ? p(
                  '补货受阻，首轮由现有库存吸收。',
                  'Existing stock absorbs the initial replenishment disruption.',
                )
              : p(
                  '优先补货与分批接驳稳定核心库存。',
                  'Priority replenishment and staged relays stabilize critical stock.',
                )

      const reason =
        metricsZh || metricsEn
          ? p(`${metricsZh}；${baseReason.zh}`, `${metricsEn}. ${baseReason.en}`)
          : baseReason

      return {
        entityId: node.id,
        inventoryAnchor: node.inventoryAnchor,
        warehouse: node.name,
        inventoryEstimate: {
          coverageDays: estDos,
          safetyDays: baseline.safetyStock,
          weeklyDemand,
          unit,
          delay: affected && delayDays[1] > 0 ? delayDays : undefined,
        },
        level,
        reason,
      }
    })
}

export function simulateBranch(
  graph: OntologyGraph,
  allPersonas: AgentPersona[],
  request: SimulationRequest,
  facts: ScenarioFacts,
  track: SimulationTrack,
  round: number,
  previous?: SimulationBranch,
): SimulationBranch {
  const id = `r${round}-${track}`
  const enabled = request.personas.filter(
    (persona) => persona.enabled && graph.nodes.some((node) => node.id === persona.entityId),
  )
  const affectedNodes = enabled.filter(
    (persona) =>
      request.events.length &&
      (!facts.hasTransport
        ? facts.exposed(persona.entityId) || facts.resources.has(persona.entityId)
        : facts.exposed(persona.entityId) ||
          facts.warehouseAffected(persona.entityId) ||
          persona.entityId === 'FAC_SZ' ||
          persona.entityId === 'LSP_GLOBAL_COORD' ||
          ((persona.entityId === 'LSP_SEA_MAIN' || persona.entityId === 'LSP_CN_EXP_CUS') &&
            (facts.redSea || facts.gulf || facts.port)) ||
          (persona.entityId === 'LSP_AIR_CARGO' && (facts.air || facts.redSea || facts.gulf)) ||
          ((persona.entityId === 'LSP_GCC_DIST' ||
            persona.entityId === 'LSP_UAE_IMP_CUS' ||
            persona.entityId === 'WH_GCC_OMN') &&
            (facts.gulf || facts.redSea)) ||
          ((persona.entityId === 'HUB_DXB_JAFZA' || persona.entityId === 'LSP_JAFZA_YARD') &&
            (facts.gulf || facts.air)) ||
          (persona.entityId === 'HUB_RUH_DC' && (facts.redSea || facts.gulf))),
  )
  const priorActions = new Map(previous?.decisions.map((decision) => [decision.personaId, decision.action]))
  const alternativeOpen =
    facts.fallbackOpen('PORT_FJR') || facts.fallbackOpen('PORT_SLL') || facts.outsideHormuzOpen()
  const decisionInputs = affectedNodes.map((persona) => {
    const stance = stanceIndex[persona.stance]
    // The first playbook item is the hold action. A previous hold does not count as a capacity commitment.
    const prior = priorActions.get(persona.id)
    const committed = !!prior && prior.en !== persona.actionSpace[0].en
    const blocked =
      ((persona.entityId === 'WH_UAE_DXB' || persona.entityId === 'HUB_DXB_JAFZA') &&
        !facts.fallbackOpen('PORT_FJR') &&
        !facts.fallbackOpen('PORT_SLL')) ||
      (persona.entityId === 'LSP_SEA_MAIN' && !facts.outsideHormuzOpen()) ||
      (persona.entityId === 'LSP_AIR_CARGO' && track === 'compound' && facts.air)
    let actionIndex = stance
    if (blocked || (track === 'compound' && stance === 1 && round === 3)) actionIndex = 0
    if (track === 'baseline' && round === 1 && stance === 1) actionIndex = 0
    if (
      track === 'proactive' &&
      committed &&
      !blocked &&
      (persona.entityId === 'LSP_GLOBAL_COORD' ||
        persona.entityId === 'LSP_SEA_MAIN' ||
        persona.entityId === 'LSP_AIR_CARGO' ||
        persona.entityId === 'LSP_GCC_DIST' ||
        persona.entityId === 'WH_GCC_OMN')
    )
      actionIndex = 2
    const action = persona.actionSpace[actionIndex] ?? persona.actionSpace[0]
    return { persona, action, actionIndex, blocked }
  })
  const initiative = decisionInputs.some((item) => item.actionIndex === 2)
  const acts = (entityId: string) =>
    decisionInputs.some((item) => item.persona.entityId === entityId && item.actionIndex > 0)
  const relief =
    ((facts.redSea || facts.air) && (acts('LSP_SEA_MAIN') || acts('LSP_AIR_CARGO'))) ||
    (facts.gulf &&
      (acts('WH_UAE_DXB') || acts('LSP_GCC_DIST') || acts('WH_GCC_OMN') || acts('LSP_AIR_CARGO')))
  const handoffNodes = facts.redSea
    ? ['FAC_SZ', 'LSP_SEA_MAIN', 'HUB_RUH_DC', 'WH_GCC_OMN']
    : facts.gulf
      ? ['FAC_SZ', 'WH_UAE_DXB', 'LSP_GCC_DIST', 'LSP_AIR_CARGO']
      : facts.air
        ? ['FAC_SZ', 'HUB_DXB_JAFZA', 'LSP_AIR_CARGO']
        : ['FAC_SZ', 'LSP_SEA_MAIN', 'HUB_DXB_JAFZA']
  const candidatePlan = alternativeOpen && handoffNodes.every(acts) && (relief || facts.port)
  const gulfSlots =
    facts.gulf &&
    (acts('WH_UAE_DXB') || acts('LSP_GCC_DIST') || acts('WH_GCC_OMN')) &&
    facts.fallbackOpen('PORT_FJR')
  const ready =
    candidatePlan &&
    (acts('HUB_RUH_DC') || acts('HUB_DXB_JAFZA') || gulfSlots || acts('LSP_GLOBAL_COORD')) &&
    (round > 1 || initiative)
  const compoundExposure =
    [facts.redSea, facts.gulf, facts.air].filter(Boolean).length > 1 || (facts.market && facts.port)
  const needed = new Set([
    ...handoffNodes,
    ...(facts.gulf ? ['HUB_DXB_JAFZA', 'WH_UAE_DXB'] : []),
    ...(facts.redSea ? ['HUB_RUH_DC', 'WH_SA_RUH'] : []),
  ])
  const staffed = [...needed].every((entityId) => enabled.some((persona) => persona.entityId === entityId))
  const likelihood: Likelihood = !request.events.length
    ? track === 'baseline'
      ? 'high'
      : 'low'
    : track === 'baseline'
      ? ready || (candidatePlan && initiative) || (compoundExposure && !staffed)
        ? 'medium'
        : 'high'
      : track === 'proactive'
        ? ready
          ? 'high'
          : candidatePlan && staffed
            ? 'medium'
            : 'low'
        : compoundExposure && (!staffed || !relief)
          ? 'high'
          : (compoundExposure || (!ready && !staffed)) && round > 1
            ? 'medium'
            : 'low'
  const decisions = decisionInputs.map(({ persona, action, blocked }) => ({
    personaId: persona.id,
    role: persona.role,
    action,
    redLine: persona.strategicRedLines[0],
    constraint: blocked
      ? p(
          '匹配的替代通道受限，保留现有资源。',
          'The matching fallback is unavailable. Hold current resources.',
        )
      : priorActions.get(persona.id)?.en === action.en
        ? p(
            `延续上一轮安排。${persona.constraints[0].zh}`,
            `Carries forward the previous round’s action. ${persona.constraints[0].en}`,
          )
        : persona.constraints[0],
  }))
  const advancing = decisionInputs.filter((item) => item.actionIndex === 2)
  const activeNodes = allPersonas.map((persona) => persona.id)
  const missing = activeNodes.filter(
    (nodeId) => needed.has(nodeId) && !enabled.some((persona) => persona.entityId === nodeId),
  )
  const held = decisionInputs.filter((item) => item.actionIndex === 0)
  const pending = held.map((item) => item.persona.role)
  const unstaffed = allPersonas
    .filter((persona) => missing.includes(persona.id))
    .map((persona) => persona.role)
  const staffing = unstaffed.length
    ? p(
        `未启用节点：${unstaffed.map((role) => role.zh).join('、')}。`,
        `Disabled nodes: ${unstaffed.map((role) => role.en).join(', ')}.`,
      )
    : undefined
  const posture = pending.length
    ? p(
        `待协调节点：${pending.map((role) => role.zh).join('、')}。`,
        `Pending node coordination: ${pending.map((role) => role.en).join(', ')}.`,
      )
    : p('本轮参与节点均已确认可执行动作。', 'All participating nodes have confirmed an executable action.')
  const reservations = advancing.length
    ? p(
        `${advancing.map((item) => item.persona.role.zh).join('、')}提前锁定资源。`,
        `Early capacity locks: ${advancing.map((item) => item.persona.role.en).join(', ')}.`,
      )
    : undefined
  const assessment = p(
    [reservations?.zh, posture.zh, staffing?.zh].filter(Boolean).join(' '),
    [reservations?.en, posture.en, staffing?.en].filter(Boolean).join(' '),
  )
  const summary = !request.events.length
    ? p('常规补货维持基线。', 'Routine replenishment stays at baseline.')
    : track === 'baseline'
      ? [
          p(
            '保护已承诺订单，核对原船期与保险。',
            'Protect committed orders and check sailings and insurance.',
          ),
          p(
            '补货延迟传至收货仓，重新安排出库。',
            'Delayed receipts reach warehouses and force allocation changes.',
          ),
          p('按延后班期逐批恢复常规补货。', 'Resume replenishment as delayed services arrive.'),
        ][round - 1]
      : track === 'proactive'
        ? ready
          ? p(
              '核心货物获得替代班次与接驳窗口。',
              'Priority cargo secures alternate departures and relay slots.',
            )
          : p('尝试为核心货物预留替代通道。', 'Seek alternate capacity for priority cargo.')
        : [
            p(
              '叠加冲击压缩出运与备选窗口。',
              'Overlapping disruptions squeeze departure and fallback windows.',
            ),
            p('错失接驳窗口，缺口向下游传导。', 'Missed connections push shortages downstream.'),
            p(
              '多轮延误消耗缓冲，转入应急配给。',
              'Repeated delays draw down buffers and trigger emergency allocation.',
            ),
          ][round - 1]
  const nodes = new Set(decisions.map((decision) => decision.personaId))
  const hasNegotiation = decisions.length > 1
  const negotiation = hasNegotiation
    ? {
        conflict:
          track === 'compound' &&
          (nodes.has('WH_UAE_DXB') || nodes.has('HUB_DXB_JAFZA')) &&
          (nodes.has('LSP_GCC_DIST') || nodes.has('WH_GCC_OMN'))
            ? p(
                '迪拜 JAFZA 保税仓要求优先补货，但霍尔木兹受限叠加湾外缓冲仓与跨境车队时窗收紧。',
                'Dubai JAFZA bonded warehouse requires priority replenishment while Hormuz limits tighten outside-Gulf buffer slots and cross-border trucking windows.',
              )
            : nodes.has('HUB_RUH_DC') || nodes.has('WH_SA_RUH')
              ? p(
                  '出口港与绕航船司希望尽早装船，吉达/塞拉莱卸港泊位、清关查验队列及内陆公路接驳仍需错峰协调。',
                  'Origin ports and diversion carriers push for early loading while Jeddah/Salalah discharge berths, customs queues and inland relays require slot coordination.',
                )
              : p(
                  '上游供应节点希望尽快发运，下游交付中心与物流服务节点仍需核对可用舱位、空域批复及单证窗口。',
                  'Upstream supply nodes push for immediate dispatch while destination hubs and logistics services verify slots, airspace permits and customs windows.',
                ),
        resolution:
          ready && track === 'proactive'
            ? p(
                '仅将齐单核心 P1 SKU 批次分配至海湾直供、沙特陆路直供预案与绕飞全货机通道，常规货保留原长约船期排队。',
                'Route only documented critical P1 SKU lots onto Gulf/Saudi direct fallback corridors and detour freighters while retaining contracted sailings for routine cargo.',
              )
            : p(
                '优先守住各仓安全库存红线与核心承诺订单；未获保险航段、超限空域及未确认转关节点继续等待窗口。',
                'Protect warehouse safety-stock floors and committed core orders; hold uninsured legs, restricted airspace and unconfirmed bonded transfers until windows clear.',
              ),
      }
    : undefined
  const costPressure: CostPressure = !request.events.length
    ? 'low'
    : track === 'compound' && (compoundExposure || facts.market)
      ? 'extreme'
      : facts.redSea || (track === 'proactive' && ready) || facts.market
        ? 'high'
        : facts.gulf || facts.air || facts.port
          ? 'medium'
          : 'low'
  const branchTiming = timing(facts, track, ready && acts('LSP_AIR_CARGO'))
  return {
    id,
    track,
    likelihood,
    ...branchTiming,
    costPressure,
    assessment:
      !facts.hasTransport && facts.evidenceBasis
        ? p(facts.evidenceBasis, facts.evidenceBasis)
        : request.events.length
          ? assessment
          : undefined,
    warehouses: warehouseImpacts(graph, facts, track, round, ready, branchTiming.delayDays),
    summary:
      facts.evidenceBasis && (!facts.hasTransport || track === 'baseline')
        ? p(facts.evidenceBasis, facts.evidenceBasis)
        : summary,
    decisions,
    negotiation,
  }
}
