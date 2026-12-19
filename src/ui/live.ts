import { useEffect, useRef, useState } from 'react'
import type { Language } from '../i18n'
import { LiveInput } from './live-input'

type Handlers = { phrase: (text: string) => void; error: (message: string) => void }
export function useLive(handlers: Handlers, language: Language = 'de') {
  const current = useRef(handlers)
  current.current = handlers
  const [status, set] = useState<'off' | 'opening' | 'ready'>('off')
  const [draft, display] = useState('')
  const session = useRef<AbortController | null>(null)
  function close() {
    session.current?.abort()
    session.current = null
    display('')
    set('off')
  }
  useEffect(() => {
    function visibility() {
      if (document.hidden) close()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', close)
    return () => {
      close()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', close)
    }
  }, [language])
  async function open() {
    if (session.current) return
    const controller = new AbortController()
    session.current = controller
    const { signal } = controller
    set('opening')
    const input = new LiveInput()
    let context: AudioContext | undefined, mic: MediaStream | undefined, worklet: AudioWorkletNode | undefined
    const unsubscribe = window.glide.onLive((event) => {
      if (signal.aborted) return
      if (event.kind === 'error') {
        close()
        current.current.error(event.text)
        return
      }
      display(event.kind === 'partial' ? event.text : '')
      if (input.accept(event.kind, event.text)) current.current.phrase(event.text)
    })
    signal.addEventListener(
      'abort',
      () => {
        unsubscribe()
        worklet?.port.close()
        mic?.getTracks().forEach((t) => t.stop())
        void context?.close()
        window.glide.closeLive()
      },
      { once: true },
    )
    let problem = 'Mikrofon nicht verfügbar. Bitte prüfe die Systemfreigabe.'
    try {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      })
      if (signal.aborted) {
        mic.getTracks().forEach((t) => t.stop())
        return
      }
      mic.getAudioTracks()[0].onended = close
      context = new AudioContext({ sampleRate: 16000 })
      await context.audioWorklet.addModule('./pcm.js')
      signal.throwIfAborted()
      if (context.state === 'suspended') await context.resume()
      signal.throwIfAborted()
      problem = 'Live-Sprache nicht verfügbar. Prüfe Gateway-Schlüssel und Guthaben.'
      if (!(await window.glide.openLive(language))) throw Error()
      signal.throwIfAborted()
      worklet = new AudioWorkletNode(context, 'glide-microphone')
      worklet.port.onmessage = (e) => {
        if (signal.aborted) return
        input.audio(e.data)
        window.glide.audio(e.data)
      }
      context.createMediaStreamSource(mic).connect(worklet).connect(context.destination)
      set('ready')
    } catch {
      if (!signal.aborted) {
        close()
        current.current.error(problem)
      }
    }
  }
  return { open, close, draft, status, active: status !== 'off' }
}
