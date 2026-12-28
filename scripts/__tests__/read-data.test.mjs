import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readBusinessFile, readMirofishInputs } from '../read-data.mjs'

let dir
function write(name, value) {
  writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value))
}
const snapshot = { snapshot_id: 's1', graph_fingerprint: 'fp', profiles: [] }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'studio-data-'))
  write('evidence.json', { fictional: false, items: [] })
  write('graph.json', { graph: { nodes: [], edges: [] }, ontology: {} })
  write('snapshot.json', snapshot)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('uses only canonical filenames regardless of contents or modification times', () => {
  write('overlay.json', { nodeEnNames: {} })
  write('report.md', '# Selected report')
  write('other_report.md', '# Other')
  write('extra.json', '{')
  write('new-snapshot.json', { ...snapshot, snapshot_id: 's2' })
  expect(readMirofishInputs(dir)).toMatchObject({
    snapshot,
    overlay: { nodeEnNames: {} },
    report: '# Selected report',
  })
})

it('does not look for an overlay or report elsewhere', () => {
  write('studio-overlay.json', { nodeEnNames: {} })
  write('archive_report.md', '# Other')
  expect(readMirofishInputs(dir)).toMatchObject({ overlay: null, report: null })
})

it.each(['evidence.json', 'graph.json', 'snapshot.json'])(
  'requires %s even if equivalent JSON exists',
  (name) => {
    renameSync(join(dir, name), join(dir, 'export.json'))
    expect(() => readMirofishInputs(dir)).toThrow(join(dir, name))
  },
)

it('fails on invalid JSON even for an optional file', () => {
  write('overlay.json', '{')
  expect(() => readMirofishInputs(dir)).toThrow('overlay.json')
})

it('validates graph and evidence references', () => {
  write('snapshot.json', { ...snapshot, profiles: [{ node_id: 'a', evidence_refs: ['missing'] }] })
  expect(() => readMirofishInputs(dir)).toThrow(/missing node: a/)
  write('graph.json', {
    graph: { nodes: [{ id: 'a' }], edges: [] }, ontology: {},
    profile_evidence_package: { items: [{ evidence_id: 'missing' }] },
  })
  expect(() => readMirofishInputs(dir)).toThrow(/missing evidence: missing/)
})

it('names the exact file when a business group is incomplete or malformed', () => {
  const path = join(dir, 'newsSources.json')
  expect(() => readBusinessFile('sources', path)).toThrow(path)
  write('newsSources.json', {})
  expect(() => readBusinessFile('sources', path)).toThrow(/newsSources.json.*array/)
})
