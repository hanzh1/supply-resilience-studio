import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadStudioConfig } from '../server/config.mjs'
import { readBusinessFile, resolveMirofishInputs } from './read-data.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const modeArg = process.argv.indexOf('--mode')
const mode = modeArg < 0 ? 'development' : process.argv[modeArg + 1]
const { files, sources, mirofishDir, env, compiled, routerTarget, agentTarget, riskTarget, catalogSource } =
  loadStudioConfig(root, mode)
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
    const value = readBusinessFile(key, path)
    const count = value.length
    return relative(root, path) + (count == null ? '' : ` · ${count}`)
  })
}
await check('Router graph', () => read(join(compiled, 'graph.json')).graphVersion)
await check('MiroFish dataset', () => {
  const { input, files: selectedFiles } = resolveMirofishInputs(mirofishDir, sources.mirofish)
  for (const [role, filename] of Object.entries(selectedFiles)) {
    show('  ' + role, input[role] === null ? '—' : relative(root, join(mirofishDir, filename)))
  }
  return `${sources.mirofish} · ${input.graph.graph.nodes.length} nodes · ${input.snapshot.profiles.length} profiles · references OK`
})
show('Lane write-back', relative(root, files.lanes) + ' (dev)')
show('Active catalog', catalogSource)
const riskClient = env.VITE_RISK_API_BASE_URL?.trim()
const isRiskProxy = Boolean(riskTarget && (!riskClient || riskClient === '/api/risk'))
show('Risk feed', isRiskProxy ? 'proxy' : riskClient ? 'custom client URL' : 'snapshot')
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
  const risk = isRiskProxy ? riskTarget : riskClient
  if (risk)
    await check('Risk feed upstream', () =>
      risk.startsWith('/') ? 'relative URL · check on deployed host' : probe(risk, '/v1/studio/anchors'),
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
