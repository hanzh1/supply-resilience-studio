import type { NodeStrategy, WarehouseBaseline } from '../types'

const roundTo = (value: number, places = 1) => Number(value.toFixed(places))

export function evaluateResilience(
  warehouses: WarehouseBaseline[],
  strategies: NodeStrategy[],
  strategyIds: string[],
  dos: Record<string, number>,
  disruptionDelay: number,
) {
  const active = strategies.filter((strategy) => strategyIds.includes(strategy.id))
  const sum = (key: 'resilience' | 'delay' | 'quarterlyCost' | 'investment') =>
    active.reduce((total, strategy) => total + strategy[key], 0)
  const before = Object.fromEntries(warehouses.map((w) => [w.id, dos[w.id] ?? w.dos]))
  const after = Object.fromEntries(
    warehouses.map((w) => [
      w.id,
      roundTo(before[w.id] + active.reduce((total, strategy) => total + (strategy.coverage[w.anchor] ?? 0), 0)),
    ]),
  )
  const risk = (values: Record<string, number>) =>
    warehouses.reduce(
      (total, w) => total + Math.max(0, w.safetyStock + 3 - values[w.id]) * w.dailyOutbound,
      0,
    )
  const remaining = risk(after)
  const original = risk(before)
  const score = Math.max(40, Math.round(79 - disruptionDelay * 3.2))
  const delay = roundTo(Math.min(disruptionDelay, sum('delay')))
  const cost = sum('quarterlyCost')
  const net = (original - remaining) * 20 + delay * 108000 - cost
  const sla = Math.max(65, roundTo(99 - disruptionDelay * 1.35))
  return {
    before,
    after,
    score,
    afterScore: Math.min(99, score + sum('resilience')),
    delay,
    stockout: original ? Math.max(-85, Math.round(((remaining - original) / original) * 100)) : 0,
    sla,
    afterSla: Math.min(99.5, roundTo(sla + delay * 1.23)),
    roi: cost ? Math.round((net / cost) * 100) : 0,
    payback: net > 0 ? roundTo((sum('investment') / net) * 3) : null,
    quarterlyNet: Math.round(net),
  }
}
