import type { Anchor, OntologyGraph, ReferenceLane } from '../types'
import type { MarketHistory, Quote, Topic } from '../contracts/predictions'
import { topics } from '../contracts/predictions'

const names: Record<Topic, RegExp> = {
  hormuz: /霍尔木兹|霍爾木茲|\bhormuz\b/i,
  mandeb: /曼德海峡|曼德海峽|\bmandeb\b/i,
  suez: /苏伊士运河|蘇伊士運河|\bsuez canal\b/i,
  malacca: /马六甲|麻六甲|\bmalacca\b/i,
  iran: /伊朗空域|iran(?:ian)? airspace|tehran fir|airspace (iran|ir)\b/i,
  saudi: /沙特空域|沙特阿拉伯空域|saudi(?: arabian?)? airspace|airspace (saudi|sa)\b/i,
  israel: /以色列空域|israeli? airspace|airspace (israel|il)\b/i,
}
export function matchTopic(
  topic: Topic,
  graph: OntologyGraph | null,
  lanes: ReferenceLane[],
  anchors: Record<string, Anchor>,
) {
  const mode = topic === 'iran' || topic === 'saudi' || topic === 'israel' ? 'air' : 'sea'
  const matches = (value: string) => names[topic].test(value.replace(/[-_:]+/g, ' '))
  const ids = new Set(
    Object.values(anchors)
      .filter((a) => matches(a.id + ' ' + a.name.zh + ' ' + a.name.en))
      .map((a) => a.id),
  )
  const nodes =
    graph?.nodes.filter(
      (n) => n.anchors.some((a) => ids.has(a) || matches(a)) || matches(n.name.zh + ' ' + n.name.en),
    ) ?? []
  const nodeIds = new Set(nodes.map((n) => n.id))
  for (const n of nodes)
    for (const a of n.anchors)
      if (a.startsWith(mode === 'sea' ? 'chokepoint:' : 'airspace:') && a !== 'airspace:middle-east') ids.add(a)
  const related = new Set(
    graph?.edges.filter((e) => nodeIds.has(e.source) || nodeIds.has(e.target)).flatMap((e) => e.lanes),
  )
  const links = lanes.flatMap((lane) => {
    const route = lane.modes[mode]
    if (!route) return []
    const hit = (id: string) => ids.has(id) || matches(id)
    const exposure = Object.entries(route.anchor_exposure).find(([id]) => hit(id))?.[1]
    const paths = route.paths.filter((path) => path.anchors.some(hit))
    if (!exposure && !paths.length && !related.has(lane.id)) return []
    const label = exposure
      ? { must: '必经', main: '主路径', shared: '共享', alt_only: '仅备选' }[exposure]
      : paths.length
        ? '路径关联'
        : '图谱关联'
    return [{ id: lane.id, mode, label, paths: paths.map((path) => path.id), exposure }]
  })
  return { nodes, links }
}
export function midpoint(q: Quote) {
  return q.bid !== null && q.ask !== null && q.bid > 0 && q.ask < 1 && q.bid <= q.ask ? (q.bid + q.ask) / 2 : null
}
export function groupQuotes(quotes: Quote[]) {
  const groups = new Map<string, Quote[]>()
  for (const q of quotes) {
    const key = [q.topic, q.signal, q.signal === 'weekly' ? q.window : ''].join('/')
    const list = groups.get(key) ?? []
    list.push(q)
    groups.set(key, list)
  }
  const order = Object.keys(topics)
  return [...groups]
    .map(([key, list]) => {
      list.sort(
        (a, b) =>
          a.platform.localeCompare(b.platform) ||
          (a.signal === 'weekly'
            ? Number(a.condition.match(/\d+/)?.[0]) - Number(b.condition.match(/\d+/)?.[0])
            : a.window.localeCompare(b.window)),
      )
      const { topic, signal, window } = list[0]
      return { key, topic, signal, window, list }
    })
    .sort(
      (a, b) =>
        Number(b.signal === 'weekly') - Number(a.signal === 'weekly') ||
        order.indexOf(a.topic) - order.indexOf(b.topic) ||
        a.key.localeCompare(b.key),
    )
}

export function marketPathMatches(
  link: ReturnType<typeof matchTopic>['links'][number],
  route: { catalogPathId?: string; routeRole?: string },
) {
  if (route.catalogPathId && link.paths.length) return link.paths.includes(route.catalogPathId)
  if (link.exposure === 'alt_only') return route.routeRole === 'alternate' || route.routeRole === 'secondary_alternate'
  if (link.exposure === 'main') return route.routeRole === 'primary'
  return true
}

// Compare hourly records from the same contract. Never substitute a shorter interval.
export function dailyTrend(data: MarketHistory) {
  const hour = 3600
  const end = Math.floor(data.end / hour) * hour
  const start = end - 24 * hour
  const points = data.points.filter((p) => p.time >= start && p.time <= end)
  const first = points.find((p) => p.time === start)
  const last = points.find((p) => p.time === end)
  const change = first && last ? Number(((last.value - first.value) * 100).toFixed(2)) : null
  return { points, start, end, change }
}
