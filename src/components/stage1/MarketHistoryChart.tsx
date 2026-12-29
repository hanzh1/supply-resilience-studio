import { useEffect, useState, useRef } from 'react'
import type { Quote, MarketHistory } from '../../contracts/predictions'

import { dailyTrend, dailyLabel, sameWeeklyCondition, conditionLabel } from '../../services/predictions'

const pct = (n: number) => Number((n * 100).toFixed(2)) + '%'
function stamp(t: number) {
  const d = new Date(t * 1000)
  return [d.getMonth() + 1, d.getDate()].join('/') + ' ' + d.toTimeString().slice(0, 5)
}
function Plot({ data, hours }: { data: MarketHistory; hours: number }) {
  const [hover, setHover] = useState<number>()
  const daily = hours === 24 ? dailyTrend(data) : undefined
  const points = daily?.points ?? data.points.filter((p) => p.time >= data.end - hours * 3600)
  if (!points.length) return <div className="pm-placeholder">该时段暂无有效历史报价</div>
  const first = points[0],
    last = points[points.length - 1]
  const current = points.find((p) => p.time === hover) ?? last
  const end = daily?.end ?? Math.ceil(data.end / 3600) * 3600
  const span = daily ? 86400 : Math.max(14400, Math.ceil((end - first.time) / 14400) * 14400)
  const start = end - span
  const x = (t: number) => 48 + (610 * (t - start)) / span
  const prices = points.map((p) => p.value * 100)
  const low = Math.max(0, Math.floor((Math.min(...prices) - 2) / 10) * 10)
  const high = Math.min(100, Math.ceil((Math.max(...prices) + 2) / 10) * 10)
  const y = (v: number) => 12 + (132 * (high - v * 100)) / (high - low)
  const ticks = Array.from({ length: 5 }, (_, i) => start + (i * span) / 4)
  const gap = (i: number) => i > 0 && points[i].time - points[i - 1].time > 5400
  const path = points.map((p, i) => (i === 0 || gap(i) ? 'M' : 'L') + x(p.time) + ' ' + y(p.value)).join(' ')
  const delta = Number(((last.value - first.value) * 100).toFixed(2))
  return (
    <>
      <div className="pm-readout">
        <strong>{pct(current.value)}</strong>
        <span>{stamp(current.time)}</span>
        <span>
          {daily
            ? '24h 变化 · ' + dailyLabel(data)
            : points.length > 1
              ? '首末变化 ' + (delta > 0 ? '+' : '') + delta + ' 个百分点'
              : '仅 1 个有效点'}
        </span>
      </div>
      <svg
        viewBox="0 0 682 176"
        role="img"
        aria-label={'历史概率，' + stamp(first.time) + ' 至 ' + stamp(last.time) + '，共 ' + points.length + ' 个点'}
        onPointerLeave={() => setHover(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const pos = ((e.clientX - box.left) * 682) / box.width
          const nearest = points.reduce((a, b) => (Math.abs(x(a.time) - pos) < Math.abs(x(b.time) - pos) ? a : b))
          setHover(nearest.time)
        }}
      >
        {[high, (high + low) / 2, low].map((v) => (
          <g key={v}>
            <text x="39" y={y(v / 100) + 4} textAnchor="end">
              {v}%
            </text>
            <line x1="48" x2="658" y1={y(v / 100)} y2={y(v / 100)} stroke="var(--border)" strokeDasharray="4 4" />
          </g>
        ))}
        {ticks.map((t, i) => (
          <text key={t} x={x(t)} y={167} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}>
            {stamp(t)}
          </text>
        ))}
        <path d={path} stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle
            key={p.time}
            cx={x(p.time)}
            cy={y(p.value)}
            r={gap(i) || i === 0 || points.length < 30 ? 2.4 : 1.1}
            fill="currentColor"
          />
        ))}
        <line
          x1={x(current.time)}
          x2={x(current.time)}
          y1="12"
          y2="144"
          stroke="currentColor"
          strokeDasharray="3 3"
          opacity=".5"
        />
        <circle
          cx={x(current.time)}
          cy={y(current.value)}
          r="5"
          stroke="var(--surface)"
          strokeWidth="2"
          fill="currentColor"
        />
      </svg>
    </>
  )
}
function useHistory(quote: Quote, enabled = true) {
  const [data, setData] = useState<MarketHistory>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const params = new URLSearchParams({ id: quote.id, platform: quote.platform })
    async function load() {
      try {
        const res = await fetch('/api/prediction-markets/history?' + params, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
        })
        if (!res.ok) throw Error()
        const body = await res.json()
        if (!Array.isArray(body.points)) throw Error()
        if (!controller.signal.aborted) {
          setData(body)
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    const timer = setInterval(() => {
      if (!document.hidden) void load()
    }, 125000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [quote.id, quote.platform, retry, enabled])
  return {
    data,
    error,
    reload: () => {
      setError(false)
      setRetry((r) => r + 1)
    },
  }
}
function Series({ quote, hours }: { quote: Quote; hours: number }) {
  const { data, error, reload } = useHistory(quote)
  if (error)
    return (
      <div className="pm-placeholder" role="alert">
        历史报价获取失败
        <button className="text-button" onClick={reload}>
          重试
        </button>
      </div>
    )
  if (!data)
    return (
      <div className="pm-placeholder" role="status">
        正在获取 {quote.platform} 历史报价…
      </div>
    )
  return <Plot key={hours} data={data} hours={hours} />
}
export function MarketHistoryChart({ list, defaults }: { list: Quote[]; defaults: Quote[] }) {
  const [id, setId] = useState(defaults[0].id)
  const [hours, setHours] = useState(168)
  const q = list.find((item) => item.id === id) ?? defaults[0]
  return (
    <section className="pm-history" data-platform={q.platform}>
      <div className="pm-bar">
        <strong>历史隐含概率</strong>
        <div>
          {[24, 168].map((h) => (
            <button key={h} aria-pressed={hours === h} onClick={() => setHours(h)}>
              {h === 24 ? '24 小时' : '7 天'}
            </button>
          ))}
        </div>
      </div>
      <div className="pm-bar">
        {defaults.length > 1 ? (
          <div>
            {defaults.map((d) => (
              <button
                key={d.platform}
                aria-pressed={q.platform === d.platform}
                onClick={() => {
                  if (d.platform !== q.platform)
                    setId(
                      list.find((other) => other.platform === d.platform && sameWeeklyCondition(q, other))?.id ?? d.id,
                    )
                }}
              >
                {d.platform}
              </button>
            ))}
          </div>
        ) : (
          <span className="pm-platform-tag" data-platform={q.platform}>
            {q.platform}
          </span>
        )}
        <select aria-label="历史合约条件" value={q.id} onChange={(e) => setId(e.target.value)}>
          {list
            .filter((c) => c.platform === q.platform)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {conditionLabel(c)}
              </option>
            ))}
        </select>
      </div>
      <Series key={q.platform + q.id} quote={q} hours={hours} />
      <small>
        {q.platform === 'Kalshi' ? 'Kalshi · 每小时末 Yes 买卖中点' : 'Polymarket · Yes 代币历史价格（按小时采样）'} ·
        本地时间 · 断线表示缺少有效报价
      </small>
    </section>
  )
}

