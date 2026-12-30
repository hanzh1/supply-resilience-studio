import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadStudioConfig } from '../../server/config.mjs'

let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'studio-settings-'))
  for (const key of Object.keys(process.env)) {
    if (/^((VITE_)?MIROFISH_|(CATALOG|SCENARIO|RISK)_SOURCE$|RISK_API_URL$|VITE_RISK_API_BASE_URL$)/.test(key))
      vi.stubEnv(key, undefined)
  }
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

it('uses mock fixtures without probing the local directory', () => {
  const local = join(root, 'data/local/catalog')
  mkdirSync(local, { recursive: true })
  writeFileSync(join(local, 'lanes.json'), '[]')
  const config = loadStudioConfig(root)
  expect(config.sources).toEqual({ catalog: 'mock', risk: 'mock', scenario: 'mock', mirofish: 'mock' })
  expect(config.files.lanes).toBe(join(root, 'data/mock/catalog/lanes.json'))
  expect(config.mirofishDir).toBe(join(root, 'data/mock/mirofish'))
})

it('selects complete groups independently, applying dotenv mode and shell precedence', () => {
  writeFileSync(
    join(root, '.env.local'),
    'CATALOG_SOURCE=local\nMIROFISH_DATA_SOURCE=local\nSCENARIO_SOURCE=local\nRISK_SOURCE=mock\n',
  )
  writeFileSync(join(root, '.env.production'), 'RISK_SOURCE=local\n')
  const config = loadStudioConfig(root)
  expect(config.files).toEqual({
    lanes: join(root, 'data/local/catalog/lanes.json'),
    sites: join(root, 'data/local/catalog/sites.json'),
    customAnchors: join(root, 'data/local/catalog/custom-anchors.json'),
    scenario: join(root, 'data/local/scenario.json'),
    watchlist: join(root, 'data/mock/risk/watchlist.json'),
    sources: join(root, 'data/mock/risk/newsSources.json'),
  })
  expect(config.mirofishDir).toBe(join(root, 'data/local/mirofish'))
  const prod = loadStudioConfig(root, 'production')
  expect(prod.files.watchlist).toBe(join(root, 'data/local/risk/watchlist.json'))
  expect(prod.files.sources).toBe(join(root, 'data/local/risk/newsSources.json'))
  vi.stubEnv('RISK_SOURCE', 'mock')
  expect(loadStudioConfig(root, 'production').files.watchlist).toBe(config.files.watchlist)
})

it.each(['CATALOG_SOURCE', 'RISK_SOURCE', 'SCENARIO_SOURCE', 'MIROFISH_DATA_SOURCE'])(
  'rejects auto for %s',
  (key) => {
    vi.stubEnv(key, 'auto')
    expect(() => loadStudioConfig(root)).toThrow(key)
  },
)

it.each(['MIROFISH_DATA_DIR', 'MIROFISH_SNAPSHOT_FILE'])(
  'reports the obsolete variable %s instead of silently using mock data',
  (key) => {
    vi.stubEnv(key, '/external')
    expect(() => loadStudioConfig(root)).toThrow(/MIGRATION.md/)
  },
)

it('keeps the agent proxy independent from the catalog and engine', () => {
  vi.stubEnv('MIROFISH_AGENT_URL', 'http://localhost:3000')
  expect(loadStudioConfig(root).catalogSource).toBe('files')
  vi.stubEnv('VITE_MIROFISH_CATALOG_SOURCE', 'gateway')
  expect(() => loadStudioConfig(root)).toThrow(/requires VITE_MIROFISH_BASE_URL/)
  vi.stubEnv('VITE_MIROFISH_BASE_URL', '/gateway')
  expect(loadStudioConfig(root).catalogSource).toBe('gateway')
})

it('loads optional RISK_API_URL for the live risk-feed proxy', () => {
  expect(loadStudioConfig(root).riskTarget).toBeUndefined()
  writeFileSync(join(root, '.env.local'), 'RISK_API_URL= http://127.0.0.1:8787 \n')
  expect(loadStudioConfig(root).riskTarget).toBe('http://127.0.0.1:8787')
  vi.stubEnv('RISK_API_URL', 'http://10.0.0.5:8787')
  expect(loadStudioConfig(root).riskTarget).toBe('http://10.0.0.5:8787')
})
