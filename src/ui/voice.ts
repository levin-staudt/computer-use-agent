import { useEffect, useRef, useState } from 'react'
import type { Language } from '../i18n'

export function useVoice(
  append: (value: string) => void,
  warn: (value: string) => void,
  language: Language = 'de',
) {
  const [mode, set] = useState<'idle' | 'asking' | 'recording' | 'processing'>('idle')
  const recorder = useRef<MediaRecorder | null>(null)
  const generation = useRef(0)
  const timer = useRef(0)

  function cancel() {
    generation.current++
    clearTimeout(timer.current)
    if (recorder.current?.state === 'recording') recorder.current.stop()
    recorder.current?.stream.getTracks().forEach((t) => t.stop())
    window.glide.cancelSpeech()
    set('idle')
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden && recorder.current?.state === 'recording') cancel()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', cancel)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', cancel)
      cancel()
    }
  }, [language])

  async function toggle() {
    if (mode === 'recording') {
      recorder.current?.stop()
      return
    }
    if (mode !== 'idle') {
      cancel()
      return
    }
    const job = ++generation.current
    set('asking')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const release = () => stream?.getTracks().forEach((t) => t.stop())
      if (job !== generation.current) {
        release()
        return
      }
      const mic = new MediaRecorder(stream)
      recorder.current = mic
      const chunks: Blob[] = []
      mic.ondataavailable = (e) => chunks.push(e.data)
      mic.onstop = async () => {
        release()
        clearTimeout(timer.current)
        if (job !== generation.current) return
        set('processing')
        try {
          const context = new OfflineAudioContext(1, 1, 16000)
          const audio = await context.decodeAudioData(await new Blob(chunks).arrayBuffer())
          if (job !== generation.current) return
          const text = await window.glide.speech(audio.getChannelData(0).slice(0, 480000), language)
          if (!text) throw new Error()
          if (job === generation.current) append(text)
        } catch {
          if (job === generation.current)
            warn(
              'Diktat nicht erkannt. Prüfe beim ersten Start auch die Internetverbindung für den Modelldownload.',
            )
        } finally {
          if (job === generation.current) set('idle')
        }
      }
      mic.start()
      set('recording')
      timer.current = window.setTimeout(() => {
        if (mic.state === 'recording') mic.stop()
      }, 29500)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      if (job === generation.current) {
        warn('Mikrofon nicht verfügbar. Bitte prüfe die Systemfreigabe.')
        set('idle')
      }
    }
  }
  return { mode, toggle, cancel }
}
