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
  const ids = new Set([...evidence.items, ...(embedded?.items ?? [])].map((item) => item.evidence_id))
  for (const profile of snapshot.profiles) {
    if (!nodes.has(profile.node_id))
      throw new Error(`MiroFish snapshot references missing node: ${profile.node_id}`)
    for (const ref of profile.evidence_refs ?? []) {
      const id = stripEvidencePrefix(ref, embedded?.sha256)
      if (!ids.has(id)) throw new Error(`MiroFish snapshot references missing evidence: ${ref}`)
    }
  }
}
