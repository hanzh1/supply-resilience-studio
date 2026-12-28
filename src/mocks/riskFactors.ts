import type { RiskFactorProvider } from '../contracts/risk'

const factor = (label: string) => ({
  value: 1,
  rationale: { zh: `${label}默认中性系数，取值 1.00。`, en: `Default neutral ${label} factor: 1.00.` },
})

export const mockRiskFactors: RiskFactorProvider = () => ({
  C_event: factor('跨源印证'),
  T: factor('时间紧迫度'),
  E: factor('业务暴露度'),
})
