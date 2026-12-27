import type { Language } from '../types'
import type { GraphNode, NamedNode, WorldGeometry } from '../map/types'
import type { PrecomputedLaneRoute, MultimodalProvider } from '../contracts/routing'
import { routerApi } from '../adapters/router'

export type { PrecomputedLaneRoute, MultimodalProvider } from '../contracts/routing'

const resources = new Map<string, Promise<unknown>>()
function asset<T>(path: string): Promise<T> {
  if (!resources.has(path)) {
    resources.set(path, fetch(`${import.meta.env.BASE_URL}data/${path}`).then(response => {
      if (!response.ok) throw new Error(`${path} (HTTP ${response.status})`)
      return response.json()
    }).catch(error => {
      resources.delete(path)
      throw error
    }))
  }
  return resources.get(path) as Promise<T>
}

export function nodeName(node: NamedNode, lang: Language) {
  return (lang === 'zh' ? node.name_zh || node.name_en : node.name_en || node.name_zh) || node.id
}
export function nodeIdMap(nodes: GraphNode[]) {
  const toReference = new Map<string, string>()
  const toRouter = new Map<string, string>()
  for (const node of nodes) {
    toRouter.set(node.id, node.id)
    toReference.set(node.id, node.refId ?? node.id)
  }
  for (const node of nodes) {
    for (const id of [node.refId, ...node.refIds ?? [], ...node.legacyIds ?? []]) {
      if (id && !toRouter.has(id)) toRouter.set(id, node.id)
    }
  }
  return {
    router: (id: string) => toRouter.get(id) ?? id,
    reference: (id: string) => toReference.get(toRouter.get(id) ?? id) ?? id,
  }
}

export const multimodalDataService: MultimodalProvider = {
  world: () => asset<WorldGeometry>('country-shapes.json').catch(() => asset<WorldGeometry>('countries.geojson')),
  nodes: () => asset<{ nodes: GraphNode[] }>('graph/nodes.json').then(catalog => catalog.nodes),
  laneGeometries: () => asset<Record<string, PrecomputedLaneRoute>>('lane-geometries.json'),
  layer: layer => asset(`graph/links-${layer}.json`),
  ...routerApi,
}
