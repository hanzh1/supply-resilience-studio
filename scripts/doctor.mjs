import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadStudioConfig } from '../server/config.mjs'
import { resolveMirofishInputs } from './resolve-mirofish-inputs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const modeArg = process.argv.indexOf('--mode')
const mode = modeArg < 0 ? 'development' : process.argv[modeArg + 1]
const { files, env, compiled, routerTarget, agentTarget, catalogSource } = loadStudioConfig(root, mode)
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
function show(name, message) {
  console.log(name.padEnd(21), message)
}
async function check(name, fn) {
  try {
    show(name, await fn())
  } catch (error) {
    show(name, 'ERROR · ' + error.message)
    process.exitCode = 1
  }
}
console.log(`Studio · ${mode} · configured inputs (before build)`)
for (const [key, path] of Object.entries(files)) {
  await check(key, () => {
    const value = read(path)
    const count = key === 'news' ? value.events.length : value.length
    return relative(root, path) + (count == null ? '' : ` · ${count}`)
  })
}
await check('Router graph', () => read(join(compiled, 'graph.json')).graphVersion)
await check('MiroFish dataset', () => {
  const input = resolveMirofishInputs(root, env)
  for (const role of ['evidence', 'graph', 'snapshot', 'overlay', 'report']) {
    const path = input[role + 'Path']
    show('  ' + role, path ? relative(root, path) : '—')
  }
  return `${input.source} · ${input.dataset.graph.graph.nodes.length} nodes · ${input.dataset.snapshot.profiles.length} profiles · references OK`
})
show('Active catalog', catalogSource)
show('Simulation', env.VITE_MIROFISH_BASE_URL?.trim() ? 'gateway' : 'mock rules')
show('Report & interview', agentTarget ? 'proxy' : 'mock API')
show('Routing', env.VITE_MULTIMODAL_ROUTER_BASE_URL?.trim() ? 'custom client URL' : 'proxy')

if (process.argv.includes('--online')) {
  async function probe(base, path) {
    const url = new URL(base.replace(/\/+$/, '') + path)
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    await res.json()
    return 'HTTP ' + res.status + ' · JSON'
  }
  const router = env.VITE_MULTIMODAL_ROUTER_BASE_URL?.trim() || routerTarget
  await check('Router upstream', () =>
    router.startsWith('/') ? 'relative URL · check on deployed host' : probe(router, '/v1/model/params'),
  )
  if (agentTarget) await check('Agent upstream', () => probe(agentTarget, '/health'))
  const gateway = env.VITE_MIROFISH_BASE_URL?.trim()
  if (gateway && catalogSource === 'gateway')
    await check('Simulation upstream', () =>
      gateway.startsWith('/') ? 'relative URL · check on deployed host' : probe(gateway, '/ontology'),
    )
} else {
  console.log('Offline checks only. Add -- --online to probe configured upstreams.')
}
