import { MarketHistoryChart, MiniTrend } from './MarketHistoryChart'
import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, ChevronRight, HelpCircle } from 'lucide-react'
import { topics, signals, type PredictionFeed, type Quote, type Topic } from '../../contracts/predictions'
import { groupQuotes, matchTopic, midpoint } from '../../services/predictions'
import { anchors, laneLabel } from '../../services/scenarioCatalog'
import type { AppState } from '../../types'
import { translator } from '../../i18n'
import { Modal } from '../ui'
import './predictions.css'

function pct(value: number | null) {
  return value === null ? '—' : Number((value * 100).toFixed(2)) + '%'
}
function sidePct(value: number | null, quote: Quote, side: 'bid' | 'ask') {
  if (value === null) return '—'
  if (midpoint(quote) === null && ((side === 'bid' && value <= 0) || (side === 'ask' && value >= 1))) return '—'
  return pct(value)
}
function isWideSpread(q: Quote) {
  return midpoint(q) !== null && q.ask! - q.bid! >= 0.1
}
function priceLabel(q: Quote) {
  const m = midpoint(q)
  if (m === null) return '—'
  return (isWideSpread(q) ? '≈' : '') + pct(m)
}
function priceTitle(q: Quote) {
  if (midpoint(q) === null) return '缺少有效买盘或卖盘，暂时无法估算概率'
  const spread = Number(((q.ask! - q.bid!) * 100).toFixed(1))
  return isWideSpread(q)
    ? `最高买价 ${pct(q.bid)} / 最低卖价 ${pct(q.ask)}（价差 ${spread} 个百分点），中点仅供参考`
    : `最高买价 ${pct(q.bid)} / 最低卖价 ${pct(q.ask)}`
}
function compactWindow(window: string) {
  const m = window.match(/^(\d{4})-(\d{2})-(\d{2})\s*[–-]\s*(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return window
  return `${m[2]}/${m[3]}–${m[5]}/${m[6]}`
}
function compactDeadline(list: Quote[]) {
  const dates = list
    .map((q) => q.window.match(/(\d{4})-(\d{2})-(\d{2})/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .sort((a, b) => a[0].localeCompare(b[0]))
  if (!dates.length) return '截止条件'
  const [, , month, day] = dates[0]
  return `${month}/${day} 截止`
}
function compactTime(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toTimeString().slice(0, 5)
}
function previews(list: Quote[]) {
  return (['Polymarket', 'Kalshi'] as const).flatMap((platform) => {
    const rows = list.filter((q) => q.platform === platform)
    if (!rows.length) return []
    if (rows[0].signal !== 'weekly') return [rows[0]]
    const distance = (q: Quote) => Math.abs((midpoint(q) ?? 2) - 0.5)
    return [rows.reduce((a, b) => (distance(a) <= distance(b) ? a : b))]
  })
}
export function PredictionRail({ state, focus }: { state: AppState; focus: (topic: Topic | null) => void }) {
  const [feed, setFeed] = useState<PredictionFeed>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [detail, setDetail] = useState<string>()
  const [showHelp, setShowHelp] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let busy = false
    async function update() {
      if (busy) return
      busy = true
      setLoading(true)
      try {
        const res = await fetch('/api/prediction-markets', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32000)]),
        })
        if (!res.ok) throw Error()
        const data: PredictionFeed = await res.json()
        if (!Array.isArray(data.quotes)) throw Error()
        if (!controller.signal.aborted) {
          setFeed(data)
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        busy = false
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void update()
    const timer = setInterval(() => {
      if (!document.hidden) void update()
    }, 65000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [revision])
  const groups = useMemo(
    () =>
      groupQuotes(feed?.quotes ?? []).map((g) => ({
        ...g,
        ...matchTopic(g.topic, state.ontology, state.lanes, anchors),
      })),
    [feed, state.ontology, state.lanes],
  )
  const selected = groups.find((g) => g.key === detail)
  const title = (g: (typeof groups)[number]) => topics[g.topic] + ' · ' + signals[g.signal]
  return (
    <>
      <div className="pm-status">
        <div className="pm-status-bar">
          <div className="pm-status-meta">
            <strong>{feed ? groups.length + ' 项信号' : '预测市场'}</strong>
            {feed && (
              <small title={new Date(feed.fetchedAt).toLocaleString('zh-CN') + ' 采集 · 约每分钟更新'}>
                {compactTime(feed.fetchedAt)} 更新
              </small>
            )}
          </div>
          <div className="pm-status-actions">
            <button
              type="button"
              className={`rail-head-btn ${showHelp ? 'active' : ''}`}
              aria-expanded={showHelp}
              onClick={() => setShowHelp((v) => !v)}
              title="查看报价与变化口径说明"
            >
              <HelpCircle size={12} /> 口径
            </button>
            <button
              type="button"
              className="rail-head-btn"
              disabled={loading}
              onClick={() => setRevision((r) => r + 1)}
            >
              <RefreshCw size={12} /> {loading ? '更新中' : '刷新'}
            </button>
          </div>
        </div>
        {showHelp && (
          <small className="pm-help-note">
            概率取 Yes 买卖中点；24h 变化按整点计算（pp 为百分点）；约每分钟自动刷新。
          </small>
        )}
      </div>
      <div className="rail-event-list pm-list">
        {loading && !feed && <p role="status">正在获取 Polymarket 与 Kalshi 报价…</p>}
        {error && <p role="alert">更新失败，{feed ? '保留上次数据。' : ''}请检查服务后重试。</p>}
        {!!feed?.errors.length && (
          <details className="pm-error">
            <summary>
              {feed.quotes.length ? '部分数据缺失' : '获取失败'} · {feed.errors.length} 项请求异常
            </summary>
            请检查网络和服务端代理。{feed.errors.join('、')}
          </details>
        )}
        {feed && !feed.errors.length && !groups.length && <p>当前未发现符合条件的开放合约。</p>}
        {groups.map((g) => (
          <button
            className="pm-card"
            key={g.key}
            onMouseEnter={() => focus(g.topic)}
            onMouseLeave={() => focus(null)}
            onClick={() => {
              focus(null)
              setDetail(g.key)
            }}
          >
            <div className="pm-card-head">
              <strong>{title(g)}</strong>
              <span className="pm-card-head-right">
                <span
                  className="pm-window-badge"
                  title={g.signal === 'weekly' ? g.window : '最近截止条件'}
                >
                  {g.signal === 'weekly' ? compactWindow(g.window) : compactDeadline(g.list)}
                </span>
                <ChevronRight size={14} className="pm-chevron" />
              </span>
            </div>
            <div className="pm-lines">
              {previews(g.list).map((q) => (
                <div className="pm-line" key={q.platform + q.id}>
                  <div className="pm-contract">
                    <span className="pm-cond">{q.condition}</span>
                    <small className="pm-platform" data-platform={q.platform}>
                      {q.platform}
                    </small>
                  </div>
                  <MiniTrend quote={q} />
                  <div className="pm-price">
                    <b title={priceTitle(q)}>{priceLabel(q)}</b>
                    {midpoint(q) === null && <small className="pm-warning">暂缺报价</small>}
                  </div>
                </div>
              ))}
            </div>
            <div className="pm-card-foot">
              {g.links.length > 0 ? (
                <span className="pm-foot-impact">
                  {g.links.every((l) => l.label === '仅备选') ? '仅备选' : '影响'} {g.links.length} 条线路
                </span>
              ) : g.nodes.length > 0 ? (
                <span>关联 {g.nodes.map((n) => n.name.zh).join('、')}</span>
              ) : (
                <span className="pm-foot-none">暂无关联线路</span>
              )}
            </div>
          </button>
        ))}
      </div>
      {selected && (
        <Modal
          title={title(selected)}
          t={translator(state.language)}
          close={() => setDetail(undefined)}
          className="pm-modal"
        >
          <MarketHistoryChart key={selected.key} list={selected.list} defaults={previews(selected.list)} />
          <div className="pm-links">
            <div className="pm-links-head">
              <div>
                <strong>图谱节点</strong> {selected.nodes.map((n) => n.name.zh).join('、') || '暂无精确匹配'}
              </div>
              {selected.links.length === 0 && <span className="pm-links-empty">关联线路 · 0 条</span>}
            </div>
            {selected.links.length > 0 && (
              <details>
                <summary>关联线路 · {selected.links.length} 条</summary>
                <div className="pm-lane-grid">
                  {selected.links.map((l) => (
                    <div key={l.id} className="pm-lane-item">
                      <span>{laneLabel(l.id, state.language, state.lanes)}</span>
                      <small>{l.label}</small>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
          <p>
            {selected.signal === 'weekly'
              ? `${selected.window} 累计通行次数（共 ${selected.list.length} 份合约）。卡片选取各平台中点最接近 50% 的阈值。`
              : `按平台列出各截止条件（共 ${selected.list.length} 份合约）。`}
            各平台独立结算，点击合约查看规则；24 小时量按平台原值展示。
          </p>
          <div className="pm-table">
            <div className="pm-row pm-row-head">
              <b>平台 / 条件</b>
              <b>买价</b>
              <b>卖价</b>
              <b>中点</b>
              <b>24h 量</b>
            </div>
            {selected.list.map((q) => (
              <details key={q.platform + q.id}>
                <summary className="pm-row">
                  <span className="pm-row-label">
                    <ChevronRight size={13} className="pm-row-caret" />
                    <span>
                      {q.platform} · {q.condition}
                      {midpoint(q) === null && <small className="pm-warning"> 暂缺报价</small>}
                    </span>
                  </span>
                  <span>{sidePct(q.bid, q, 'bid')}</span>
                  <span>{sidePct(q.ask, q, 'ask')}</span>
                  <b title={priceTitle(q)}>{priceLabel(q)}</b>
                  <span>{q.volume?.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) ?? '—'}</span>
                </summary>
                <article>
                  <a href={q.url} target="_blank" rel="noreferrer">
                    {q.title} ↗
                  </a>
                  <p>{q.rule}</p>
                </article>
              </details>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
