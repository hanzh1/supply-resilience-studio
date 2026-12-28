import type { Anchor, Channel, Mode } from '../types'
import type { MirofishEvidenceItem } from '../types/mirofish'
import { inferNodeAnchors } from './nodeAnchors'

interface EventGraph {
  nodes: { id: string; type: string; props?: object }[]
  edges: { from: string; to: string; type: string }[]
}

const aliases: Record<string, string[]> = {
  'chokepoint:strait-of-hormuz': ['霍尔木兹', 'Hormuz'],
  'chokepoint:bab-el-mandeb': ['曼德海峡', 'Bab el-Mandeb', 'Bab al-Mandab'],
  'chokepoint:suez-canal': ['苏伊士', 'Suez'],
  'airspace:middle-east': ['中东 FIR', '中东FIR', '中东主要 FIR', '中东主要FIR', 'Middle East FIR'],
}
const unique = (ids: string[]) => [...new Set(ids)]
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[-\s]+/g, ' ')
    .replace(/([一-龥]) +(?=[一-龥])/g, '$1')
const closed =
  /封锁|封航|禁止通行|禁航|关闭|强制绕飞|必须绕飞|需绕飞|禁止飞越|全面停航|closed|blockade|mandatory diversion/i
const uncertain =
  /封锁风险|关闭风险|封锁威胁|面临|或将|恐将|拟封|疑似|风险升高|risk of|could close|没有|不会|并未|尚未|无需|不需|未封|未关闭|未被|未发生|不受|并非|取消|解除|恢复|可能|预计|计划|假设|一旦|如果|传闻|辟谣|reopen|not closed|may close|no blockade|not blocked/i
const warning =
  /通行风险|窗口收紧|通行受限|保费上涨|保险.*上调|战争险|风险升级|避让通告|评估绕航|暂停通行|暂停航行|暂停停靠|risk rises|restricted transit/i

const disruption = /拥堵|排队|积压|滞留|延误|拥塞|候泊|作业受阻|congestion|delays?/i
const diversion = /改绕|改道经|改道至|改经|绕行|改靠|备选|替代|备用|alternative port/i
const suspension = /暂停(?:途经|经过|经由|通过|穿越|停靠|过|经)|停止(?:途经|经过|经由|通过|穿越)|避开|绕开/

export function createEventMatcher(graph: EventGraph, catalog: Record<string, Anchor>) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]))
  const byNode = new Map(graph.nodes.map((node) => [node.id, inferNodeAnchors(node, catalog)]))
  const dictionary = Object.values(catalog)
    .filter((a) => ['chokepoint', 'airspace', 'airport', 'port'].includes(a.kind))
    .map((a) => ({
      id: a.id,
      names: [a.name.zh, a.name.en, ...(aliases[a.id] ?? [])]
        .filter((name) => name && name.length >= 2)
        .map(normalize),
    }))
  function mentions(text: string) {
    const key = normalize(text)
    const latin = ' ' + key.replace(/[^a-z0-9]+/g, ' ') + ' '
    return dictionary
      .filter((entry) =>
        entry.names.some((name) =>
          /^[a-z0-9 ]+$/.test(name) ? latin.includes(' ' + name + ' ') : key.includes(name),
        ),
      )
      .map((entry) => entry.id)
  }
  function adjacentPorts(id: string) {
    return graph.edges.flatMap((edge) => {
      if (!['SUPPLIES', 'DEPENDS_ON', 'OPERATED_BY', 'CONTRACTS'].includes(edge.type)) return []
      const other = edge.from === id ? edge.to : edge.to === id ? edge.from : undefined
      return other ? (byNode.get(other) ?? []).filter((a) => /^(port|airport):/.test(a)) : []
    })
  }

  return (item: MirofishEvidenceItem) => {
    const text = item.title + '。' + item.summary
    const adverse = item.impact.direction === 'negative'
    const demand = item.impact.demand_delta_pct != null || /补货需求|需求增长|demand growth/i.test(text)
    const entities = (item.applies_to?.entity_ids ?? []).filter((id) => nodes.has(id))
    const direct = entities.flatMap((id) => byNode.get(id) ?? [])
    // Expand one hop only when no port is identified directly. A shared carrier can serve unrelated ports.
    const related = direct.length ? direct : entities.flatMap(adjacentPorts)
    const clauses = text
      .split(/[。；，！!?;,.\n]|但|而非/)
      .filter((part) => !/恢复通行|解除封锁/.test(part))
      // Keep the original passage even when the diversion follows without punctuation.
      .map((part) => part.split(diversion, 1)[0])
    const hits = clauses.map((part) => ({ part, ids: mentions(part) }))
    const locations = unique(hits.flatMap((hit) => hit.ids))
    const air = locations.some((id) => id.startsWith('airspace:')) || /空域|空运|全货机|airspace/i.test(text)
    const sea =
      locations.some((id) => id.startsWith('chokepoint:')) ||
      /船舶|商船|海运|航次|海峡|运河|maritime/i.test(text)
    const weather = /台风|风暴|暴雨|飓风|typhoon|hurricane/i.test(text)
    const channel: Channel = demand ? 'market' : weather ? 'weather' : sea ? 'maritime' : 'policy'
    const modes: Mode[] | undefined =
      demand || air === sea ? undefined : air ? ['air', 'sea-air'] : ['sea', 'sea-land', 'sea-air']
    const matched = unique([
      ...locations,
      ...related.filter((id) => air === sea || !(air ? id.startsWith('port:') : id.startsWith('airport:'))),
    ])
    const primary = matched.map((id) => catalog[id]).find((a) => a?.lon != null && a.lat != null)
    const avoidance = new Set<string>()
    const suggestions = new Set<string>()
    const manual = new Set<string>()
    // Only textual evidence can create avoidance options. Graph neighbors inform exposure.
    if (adverse && !demand) {
      for (const { part, ids } of hits) {
        if (uncertain.test(part)) {
          if (/封锁风险|关闭风险|封锁威胁|risk of/i.test(part)) ids.forEach((id) => suggestions.add(id))
          continue
        }
        const action = suspension.exec(part)
        if (action && !closed.test(part)) {
          // “暂停经 X 的 Y 航次” names the passage X and the service Y.
          const passage = part.slice(action.index + action[0].length).split(/的|航次|航线/)[0]
          const passages = mentions(passage)
          if (passages.length) {
            passages.forEach(id => suggestions.add(id))
            continue
          }
        }
        for (const id of ids) {
          if (closed.test(part)) avoidance.add(id)
          else if (warning.test(part)) suggestions.add(id)
          else if (disruption.test(part)) manual.add(id)
        }
      }
    }
    return {
      primary,
      channel,
      modes,
      targets: adverse && !demand ? matched : [],
      entityIds: entities,
      avoidance: [...avoidance],
      manualAvoidance: [...manual].filter((id) => !avoidance.has(id) && !suggestions.has(id)),
      suggestions: [...suggestions].filter((id) => !avoidance.has(id)),
    }
  }
}
