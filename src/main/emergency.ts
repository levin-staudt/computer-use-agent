interface Shortcuts {
  register(key: string, callback: () => void): boolean
  unregister(key: string): void
}

// Do not take Escape away from the focused app while Glide is idle.
// Listening and a task may overlap, or one may stop independently.
export class EmergencyKey {
  private active = new Set<'task' | 'audio'>()
  private key?: string
  constructor(
    private shortcuts: Shortcuts,
    private stop: () => void,
    private notify: (label: string) => void,
  ) {}
  set(reason: 'task' | 'audio', active: boolean) {
    if (!active) {
      if (this.active.delete(reason) && !this.active.size) this.clear()
      return
    }
    this.active.add(reason)
    if (this.key) return
    for (const key of ['Escape', 'F8']) {
      try {
        if (this.shortcuts.register(key, this.stop)) {
          this.key = key
          this.notify(key === 'Escape' ? 'Esc' : key)
          return
        }
      } catch {
        // A platform or desktop portal may disallow a particular accelerator.
      }
    }
    this.notify('unavailable')
  }
  clear() {
    this.active.clear()
    if (this.key) this.shortcuts.unregister(this.key)
    this.key = undefined
    this.notify('')
  }
}
