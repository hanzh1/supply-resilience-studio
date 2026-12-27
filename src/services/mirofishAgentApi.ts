import { wait } from './wait'
import { clientConfig } from '../app/config'
import { archiveDefaults, agentProxyBase } from '../contracts/archive'
import type {
  AgentReviewData, EnvStatusData, HealthData, InterviewAgentParams, InterviewHistoryData, InterviewHistoryParams,
  ReportChatData, ReportChatParams, ReportChatTurn, SimulationInterviewResult,
} from '../contracts/archive'

export * from '../contracts/archive'
export const MIROFISH_PROXY_BASE = agentProxyBase
export const DEFAULT_SIMULATION_ID = clientConfig.simulationId || archiveDefaults.simulationId
export const DEFAULT_REPORT_ID = clientConfig.reportId || archiveDefaults.reportId

export const RETRY_DELAYS_MS = [2_000, 5_000, 10_000] as const
export const REPORT_CHAT_TIMEOUT_MS = 120_000
export const DEFAULT_INTERVIEW_TIMEOUT_SEC = 90

export interface RequestOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

interface EnvelopeResponse<T> {
  success?: boolean
  data?: T
  error?: string
  traceback?: string
}

export class MirofishApiError extends Error {
  readonly status?: number
  readonly retryable: boolean

  constructor(message: string, opts: { status?: number; retryable: boolean; cause?: unknown }) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined)
    this.name = 'MirofishApiError'
    this.status = opts.status
    this.retryable = opts.retryable
  }
}

export function appendReportChatHistory(
  history: ReportChatTurn[],
  userMessage: string,
  assistantReply: string,
): ReportChatTurn[] {
  return [
    ...history,
    { role: 'user', content: userMessage },
    { role: 'assistant', content: assistantReply },
  ]
}

function composeAttemptSignal(timeoutMs: number, callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  if (!callerSignal) return timeoutSignal
  return AbortSignal.any([callerSignal, timeoutSignal])
}

export interface MirofishAgentClientOptions {
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>
  retryDelaysMs?: readonly number[]
}

const RETRYABLE_HTTP_STATUSES = new Set([500, 502, 503, 504])

