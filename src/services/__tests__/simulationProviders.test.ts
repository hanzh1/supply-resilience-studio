import { describe, expect, it, vi } from 'vitest'
import { createFileSource, readMirofishFiles } from '../../adapters/mirofish/files'
import { createSimulationServices } from '../../app/providers'
import { clientConfig } from '../../app/config'
import { lanes } from '../scenarioCatalog'
import { fixtureFiles } from './simulationFixture'

describe('simulation sources', () => {
  it('never switches a damaged static deployment to compiled data and supports retry', async () => {
    let broken = true
    const read = vi.fn(async (path: RequestInfo | URL) => {
      const role = String(path).split('/').at(-1)?.split('.')[0]
      if (role === 'snapshot' && broken) return new Response('{')
      if (role === 'snapshot' || role === 'graph' || role === 'evidence')
        return Response.json(fixtureFiles[role])
      return new Response('', { status: 404 })
    })
    const load = createFileSource(() => readMirofishFiles('/files', read))
    await expect(load()).rejects.toThrow('snapshot.json')
    broken = false
    const [first, second] = await Promise.all([load(), load()])
    expect(first).toBe(second)
    expect(first.impactReport).toBeNull()
    expect(read).toHaveBeenCalledTimes(10)
    expect(read.mock.calls.slice(5).map(([url]) => url)).toEqual([
      '/files/evidence.json',
      '/files/graph.json',
      '/files/snapshot.json',
      '/files/overlay.json',
      '/files/report.md',
    ])
  })

  it('relinks a loaded graph to the current lane catalog without touching the original graph', async () => {
    const services = createSimulationServices(
      { ...clientConfig, simulationGateway: undefined },
      async () => fixtureFiles,
    )
    const catalog = await services.loadCatalog()
    const graph = services.bindLanes(catalog.ontology, lanes)
    const edited = lanes.map((lane) => ({ ...lane, id: 'edited-' + lane.id }))
    const updated = services.bindLanes(graph, edited)
    expect(updated.nodes).toBe(graph.nodes)
    const ids = graph.edges.flatMap((edge) => edge.lanes)
    expect(ids.length).toBeGreaterThan(0)
    expect(updated.edges.flatMap((edge) => edge.lanes)).toEqual(ids.map((id) => 'edited-' + id))
  })

  it('uses gateway edge assignments and surfaces gateway errors without reading mock files', async () => {
    const read = vi.fn(async () => fixtureFiles)
    const services = createSimulationServices(
      { ...clientConfig, simulationGateway: '/gateway', catalogSource: 'gateway' },
      read,
    )
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ nodes: [], edges: [] }))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValue(new Response(null, { status: 502 }))
    vi.stubGlobal('fetch', fetch)
    try {
      const { ontology } = await services.loadCatalog()
      expect(services.bindLanes(ontology, lanes)).toBe(ontology)
      await expect(services.loadCatalog()).rejects.toThrow('HTTP 502')
      expect(read).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('can send a file catalog to a gateway without sending client-only context', async () => {
    const services = createSimulationServices(
      { ...clientConfig, simulationGateway: '/gateway', catalogSource: 'files' },
      async () => fixtureFiles,
    )
    const { ontology, personas } = await services.loadCatalog()
    const request = { events: [], personas: personas.slice(0, 1) }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ sessionId: 's1' }))
      .mockResolvedValueOnce(Response.json({ status: 'completed', result: { sessionId: 's1', rounds: [] } }))
    vi.stubGlobal('fetch', fetch)
    try {
      const result = await services.engine.runSimulation(request, { ontology, lanes })
      expect(result.sessionId).toBe('s1')
      expect(fetch.mock.calls[0][0]).toBe('/gateway/simulations')
      expect(fetch.mock.calls[0][1].body).toBe(JSON.stringify(request))
      expect(fetch.mock.calls[1][0]).toBe('/gateway/simulations/s1')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
