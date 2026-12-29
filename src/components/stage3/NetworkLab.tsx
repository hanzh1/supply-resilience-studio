import { useMemo, useState } from 'react'
import { ArrowDownToLine, Warehouse } from 'lucide-react'
import { markets, hubs, presets, planNetwork, demand } from '../../domain/meaPlanning'
import { useMapResource } from '../../hooks/useMapResource'
import { multimodalDataService } from '../../services/multimodalDataService'
import './network-lab.css'

const dubai = { name: '迪拜', x: 450, y: 110 }
const modes = ['原始仓网', '节点失效', '重构后']
const percent = (n: number | null) => (n === null ? '—' : Number(n.toFixed(1)) + '%')
function Geography() {
  const world = useMapResource(multimodalDataService.world)
  const land = useMemo(
    () =>
      world?.data?.features.flatMap(({ geometry }) => {
        if (!geometry) return []
        const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
        return polygons
          .filter(([ring]) => ring.some(([x, y]) => x > 6 && x < 84 && y > -10 && y < 40))
          .map((poly) =>
            poly
              .map(
                (r) =>
                  'M' +
                  r
                    .map(([x, y]) => [Math.round((x - 10) * 10), Math.round((36 - y) * 10)].join(','))
                    .join('L') +
                  'Z',
              )
              .join(' '),
          )
      }),
    [world?.data],
  )
  return (
    <g fill="var(--map-land)" stroke="var(--map-border)" strokeWidth=".65" fillRule="evenodd">
      {land?.map((d, i) => (
        <path key={i} d={d} />
      ))}
      {world?.error && (
        <text x="16" y="26">
          底图不可用 · 示意图
        </text>
      )}
    </g>
  )
}
type Plan = ReturnType<typeof planNetwork>
export function NetworkLab({
  ids,
  plan,
  saved,
  save,
  select,
  download,
  exporting,
}: {
  ids: string[]
  plan: Plan
  saved: typeof presets
  save: (plans: typeof presets) => void
  select: (ids: string[]) => void
  download: () => void
  exporting: boolean
}) {
  const [mode, setMode] = useState(2)
  const rows = [...presets, ...saved]
  const active = rows.find((r) => r.ids.length === ids.length && r.ids.every((id) => ids.includes(id)))
  if (!active) rows.push({ name: '当前自选', ids })
  function choose(next: string[]) {
    select(next)
    setMode(2)
  }
  function toggle(name: string) {
    choose(ids.includes(name) ? ids.filter((id) => id !== name) : [...ids, name])
  }
  const flows =
    mode === 2
      ? plan.flows
      : markets.map((m) => ({ from: dubai.name, to: m.name, orders: m.demand, hours: 0 }))
  return (
    <div className="mea">
      <div className="surface mea-map">
        <header>
          <h2>中东非仓网重构</h2>
          <div>
            {modes.map((m, i) => (
              <button key={m} aria-pressed={mode === i} onClick={() => setMode(i)}>
                {m}
              </button>
            ))}
          </div>
        </header>
        <svg viewBox="65 0 620 440" aria-label="中东非仓网选仓地图">
          <Geography />
          <g fill="var(--map-label)" fontSize="14" letterSpacing="4">
            <text x="125" y="196">
              非洲
            </text>
            <text x="526" y="285">
              阿拉伯海
            </text>
            <text x="450" y="385">
              印度洋
            </text>
          </g>
          {flows.map((f) => {
            const a = hubs.find((h) => h.name === f.from) ?? dubai,
              b = markets.find((m) => m.name === f.to)!
            return (
              <path
                key={f.from + f.to}
                d={`M${a.x},${a.y} Q${(a.x + b.x) / 2 + 10},${(a.y + b.y) / 2 - 12} ${b.x},${b.y}`}
                fill="none"
                stroke={mode === 1 ? 'var(--critical-fill)' : 'var(--primary)'}
                strokeWidth={1 + f.orders / 1250}
                opacity=".78"
                strokeDasharray={mode === 1 ? '5 4' : undefined}
              >
                <title>
                  {f.from} → {f.to} · {f.orders} 单/日
                  {mode === 1 ? ' 中断' : mode === 2 ? ' · ' + f.hours + ' 小时' : ''}
                </title>
              </path>
            )
          })}
          {markets.map((m, i) => (
            <g
              key={m.name}
              transform={`translate(${m.x} ${m.y})`}
              fill={mode === 1 || (mode === 2 && plan.remaining[i]) ? 'var(--critical)' : 'var(--map-label)'}
            >
              <circle r="4" />
              <text x={i === 4 ? 10 : -10} y="4" textAnchor={i === 4 ? 'start' : 'end'}>
                {m.name}
              </text>
            </g>
          ))}
          <g fill={mode ? 'var(--critical)' : 'var(--primary)'}>
            <rect x="443" y="103" width="14" height="14" rx="3" />
            <text x="448" y="92" textAnchor="middle">
              迪拜
            </text>
            {mode !== 0 && <path d="M446 106l8 8m0-8l-8 8" stroke="white" strokeWidth="2" />}
          </g>
          {mode === 2 &&
            hubs.map((h, i) => {
              const selected = ids.includes(h.name)
              const left = [3, 6, 7].includes(i)
              return (
                <g
                  key={h.name}
                  className="mea-pin"
                  role="button"
                  tabIndex={0}
                  aria-label={h.name + '仓'}
                  aria-pressed={selected}
                  transform={`translate(${h.x} ${h.y})`}
                  onClick={() => toggle(h.name)}
                  onKeyDown={(e) => {
                    if (['Enter', ' '].includes(e.key)) {
                      e.preventDefault()
                      toggle(h.name)
                    }
                  }}
                >
                  <title>
                    {h.name} · {h.capacity} 单/日 · {h.days} 天启用 · {h.risk}
                  </title>
                  <circle r="13" fill="transparent" />
                  <circle
                    r="8"
                    stroke={selected ? 'var(--good)' : 'var(--primary)'}
                    fill={selected ? 'var(--good)' : 'var(--surface)'}
                    strokeWidth="2"
                  />
                  <path
                    d={selected ? 'M-4 0l3 3 5-6' : 'M-4 0h8M0 -4v8'}
                    stroke={selected ? 'var(--surface)' : 'var(--primary)'}
                    fill="none"
                    strokeWidth="2"
                  />
                  <text
                    x={i === 2 || i === 4 ? 0 : left ? -14 : 14}
                    y={i === 2 ? 25 : i === 4 ? -14 : 5}
                    textAnchor={i === 2 || i === 4 ? 'middle' : left ? 'end' : 'start'}
                    fill={selected ? 'var(--good)' : 'var(--text)'}
                  >
                    {h.name}
                  </text>
                </g>
              )
            })}
        </svg>
        <footer>
          {mode === 2
            ? '点击地图 ＋ 选仓，✓ 取消 · 圆点为需求区，红色表示缺口'
            : '迪拜中心仓 · ' + (mode ? '全部配送中断' : '承接全部需求')}
          　连线仅示意服务关系
        </footer>
      </div>
      <aside className="surface">
        <h2>
          <Warehouse size={18} /> 迪拜杰贝阿里中心仓
        </h2>
        <p>地区冲突假设 · 完全停运 90 天 · 每日 {demand.toLocaleString()} 单</p>
        <header>
          <h2>
            {active?.name ?? '自选组合'} · {ids.length} 仓
          </h2>
          <button onClick={() => choose([])}>清空选仓</button>
        </header>
        <div className="mea-list">
          {hubs.map((h) => {
            const site = plan.sites.find((s) => s.name === h.name)
            return (
              <button key={h.name} aria-pressed={!!site} onClick={() => toggle(h.name)} title={h.risk}>
                <strong>
                  {site ? '✓ ' : '＋ '}
                  {h.name}
                </strong>
                <span>
                  {site?.load ?? 0} / {h.capacity} 单
                </span>
                <span>{h.days} 天</span>
                <span>${h.cost} 万</span>
              </button>
            )
          })}
        </div>
        <p>日承接量 / 容量　·　启用时间　·　90 天增量成本</p>
        <strong style={{ color: plan.gap ? 'var(--critical)' : 'var(--good)' }}>
          {plan.gap ? '未承接 ' + plan.gap + ' 单/日' : '全部需求已分配'}
        </strong>
        {plan.sites.map((s) => (
          <div className="mea-flow" key={s.name}>
            <b>{s.name}</b>　
            {plan.flows
              .filter((f) => f.from === s.name)
              .map((f) => f.to + ' ' + f.orders)
              .join(' · ') || '无分配'}
            <div>{s.risk}</div>
          </div>
        ))}
        {plan.gap > 0 && (
          <p>
            {markets
              .map((m, i) => (plan.remaining[i] ? m.name + ' ' + plan.remaining[i] : ''))
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </aside>
      <section className="surface">
        <header>
          <h2>重构方案对比</h2>
          <div>
            <button
              disabled={!!active || !ids.length}
              onClick={() => save([...saved, { name: '自选 ' + (saved.length + 1), ids }])}
            >
              ＋ 保留自选方案
            </button>
            <button disabled={exporting} onClick={download}>
              <ArrowDownToLine size={15} /> 导出当前试算
            </button>
          </div>
        </header>
        <table>
          <thead>
            <tr>
              {[
                '点击切换方案',
                '承接仓',
                '需求覆盖率',
                '72h 履约率',
                '平均配送',
                '增量成本',
                '全部启用',
                '最大单仓占比',
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const p = planNetwork(r.ids)
              return (
                <tr
                  key={r.name}
                  className={active === r || r.ids === ids ? 'current' : ''}
                  onClick={() => choose(r.ids)}
                >
                  <td>
                    <button>{r.name}</button>
                  </td>
                  <td>{r.ids.join('、') || '未选择'}</td>
                  <td>{percent(p.coverage)}</td>
                  <td>{percent(p.sla)}</td>
                  <td>{p.hours === null ? '—' : p.hours.toFixed(1) + ' h'}</td>
                  <td>${p.cost} 万</td>
                  <td>{p.days ? p.days + ' 天' : '—'}</td>
                  <td>{percent(p.share)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p>
          Mock
          试算按配送时间从短到长分配，受各仓容量限制。覆盖率与履约率按全部需求计算，平均时长和单仓占比仅计已承接订单。指标反映全部启用后表现，成本为各仓
          90 天增量费用之和（美元）。
        </p>
      </section>
    </div>
  )
}
