import { expect, it } from 'vitest'
import { createEventMatcher } from '../eventMatcher'
import { buildRecentNewsEvents } from '../newsSnapshotService'
import { anchors, lanes, hormuz, fir, mandeb, suez } from '../scenarioCatalog'
import { fixtureFiles } from './simulationFixture'

const match = createEventMatcher(fixtureFiles.graph.graph, anchors)
const item = fixtureFiles.evidence.items[0]
const record = (title: string, ids: string[] = []) => ({
  ...item, evidence_id: 'arbitrary-id', title, summary: '测试', applies_to: { entity_ids: ids, entity_types: [] },
})

it('links by codes and one-hop services without an overlay or a known event ID', () => {
  for (const id of ['PORT_JEA', 'LSP_SEA_MAIN']) {
    const result = match(record('口岸拥堵', [id]))
    expect(result.targets).toContain('port:AEJEA')
    expect(result.avoidance).toEqual([])
  }
})

it('separates an advisory, alternatives, and a confirmed closure', () => {
  const [gulf, redSea, air, positive, demand] = fixtureFiles.evidence.items.map(match)
  expect(gulf.suggestions).toContain(hormuz)
  expect(gulf.avoidance).toEqual([])
  expect(gulf.targets).not.toContain('port:AEFJR')
  expect(redSea.suggestions).toEqual(expect.arrayContaining([mandeb, suez]))
  expect(air.suggestions).toContain(fir)
  expect(air.modes).toContain('air')
  expect(positive.targets).toEqual([])
  expect(demand.channel).toBe('market')
  expect(match(record('Hormuz closed, Suez Canal not closed')).avoidance).toEqual([hormuz])
  expect(match(record('中东空域强制绕飞')).avoidance).toEqual([fir])
  expect(match(record('霍尔木兹海峡可能封锁')).avoidance).toEqual([])
  expect(match(record('霍尔木兹海峡未封锁')).avoidance).toEqual([])
  expect(match(record('霍尔木兹海峡封锁风险上升'))).toMatchObject({ avoidance: [], suggestions: [hormuz] })
  expect(match(record('霍尔木兹海峡已禁止通行')).avoidance).toEqual([hormuz])
})

it('keeps unknown events visible without inventing exposure', () => {
  const [unknown, blocked] = buildRecentNewsEvents(lanes, [record('未知地区延误'), record('霍尔木兹海峡封锁')])
  expect(unknown).toMatchObject({ mapped: false, lanes: [], avoidance: [], anchors: [] })
  expect(blocked).toMatchObject({ mapped: true, avoidance: [hormuz] })
  expect(blocked.lanes.length).toBeGreaterThan(0)
})

it.each([84, 85])('keeps advice optional at score %i', score => {
  const factor = (value: number) => ({ value, rationale: { zh: '测试', en: 'test' } })
  const [event] = buildRecentNewsEvents(lanes, [record('霍尔木兹海峡通行风险升级', ['PORT_JEA'])], () => ({
    C_event: factor(1), T: factor(score / 90), E: factor(1),
  }))
  expect(event.score).toBe(score)
  expect(event.avoidance).toEqual([])
  expect(event.suggestions).toEqual([hormuz])
})

it('records primaryAnchor on positive and demand events without adding negative anchor exposure', () => {
  const built = buildRecentNewsEvents(lanes, fixtureFiles.evidence.items)
  const positive = built.find(e => e.id === 'EV_DUBAI_04')
  const demand = built.find(e => e.id === 'EV_DUBAI_05')
  expect(positive).toMatchObject({
    mapped: true,
    primaryAnchor: 'port:AEFJR',
    anchors: [],
    score: 0,
  })
  expect(demand).toMatchObject({
    mapped: true,
    primaryAnchor: 'port:CNYTN',
    anchors: [],
  })
})

it('offers manual avoidance only for directly reported disruptions', () => {
  const [event, linked, positive] = buildRecentNewsEvents(lanes, [
    record('霍尔木兹海峡关闭，吉达港拥堵，杰贝阿里港排队', ['PORT_JEA']),
    record('口岸拥堵', ['PORT_JEA']),
    fixtureFiles.evidence.items[3],
  ])
  expect(event.avoidance).toEqual([hormuz])
  expect(event.manualAvoidance?.sort()).toEqual(['port:AEJEA', 'port:SAJED'])
  expect(linked.anchors).toContain('port:AEJEA')
  expect(linked.manualAvoidance).toEqual([])
  expect(linked.avoidance).toEqual([])
  expect(positive.manualAvoidance).toEqual([])
})

it('suggests only the suspended passage while keeping network exposure separate', () => {
  const entities = ['LSP_MSK', 'LSP_CMA', 'WH_EG_CAI', 'WH_ZA_JNB']
  const news = {
    ...record('航司暂停过曼德海峡，改绕好望角', entities),
    summary: '3 月 1 日马士基暂停经曼德海峡的苏伊士航次，两条航线改绕好望角；赫伯罗特、达飞也相继改道。',
  }
  // Synthetic edges exercise the six reported neighbors without requiring intranet data.
  const ports = ['TRMER', 'OMSLL', 'AEJEA', 'SAJED', 'EGALY', 'ZADUR']
  const withGraph = createEventMatcher({
    nodes: [
      ...entities.map(id => ({ id, type: 'entity' })),
      ...ports.map(code => ({ id: code, type: 'port', props: { code } })),
    ],
    edges: ports.map((to, index) => ({ from: entities[index % entities.length], to, type: 'DEPENDS_ON' })),
  }, anchors)
  const result = withGraph(news)
  expect(result.entityIds).toEqual(entities)
  expect(result.targets).toEqual(expect.arrayContaining([mandeb, suez, ...ports.map(code => 'port:' + code)]))
  expect(result.targets).not.toContain('chokepoint:cape-of-good-hope')
  const options = { avoidance: [], suggestions: [mandeb], manualAvoidance: [] }
  expect(result).toMatchObject(options)
  expect(withGraph({ ...news, title: '' })).toMatchObject(options)
  expect(withGraph(record('航司暂停经曼德海峡并主动绕行好望角'))).toMatchObject(options)
  expect(withGraph(record('曼德海峡关闭后改绕好望角'))).toMatchObject({
    avoidance: [mandeb], suggestions: [], manualAvoidance: [],
  })
  expect(buildRecentNewsEvents(lanes, [news])[0]).toMatchObject(options)
})
