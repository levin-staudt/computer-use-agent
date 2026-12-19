// A fresh snapshot ID alone does not demonstrate a visible effect.
export function windowState(text: string) {
  return text.replace(/^Keine Änderung erkannt.\n/, '').replace(/^\["@[^"]+:e\d+",/gm, '[')
}
