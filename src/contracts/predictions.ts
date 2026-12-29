export const topics = {
  hormuz: '霍尔木兹海峡',
  mandeb: '曼德海峡',
  suez: '苏伊士运河',
  malacca: '马六甲海峡',
  iran: '伊朗空域',
  saudi: '沙特空域',
  israel: '以色列空域',
}
export type Topic = keyof typeof topics
export const signals = {
  weekly: '周通行量',
  zero: '单日零通行',
  normal: '通行恢复正常',
  closure: '实质关闭',
  air: '空域关闭',
}
export type Signal = keyof typeof signals
export interface Quote {
  yesToken?: string
  platform: 'Polymarket' | 'Kalshi'
  id: string
  topic: Topic
  signal: Signal
  window: string
  condition: string
  title: string
  rule: string
  url: string
  bid: number | null
  ask: number | null
  volume: number | null
}
export interface PredictionFeed {
  fetchedAt: string
  quotes: Quote[]
  errors: string[]
}
export type HistoryPoint = { time: number; value: number }
export interface MarketHistory {
  end: number
  points: HistoryPoint[]
}
