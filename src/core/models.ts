export const haiku = 'anthropic/claude-haiku-5.5'
export const luna = 'openai/gpt-6-luna'
export const lunaFast = 'openai/gpt-6-luna-fast'
export const gatewayModels = [haiku, luna, lunaFast] as const
export const plannerModels = ['deepseek-flash', 'deepseek-v4-pro', ...gatewayModels] as const
export type PlannerModel = (typeof plannerModels)[number]
export type GatewayModel = (typeof gatewayModels)[number]
export function usesGateway(model: PlannerModel | 'auto'): model is GatewayModel {
  return gatewayModels.some((id) => model === id)
}
export const modelLabels = {
  auto: 'DeepSeek Auto',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek-flash': 'DeepSeek Flash',
  [haiku]: 'Claude Haiku 5.5',
  [luna]: 'GPT-6 Luna',
  [lunaFast]: 'GPT-6 Luna Fast',
} as const

export const desktopMode = { model: 'deepseek-flash', reasoning: 'high', vision: true } as const
