// A fresh snapshot ID alone does not demonstrate a visible effect.
export function windowState(text: string) {
  return text.replace(/^Keine Änderung erkannt.\n/, '').replace(/^\["@[^"]+:e\d+",/gm, '[')
}

// An uncertain outcome must never imply that replaying a side effect is safe.
export class Unverified extends Error {}

// Long browser trees often start with static navigation. Keep the application,
// changed rows and current focus in view even if the relevant field is far down.
export function reviewExcerpt(current: string, previous?: string) {
  const [app, ...rows] = current.split('\n')
  const old = previous ? new Set(previous.split('\n')) : undefined
  const important = rows.filter(
    (line) => line.startsWith('Window title:') || line.includes('"focused"') || line.includes('"selected"'),
  )
  const changed = old ? rows.filter((line) => !old.has(line)) : []
  return [...new Set([app, ...important, ...changed, ...rows])].join('\n').slice(0, 1980)
}
