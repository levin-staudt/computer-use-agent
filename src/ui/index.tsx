import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  MousePointer2,
  ScanEye,
  EyeOff,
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
import { useLive } from './live'
import { Turns, voiceCommand } from './turns'
import { useVoice } from './voice'
import type { Settings, Entry, Result } from '../shared'

const api = window.glide
const turns = new Turns(api)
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
  const [gatewayInput, enterGateway] = useState('')
  const [mode, setMode] = useState<'guide' | 'drive'>('drive')
  const [auto, setAuto] = useState(false)
  const [vision, setVision] = useState(false)
  const [allowLive, allow] = useState(false)
  const [consent, explain] = useState(false)
  const [last, remember] = useState('')
  const [task, edit] = useState('')
  const [target, choose] = useState('')
  const [draft, setDraft] = useState('')
  const [apps, setApps] = useState<string[]>([])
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
  const live = useLive({
    interrupt: () => {
      if (busy.current) interrupt()
    },
    phrase: (text) => {
      const command = voiceCommand(text)
      if (command === 'stop') halt()
      else if (command === 'clear') api.clearMarker()
      else void submit(text)
    },
    error: warn,
  })
  function interrupt() {
    turns.stop()
    busy.current = false
    setRunning(false)
    ask(undefined)
    finish({ status: 'stopped', message: 'Unterbrochen. Bisherige Änderungen bleiben erhalten.', ms: 0 })
  }
  function halt() {
    live.close()
    voice.cancel()
    api.clearMarker()
    if (busy.current) interrupt()
  }
  function toggleLive() {
    if (live.active) {
      live.close()
      return
    }
    if (!settings?.gateway || !settings.hasKey) {
      if (running) warn('Gateway-Schlüssel fehlt. Öffne nach dem Auftrag die Einstellungen.')
      else change('config')
      return
    }
    if (!allowLive) {
      explain(true)
      return
    }
    warn('')
    void live.open()
  }
  const mac = settings?.platform === 'darwin'
  const modifier = mac ? '⌘' : 'Strg'
  const shortcut = modifier + ' ⇧ '
  const action = entries.at(-1)
  function change(panel: 'home' | 'config' | 'scope') {
    open(panel)
    explain(false)
    enterGateway('')
    warn('')
    setKey('')
    if (panel === 'scope') {
      setDraft(target)
      setDesktop('')
      setApps([])
      void api.targets().then(setApps)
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
      if (!busy.current) return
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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && panel === 'home' && !dictating) {
        e.preventDefault()
        toggleLive()
        return
      }
      if (e.key !== 'Escape') return
      if (running || live.active) halt()
      else if (consent) explain(false)
      else if (voice.mode !== 'idle') voice.cancel()
      else if (panel !== 'home') change('home')
      else api.hide()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  })

  useEffect(() => api.onHalt(halt))
  async function submit(spoken?: string) {
    const text = (spoken ?? task).trim()
    if (!text || voice.mode !== 'idle') return
    if (!settings?.hasKey) {
      change('config')
      return
    }
    busy.current = true
    const followUp = !!last
    remember(text)
    edit('')
    ask(undefined)
    log([])
    expand(false)
    finish(undefined)
    setRunning(true)
    warn('')
    explain(false)
    const result = await turns.submit({
      task: text,
      target,
      mode,
      auto: !!settings.gateway && auto,
      vision,
      followUp,
    })
    if (!result) return
    finish(result)
    setRunning(false)
    ask(undefined)
    busy.current = false
  }
  async function storeGateway(value: string) {
    if (!(await api.key(value, true))) {
      warn('Gateway-Schlüssel konnte nicht gespeichert werden.')
      return
    }
    configure(await api.settings())
    enterGateway('')
    setAuto(false)
    warn(value ? 'Gateway-Schlüssel gespeichert.' : 'Gateway-Schlüssel entfernt.')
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
    setAuto(false)
    setVision(false)
    finish(undefined)
    log([])
    expand(false)
    edit(reuse ? last : '')
    remember('')
    api.clear()
    explain(false)
    warn('')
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
          <button
            title="Einstellungen"
            disabled={running || dictating || live.active}
            onClick={() => change('config')}
          >
            <Settings2 />
          </button>
        )}
        <button
          title="Ausblenden"
          onClick={() => {
            if (dictating) voice.cancel()
            live.close()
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
          <strong>Vercel AI Gateway</strong>
          <p>
            {settings?.gateway
              ? 'Schlüssel hinterlegt.'
              : 'Für Live-Sprache und automatische Klickprüfung wird ein Gateway-Schlüssel benötigt.'}{' '}
            Scribe v2 Realtime transkribiert Sprache. GPT-6 Luna Decisions prüft ausgewählte Klicks.
          </p>
          {!settings?.gatewayEnv && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (gatewayInput.trim()) void storeGateway(gatewayInput.trim())
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  placeholder="Vercel AI Gateway Key"
                  value={gatewayInput}
                  onChange={(e) => enterGateway(e.target.value)}
                />
                <button className="primary" disabled={!gatewayInput.trim()}>
                  Speichern
                </button>
              </form>
              {settings?.gateway && (
                <button className="text" onClick={() => storeGateway('')}>
                  Gateway-Schlüssel entfernen
                </button>
              )}
            </>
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
            lesbaren Fensterinhalte an DeepSeek. Glide fragt standardmäßig vor jedem Klick, jeder Eingabe und
            jedem Bild.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              reset()
              choose(draft.trim())
              setAuto(false)
              setVision(false)
              change('home')
            }}
          >
            <input
              autoFocus
              placeholder={mac ? 'App-Name, z. B. TextEdit' : 'Name der geöffneten App'}
              list="open-apps"
              maxLength={128}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="primary" disabled={!draft.trim()}>
              Freigeben
            </button>
          </form>
          <datalist id="open-apps">
            {apps.map((app) => (
              <option key={app} value={app} />
            ))}
          </datalist>
          {apps.length > 0 && (
            <div className="targets">
              {apps
                .filter((app) => app.toLocaleLowerCase().includes(draft.trim().toLocaleLowerCase()))
                .map((app) => (
                  <button key={app} className="soft" type="button" onClick={() => setDraft(app)}>
                    {app}
                  </button>
                ))}
            </div>
          )}
          <p>{desktop || 'Desktop-Zugriff wird geprüft …'}</p>
          {target && <p>Aktuell freigegeben · {target}</p>}
          <button
            className="text"
            onClick={() => {
              reset()
              choose('')
              setAuto(false)
              setVision(false)
              change('home')
            }}
          >
            Nur Arbeitsordner verwenden
          </button>
        </section>
      ) : (
        <>
          <section className="sheet">
            {(running || result) && (
              <div className="activity">
                <div className="task">{last}</div>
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
                        ? 'Abgeschlossen'
                        : result?.status === 'stopped'
                          ? 'Gestoppt'
                          : 'Nicht abgeschlossen'}
                  </strong>
                  <div className="grow" />
                  {running ? (
                    <button className="danger" onClick={halt}>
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
              </div>
            )}

            <textarea
              ref={prompt}
              autoFocus
              rows={last ? 1 : 2}
              maxLength={4000}
              value={task}
              aria-label="Auftrag"
              placeholder={
                running
                  ? 'Auftrag korrigieren …'
                  : last
                    ? 'Was soll ich als Nächstes tun?'
                    : mode === 'guide'
                      ? 'Was soll ich dir zeigen?'
                      : 'Was soll ich für dich erledigen?'
              }
              onChange={(e) => {
                if (busy.current) interrupt()
                edit(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit()
                }
              }}
            />
            {live.active && (
              <div className="listening" role="status">
                <AudioLines />
                {live.status === 'opening'
                  ? 'Verbinde …'
                  : live.draft || 'Ich höre zu. Sag „Stopp“, um zu beenden.'}
                <button onClick={() => live.close()}>Stumm</button>
              </div>
            )}
            {consent && (
              <div className="approval">
                <p>
                  Live überträgt dein Mikrofon über Vercel an ElevenLabs. Nach Sprechpausen startet Glide den
                  Auftrag automatisch. Wenn du erneut sprichst, unterbricht das den laufenden Auftrag. Maximal
                  fünf Minuten, kostenpflichtig.
                </p>
                <div className="row">
                  <button onClick={() => explain(false)}>Abbrechen</button>
                  <button
                    className="primary"
                    onClick={() => {
                      allow(true)
                      explain(false)
                      warn('')
                      void live.open()
                    }}
                  >
                    Live starten
                  </button>
                </div>
              </div>
            )}
            <div className="row controls">
              <button
                className="scope"
                disabled={running || dictating || live.active}
                title="Zugriff wählen"
                onClick={() => change('scope')}
              >
                {target ? <Monitor /> : <FolderOpen />}
                <span>{target || 'Arbeitsordner'}</span>
                <ChevronDown />
              </button>
              <div className="modes" aria-label="Modus">
                <button
                  disabled={running}
                  aria-pressed={mode === 'guide'}
                  title="Nur zeigen und erklären"
                  onClick={() => {
                    setMode('guide')
                    setAuto(false)
                  }}
                >
                  <ScanEye />
                  Zeigen
                </button>
                <button
                  disabled={running}
                  aria-pressed={mode === 'drive'}
                  title="Aktionen ausführen"
                  onClick={() => {
                    setMode('drive')
                    api.clearMarker()
                  }}
                >
                  <MousePointer2 />
                  Tun
                </button>
              </div>
              <div className="grow" />
              <button
                disabled={dictating}
                title="Live-Sprache über Vercel AI Gateway"
                className="live"
                aria-pressed={live.active}
                onClick={toggleLive}
              >
                <AudioLines />
                Live
              </button>
              {!live.active && (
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
              )}
              <button
                className="send"
                title={running ? 'Auftrag korrigieren' : 'Auftrag starten'}
                disabled={!task.trim() || dictating}
                onClick={() => void submit()}
              >
                <ArrowUp />
              </button>
            </div>
            {dictating && (
              <div className="dictate">
                {voice.mode === 'recording' ? 'Ich höre zu … Zum Beenden auf das Quadrat klicken.' : micLabel}
                <button onClick={voice.cancel}>Abbrechen</button>
              </div>
            )}
            {target && (
              <div className="options">
                <label>
                  <input
                    type="checkbox"
                    disabled={running || live.active}
                    checked={vision}
                    onChange={(e) => setVision(e.target.checked)}
                  />
                  Geänderte Fensterbilder während der Arbeit an DeepSeek senden
                </label>
                {mode === 'drive' && settings?.gateway && (
                  <label>
                    <input
                      type="checkbox"
                      disabled={running || live.active}
                      checked={auto}
                      onChange={(e) => setAuto(e.target.checked)}
                    />
                    Einfache Klicks automatisch erlauben · Auftrag und Aktion über Vercel prüfen
                  </label>
                )}
              </div>
            )}
          </section>
          <footer>
            <span className={settings?.hasKey ? 'dot ready' : 'dot'} />
            {settings?.hasKey ? 'DeepSeek Flash' : 'API-Schlüssel fehlt'}
            <div className="grow" />
            {mode === 'guide' && last && (
              <button onClick={() => api.clearMarker()}>
                <EyeOff />
                Markierung aus
              </button>
            )}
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
