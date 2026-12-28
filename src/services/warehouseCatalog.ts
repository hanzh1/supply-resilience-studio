import type { OntologyGraph, OntologyNode, WarehouseBaseline } from '../types'
import { anchors } from './scenarioCatalog'

const valid = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

// Keep quantities and demand on the same set of SKUs. Node demand can cover more products.
export function warehouseStocks(graph?: OntologyGraph | null) {
  const totals = new Map<string, { stock: number; safety: number; demand: number }>()
  for (const edge of graph?.edges ?? []) {
    if (edge.type !== 'STOCKS') continue
    const { on_hand, safety_stock, weekly_demand } = edge.props ?? {}
    if (!valid(on_hand) || !valid(safety_stock) || !valid(weekly_demand) || !weekly_demand) continue
    const row = totals.get(edge.source) ?? { stock: 0, safety: 0, demand: 0 }
    row.stock += on_hand
    row.safety += safety_stock
    row.demand += weekly_demand
    totals.set(edge.source, row)
  }
  const result = new Map<string, { dos: number; safetyStock: number; weeklyDemand: number }>()
  for (const node of graph?.nodes ?? []) {
    const row = totals.get(node.id)
    if (!row || node.type !== 'warehouse') continue
    const days = (quantity: number) => Math.round(70 * quantity / row.demand) / 10
    result.set(node.id, { dos: days(row.stock), safetyStock: days(row.safety), weeklyDemand: row.demand })
  }
  return result
}

// Entity IDs identify warehouses. A city or port only locates them and scopes strategies.
export function planningWarehouses(graph?: OntologyGraph | null) {
  const stocks = warehouseStocks(graph)
  const rows: Array<WarehouseBaseline & { name: OntologyNode['name'] }> = []
  for (const node of graph?.nodes ?? []) {
    const anchor = node.inventoryAnchor
    const days = stocks.get(node.id)
    if (!days || !anchor || anchors[anchor]?.lon == null || anchors[anchor]?.lat == null) continue
    rows.push({ id: node.id, name: node.name, anchor, ...days, dailyOutbound: days.weeklyDemand / 7 })
  }
  return rows
}