export function MiniTrend({ quote }: { quote: Quote }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '100px' })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const { data, error } = useHistory(quote, visible)
  if (!data || error)
    return (
      <div className="pm-mini" ref={ref}>
        <small>{error ? '历史获取失败' : '加载趋势…'}</small>
      </div>
    )
  const trend = dailyTrend(data)
  const { points, start, end, change } = trend
  const values = points.map((p) => p.value)
  const low = Math.min(...values),
    high = Math.max(...values)
  const coords = points.map((p) => ({
    x: 3 + ((p.time - start) / 86400) * 94,
    y: 15 - ((p.value - (low + high) / 2) / Math.max(0.2, high - low)) * 23,
  }))
  const path = coords
    .map(({ x, y }, i) => (!i || points[i].time - points[i - 1].time > 5400 ? 'M' : 'L') + x + ' ' + y)
    .join(' ')
  const label = dailyLabel(data, trend)
  const title =
    quote.platform +
    ' · ' +
    conditionLabel(quote) +
    ' · ' +
    stamp(start) +
    ' – ' +
    stamp(end) +
    ' · ' +
    (change === null ? label : '变化 ' + label.replace('pp', '个百分点')) +
    ' · 断线表示缺少报价'
  return (
    <div
      ref={ref}
      className="pm-mini"
      title={title}
      aria-label={title}
      data-direction={change === null || change === 0 ? 'flat' : change > 0 ? 'up' : 'down'}
      data-state={change === null ? 'missing' : change === 0 ? 'flat' : 'delta'}
    >
      {points.length > 0 && (
        <svg aria-hidden="true" viewBox="0 0 100 30" preserveAspectRatio="none">
          <path
            d={path}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {coords.map(({ x, y }, i) => (
            <circle key={i} cx={x} cy={y} r={i === coords.length - 1 ? 2.6 : 1} fill="currentColor" />
          ))}
        </svg>
      )}
      <span className={change !== null && change !== 0 ? 'pm-delta-pill' : 'pm-delta-muted'}>{label}</span>
    </div>
  )
}
