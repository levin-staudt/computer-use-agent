import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUp,
  ArrowLeft,
  ChevronDown,
  Check,
  CircleCheck,
  CircleAlert,
  FolderOpen,
  Mic,
  Minus,
  Monitor,
  Settings2,
  Square,
  X,
  AppWindow,
  RotateCcw,
  LoaderCircle,
  Plus,
  FileText,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'
import { useVoice } from './voice'
import type { Settings, Entry, Result } from '../shared'

const api = window.glide
document.documentElement.style.setProperty('--height', window.screen.availHeight + 'px')
const seconds = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',') + ' s'
function Brand() {
  return (
    <svg viewBox="0 0 42 36" width="36" height="32" aria-hidden>
      <defs>
        <linearGradient id="wing" x2="0.8" y2="1">
          <stop stopColor="#79afff" />
          <stop offset="1" stopColor="#4545cc" />
        </linearGradient>
      </defs>
      <path d="M1 14 40 2 14 21z" fill="#6299ff" />
      <path d="m14 21 3 12L40 2z" fill="#293895" />
      <path d="M17 33 28 24l-9-3z" fill="#6779ea" />
      <path d="m19 21 11 8L40 2z" fill="url(#wing)" />
    </svg>
  )
}

function App() {
  const [settings, configure] = useState<Settings>()
  const [panel, open] = useState<'home' | 'config' | 'scope'>('home')
  const [key, setKey] = useState('')
  const [task, edit] = useState('')
  const [target, choose] = useState('')
  const [draft, setDraft] = useState('')
  const [desktop, setDesktop] = useState('')
  const [notice, warn] = useState('')
  const [running, setRunning] = useState(false)
  const [entries, log] = useState<Entry[]>([])
  const [approval, ask] = useState<{ id: string; approval: string }>()
  const [result, finish] = useState<Result>()
  const [expanded, expand] = useState(false)
  const prompt = useRef<HTMLTextAreaElement>(null)
  const tail = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const voice = useVoice(
    (value) => edit((t) => [t.trim(), value].filter(Boolean).join(' ').slice(0, 4000)),
    warn,
  )
  const mac = settings?.platform === 'darwin'
  const modifier = mac ? '⌘' : 'Strg'
  const shortcut = modifier + ' ⇧ '
  const action = entries.at(-1)
  function change(panel: 'home' | 'config' | 'scope') {
    open(panel)
    warn('')
    setKey('')
    if (panel === 'scope') {
      setDraft(target)
      setDesktop('')
      void api.desktop().then(setDesktop)
    }
    if (panel === 'home') requestAnimationFrame(() => prompt.current?.focus())
  }
  useEffect(() => {
    void api.settings().then((info) => {
      configure(info)
      if (!info.hasKey) open('config')
    })
    const unsubscribe = api.onProgress((e) => {
      if ('entry' in e) log((list) => [...list, e.entry])
      else ask(e)
    })
    const focus = api.onFocus(() => prompt.current?.focus())
    const observer = new ResizeObserver(() => api.resize(document.getElementById('root')!.offsetHeight))
    observer.observe(document.getElementById('root')!)
    return () => {
      unsubscribe()
      focus()
      observer.disconnect()
    }
  }, [])
  useEffect(() => {
    if (tail.current) tail.current.scrollTop = tail.current.scrollHeight
  }, [entries, expanded])
  useEffect(() => {
    const field = prompt.current
    if (field) {
      field.style.height = 'auto'
      field.style.height = Math.min(116, field.scrollHeight) + 'px'
    }
  }, [task, panel, running])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (running) api.stop()
      else if (voice.mode !== 'idle') voice.cancel()
      else if (panel !== 'home') change('home')
      else api.hide()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  })

  async function submit() {
    if (busy.current || !task.trim() || voice.mode !== 'idle') return
    if (!settings?.hasKey) {
      change('config')
      return
    }
    busy.current = true
    log([])
    expand(false)
    finish(undefined)
    setRunning(true)
    warn('')
    try {
      finish(await api.start({ task, target }))
    } catch {
      finish({ status: 'error', message: 'Verbindung zur App unterbrochen.', ms: 0 })
    } finally {
      setRunning(false)
      ask(undefined)
      busy.current = false
    }
  }
  async function store(value: string) {
    if (!(await api.key(value))) {
      warn('Schlüssel konnte nicht gespeichert werden. Prüfe den Schlüssel und den Systemschlüsselspeicher.')
      return
    }
    setKey('')
    configure(await api.settings())
    if (value) change('home')
  }
  function answer(yes: boolean) {
    if (approval) api.answer(approval.id, yes)
    ask(undefined)
  }
  function reset(reuse = false) {
    finish(undefined)
    log([])
    expand(false)
    if (!reuse) edit('')
    requestAnimationFrame(() => prompt.current?.focus())
  }
  const dictating = voice.mode !== 'idle'
  const micLabel = {
    idle: 'Auf Deutsch diktieren · lokales Whisper-Modell beim ersten Mal herunterladen',
    recording: 'Diktat beenden',
    asking: 'Mikrofon anfragen',
    processing: 'Lokal transkribieren · beim ersten Mal Modell laden',
  }[voice.mode]

  return (
    <main>
      <div className="sky" aria-hidden>
        <svg viewBox="0 0 620 120" preserveAspectRatio="none">
          <path d="M50 112Q370 -12 458 30T625 0V120Z" fill="#eff3ff" opacity=".58" />
          <path d="M0 94C260 146 384 -30 630 45V115H0" fill="#fafbff" opacity=".5" />
          <path
            d="M160 73C330 -5 363 86 431 24S487 75 391 35Q318 6 260 -3"
            fill="none"
            stroke="#fff"
            strokeWidth="1.6"
            strokeDasharray="4 5"
            opacity=".85"
          />
        </svg>
      </div>
      <header>
        {panel === 'home' ? (
          <div className="brand">
            <Brand />
            Glide
          </div>
        ) : (
          <>
            <button title="Zurück" onClick={() => change('home')}>
              <ArrowLeft />
            </button>
            <strong>{panel === 'scope' ? 'Zugriff wählen' : 'Einstellungen'}</strong>
          </>
        )}
        <div className="grow" />
        {panel === 'home' && (
          <button title="Einstellungen" disabled={running || dictating} onClick={() => change('config')}>
            <Settings2 />
          </button>
        )}
        <button
          title="Ausblenden"
          onClick={() => {
            if (dictating) voice.cancel()
            api.hide()
          }}
        >
          <Minus />
        </button>
        <button title="Glide beenden" onClick={() => api.quit()}>
          <X />
        </button>
      </header>
      {panel === 'config' ? (
        <section className="sheet settings">
          <strong>DeepSeek Flash</strong>
          <p>
            {settings?.hasKey
              ? 'Ein API-Schlüssel ist hinterlegt.'
              : 'Gib deinen DeepSeek-API-Schlüssel ein, um zu starten.'}{' '}
            Aufträge und gelesene Inhalte werden an DeepSeek gesendet. Nutze nur Testdaten.
          </p>
          {!settings?.envKey && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (key.trim()) void store(key.trim())
              }}
            >
              <input
                autoFocus
                type="password"
                autoComplete="off"
                placeholder={settings?.hasKey ? 'Neuer API-Schlüssel' : 'DeepSeek-API-Schlüssel'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <button className="primary" disabled={!key.trim()}>
                Speichern
              </button>
            </form>
          )}
          {settings?.hasKey && !settings.envKey && (
            <button className="text" onClick={() => store('')}>
              Schlüssel entfernen
            </button>
          )}
          <hr />
          <strong>Bedienung</strong>
          <p>
            {settings?.toggle ? shortcut + 'Leertaste für Glide. ' : 'Globales Einblenden nicht verfügbar. '}
            {settings?.halt
              ? shortcut + 'Esc stoppt den Auftrag auch in anderen Apps.'
              : 'Zum Stoppen in Glide Esc drücken.'}
          </p>
          <p>
            Das Diktat nutzt Whisper lokal. Beim ersten Mal lädt Glide das Modell von Hugging Face. Du kannst
            den Text vor dem Senden prüfen.
          </p>
        </section>
      ) : panel === 'scope' ? (
        <section className="sheet settings">
          <strong>Arbeitsordner</strong>
          <p>Glide darf hier Dateien lesen und neu anlegen. Bestehende Dateien bleiben erhalten.</p>
          <button
            className="soft"
            onClick={async () => {
              if (await api.folder()) warn('Ordner konnte nicht geöffnet werden.')
            }}
          >
            <FolderOpen />
            Ordner öffnen
          </button>
          <hr />
          <strong>Zusätzlich eine App bedienen</strong>
          <p>
            Öffne ein einzelnes Testfenster in einer VM oder einem separaten Benutzerkonto. Glide sendet die
            lesbaren Fensterinhalte an DeepSeek. Klicks, Eingaben und Bilder musst du einzeln freigeben.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              choose(draft.trim())
              change('home')
            }}
          >
            <input
              autoFocus
              placeholder={mac ? 'App-Name, z. B. TextEdit' : 'Name der geöffneten App'}
              maxLength={128}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="primary" disabled={!draft.trim()}>
              Freigeben
            </button>
          </form>
          <p>{desktop || 'Desktop-Zugriff wird geprüft …'}</p>
          <button
            className="text"
            onClick={() => {
              choose('')
              change('home')
            }}
          >
            Nur Arbeitsordner verwenden
          </button>
        </section>
      ) : (
        <>
          <section className="sheet">
            {!running && !result ? (
              <>
                <textarea
                  ref={prompt}
                  autoFocus
                  rows={2}
                  maxLength={4000}
                  value={task}
                  aria-label="Auftrag"
                  placeholder="Was soll ich für dich erledigen?"
                  onChange={(e) => edit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void submit()
                    }
                  }}
                />
                <div className="row">
                  <button
                    className="scope"
                    disabled={dictating}
                    title="Zugriff wählen"
                    onClick={() => change('scope')}
                  >
                    {target ? <Monitor /> : <FolderOpen />}
                    <span>{target || 'Arbeitsordner'}</span>
                    <ChevronDown size={14} />
                  </button>
                  <div className="grow" />
                  <button
                    className={'mic ' + voice.mode}
                    title={micLabel}
                    onClick={() => {
                      warn('')
                      void voice.toggle()
                    }}
                  >
                    {voice.mode === 'processing' ? (
                      <LoaderCircle className="spin" />
                    ) : voice.mode === 'recording' ? (
                      <Square fill="currentColor" />
                    ) : (
                      <Mic />
                    )}
                  </button>
                  <button
                    className="send"
                    title="Auftrag starten"
                    disabled={!task.trim() || dictating}
                    onClick={submit}
                  >
                    <ArrowUp size={22} />
                  </button>
                </div>
                {dictating && (
                  <div className="dictate">
                    {voice.mode === 'recording'
                      ? 'Ich höre zu … Zum Beenden auf das Quadrat klicken.'
                      : micLabel}
                    <button onClick={voice.cancel}>Abbrechen</button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="task">{task}</div>
                <div className="row status">
                  {running ? (
                    <LoaderCircle className="spin" />
                  ) : result?.status === 'done' ? (
                    <CircleCheck className="success" />
                  ) : (
                    <CircleAlert className="alert" />
                  )}
                  <strong>
                    {running
                      ? approval
                        ? 'Freigabe erforderlich'
                        : action?.text || 'Starte …'
                      : result?.status === 'done'
                        ? 'Erledigt'
                        : result?.status === 'stopped'
                          ? 'Gestoppt'
                          : 'Nicht abgeschlossen'}
                  </strong>
                  <div className="grow" />
                  {running ? (
                    <button className="danger" onClick={() => api.stop()}>
                      <Square size={13} fill="currentColor" />
                      Stopp
                    </button>
                  ) : (
                    <small>{seconds(result?.ms || 0)}</small>
                  )}
                </div>
                {approval && (
                  <div className="approval">
                    <p>{approval.approval}</p>
                    <div className="row">
                      <button onClick={() => answer(false)}>Ablehnen</button>
                      <button className="primary" onClick={() => answer(true)}>
                        Einmal erlauben
                      </button>
                    </div>
                  </div>
                )}
                {result && <p className="message">{result.message}</p>}
                <div className="row">
                  <button className="text" onClick={() => expand(!expanded)}>
                    <FileText />
                    Protokoll ({entries.length})<ChevronDown className={expanded ? 'reverse' : ''} />
                  </button>
                  <div className="grow" />
                  {result && (
                    <>
                      <button title="Auftrag bearbeiten" onClick={() => reset(true)}>
                        <RotateCcw />
                      </button>
                      <button className="soft" onClick={() => reset()}>
                        <Plus />
                        Neuer Auftrag
                      </button>
                    </>
                  )}
                </div>
                {expanded && (
                  <div className="log" ref={tail}>
                    {entries.map((item, i) => (
                      <div key={i}>
                        <small>{seconds(item.ms)}</small>
                        {item.kind === 'observation' ? (
                          <Check />
                        ) : item.kind === 'warning' ? (
                          <CircleAlert />
                        ) : (
                          <AppWindow />
                        )}
                        {item.text}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
          <footer>
            <span className={settings?.hasKey ? 'dot ready' : 'dot'} />
            {settings?.hasKey ? 'DeepSeek Flash' : 'API-Schlüssel fehlt'}
            <div className="grow" />
            <button
              title="Arbeitsordner öffnen"
              onClick={async () => {
                if (await api.folder()) warn('Ordner konnte nicht geöffnet werden.')
              }}
            >
              <FolderOpen />
              Ordner öffnen
            </button>
            {(running ? settings?.halt : settings?.toggle) && (
              <kbd>
                {shortcut}
                {running ? 'Esc' : 'Space'}
              </kbd>
            )}
          </footer>
        </>
      )}
      {notice && (
        <div className="notice" role="alert">
          {notice}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
