import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { resolveStudioConfig } from './server/config.mjs'
import { studioBundles, withRouterNodes } from './scripts/studio-bundles.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const bundles = studioBundles(root, resolveStudioConfig(root, {}))

bundles.referenceBundle = withRouterNodes(bundles.referenceBundle, [
  { id: 'AEJEA', refId: 'port:AEJEA' },
  { id: 'SAJED', refIds: ['port:SAJED'] },
  { id: 'chokepoint:strait-of-hormuz' },
])

// Resolve before Vite checks the filesystem, even on a checkout without data:sync.
export default defineConfig({
  envDir: false,
  envPrefix: [],
  plugins: [
    {
      name: 'studio-test-bundles',
      enforce: 'pre',
      resolveId(source) {
        const match = source.match(/^(?:\.\.\/)+generated\/(referenceBundle|scenarioBundle)\.json$/)
        if (match) return '\0studio-test-' + match[1] + '.json'
      },
      load(id) {
        const match = id.match(/^\0studio-test-(referenceBundle|scenarioBundle)\.json$/)
        if (match) return bundles[match[1]]
      },
    },
  ],
})
