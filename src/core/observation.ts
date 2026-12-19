// A fresh snapshot ID alone does not demonstrate a visible effect.
export function windowState(text: string) {
  return text.replace(/^Keine Änderung erkannt.\n/, '').replace(/^\["@[^"]+:e\d+",/gm, '[')
}

// An uncertain outcome must never imply that replaying a side effect is safe.
export class Unverified extends Error {}

export class PartialResult extends Unverified {}
