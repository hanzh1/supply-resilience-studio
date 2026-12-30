import { predictionApi } from './scripts/prediction-api'
import { defineConfig, type ProxyOptions } from 'vite'
import { loadStudioConfig } from './server/config.mjs'
import react from '@vitejs/plugin-react'
import { agentProxyBase } from './src/contracts/archive'
import { laneApi } from './scripts/lane-api'
import { mirofishMockApi } from './scripts/mirofish-mock-api'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const { env, routerTarget, agentTarget: mirofishTarget, riskTarget, files } = loadStudioConfig(process.cwd(), mode)

  const proxy: Record<string, ProxyOptions> = {
    '^/api/router/v1/(?:nodes|routes(?:/compare)?|model/params)(?:\\?|$)': {
      target: routerTarget,
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api\/router/, ''),
    },
  }

  if (mirofishTarget) {
    proxy[agentProxyBase] = {
      target: mirofishTarget,
      changeOrigin: true,
      timeout: 180_000,
      proxyTimeout: 180_000,
      rewrite: (path: string) => path.replace(/^\/api\/mirofish/, ''),
    }
  }

  if (riskTarget) {
    proxy['^/api/risk/(?:health|v1/studio/(?:risk-feed(?:/refresh)?|evidence|anchors))(?:\\?|$)'] = {
      target: riskTarget,
      changeOrigin: true,
      timeout: 120_000,
      proxyTimeout: 120_000,
      rewrite: (path: string) => path.replace(/^\/api\/risk/, ''),
    }
  }

  const define =
    riskTarget && !env.VITE_RISK_API_BASE_URL?.trim()
      ? { 'import.meta.env.VITE_RISK_API_BASE_URL': JSON.stringify('/api/risk') }
      : undefined

  return {
    define,
    plugins: [
      react(),
      tailwindcss(),
      laneApi(files.lanes),
      predictionApi(env),
      ...(mirofishTarget ? [] : [mirofishMockApi(env.VITE_MIROFISH_SIMULATION_ID?.trim() || undefined)]),
    ],
    optimizeDeps: {
      include: [
        'three',
        'three/examples/jsm/controls/OrbitControls.js',
        'three/examples/jsm/renderers/CSS2DRenderer.js',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.endsWith('/src/generated/referenceBundle.json')) return 'supply-reference'
            if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          },
        },
      },
    },
    server: {
      port: 5178,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy,
    },
    preview: {
      port: 5178,
      host: '0.0.0.0',
      allowedHosts: true,
      proxy,
    },
  }
})
