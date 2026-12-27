import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadStudioConfig } from '../../server/config.mjs'

let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'studio-settings-'))
  for (const key of [
    'MIROFISH_AGENT_URL',
    'RISK_SOURCE',
    'VITE_MIROFISH_BASE_URL',
    'VITE_MIROFISH_CATALOG_SOURCE',
  ])
    vi.stubEnv(key, undefined)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

it('chooses local business data and applies dotenv mode and shell precedence', () => {
  for (const name of ['catalog/lanes.json', 'risk/recent-news.json']) {
    const path = join(root, 'data/local', name)
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, '[]')
  }
  writeFileSync(join(root, '.env.local'), 'MIROFISH_AGENT_URL=http://localhost:3000\n')
  writeFileSync(join(root, '.env.production'), 'RISK_SOURCE=mock\n')
  const config = loadStudioConfig(root)
  expect(config.agentTarget).toBe('http://localhost:3000')
  expect(config.files.lanes).toBe(join(root, 'data/local/catalog/lanes.json'))
  expect(config.files.news).toBe(join(root, 'data/local/risk/recent-news.json'))
  expect(loadStudioConfig(root, 'production').files.news).toBe(join(root, 'data/demo/recent-news.json'))
  vi.stubEnv('RISK_SOURCE', 'local')
  expect(loadStudioConfig(root, 'production').files.news).toBe(config.files.news)
})
it('keeps the agent proxy independent from the catalog and engine', () => {
  vi.stubEnv('MIROFISH_AGENT_URL', 'http://localhost:3000')
  expect(loadStudioConfig(root).catalogSource).toBe('files')
  vi.stubEnv('VITE_MIROFISH_CATALOG_SOURCE', 'gateway')
  expect(() => loadStudioConfig(root)).toThrow(/requires VITE_MIROFISH_BASE_URL/)
  vi.stubEnv('VITE_MIROFISH_BASE_URL', '/gateway')
  expect(loadStudioConfig(root).catalogSource).toBe('gateway')
})
