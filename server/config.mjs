import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadEnv } from 'vite'

export function dataSource(value, key) {
  const source = value?.trim() || 'auto'
  if (!['auto', 'local', 'mock'].includes(source)) throw new Error(`${key} must be auto, local or mock`)
  return source
}

// Node-only configuration. Never serialize the environment or proxy targets to the browser.
export function loadStudioConfig(root, mode = 'development') {
  const env = loadEnv(mode, root, ['MULTIMODAL_', 'MIROFISH_', 'RISK_', 'VITE_'])
  const router = resolve(root, env.MULTIMODAL_ROUTER_DIR || '../multimodal-router')
  const compiled = env.MULTIMODAL_COMPILED_DIR
    ? resolve(root, env.MULTIMODAL_COMPILED_DIR)
    : join(router, existsSync(join(router, 'var/compiled/graph.json')) ? 'var/compiled' : 'data/compiled')

  const data = join(root, 'data')
  function file(name, baseline, source = 'auto') {
    const local = join(data, 'local', name)
    return source === 'local' || (source === 'auto' && existsSync(local)) ? local : join(data, baseline)
  }
  const gateway = env.VITE_MIROFISH_BASE_URL?.trim()
  const catalogSource = env.VITE_MIROFISH_CATALOG_SOURCE?.trim() || (gateway ? 'gateway' : 'files')
  if (!['gateway', 'files'].includes(catalogSource))
    throw new Error('VITE_MIROFISH_CATALOG_SOURCE must be files or gateway')
  if (catalogSource === 'gateway' && !gateway)
    throw new Error('Gateway catalog requires VITE_MIROFISH_BASE_URL')
  const risk = dataSource(env.RISK_SOURCE, 'RISK_SOURCE')
  return {
    env,
    compiled,
    catalogSource,
    routerTarget: env.MULTIMODAL_ROUTER_URL?.trim() || 'http://127.0.0.1:4180',
    agentTarget: env.MIROFISH_AGENT_URL?.trim(),
    files: {
      lanes: file('catalog/lanes.json', 'internal/lanes.json'),
      sites: file('catalog/sites.json', 'internal/sites.json'),
      customAnchors: file('catalog/custom-anchors.json', 'internal/custom-anchors.json'),
      news: file('risk/recent-news.json', 'demo/recent-news.json', risk),
      sources: file('risk/newsSources.json', 'config/newsSources.json', risk === 'mock' ? 'mock' : 'auto'),
      scenario: file('scenario.json', 'demo/scenario.json'),
    },
  }
}
