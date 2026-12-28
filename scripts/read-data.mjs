import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { mirofishFiles, validateDataset } from '../src/contracts/mirofishDataset.mjs'

// Both doctor and data:sync validate the exact file selected for each role.
export function readBusinessFile(role, path) {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    if (role === 'scenario') {
      const fields = ['avoidanceIds', 'topLanes', 'strategies']
      for (const field of fields) {
        if (!Array.isArray(value?.[field])) throw new Error(`expected an array at ${field}`)
      }
    } else if (!Array.isArray(value)) {
      throw new Error('expected an array')
    }
    return value
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error.message}`)
  }
}

export function readMirofishInputs(dir) {
  function read(role, optional = false) {
    const path = join(dir, mirofishFiles[role])
    try {
      const content = readFileSync(path, 'utf8')
      return role === 'report' ? content : JSON.parse(content)
    } catch (error) {
      if (optional && error.code === 'ENOENT') return null
      throw new Error(`Cannot read ${path}: ${error.message}`)
    }
  }

  const input = {
    evidence: read('evidence'),
    graph: read('graph'),
    snapshot: read('snapshot'),
    overlay: read('overlay', true),
    report: read('report', true),
  }
  validateDataset(input)
  return input
}

function classify(value) {
  if (Array.isArray(value?.profiles) && value.snapshot_id && value.graph_fingerprint) return 'snapshot'
  if (Array.isArray(value?.graph?.nodes) && Array.isArray(value.graph.edges) && value.ontology) return 'graph'
  if (Array.isArray(value?.items)) return 'evidence'
}

export function resolveMirofishInputs(dir, source) {
  if (source === 'mock') return { input: readMirofishInputs(dir), files: mirofishFiles }

  const candidates = { evidence: [], graph: [], snapshot: [] }
  const files = { overlay: null, report: null }
  const entries = readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) => (entry.isFile() || entry.isSymbolicLink()) && /\.json$|report.*\.md$/i.test(entry.name),
    )
    .map(({ name }) => ({ name, time: statSync(join(dir, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time || a.name.localeCompare(b.name))

  for (const { name } of entries) {
    if (/\.md$/i.test(name)) {
      files.report ??= name
      continue
    }
    if (/^(studio-)?overlay\.json$/i.test(name)) {
      files.overlay ??= name
      continue
    }
    const value = readJson(join(dir, name))
    const role = classify(value)
    if (role) candidates[role].push({ name, value })
  }
  for (const [role, list] of Object.entries(candidates)) {
    if (!list.length)
      throw new Error(`Missing MiroFish ${role} in ${dir} (expected structure of ${mirofishFiles[role]})`)
  }

  const overlay = files.overlay && readJson(join(dir, files.overlay))
  const report = files.report && readFileSync(join(dir, files.report), 'utf8')
  let firstError
  for (const snapshot of candidates.snapshot) {
    for (const graph of candidates.graph) {
      for (const evidence of candidates.evidence) {
        const input = {
          snapshot: snapshot.value,
          graph: graph.value,
          evidence: evidence.value,
          overlay,
          report,
        }
        try {
          const fingerprint = graph.value.graph_fingerprint ?? graph.value.meta?.graph_fingerprint
          if (fingerprint && fingerprint !== snapshot.value.graph_fingerprint)
            throw new Error('graph_fingerprint mismatch')
          validateDataset(input)
        } catch (error) {
          firstError ??= `${snapshot.name}, ${graph.name}, ${evidence.name}: ${error.message}`
          continue
        }
        return {
          input,
          files: { evidence: evidence.name, graph: graph.name, snapshot: snapshot.name, ...files },
        }
      }
    }
  }
  throw new Error(`No compatible MiroFish dataset in ${dir}. ${firstError}`)
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error.message}`)
  }
}
