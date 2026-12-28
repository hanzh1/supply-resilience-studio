import type { RiskFactorProvider } from '../contracts/risk'

type Sample = [corroboration: number, urgency: number, exposure: number]

const samples = new Map<string, Sample>([
  ['EV_DUBAI_01', [1.08, 0.98, 1.04]],
  ['EV_DUBAI_02', [1.05, 0.94, 1.02]],
  ['EV_DUBAI_03', [0.96, 0.90, 1.12]],
  ['EV_DUBAI_04', [1.02, 0.82, 0.76]],
  ['EV_DUBAI_05', [0.92, 0.70, 0.88]],
])

const factor = (value: number, label: string) => ({
  value,
  rationale: { zh: `模拟${label}系数，取值 ${value.toFixed(2)}。`, en: `Mock factor: ${value.toFixed(2)}.` },
})

export const mockRiskFactors: RiskFactorProvider = id => {
  const [confidence, urgency, exposure] = samples.get(id) ?? [0.95, 0.90, 0.95]
  return {
    C_event: factor(confidence, '跨源印证'),
    T: factor(urgency, '时间紧迫度'),
    E: factor(exposure, '业务暴露度'),
  }
}
