import type { Localized } from '../types'

export const archiveDefaults = { simulationId: 'sim_db9f15fe6e75', reportId: 'report_dc4f5894eba5' }
export const agentProxyBase = '/api/mirofish'

export type MirofishPlatform = 'reddit' | 'twitter'

export interface MirofishAgentRegistryEntry {
  agent_id: number
  node_id: string
  name: Localized
}

export const MIROFISH_AGENT_REGISTRY: readonly MirofishAgentRegistryEntry[] = [
  { agent_id: 0, node_id: 'CN_FAB', name: { zh: '深圳供应中心', en: 'Shenzhen Supply Center' } },
  { agent_id: 1, node_id: 'HUB_AE_DXB', name: { zh: '迪拜交付中心', en: 'Dubai Delivery Hub' } },
  { agent_id: 2, node_id: 'WH_AE_DXB', name: { zh: '阿联酋中心仓', en: 'UAE Central Warehouse' } },
  { agent_id: 3, node_id: 'WH_SA_RUH', name: { zh: '沙特中心仓', en: 'Saudi Central Warehouse' } },
  { agent_id: 4, node_id: 'WH_KW_KWI', name: { zh: '科威特电商仓', en: 'Kuwait eCommerce Warehouse' } },
  { agent_id: 5, node_id: 'WH_QA_DOH', name: { zh: '卡塔尔电商仓', en: 'Qatar eCommerce Warehouse' } },
  { agent_id: 6, node_id: 'WH_EG_CAI', name: { zh: '埃及备件仓', en: 'Egypt Spare Parts Warehouse' } },
  { agent_id: 7, node_id: 'WH_ZA_JNB', name: { zh: '南非中心仓', en: 'South Africa Central Warehouse' } },
  { agent_id: 8, node_id: 'CUSTOMS_CN', name: { zh: '中国出口报关行', en: 'China Export Customs Broker' } },
  {
    agent_id: 9,
    node_id: 'TERMINAL_DXB',
    name: { zh: '杰贝阿里码头运营方', en: 'Jebel Ali Terminal Operator' },
  },
  {
    agent_id: 10,
    node_id: 'AIRPORT_PRD_OP',
    name: { zh: '珠三角空运口岸群货站运营方', en: 'PRD Air Cargo Terminal Operator' },
  },
  {
    agent_id: 11,
    node_id: 'AIRPORT_DXB_OP',
    name: { zh: '迪拜空港货站运营方（DXB/DWC）', en: 'Dubai Airport Cargo Operator (DXB/DWC)' },
  },
  {
    agent_id: 12,
    node_id: 'AIRPORT_AUH_OP',
    name: { zh: '阿布扎比机场货站运营方', en: 'Abu Dhabi Airport Cargo Operator' },
  },
  {
    agent_id: 13,
    node_id: 'AIRPORT_RUH_OP',
    name: { zh: '利雅得机场货站运营方', en: 'Riyadh Airport Cargo Operator' },
  },
  {
    agent_id: 14,
    node_id: 'AIRPORT_MCT_OP',
    name: { zh: '马斯卡特机场货站运营方', en: 'Muscat Airport Cargo Operator' },
  },
  {
    agent_id: 15,
    node_id: 'ATC_CN',
    name: { zh: '中国民航空管局（出发/时隙）', en: 'CAAC ATC (Departure/Slots)' },
  },
  {
    agent_id: 16,
    node_id: 'ATC_UAE',
    name: { zh: '阿联酋空管局/民航当局（到达/飞越）', en: 'UAE GCAA ATC (Arrival/Overflight)' },
  },
  { agent_id: 17, node_id: 'LSP_SINOTRANS', name: { zh: '中国外运', en: 'Sinotrans' } },
  { agent_id: 18, node_id: 'LSP_CEVA', name: { zh: 'CEVA', en: 'CEVA' } },
  { agent_id: 19, node_id: 'LSP_CTS', name: { zh: 'CTS', en: 'CTS' } },
  { agent_id: 20, node_id: 'LSP_DSV', name: { zh: 'DSV', en: 'DSV' } },
  { agent_id: 21, node_id: 'LSP_ARAMEX', name: { zh: 'Aramex', en: 'Aramex' } },
  { agent_id: 22, node_id: 'LSP_LINDE', name: { zh: '林德', en: 'Linde' } },
  { agent_id: 23, node_id: 'LSP_WANHAI', name: { zh: 'WANHAI', en: 'WANHAI' } },
  { agent_id: 24, node_id: 'LSP_CMA', name: { zh: 'CMA', en: 'CMA' } },
  { agent_id: 25, node_id: 'LSP_MSK', name: { zh: 'MSK', en: 'MSK' } },
] as const

const STUDIO_ENTITY_TO_AGENT_ID: Record<string, number> = {
  FAC_SZ: 0,
  HUB_DXB_JAFZA: 1,
  WH_UAE_DXB: 2,
  WH_SA_RUH: 3,
  WH_EG_CAI: 6,
  LSP_CN_EXP_CUS: 8,
  LSP_JAFZA_YARD: 9,
  LSP_AIR_CARGO: 11,
  LSP_GLOBAL_COORD: 17,
  LSP_GCC_DIST: 21,
  LSP_SEA_MAIN: 25,
}

export function resolveMirofishAgentId(localEntityId: string): { agentId: number; matched: boolean } {
  const normalized = localEntityId.trim()
  if (!normalized) return { agentId: 1, matched: false }

  const exact = MIROFISH_AGENT_REGISTRY.find(
    (entry) => entry.node_id.toLowerCase() === normalized.toLowerCase(),
  )
  if (exact) return { agentId: exact.agent_id, matched: true }

  const aliased = STUDIO_ENTITY_TO_AGENT_ID[normalized] ?? STUDIO_ENTITY_TO_AGENT_ID[normalized.toUpperCase()]
  if (aliased !== undefined) return { agentId: aliased, matched: true }

  return { agentId: 1, matched: false }
}

export function findRegistryAgent(agentId: number): MirofishAgentRegistryEntry | undefined {
  return MIROFISH_AGENT_REGISTRY.find((entry) => entry.agent_id === agentId)
}

export interface ReportChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface ReportChatToolCall {
  name: string
  parameters?: Record<string, unknown>
}

export interface ReportChatData {
  response: string
  tool_calls?: ReportChatToolCall[]
  sources?: string[]
}

export interface ReportChatParams {
  simulation_id?: string
  report_id?: string
  message: string
  chat_history: ReportChatTurn[]
}

export interface SimulationInterviewResult {
  agent_id: number
  agent_name: string
  platform: MirofishPlatform
  mode?: string
  notice: string
  prompt: string
  response: string
  response_body: string
  source_action_count?: number
  timestamp?: string
}

export interface InterviewAgentParams {
  simulation_id?: string
  report_id?: string
  agent_id: number
  prompt: string
  platform: MirofishPlatform
  timeout?: number
}

export interface InterviewHistoryParams {
  simulation_id?: string
  platform?: MirofishPlatform
  agent_id?: number
  limit?: number
}

export interface InterviewHistoryData {
  count: number
  history: SimulationInterviewResult[]
}

export interface EnvStatusData {
  env_alive: boolean
}

export interface AgentReviewItem {
  agent_id: number
  node_id: string
  name: string
}

export interface AgentReviewData {
  agents: AgentReviewItem[]
}

export interface HealthData {
  status: string
}
