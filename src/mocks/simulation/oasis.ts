import { pair as p } from '../../i18n'
import { topLanes } from '../../services/scenarioCatalog'
import { buildRouteCompareFallbackTool, runNodeResilienceTool } from '../../services/agentToolsService'
import type {
  AgentPersona,
  AgentStance,
  AgentToolCall,
  Localized,
  OasisActionType,
  OasisPost,
  OasisRoundMetric,
  OasisSimulationTrace,
  OntologyGraph,
  ReferenceLane,
  SimulationRound,
} from '../../types'
import type { SimulationRequest } from '../../contracts/simulation'
import type { ScenarioFacts } from './branches'

const STANCE_SENTIMENT: Record<AgentStance, number> = {
  supportive: 0.38,
  neutral: 0.02,
  opposing: -0.45,
  observer: -0.12,
}

export function buildOasisTrace(
  lanes: ReferenceLane[],
  graph: OntologyGraph,
  request: SimulationRequest,
  facts: ScenarioFacts,
  rounds: SimulationRound[],
): OasisSimulationTrace {
  const enabled = request.personas.filter(
    (persona) => persona.enabled && graph.nodes.some((node) => node.id === persona.entityId),
  )
  const nodeTypeById = new Map(graph.nodes.map((node) => [node.id, node.type]))
  const byId = new Map(enabled.map((persona) => [persona.entityId, persona]))
  const posts: OasisPost[] = []
  const roundMetrics: OasisRoundMetric[] = []
  const snapshotId = enabled[0]?.snapshotId ?? 'snap_22f33fa3e873'
  const simulationId = `oasis_${snapshotId.replace(/^snap_/, '')}`

  const activeTags = [
    facts.gulf && '#霍尔木兹海峡',
    facts.redSea && '#红海航道',
    facts.air && '#中东空域绕飞',
    facts.gulf && '#海湾湾外接驳',
    facts.redSea && '#沙特跨境陆运',
    !request.events.length && '#常规基线巡检',
  ].filter((tag): tag is string => Boolean(tag))

  const avoidAnchors = [...new Set(request.events.flatMap((event) => event.avoidance))]
  const eventLaneIds = request.events.flatMap((event) => event.lanes.map((lane) => lane.id))
  const primaryLane =
    (facts.gulf || facts.air) && eventLaneIds.includes('CNSNZ-AEDXB')
      ? 'CNSNZ-AEDXB'
      : facts.redSea && eventLaneIds.includes('CNSNZ-SARUH')
        ? 'CNSNZ-SARUH'
        : (eventLaneIds[0] ?? topLanes.find((id) => lanes.some((lane) => lane.id === id)) ?? lanes[0]?.id)
  const preferred = primaryLane === 'CNSNZ-AEDXB' ? 'CNSNZ-SARUH' : 'CNSNZ-AEDXB'
  const secondaryLane =
    lanes.find((lane) => lane.id === preferred)?.id ??
    eventLaneIds.find((id) => id !== primaryLane) ??
    primaryLane
  const r1Branch =
    rounds[0]?.branches.find((branch) => branch.track === 'proactive') ?? rounds[0]?.branches[0]
  const r2Branch =
    rounds[1]?.branches.find((branch) => branch.track === 'proactive') ?? rounds[1]?.branches[0]

  const clampSentiment = (value: number) => Number(Math.max(-1, Math.min(1, value)).toFixed(2))
  const selected = new Set(request.events.map(event => event.id))
  const evTags = (persona: AgentPersona) =>
    (persona.resolvedEvidence ?? []).filter(ev => selected.has(ev.item.evidence_id)).slice(0, 2).map((ev) => `[E${ev.index}]`)
  const hourAt = (persona: AgentPersona, idx: number) => {
    const hours = persona.scenarioOverlay?.active_hours
    const h = hours?.length ? hours[idx % hours.length] : 8 + idx * 2
    return `${String(h).padStart(2, '0')}:00 UTC`
  }

  const pushPost = (
    round: number,
    window: string,
    persona: AgentPersona,
    actionType: OasisActionType,
    content: Localized,
    stance: AgentStance,
    sentimentDelta: number,
    replyTo?: OasisPost,
    extraTags: string[] = [],
    toolCalls?: AgentToolCall[],
  ) => {
    const baseBias = persona.scenarioOverlay?.sentiment_bias ?? STANCE_SENTIMENT[stance]
    const idx = posts.length
    const hashSeed = persona.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + idx * 5 + round * 3
    const baseLikes = actionType === 'endorse' ? 8 : actionType === 'post' ? 6 : actionType === 'veto' ? 5 : 3
    const baseReposts =
      actionType === 'post' ? 4 : actionType === 'veto' ? 3 : actionType === 'endorse' ? 2 : 1
    const rotatedTags = activeTags.length
      ? [activeTags[idx % activeTags.length], activeTags[(idx + 1) % activeTags.length]]
      : []
    const post: OasisPost = {
      id: `oasis_r${round}_${posts.length + 1}_${persona.id}`,
      round,
      window,
      timestamp: `R${round} · ${hourAt(persona, posts.length)}`,
      authorId: persona.entityId,
      authorName: persona.role,
      userName: persona.userName ?? persona.id.toLowerCase(),
      entityType: nodeTypeById.get(persona.entityId) ?? 'logistics_service',
      mbti: persona.mbti,
      stance,
      actionType,
      replyToPostId: replyTo?.id,
      replyToUserName: replyTo?.userName,
      content: facts.evidenceBasis && (!facts.hasTransport || (facts.air && !facts.port) ||
          (persona.entityId === 'LSP_AIR_CARGO' && !facts.air))
        ? p(`${persona.role.zh} · ${facts.evidenceBasis}。${round === 1 ? '核对本轮影响范围。' : round === 2 ? '复核可用资源与库存。' : '按试算结果跟踪补货。'}`, content.en)
        : content,
      evidenceTags: evTags(persona),
      hashtags: [...new Set([...extraTags, ...rotatedTags])].slice(0, 3),
      sentiment: clampSentiment(baseBias + sentimentDelta),
      likes: baseLikes + (hashSeed % 9),
      reposts: baseReposts + (hashSeed % 5),
      ...(toolCalls?.length ? { toolCalls } : {}),
    }
    posts.push(post)
    return post
  }

  const r1Posts: OasisPost[] = []
  const round1 = rounds[0]
  if (round1 && enabled.length) {
    // Round 1: Initial signal broadcast by exposed / key operational agents
    const r1Seeds = ['LSP_SEA_MAIN', 'LSP_AIR_CARGO', 'WH_UAE_DXB', 'WH_SA_RUH', 'FAC_SZ', 'LSP_GLOBAL_COORD']
      .map((id) => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))
    const r1Actors = r1Seeds.length ? r1Seeds : enabled.slice(0, 5)

    for (const persona of r1Actors) {
      const msg = !request.events.length
        ? p(
            `当前无高危外部中断，维持基线排班与安全库存巡检。`,
            `No active disruption signals; maintaining baseline schedule and safety-stock checks.`,
          )
        : persona.entityId === 'LSP_SEA_MAIN'
          ? p(
              `高风险水道战争险核保收紧，已暂停无有效批单的直航订舱，建议评估改靠富查伊拉港与塞拉莱港。`,
              `War-risk underwriting tightened on exposed straits; pausing unendorsed direct bookings and flagging Fujairah / Salalah diversions.`,
            )
          : persona.entityId === 'LSP_AIR_CARGO'
            ? p(
                `受中东空域绕飞通告影响，全货机可用运力折减至 72%，将优先保障 P1 非带电光模块与 RRU。`,
                `Middle East FIR detours cut available freighter capacity to 72%; prioritizing P1 non-DG optical kits and RRU.`,
              )
            : persona.entityId === 'WH_UAE_DXB'
              ? p(
                  `迪拜 JAFZA 保税仓已收紧常规出库配额以守住安全库存红线，申请评估海湾应急直供预案。`,
                  `Dubai JAFZA warehouse tightening routine dispatch to protect safety floors; requesting Gulf direct-supply evaluation.`,
                )
              : persona.entityId === 'FAC_SZ'
                ? p(
                    `深圳供应中心已对 P1 紧急订单启动单证拆单，等待控制塔确认盐田湾外航次与香港全货机配载窗口。`,
                    `Shenzhen Supply Center initiated export split for P1 orders, awaiting Control Tower confirmation on outside-Gulf sailings and HKG freighters.`,
                  )
                : p(
                    `已收到风险事件广播，正在核对节点库存、清关封签与替代通道可用运力。`,
                    `Received disruption broadcast; verifying node buffers, bonded seals, and alternate corridor capacity.`,
                  )
      const toolCalls =
        primaryLane && request.events.length && persona.entityId === 'LSP_SEA_MAIN'
          ? [buildRouteCompareFallbackTool(primaryLane, avoidAnchors, r1Branch, 'r1-route', lanes)]
          : undefined
      r1Posts.push(
        pushPost(1, round1.window, persona, 'post', msg, persona.stance, -0.15, undefined, [], toolCalls),
      )
    }
  }

  const r2Posts: OasisPost[] = []
  const round2 = rounds[1]
  if (round2 && enabled.length) {
    // Round 2: Threaded replies, endorsements, and vetoes around fallback playbooks
    const coord = byId.get('LSP_GLOBAL_COORD') ?? enabled[0]
    const anchorPost = r1Posts[0]
    const coordProposal = pushPost(
      2,
      round2.window,
      coord,
      'reply',
      request.events.length
        ? p(
            `发起协同提案：激活海湾直供预案（富查伊拉 24h 短驳迪拜）与沙特陆路直供预案（塞拉莱—利雅得跨境陆运），P1 急单走香港→迪拜绕飞货机。`,
            `Coordinating fallback proposal: activate Gulf direct relay (Fujairah 24h) & Saudi land bridge (Salalah–Riyadh road), plus HKG→DXB detour freighters for P1 SKUs.`,
          )
        : p(
            `各节点保持标准补货节奏，维持常规海空运力配比。`,
            `All nodes maintain standard replenishment cadence and contracted ocean/air capacity mix.`,
          ),
      coord.stance,
      0.15,
      anchorPost,
      ['#海湾直供预案', '#沙特陆路直供'],
      request.events.length
        ? [
            ...(secondaryLane
              ? [buildRouteCompareFallbackTool(secondaryLane, avoidAnchors, r2Branch, 'r2-route', lanes)]
              : []),
            ...[runNodeResilienceTool(graph, ['fujairah', 'salalah'], r2Branch, 'r2-node')].filter(item => item !== undefined),
          ]
        : undefined,
    )
    r2Posts.push(coordProposal)

    const debaters = [
      'LSP_GCC_DIST',
      'WH_GCC_OMN',
      'LSP_UAE_IMP_CUS',
      'WH_EG_CAI',
      'HUB_DXB_JAFZA',
      'LSP_CN_EXP_CUS',
    ]
      .map((id) => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))

    for (const persona of debaters) {
      const action: OasisActionType =
        persona.stance === 'opposing' ? 'veto' : persona.stance === 'supportive' ? 'endorse' : 'reply'
      const msg =
        action === 'veto'
          ? p(
              `触发风控否决：${persona.strategicRedLines[0].zh} 未核销替代保税通道前暂缓释放常规配额。`,
              `Red-line veto: ${persona.strategicRedLines[0].en} Holding routine allocations until bonded alternate windows clear.`,
            )
          : action === 'endorse'
            ? p(
                `附议控制塔方案：已预留应急库容与跨境车队循环班次，可立即承接湾外改靠分流货柜。`,
                `Endorsing proposal: overflow bays and cross-border shuttle loops are reserved for outside-Gulf diverted containers.`,
              )
            : p(
                `补充约束：${persona.constraints[0].zh} 需按批次核验单证与边境查验时窗。`,
                `Operational note: ${persona.constraints[0].en} Batch verification of customs filings and border slots required.`,
              )
      const toolCalls =
        request.events.length && (persona.entityId === 'WH_GCC_OMN' || persona.entityId === 'WH_UAE_DXB')
          ? [runNodeResilienceTool(graph, ['salalah'], r2Branch, 'r2-wh-node')].filter(item => item !== undefined)
          : undefined
      r2Posts.push(
        pushPost(
          2,
          round2.window,
          persona,
          action,
          msg,
          persona.stance,
          action === 'endorse' ? 0.2 : -0.1,
          coordProposal,
          [],
          toolCalls,
        ),
      )
    }
  }

  const r3Posts: OasisPost[] = []
  const round3 = rounds[2]
  if (round3 && enabled.length) {
    // Round 3: Consensus convergence & final commitments
    const fallbackViable =
      facts.fallbackOpen('PORT_FJR') || facts.fallbackOpen('PORT_SLL') || facts.outsideHormuzOpen()
    const closers = [
      'LSP_GLOBAL_COORD',
      'HUB_DXB_JAFZA',
      'HUB_RUH_DC',
      'WH_UAE_DXB',
      'WH_SA_RUH',
      'LSP_JAFZA_YARD',
    ]
      .map((id) => byId.get(id))
      .filter((persona): persona is AgentPersona => Boolean(persona))
    const finalActors = closers.length ? closers : enabled.slice(0, 4)
    const refPost = r2Posts[0] ?? r1Posts[0]

    for (const persona of finalActors) {
      const convergedStance: AgentStance =
        persona.stance === 'opposing' && fallbackViable && request.events.length ? 'neutral' : persona.stance
      const action: OasisActionType = fallbackViable && convergedStance !== 'observer' ? 'endorse' : 'reply'
      const msg = !request.events.length
        ? p(
            `本轮社交模拟收敛：全网维持常规稳态运行。`,
            `Simulation converged: network remains in routine steady-state operation.`,
          )
        : fallbackViable
          ? p(
              `共识已达成：锁定富查伊拉/塞拉莱湾外接驳与 P1 空运优先级，守住核心仓安全库存红线。`,
              `Consensus reached: locked Fujairah/Salalah outside-Gulf relays and P1 airfreight priority while protecting warehouse safety floors.`,
            )
          : p(
              `替代口岸窗口受限，继续维持安全库存防守配给并等待下一轮窗口开启。`,
              `Alternate port windows constrained; maintaining defensive safety-stock rationing until next window clears.`,
            )
      r3Posts.push(
        pushPost(
          3,
          round3.window,
          persona,
          action,
          msg,
          convergedStance,
          fallbackViable ? 0.25 : -0.2,
          refPost,
        ),
      )
    }
  }

  const roundList = [
    {
      round: 1,
      window: 'T+48h',
      title: p('突发信号广播与初始表态', 'Signal broadcast & initial stances'),
      items: r1Posts,
    },
    {
      round: 2,
      window: 'T+7d',
      title: p('多方博弈与预案辩论', 'Multi-agent debate & fallback negotiation'),
      items: r2Posts,
    },
    {
      round: 3,
      window: 'T+14d',
      title: p('共识收敛与协同执行', 'Consensus convergence & execution'),
      items: r3Posts,
    },
  ]

  for (const r of roundList) {
    const stanceCounts: Record<AgentStance, number> = { supportive: 0, neutral: 0, opposing: 0, observer: 0 }
    for (const post of r.items) stanceCounts[post.stance]++
    const avgSentiment = r.items.length
      ? Number((r.items.reduce((sum, post) => sum + post.sentiment, 0) / r.items.length).toFixed(2))
      : 0
    const headline =
      r.round === 1
        ? p(
            `${r.items.length} 个核心 Agent 发布初始风险研判与[E#]证据引用`,
            `${r.items.length} core agents broadcast initial risk assessments with [E#] citations`,
          )
        : r.round === 2
          ? p(
              `围绕湾外直供与红线约束产生 ${r.items.filter((i) => i.actionType === 'endorse').length} 次附议 / ${r.items.filter((i) => i.actionType === 'veto').length} 次否决`,
              `${r.items.filter((i) => i.actionType === 'endorse').length} endorsements & ${r.items.filter((i) => i.actionType === 'veto').length} vetoes on fallback playbooks`,
            )
          : p(
              `立场向协同/稳健收敛，平均情绪指数 ${avgSentiment >= 0 ? '+' : ''}${avgSentiment}`,
              `Stances converged toward coordinated execution (avg sentiment ${avgSentiment >= 0 ? '+' : ''}${avgSentiment})`,
            )
    roundMetrics.push({
      round: r.round,
      window: r.window,
      title: r.title,
      stanceCounts,
      avgSentiment,
      postCount: r.items.length,
      headline,
    })
  }

  const consensus = facts.evidenceBasis && (!facts.hasTransport || !facts.port || !enabled.length)
    ? p(facts.evidenceBasis, facts.evidenceBasis)
    : !request.events.length
    ? p(
        '当前未勾选外部风险事件，OASIS 群体模拟显示各 Agent 维持常规补货与基线排班。',
        'No risk events selected; OASIS simulation shows all agents maintaining routine replenishment.',
      )
    : p(
        `经 3 轮 OASIS 社交博弈（${posts.length} 条交互），控制塔、跨境车队与塞拉莱前置仓对启用海湾直供与沙特陆路直供预案达成多数共识；船司与迪拜保税仓坚持战争险批单与安全库存底线，建议仅对 P1 齐单核心 SKU 放行空运与湾外快驳。`,
        `Across 3 OASIS rounds (${posts.length} interactions), Control Tower, GCC trucking, and Salalah hub reached majority consensus on Gulf/Saudi direct fallback corridors; ocean carrier and Dubai bonded warehouse enforce war-risk and safety-floor red lines, prioritizing documented P1 SKUs.`,
      )

  return { simulationId, snapshotId, posts, roundMetrics, consensus }
}
