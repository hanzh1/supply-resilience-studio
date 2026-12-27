import { validateDataset } from '../src/contracts/mirofishDataset.mjs'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { dataSource } from '../server/config.mjs'

const roles = ['evidence', 'graph', 'snapshot']

function classify(obj) {
  if (Array.isArray(obj?.items) && typeof obj.fictional === 'boolean') return 'evidence'
  if (Array.isArray(obj?.graph?.nodes) && Array.isArray(obj.graph.edges) && obj.ontology) return 'graph'
  if (
    Array.isArray(obj?.profiles) &&
    typeof obj.snapshot_id === 'string' &&
    typeof obj.graph_fingerprint === 'string'
  )
    return 'snapshot'
}

function readInput(path, role) {
  let value
  try {
    value = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`Cannot read MiroFish JSON ${path}: ${error.message}`)
  }
  if (role && classify(value) !== role) throw new Error(`Invalid MiroFish ${role} file: ${path}`)
  return value
}

function list(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() || entry.isSymbolicLink())
    .map((entry) => join(dir, entry.name))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs || a.localeCompare(b))
}

// Pick one directory for the linked A/B/C inputs. A standalone report is independent.
export function resolveMirofishInputs(root, env = process.env) {
  const source = dataSource(env.MIROFISH_DATA_SOURCE, 'MIROFISH_DATA_SOURCE')
  const demo = join(root, 'data/demo/mirofish')
  const custom = env.MIROFISH_DATA_DIR && resolve(root, env.MIROFISH_DATA_DIR)
  const dirs =
    source === 'mock'
      ? []
      : [...new Set([custom, join(root, 'data/local/mirofish'), join(demo, 'local')].filter(Boolean))]
  if (source !== 'mock' && custom && !existsSync(custom))
    throw new Error(`Missing MIROFISH_DATA_DIR: ${custom}`)
  const explicit = (role) => {
    const key = `MIROFISH_${role.toUpperCase()}_FILE`
    if (source === 'mock' || !env[key]) return null
    const path = resolve(root, env[key])
    if (!existsSync(path))
      throw new Error(`Missing MiroFish ${role} ${role === 'report' ? 'Markdown' : 'JSON'} file at ${path}.`)
    return path
  }
  const paths = Object.fromEntries(roles.map((role) => [role, explicit(role)]))
  const reports = (files) => files.find((file) => /report.*\.md$/i.test(basename(file)))
  const selected = dirs.map((dir) => {
    const files = list(dir)
    const candidates = files.filter(
      (file) =>
        /\.json$/i.test(file) &&
        !['manifest.json', 'studio-overlay.json', 'report-meta.json'].includes(basename(file)),
    )
    return { dir, candidates, report: reports(files) }
  })
  const group = selected.find((entry) => entry.candidates.length)
  const hasExplicit = roles.some((role) => paths[role])
  if (custom && source !== 'mock' && !hasExplicit && !selected[0].candidates.length && !selected[0].report)
    throw new Error(`No MiroFish dataset in ${custom}`)
  const local = !!group || hasExplicit || source === 'local'
  const dir = local ? (group?.dir ?? custom ?? dirs[0]) : demo
  const dataset = {}
  if (!local) {
    for (const role of roles) paths[role] = join(demo, role + '.json')
  } else if (!roles.every((role) => paths[role])) {
    for (const path of group?.candidates ?? []) {
      const value = readInput(path)
      const kind = classify(value)
      if (!kind) throw new Error(`Unrecognized MiroFish JSON: ${path}`)
      if (!paths[kind]) {
        paths[kind] = path
        dataset[kind] = value
      }
    }
  }
  for (const role of roles) {
    if (!paths[role])
      throw new Error(
        `Missing MiroFish ${role} JSON in ${dir}. Supply evidence, graph and snapshot together.`,
      )
    dataset[role] ??= readInput(paths[role], role)
  }
  validateDataset(dataset)
  const overlay = join(dir, 'studio-overlay.json')
  const overlayPath = explicit('overlay') ?? (existsSync(overlay) ? overlay : null)
  dataset.overlay = overlayPath ? readInput(overlayPath) : {}
  const reportPath =
    explicit('report') ??
    selected.find((entry) => entry.report)?.report ??
    (local ? null : (reports(list(demo)) ?? null))
  return {
    dataset,
    source: local ? 'local' : 'mock',
    evidencePath: paths.evidence,
    graphPath: paths.graph,
    snapshotPath: paths.snapshot,
    overlayPath,
    reportPath: reportPath || null,
    reportFilename: reportPath ? basename(reportPath) : null,
    reportBytes: reportPath ? readFileSync(reportPath) : Buffer.alloc(0),
  }
}
