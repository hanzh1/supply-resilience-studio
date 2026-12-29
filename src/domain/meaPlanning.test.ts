import { expect, it } from 'vitest'
import { hubs, markets, planNetwork, presets, demand } from './meaPlanning'

it('balances each market and respects capacity for all 256 warehouse combinations', () => {
  for (let mask = 0; mask < 256; mask++) {
    const ids = hubs.filter((_, i) => mask & (1 << i)).map((h) => h.name)
    const p = planNetwork(ids)
    expect(planNetwork(ids.reverse())).toEqual(p)
    expect(p.sla).toBeLessThanOrEqual(p.coverage)
    expect(p.sites.every((s) => s.load <= s.capacity)).toBe(true)
    expect(p.sites.reduce((n, s) => n + s.load, p.gap)).toBe(demand)
    markets.forEach((m, i) =>
      expect(p.flows.filter((f) => f.to === m.name).reduce((n, f) => n + f.orders, p.remaining[i])).toBe(
        m.demand,
      ),
    )
  }
})
it('distinguishes failed, partial and dual center scenarios', () => {
  expect(planNetwork([])).toMatchObject({ gap: 10000, hours: null, share: null })
  expect(planNetwork(presets[0].ids).gap).toBe(600)
  expect(planNetwork(presets[2].ids)).toMatchObject({ gap: 0, share: 65, cost: 78, days: 21 })
})
