import { expect, it } from 'vitest'
import type { Coordinates } from '../../types'
import { countPathsByLeg } from '../legUsage'

it('counts distinct paths sharing a complete directed leg within the filter', () => {
  const geometry: Coordinates[] = [[1, 2], [3, 4], [5, 6]]
  const first = { geometry }
  const second = { geometry: [...geometry] }
  const reverse = { geometry: [...geometry].reverse() }
  const partial = { geometry: geometry.slice(1) }
  const sea = { legs: [first, { geometry }, reverse, partial] }
  const air = { legs: [second] }
  const usage = countPathsByLeg([sea, air])
  expect(usage.get(first)).toBe(2)
  expect(usage.get(second)).toBe(2)
  expect(usage.get(reverse)).toBe(1)
  expect(usage.get(partial)).toBe(1)
  expect(countPathsByLeg([sea]).get(first)).toBe(1)
})

it('excludes schematic distribution arrows even when they match a route geometry', () => {
  const geometry: Coordinates[] = [[1, 2], [3, 4]]
  const road = { geometry }
  const arrows = [{ geometry, schematicArrow: true }, { geometry, kind: 'distribution' }]
  const usage = countPathsByLeg([
    { legs: [road] },
    { legs: arrows },
  ])
  expect(usage.size).toBe(1)
  expect(usage.get(road)).toBe(1)
})
