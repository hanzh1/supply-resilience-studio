// Only public Vite settings belong here. Upstream agent URLs stay on the server.
export const clientConfig = {
  catalogSource: import.meta.env.VITE_MIROFISH_CATALOG_SOURCE?.trim(),
  simulationGateway: import.meta.env.VITE_MIROFISH_BASE_URL?.trim(),
  routerBase: (import.meta.env.VITE_MULTIMODAL_ROUTER_BASE_URL?.trim() || '/api/router').replace(/\/+$/, ''),
  simulationId: import.meta.env.VITE_MIROFISH_SIMULATION_ID?.trim(),
  reportId: import.meta.env.VITE_MIROFISH_REPORT_ID?.trim(),
}
