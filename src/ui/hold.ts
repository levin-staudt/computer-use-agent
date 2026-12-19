type Source = 'key' | 'pointer' | 'space'
export class Hold {
  private source?: Source
  private token?: symbol
  private recording = false
  start(source: Source) {
    if (this.token) return
    this.source = source
    return (this.token = Symbol())
  }
  current(token: symbol) {
    return this.token === token
  }
  ready(token: symbol) {
    if (!this.current(token) || !this.source) return false
    this.recording = true
    return true
  }
  release(source: Source) {
    if (this.source !== source) return false
    this.source = undefined
    if (!this.recording) this.cancel()
    return this.recording
  }
  get pointerDown() {
    return this.source === 'pointer'
  }
  get active() {
    return !!this.token
  }
  cancel() {
    this.token = undefined
    this.source = undefined
    this.recording = false
  }
}
