import { mkdtempSync, renameSync, utimesSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { readBusinessFile, resolveMirofishInputs } from '../read-data.mjs'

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
  expect(resolveMirofishInputs(dir, 'mock').input).toMatchObject({
    snapshot,
    overlay: { nodeEnNames: {} },
    report: '# Selected report',
  })
})

it('does not look for an overlay or report elsewhere', () => {
  write('studio-overlay.json', { nodeEnNames: {} })
  write('archive_report.md', '# Other')
  expect(resolveMirofishInputs(dir, 'mock').input).toMatchObject({ overlay: null, report: null })
})

it.each(['evidence.json', 'graph.json', 'snapshot.json'])(
  'requires %s even if equivalent JSON exists',
  (name) => {
    renameSync(join(dir, name), join(dir, 'export.json'))
    expect(() => resolveMirofishInputs(dir, 'mock').input).toThrow(join(dir, name))
  },
)

it('fails on invalid JSON even for an optional file', () => {
  write('overlay.json', '{')
  expect(() => resolveMirofishInputs(dir, 'mock').input).toThrow('overlay.json')
})

it('validates graph and evidence references', () => {
  write('snapshot.json', { ...snapshot, profiles: [{ node_id: 'a', evidence_refs: ['missing'] }] })
  expect(() => resolveMirofishInputs(dir, 'mock').input).toThrow(/missing node: a/)
  write('graph.json', {
    graph: { nodes: [{ id: 'a' }], edges: [] },
    ontology: {},
    profile_evidence_package: { items: [{ evidence_id: 'missing' }] },
  })
  expect(() => resolveMirofishInputs(dir, 'mock').input).toThrow(/missing evidence: missing/)
})

it('names the exact file when a business group is incomplete or malformed', () => {
  const path = join(dir, 'newsSources.json')
  expect(() => readBusinessFile('sources', path)).toThrow(path)
  write('newsSources.json', {})
  expect(() => readBusinessFile('sources', path)).toThrow(/newsSources.json.*array/)
})

const local = () => resolveMirofishInputs(dir, 'local')

it('discovers local exports by content and selects the latest report independently', () => {
  for (const [index, role] of ['snapshot', 'graph', 'evidence'].entries())
    renameSync(join(dir, role + '.json'), join(dir, index + '.JSON'))
  write('studio-overlay.json', { nodeEnNames: {} })
  write('report.md', '# Old')
  utimesSync(join(dir, 'report.md'), 1, 1)
  write('final_REPORT_2.MD', '# New')
  expect(local()).toMatchObject({
    files: {
      snapshot: '0.JSON',
      graph: '1.JSON',
      evidence: '2.JSON',
      overlay: 'studio-overlay.json',
      report: 'final_REPORT_2.MD',
    },
    input: { snapshot, report: '# New', overlay: { nodeEnNames: {} } },
  })
})

it('selects the newest compatible snapshot, graph and evidence', () => {
  write('new.json', { ...snapshot, profiles: [{ node_id: 'a', evidence_refs: ['e'] }] })
  write('matching.json', { graph: { nodes: [{ id: 'a' }], edges: [] }, ontology: {} })
  write('wrong.json', {
    graph: { nodes: [{ id: 'a' }], edges: [] },
    ontology: {},
    graph_fingerprint: 'other',
  })
  write('events.json', {
    items: [
      {
        evidence_id: 'e',
        title: 't',
        source_ref: 'r',
        summary: 's',
        event_date: '2026-12-01',
        impact: { severity: 'low', direction: 'negative' },
      },
    ],
  })
  write('broken.json', { ...snapshot, profiles: [{ node_id: 'missing' }] })
  ;[
    'snapshot.json',
    'matching.json',
    'events.json',
    'new.json',
    'wrong.json',
    'evidence.json',
    'broken.json',
  ].forEach((name, i) => utimesSync(join(dir, name), i + 1, i + 1))
  expect(local().files).toEqual({
    snapshot: 'new.json',
    graph: 'matching.json',
    evidence: 'events.json',
    report: null,
    overlay: null,
  })
})

it('fails locally when inputs are missing, incompatible or unreadable', () => {
  write('snapshot.json', {})
  expect(local).toThrow(/Missing MiroFish snapshot/)
  write('snapshot.json', { ...snapshot, profiles: [{ node_id: 'absent' }] })
  expect(local).toThrow(/snapshot.json.*missing node: absent/)
  write('export.json', '{')
  expect(local).toThrow('export.json')
})
