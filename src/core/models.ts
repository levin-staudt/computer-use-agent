export const haiku = 'anthropic/claude-haiku-5.5'
export const gatewayModels = [haiku] as const
export const plannerModels = ['deepseek-flash', 'deepseek-v4-pro', ...gatewayModels] as const
export type PlannerModel = (typeof plannerModels)[number]
export function usesGateway(model: PlannerModel | 'auto') {
  return gatewayModels.some((id) => model === id)
}
export const modelLabels = {
  auto: 'DeepSeek Auto',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek-flash': 'DeepSeek Flash',
  [haiku]: 'Claude Haiku 5.5',
} as const
