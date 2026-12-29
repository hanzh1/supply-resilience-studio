// Independent demo assumptions. Hours follow the market order below.
export const markets = [
  { name: '海湾', demand: 2500, x: 379, y: 58 },
  { name: '沙特', demand: 2700, x: 343, y: 158 },
  { name: '约旦及伊拉克', demand: 1300, x: 300, y: 30 },
  { name: '埃塞俄比亚', demand: 1100, x: 287, y: 270 },
  { name: '肯尼亚', demand: 1600, x: 295, y: 355 },
  { name: '坦桑尼亚', demand: 800, x: 250, y: 410 },
]
export const demand = markets.reduce((n, m) => n + m.demand, 0)
export const hubs = [
  {
    name: '马斯喀特',
    x: 484,
    y: 124,
    capacity: 9400,
    days: 7,
    cost: 42,
    hours: [24, 56, 76, 86, 103, 114],
    risk: '海湾陆运需跨境',
  },
  {
    name: '塞拉莱',
    x: 441,
    y: 190,
    capacity: 11000,
    days: 14,
    cost: 56,
    hours: [48, 58, 81, 52, 63, 78],
    risk: '海运入仓可绕开霍尔木兹',
  },
  {
    name: '利雅得',
    x: 367,
    y: 113,
    capacity: 7000,
    days: 12,
    cost: 44,
    hours: [38, 20, 52, 99, 110, 126],
    risk: '经达曼补给依赖霍尔木兹',
  },
  {
    name: '吉达',
    x: 292,
    y: 145,
    capacity: 4000,
    days: 35,
    cost: 50,
    hours: [55, 18, 40, 66, 87, 96],
    risk: '亚洲海运经曼德海峡',
  },
  {
    name: '达曼',
    x: 401,
    y: 96,
    capacity: 5500,
    days: 10,
    cost: 39,
    hours: [22, 30, 60, 112, 120, 128],
    risk: '海运依赖霍尔木兹',
  },
  {
    name: '蒙巴萨',
    x: 297,
    y: 400,
    capacity: 4700,
    days: 16,
    cost: 36,
    hours: [106, 110, 124, 62, 30, 32],
    risk: '东非沿海补给',
  },
  {
    name: '内罗毕',
    x: 268,
    y: 373,
    capacity: 4000,
    days: 21,
    cost: 34,
    hours: [108, 102, 130, 45, 16, 38],
    risk: '依赖蒙巴萨港陆运',
  },
  {
    name: '苏伊士',
    x: 225,
    y: 60,
    capacity: 5000,
    days: 23,
    cost: 48,
    hours: [87, 71, 34, 90, 118, 132],
    risk: '亚洲海运经曼德海峡',
  },
]
export const presets = [
  { name: 'A · 就近替代', ids: ['马斯喀特'] },
  { name: 'B · 中心迁移', ids: ['塞拉莱'] },
  { name: 'C · 双中心', ids: ['利雅得', '内罗毕'] },
  { name: 'D · 多节点', ids: ['马斯喀特', '吉达', '内罗毕'] },
]
export function planNetwork(ids: string[]) {
  const sites = hubs.filter((h) => ids.includes(h.name)).map((h) => ({ ...h, load: 0 }))
  const remaining = markets.map((m) => m.demand)
  const flows = []
  const options = sites
    .flatMap((site) => markets.map((market, i) => ({ site, market, i, hours: site.hours[i] })))
    .sort((a, b) => a.hours - b.hours)
  for (const { site, market, i, hours } of options) {
    const orders = Math.min(remaining[i], site.capacity - site.load)
    if (!orders) continue
    remaining[i] -= orders
    site.load += orders
    flows.push({ from: site.name, to: market.name, hours, orders })
  }
  const gap = remaining.reduce((a, b) => a + b, 0)
  const served = demand - gap
  return {
    sites,
    flows,
    gap,
    remaining,
    coverage: (served / demand) * 100,
    sla: (flows.reduce((n, f) => n + (f.hours <= 72 ? f.orders : 0), 0) / demand) * 100,
    hours: served ? flows.reduce((n, f) => n + f.orders * f.hours, 0) / served : null,
    cost: sites.reduce((n, s) => n + s.cost, 0),
    days: Math.max(0, ...sites.map((s) => s.days)),
    share: served ? (Math.max(...sites.map((s) => s.load)) / served) * 100 : null,
  }
}
