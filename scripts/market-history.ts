import { fetch, type Dispatcher } from 'undici'
import type { Quote, MarketHistory, HistoryPoint } from '../src/contracts/predictions'

export function yesToken(outcomes?: string, tokens?: string): string | undefined {
  try {
    const labels = JSON.parse(outcomes ?? '[]'),
      ids = JSON.parse(tokens ?? '[]')
    const id = ids[labels.findIndex((v: string) => v.toLowerCase() === 'yes')]
    return typeof id === 'string' && /^\d+$/.test(id) ? id : undefined
  } catch {
    return undefined
  }
}
type Candle = { end_period_ts: number; yes_bid?: { close_dollars?: string }; yes_ask?: { close_dollars?: string } }
type Price = { timestamp: number; price: number }
export function historyPoints(
  platform: Quote['platform'],
  payload: { data?: Price[]; candlesticks?: Candle[] },
  end: number,
) {
  const points = new Map<number, number>()
  function add(t: number, p: number) {
    if (Number.isInteger(t) && t >= end - 604800 && t <= end && Number.isFinite(p) && p >= 0 && p <= 1) points.set(t, p)
  }
  if (platform === 'Polymarket') {
    if (!Array.isArray(payload.data)) throw Error()
    for (const row of payload.data) add(row.timestamp, row.price)
  } else {
    if (!Array.isArray(payload.candlesticks)) throw Error()
    for (const row of payload.candlesticks) {
      const bid = Number(row.yes_bid?.close_dollars),
        ask = Number(row.yes_ask?.close_dollars)
      if (bid > 0 && ask < 1 && bid <= ask) add(row.end_period_ts, (bid + ask) / 2)
    }
  }
  return Array.from(points, ([time, value]): HistoryPoint => ({ time, value })).sort((a, b) => a.time - b.time)
}

export function historyLoader(dispatcher: Dispatcher) {
  const cache = new Map<string, { end: number; result: Promise<MarketHistory> }>()
  async function load(q: Quote, end: number) {
    const start = end - 604800
    const url =
      q.platform === 'Polymarket'
        ? 'https://data-api.polymarket.com/v2/prices-history?tokenId=' +
          q.yesToken +
          '&start=' +
          start +
          '&end=' +
          end +
          '&bucketSeconds=3600&limit=1000'
        : 'https://external-api-read.kalshi.com/trade-api/v2/series/' +
          encodeURIComponent(q.id.split('-')[0]) +
          '/markets/' +
          encodeURIComponent(q.id) +
          '/candlesticks?start_ts=' +
          start +
          '&end_ts=' +
          end +
          '&period_interval=60'
    const response = await fetch(url, { dispatcher, signal: AbortSignal.timeout(12000) })
    if (!response.ok) {
      await response.body?.cancel()
      throw Error()
    }
    const data = (await response.json()) as Parameters<typeof historyPoints>[1]
    return { end, points: historyPoints(q.platform, data, end) }
  }
  return (q: Quote) => {
    const now = Math.floor(Date.now() / 1000)
    for (const [key, v] of cache) if (now - v.end >= 120) cache.delete(key)
    const key = q.platform + q.id
    const hit = cache.get(key)
    if (hit) return hit.result
    const result = load(q, now).catch((err) => {
      cache.delete(key)
      throw err
    })
    cache.set(key, { end: now, result })
    return result
  }
}
