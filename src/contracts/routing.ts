import type {
  CompareData,
  GraphLayer,
  GraphLayers,
  GraphNode,
  RouteModelParams,
  RouteQuery,
  RoutesData,
  WorldGeometry,
} from '../map/types'
import type { MapRoute } from '../map/canvas-renderer'

export type PrecomputedLaneRoute = Pick<
  MapRoute,
  'mode' | 'legs' | 'nodeSequence' | 'waypoints' | 'metrics' | 'chokepoints'
>

export interface MultimodalProvider {
  world(): Promise<WorldGeometry>
  nodes(): Promise<GraphNode[]>
  laneGeometries(): Promise<Record<string, PrecomputedLaneRoute>>
  searchNodes(query: string, options: NodeSearchOptions, signal: AbortSignal): Promise<GraphNode[]>
  layer<K extends GraphLayer>(layer: K): Promise<GraphLayers[K]>
  params(): Promise<RouteModelParams>
  routes(query: RouteQuery): Promise<RoutesData>
  compare(query: RouteQuery): Promise<CompareData>
}

interface NodeSearchOptions {
  endpoint?: boolean
  type?: string
}
