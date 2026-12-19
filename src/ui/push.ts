import { useEffect, useRef, useState } from 'react'
import { Hold } from './hold'

type Source = Parameters<Hold['start']>[0]
export function usePush(submit: (s: string) => void, warn: (s: string) => void) {
  const hold = useRef(new Hold()).current
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef(0)
  const [phase, set] = useState<'idle' | 'asking' | 'recording' | 'processing'>('idle')
  const done = useRef(submit)
  done.current = submit
  function stopMic() {
    clearTimeout(timer.current)
    const mic = rec.current
    rec.current = null
    if (mic?.state === 'recording') mic.stop()
    mic?.stream.getTracks().forEach((t) => t.stop())
  }
  function cancel() {
    if (!hold.active) return
    hold.cancel()
    stopMic()
    window.glide.cancelClip()
    set('idle')
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) cancel()
    }
    window.addEventListener('blur', cancel)
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancel()
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  async function press(source: Source) {
    const token = hold.start(source)
    if (!token) return
    set('asking')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
      })
      if (!hold.ready(token)) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const mic = new MediaRecorder(stream)
      rec.current = mic
      const chunks: Blob[] = []
      mic.ondataavailable = (e) => chunks.push(e.data)
      mic.onerror = () => {
        if (hold.current(token)) cancel()
      }
      stream.getAudioTracks()[0].onended = () => {
        if (rec.current === mic) cancel()
      }
      mic.onstop = async () => {
        if (rec.current === mic) cancel() // browser/device stop, no user release
        if (!hold.current(token)) return
        try {
          const context = new OfflineAudioContext(1, 1, 16000)
          const audio = await context.decodeAudioData(await new Blob(chunks).arrayBuffer())
          if (!hold.current(token)) return
          const text = await window.glide.clip(audio.getChannelData(0))
          if (!hold.current(token)) return
          hold.cancel()
          set('idle')
          if (text) done.current(text)
          else warn('Keine Sprache erkannt. Prüfe Mikrofon und Gateway.')
        } catch {
          if (hold.current(token)) {
            cancel()
            warn('Keine Sprache erkannt. Prüfe Mikrofon und Gateway.')
          }
        }
      }
      mic.start()
      set('recording')
      timer.current = window.setTimeout(() => {
        cancel()
        warn('Aufnahme nach 45 Sekunden verworfen.')
      }, 45000)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      if (hold.current(token)) {
        cancel()
        warn('Mikrofon nicht verfügbar. Bitte prüfe die Systemfreigabe.')
      }
    }
  }
  function release(source: Source) {
    if (hold.release(source)) {
      set('processing')
      stopMic()
    } else if (!hold.active) set('idle')
  }
  function lostPointer() {
    if (hold.pointerDown) cancel()
  }
  return { phase, press, release, cancel, lostPointer, active: phase !== 'idle' }
}
