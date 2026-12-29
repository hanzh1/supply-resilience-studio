import { useMemo, useState, type PointerEvent } from 'react'
import type { RiskEvent, RiskFeedWindow } from '../../types'
import { deriveTimelineDates } from '../../services/riskIntelligenceService'
import { timelineBins } from '../../services/riskTimeline'

export function RiskTimeline({ events, extent, range, onChange }: {
  events: RiskEvent[]
  extent: RiskFeedWindow
  range: RiskFeedWindow
  onChange: (range: RiskFeedWindow | null) => void
}) {
  const dates = useMemo(() => deriveTimelineDates(extent), [extent])
  const bins = useMemo(() => timelineBins(events, range), [events, range])
  const weekly = bins[0].start !== bins[0].end
  const max = Math.max(1, ...bins.map(bin => bin.total))
  const [anchor, setAnchor] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const index = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(bins.length - 1, Math.floor((e.clientX - rect.left) / rect.width * bins.length)))
  }
  const from = Math.min(anchor ?? 0, hover ?? 0)
  const to = Math.max(anchor ?? 0, hover ?? 0)
  const bin = hover === null ? null : bins[hover]
  const reset = () => { setAnchor(null); setHover(null) }
  const full = range.start === extent.start && range.end === extent.end
  return <section className="risk-time" aria-label="风险事件时间轴">
    <div className="risk-time-tools">
      <button className={'rail-head-btn' + (full ? ' active' : '')} onClick={() => onChange(null)}>全部</button>
      {[1, 3, 7, 30].map(days => {
        const start = dates.at(-days)
        if (!start) return null
        return <button key={days}
          className={'rail-head-btn' + (!full && range.start === start && range.end === extent.end ? ' active' : '')}
          onClick={() => onChange({ start, end: extent.end })}>{days}天</button>
      })}
    </div>
    <div className="risk-time-bars" title="拖选缩放，点击查看该时段" onPointerDown={e => {
      if (e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      setAnchor(index(e))
      setHover(index(e))
    }} onPointerMove={e => setHover(index(e))} onPointerLeave={() => setHover(null)}
      onPointerCancel={reset} onPointerUp={e => {
        if (anchor === null) return
        const last = index(e)
        onChange({ start: bins[Math.min(anchor, last)].start, end: bins[Math.max(anchor, last)].end })
        reset()
      }}>
      {bins.map((item, i) => <button key={item.start} type="button"
        aria-label={`${item.start} 至 ${item.end}，${item.total} 条，高危及以上 ${item.high + item.critical} 条`}
        onClick={e => { if (e.detail === 0) onChange({ start: item.start, end: item.end }) }}
        className={anchor !== null && (i < from || i > to) ? 'dim' : i === hover ? 'focus' : ''}>
        <i style={{ height: item.critical / max * 100 + '%', background: '#d64945' }} />
        <i style={{ height: item.high / max * 100 + '%', background: '#e99a39' }} />
        <i style={{ height: (item.total - item.high - item.critical) / max * 100 + '%' }} />
      </button>)}
    </div>
    <div className="risk-time-info">
      {anchor !== null && bins[to] ? <span>{bins[from].start} 至 {bins[to].end} · 松开缩放</span>
        : bin ? <span>{bin.start}{bin.end !== bin.start && ' 至 ' + bin.end} · {bin.total} 条 · 高危及以上 {bin.high + bin.critical}</span>
        : <><span>{range.start.slice(5).replace('-', '/')}</span>{weekly ? [0.33, 0.67].map(fraction => {
          const tick = bins[Math.floor(bins.length * fraction)].start
          return <span key={tick}>{tick.slice(5)}</span>
        }) : <span className="risk-time-hint">拖选缩放 · 按日</span>}<span>{range.end.slice(5).replace('-', '/')}</span></>}
    </div>
  </section>
}
