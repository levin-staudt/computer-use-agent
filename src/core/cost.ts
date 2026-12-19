import { z } from 'zod'
import type { DeepSeekModel, InferenceSample } from './types'

// USD per million tokens, 2026-12-19. https://api-docs.deepseek.com/quick_start/pricing/
// Estimates use UTC request start. Chinese holiday overrides are not predicted.
export const prices = {
  'deepseek-flash': { hit: 0.003, miss: 0.15, output: 0.6 },
  'deepseek-v4-pro': { hit: 0.022, miss: 0.66, output: 1.98 },
}
type Usage = NonNullable<InferenceSample['usage']>
export function deepSeekUsd(model: DeepSeekModel, usage: Usage, started: number) {
  const date = new Date(started)
  const hour = date.getUTCHours()
  const day = date.getUTCDay()
  const peak = day >= 1 && day <= 5 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10))
  const price = prices[model]
  const cached = usage.cached ?? 0
  return (
    ((cached * price.hit + (usage.prompt - cached) * price.miss + usage.completion * price.output) *
      (peak ? 2 : 1)) /
    1e6
  )
}

export function gatewayCost(raw: unknown) {
  const value = z
    .object({
      provider_metadata: z.object({
        gateway: z.object({
          cost: z.union([z.number(), z.string().regex(/^\d+(?:\.\d+)?(?:e-?\d+)?$/i)]),
        }),
      }),
    })
    .safeParse(raw)
  if (!value.success) return
  const cost = Number(value.data.provider_metadata.gateway.cost)
  if (Number.isFinite(cost) && cost >= 0) return cost
}

const count = z.int().nonnegative()
export const costSchema = z.strictObject({
  usd: z.number().nonnegative(),
  calls: count,
  reviews: count,
  tokens: count,
  missing: count,
})
export type Cost = z.infer<typeof costSchema>
export function addCost(a: Cost, b: Cost): Cost {
  return {
    usd: a.usd + b.usd,
    calls: a.calls + b.calls,
    reviews: a.reviews + b.reviews,
    tokens: a.tokens + b.tokens,
    missing: a.missing + b.missing,
  }
}

// A call is unpriced until its response arrives. The client keeps the last
// snapshot even when Escape immediately terminates the planner process.
export class Meter {
  private cost: Cost = { usd: 0, calls: 0, reviews: 0, tokens: 0, missing: 0 }
  constructor(private publish?: (cost: Cost) => void) {}
  total() {
    return { ...this.cost }
  }
  begin(review = false) {
    this.cost[review ? 'reviews' : 'calls']++
    this.cost.missing++
    this.publish?.(this.total())
  }
  review(usd?: number) {
    if (usd === undefined) return
    this.cost.usd += usd
    this.cost.missing--
    this.publish?.(this.total())
  }
  inference(model: DeepSeekModel, usage: Usage | undefined, started: number) {
    if (!usage) return
    this.cost.tokens += usage.prompt + usage.completion
    if (usage.cached !== null || !usage.prompt) {
      this.cost.usd += deepSeekUsd(model, usage, started)
      this.cost.missing--
    }
    this.publish?.(this.total())
  }
}
