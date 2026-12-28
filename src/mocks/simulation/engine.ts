import { pair as p } from '../../i18n'
import { createId } from '../../id'
import { hormuz, mandeb } from '../../services/scenarioCatalog'
import { runLiveRouteCompareTool, runNodeResilienceTool } from '../../services/agentToolsService'
import { wait } from '../../services/wait'
import type {
  OntologyGraph,
  AgentPersona,
  ReferenceLane,
  SimulationResult,
  SimulationRound,
  SimulationTrack,
} from '../../types'
import type {
  AgentInterview,
  SimulationEngine,
  SimulationRequest,
  SimulationRunOptions,
} from '../../contracts/simulation'
import { scenarioFacts, simulateBranch, stanceIndex } from './branches'
import { buildOasisTrace } from './oasis'

const tracks: SimulationTrack[] = ['baseline', 'proactive', 'compound']
const windows = ['T+48h', 'T+7d', 'T+14d']
const titles = [
  p('首轮冲击', 'Initial shock'),
  p('级联传导', 'Cascading impact'),
  p('网络演化', 'Network outcome'),
]

export class MockSimulationEngine implements SimulationEngine {
  async runSimulation(
    request: SimulationRequest,
    { signal, onProgress, lanes, ontology }: SimulationRunOptions,
  ): Promise<SimulationResult> {
    const { personas } = request
    const rounds: SimulationRound[] = []
    const facts = scenarioFacts(request.events, ontology)
    for (const [index, window] of windows.entries()) {
      await wait(request.events.length ? 180 : 0, signal)
      const round = index + 1
      const branches = tracks.map((track) =>
        simulateBranch(
          ontology,
          personas,
          request,
          facts,
          track,
          round,
          rounds.at(-1)?.branches.find((branch) => branch.track === track),
        ),
      )
      rounds.push({ round, window, title: titles[index], branches })
      onProgress?.(round)
    }
    const oasis = buildOasisTrace(lanes, ontology, request, facts, rounds)
    return { sessionId: createId(), rounds, oasis }
  }

  async interrogateAgent(
    personas: AgentPersona[],
    lanes: ReferenceLane[],
    agentId: string,
    question: string,
    signal?: AbortSignal,
    graph?: OntologyGraph,
  ): Promise<AgentInterview> {
    await wait(120, signal)
    const persona = personas.find((item) => item.id === agentId || item.entityId === agentId)
    if (!persona) {
      return {
        answer: p(`未找到 Agent ${agentId} 的人设快照。`, `No persona snapshot found for agent ${agentId}.`),
      }
    }
    const q = question.toLowerCase()
    const topEvidence = persona.resolvedEvidence?.[0]
    const evZh = topEvidence ? `（参考 [E${topEvidence.index}] ${topEvidence.item.title}）` : ''
    const evEn = topEvidence ? ` (citing [E${topEvidence.index}] ${topEvidence.item.title})` : ''

    if (/路径|路线|绕行|改靠|运价|时效|航线|route|detour|lane|cost/.test(q)) {
      const toolCall = await runLiveRouteCompareTool('CNSNZ-AEDXB', [hormuz, mandeb], lanes)
      return {
        answer: p(
          `[${persona.role.zh}] 已调用多式联运路径对比算法：${toolCall.conclusion.zh}${evZh}`,
          `[${persona.role.en}] Executed multimodal route comparison tool: ${toolCall.conclusion.en}${evEn}`,
        ),
        toolCall,
      }
    }
    if (/预案|方案|仓|库存|节点|塞拉莱|富查伊拉|roi|sla|hub|warehouse|plan|action|strategy/.test(q)) {
      const toolCall = graph && runNodeResilienceTool(graph, ['fujairah', 'salalah'])
      if (!toolCall) return { answer: p('MiroFish 缺少仓库试算数据。', 'Warehouse inputs unavailable.') }
      return {
        answer: p(
          `[${persona.role.zh}] 已调用仓网韧性试算算法评估「富查伊拉 + 塞拉莱」预案：${toolCall.conclusion.zh}${evZh}`,
          `[${persona.role.en}] Executed node resilience estimator for Fujairah + Salalah: ${toolCall.conclusion.en}${evEn}`,
        ),
        toolCall,
      }
    }
    if (/红线|底线|风险|red|risk|veto|block/.test(q)) {
      return {
        answer: p(
          `[${persona.role.zh} · ${persona.stance}] 我的核心底线是：${persona.strategicRedLines[0].zh}。当前执行约束：${persona.constraints[0].zh}${evZh}`,
          `[${persona.role.en} · ${persona.stance}] My strategic red line is: ${persona.strategicRedLines[0].en}. Current constraint: ${persona.constraints[0].en}${evEn}`,
        ),
      }
    }
    if (/建议|动作|预案|方案|action|plan|fallback|switch/.test(q)) {
      const actionIdx = stanceIndex[persona.stance]
      const act = persona.actionSpace[actionIdx] ?? persona.actionSpace[0]
      return {
        answer: p(
          `[${persona.role.zh} · ${persona.mbti ?? 'Agent'}] 基于当前 ${persona.stance} 立场，我建议执行：「${act.zh}」。${evZh}`,
          `[${persona.role.en} · ${persona.mbti ?? 'Agent'}] Given my ${persona.stance} stance, I recommend: "${act.en}".${evEn}`,
        ),
      }
    }
    return {
      answer: p(
        `[${persona.role.zh} · @${persona.userName ?? persona.id}] ${persona.personaText ?? persona.historicalBasis.zh} 若需协同切换，我将优先遵守：${persona.strategicRedLines[0].zh}`,
        `[${persona.role.en} · @${persona.userName ?? persona.id}] ${persona.historicalBasis.en} For any coordinated switch, I will enforce: ${persona.strategicRedLines[0].en}`,
      ),
    }
  }
}
