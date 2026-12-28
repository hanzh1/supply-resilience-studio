export const mirofishFiles = {
  evidence: 'evidence.json',
  graph: 'graph.json',
  snapshot: 'snapshot.json',
  overlay: 'overlay.json',
  report: 'report.md',
}

/** @param {string} ref */
export function stripEvidencePrefix(ref, packageSha256 = '') {
  if (!packageSha256) return ref
  const prefix = `embedded_${packageSha256.slice(0, 20)}_`
  return ref.startsWith(prefix) ? ref.slice(prefix.length) : ref
}

// Used at sync time and again after a static deployment replaces the JSON files.
export function validateDataset({ evidence, graph, snapshot }) {
  if (!Array.isArray(evidence?.items)) throw new Error('Invalid MiroFish evidence.json')
  if (!Array.isArray(graph?.graph?.nodes) || !Array.isArray(graph.graph.edges) || !graph.ontology)
    throw new Error('Invalid MiroFish graph.json')
  if (!Array.isArray(snapshot?.profiles) || !snapshot.snapshot_id || !snapshot.graph_fingerprint)
    throw new Error('Invalid MiroFish snapshot.json')
  const nodes = new Set(graph.graph.nodes.map((node) => node.id))
  const embedded = graph.profile_evidence_package
  const ids = new Set()
  for (const item of evidence.items) {
    if (
      !item?.evidence_id ||
      ids.has(item.evidence_id) ||
      !item.title ||
      !item.source_ref ||
      !item.summary ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.event_date) ||
      !['low', 'medium', 'high'].includes(item.impact?.severity) ||
      !['negative', 'positive', 'neutral'].includes(item.impact?.direction)
    )
      throw new Error('Invalid or duplicate evidence.json item: ' + item?.evidence_id)
    ids.add(item.evidence_id)
  }
  for (const profile of snapshot.profiles) {
    if (!nodes.has(profile.node_id))
      throw new Error(`MiroFish snapshot references missing node: ${profile.node_id}`)
    for (const ref of profile.evidence_refs ?? []) {
      const id = stripEvidencePrefix(ref, embedded?.sha256)
      if (!ids.has(id)) throw new Error(`MiroFish snapshot references missing evidence: ${ref}`)
    }
  }
}

// Keep only the graph fields used to locate events in the initial feed.
export function projectEventGraph(graph) {
  return {
    nodes: graph.nodes.map(({ id, type, props = {} }) => ({
      id,
      type,
      props: Object.fromEntries(
        ['name', 'source_id', 'code', 'hub_code', 'warehouse_code', 'legacy_ids'].map((key) => [
          key,
          props?.[key],
        ]),
      ),
    })),
    edges: graph.edges.map(({ from, to, type }) => ({ from, to, type })),
  }
}