export class MirofishAgentClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly sleepImpl: (ms: number, signal?: AbortSignal) => Promise<void>
  private readonly retryDelaysMs: readonly number[]

  constructor(options: MirofishAgentClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? MIROFISH_PROXY_BASE).replace(/\/+$/, '')
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init))
    this.sleepImpl = options.sleepImpl ?? wait
    this.retryDelaysMs = options.retryDelaysMs ?? RETRY_DELAYS_MS
  }

  private async requestEnvelope<T>(
    path: string,
    init: RequestInit,
    timeoutMs: number,
    callerSignal?: AbortSignal,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`
    const maxAttempts = this.retryDelaysMs.length + 1

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (callerSignal?.aborted) {
        throw callerSignal.reason
      }

      let apiError: MirofishApiError | null = null
      try {
        const signal = composeAttemptSignal(timeoutMs, callerSignal)
        const response = await this.fetchImpl(url, {
          ...init,
          headers: {
            Accept: 'application/json',
            ...(init.body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
            ...init.headers,
          },
          signal,
        })

        const rawText = await response.text()

        if (!response.ok) {
          let errorMessage = `HTTP ${response.status}`
          if (rawText.trim()) {
            try {
              const parsed = JSON.parse(rawText) as EnvelopeResponse<unknown>
              if (parsed?.traceback) {
                console.error('[mirofish]', path, response.status, parsed.traceback)
              }
              if (typeof parsed?.error === 'string' && parsed.error.trim()) {
                errorMessage = parsed.error
              }
            } catch {
              // Non-JSON error body falls back to HTTP status string.
            }
          }
          apiError = new MirofishApiError(errorMessage, {
            status: response.status,
            retryable: RETRYABLE_HTTP_STATUSES.has(response.status),
          })
        } else if (!rawText.trim()) {
          apiError = new MirofishApiError('服务返回空响应', {
            status: response.status,
            retryable: true,
          })
        } else {
          let parsed: EnvelopeResponse<T>
          try {
            parsed = JSON.parse(rawText) as EnvelopeResponse<T>
          } catch (cause) {
            apiError = new MirofishApiError('服务响应格式无效', {
              status: response.status,
              retryable: true,
              cause,
            })
            parsed = {}
          }

          if (!apiError) {
            if (parsed.success === false) {
              if (parsed.traceback) {
                console.error('[mirofish]', path, response.status, parsed.traceback)
              }
              throw new MirofishApiError(
                typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error : '请求失败',
                { status: response.status, retryable: false },
              )
            }
            if (parsed.success === true) {
              return parsed.data as T
            }
            apiError = new MirofishApiError('服务响应缺少 success 字段', {
              status: response.status,
              retryable: true,
            })
          }
        }
      } catch (err) {
        if (callerSignal?.aborted) {
          throw err
        }
        if (err instanceof MirofishApiError) {
          apiError = err
        } else {
          const message = err instanceof Error && err.message ? err.message : '网络请求失败'
          apiError = new MirofishApiError(message, { retryable: true, cause: err })
        }
      }

      if (!apiError.retryable || attempt >= this.retryDelaysMs.length) {
        throw apiError
      }
      await this.sleepImpl(this.retryDelaysMs[attempt], callerSignal)
    }

    throw new MirofishApiError('请求重试已达上限', { retryable: false })
  }

  async reportChat(params: ReportChatParams, options: RequestOptions = {}): Promise<ReportChatData> {
    const body = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      report_id: params.report_id ?? DEFAULT_REPORT_ID,
      message: params.message,
      chat_history: params.chat_history.map(turn => ({ role: turn.role, content: turn.content })),
    }
    return this.requestEnvelope<ReportChatData>(
      '/api/report/chat',
      { method: 'POST', body: JSON.stringify(body) },
      options.timeoutMs ?? REPORT_CHAT_TIMEOUT_MS,
      options.signal,
    )
  }

  async interviewAgent(
    params: InterviewAgentParams,
    options: RequestOptions = {},
  ): Promise<SimulationInterviewResult> {
    if (!Number.isInteger(params.agent_id) || params.agent_id < 0 || params.agent_id > 25) {
      throw new MirofishApiError('agent_id 必须为 0..25 的整数', { retryable: false })
    }
    if (params.platform !== 'reddit' && params.platform !== 'twitter') {
      throw new MirofishApiError('platform 必须为 reddit 或 twitter', { retryable: false })
    }
    const timeoutSec = params.timeout ?? DEFAULT_INTERVIEW_TIMEOUT_SEC
    const body = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      report_id: params.report_id ?? DEFAULT_REPORT_ID,
      agent_id: params.agent_id,
      prompt: params.prompt,
      platform: params.platform,
      timeout: timeoutSec,
    }
    const clientTimeoutMs = Math.max((timeoutSec + 30) * 1000, options.timeoutMs ?? 0)
    const data = await this.requestEnvelope<{ result: SimulationInterviewResult }>(
      '/api/simulation/interview',
      { method: 'POST', body: JSON.stringify(body) },
      clientTimeoutMs,
      options.signal,
    )
    return data.result
  }

  async getInterviewHistory(
    params: InterviewHistoryParams = {},
    options: RequestOptions = {},
  ): Promise<InterviewHistoryData> {
    const body: Record<string, unknown> = {
      simulation_id: params.simulation_id ?? DEFAULT_SIMULATION_ID,
      limit: params.limit ?? 20,
    }
    if (params.platform) body.platform = params.platform
    if (params.agent_id !== undefined) body.agent_id = params.agent_id
    return this.requestEnvelope<InterviewHistoryData>(
      '/api/simulation/interview/history',
      { method: 'POST', body: JSON.stringify(body) },
      options.timeoutMs ?? 30_000,
      options.signal,
    )
  }

  async getEnvStatus(
    simulationId: string = DEFAULT_SIMULATION_ID,
    options: RequestOptions = {},
  ): Promise<EnvStatusData> {
    return this.requestEnvelope<EnvStatusData>(
      '/api/simulation/env-status',
      { method: 'POST', body: JSON.stringify({ simulation_id: simulationId }) },
      options.timeoutMs ?? 15_000,
      options.signal,
    )
  }

  async getSimulationAgentsReview(
    simulationId: string = DEFAULT_SIMULATION_ID,
    options: RequestOptions = {},
  ): Promise<AgentReviewData> {
    return this.requestEnvelope<AgentReviewData>(
      `/api/profiles/simulation/${encodeURIComponent(simulationId)}/review`,
      { method: 'GET' },
      options.timeoutMs ?? 15_000,
      options.signal,
    )
  }

  async checkHealth(options: RequestOptions = {}): Promise<HealthData> {
    const signal = composeAttemptSignal(options.timeoutMs ?? 10_000, options.signal)
    const response = await this.fetchImpl(`${this.baseUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
    if (!response.ok) {
      throw new MirofishApiError(`HTTP ${response.status}`, {
        status: response.status,
        retryable: RETRYABLE_HTTP_STATUSES.has(response.status),
      })
    }
    return (await response.json()) as HealthData
  }
}

export const mirofishAgentClient = new MirofishAgentClient()
