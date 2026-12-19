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
  Mic,
  Minus,
  Monitor,
  Settings,
  SlidersHorizontal,
  Globe2,
  Square,
  X,
  AppWindow,
  RotateCcw,
  LoaderCircle,
  Plus,
  FileText,
} from 'lucide-react'
import '@fontsource-variable/geist/index.css'
import { localize, localizeApproval, type Language } from '../i18n'
import './style.css'
import { useLive } from './live'
import { Turns, voiceCommand } from './turns'
import { useVoice } from './voice'
import type { Settings as Preferences, Entry, Result } from '../shared'

const api = window.glide
const turns = new Turns(api)
document.documentElement.style.setProperty('--height', window.screen.availHeight + 'px')
function Brand() {
  return (
    <svg className="wing" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M1 8.3 23 2l-3.1 6.2L3.3 13z" fill="#6554fa" />
      <path d="m3.3 13 16.6-4.8-3 6.1L5.5 18z" fill="#4730c9" />
      <path d="m5.5 18 11.4-3.7L13.4 21l-5.8 1.8z" fill="#9484ff" />
    </svg>
  )
}

function App() {
  const [settings, configure] = useState<Preferences>()
  const [language, setLanguage] = useState<Language>(() =>
    localStorage.getItem('glide.language') === 'en' ? 'en' : 'de',
  )
  const [stopKey, setStopKey] = useState('')
  const [options, setOptions] = useState(false)
  const t = (de: string, en: string) => (language === 'en' ? en : de)
  const seconds = (ms: number) => (ms / 1000).toFixed(1).replace('.', t(',', '.')) + ' s'
  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('glide.language', language)
  }, [language])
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
    language,
  )
  const live = useLive(
    {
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
    },
    language,
  )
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
  const shortcut = mac ? '⌘ ⇧ ' : t('Strg ⇧ ', 'Ctrl ⇧ ')
  const action = entries.at(-1)
  function change(panel: 'home' | 'config' | 'scope') {
    open(panel)
    setOptions(false)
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
    const keyChanged = api.onStopKey(setStopKey)
    const focus = api.onFocus(() => prompt.current?.focus())
    const observer = new ResizeObserver(() => api.resize(document.getElementById('root')!.offsetHeight))
    observer.observe(document.getElementById('root')!)
    return () => {
      unsubscribe()
      keyChanged()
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
      field.style.height = Math.min(94, field.scrollHeight) + 'px'
    }
  }, [task, panel, running, language, expanded])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && panel === 'home' && !dictating) {
        e.preventDefault()
        toggleLive()
        return
      }
      if (e.key !== 'Escape') return
      if (running || live.active || dictating) halt()
      else if (consent) explain(false)
      else if (options) setOptions(false)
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
    setOptions(false)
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
      language,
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
    setOptions(false)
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
  const audioActive = live.active || dictating
  useEffect(() => {
    api.audioActive(audioActive)
    return () => api.audioActive(false)
  }, [audioActive])
  const micLabel = {
    idle: t('Lokal diktieren', 'Dictate on device'),
    recording: t('Diktat beenden', 'Finish dictation'),
    asking: t('Mikrofon anfragen', 'Requesting microphone access'),
    processing: t('Diktat wird lokal verarbeitet …', 'Transcribing on device…'),
  }[voice.mode]
  const busyUI = running || audioActive
  const quickStop = stopKey === 'unavailable' ? (settings?.halt ? shortcut + 'Esc' : '') : stopKey
  const hasSession = running || !!result
  const compact = running && !expanded
  const setTarget = (app: string) => {
    reset()
    edit(task)
    choose(app)
    change('home')
  }
  const buttonTitle = t('Einstellungen', 'Settings')
  const logTitle = t('Protokoll', 'Activity')
  const placeholder = running
    ? t('Auftrag korrigieren …', 'Correct the task…')
    : last
      ? t('Wie geht es weiter?', 'What’s next?')
      : mode === 'guide'
        ? t('Was soll ich dir zeigen?', 'What should I show you?')
        : t('Was soll ich für dich tun?', 'What can I do for you?')

  function credential(gateway: boolean) {
    const saved = gateway ? settings?.gateway : settings?.hasKey
    const fixed = gateway ? settings?.gatewayEnv : settings?.envKey
    const value = gateway ? gatewayInput : key
    const update = gateway ? enterGateway : setKey
    const save = gateway ? storeGateway : store
    const name = gateway ? 'Vercel AI Gateway' : 'DeepSeek Flash'
    return (
      <div className="setting">
        <div className="row">
          <strong>{name}</strong>
          <span className="grow" />
          {saved && (
            <small className="connected">
              <i />
              {t('Hinterlegt', 'Key saved')}
            </small>
          )}
        </div>
        <p>
          {gateway
            ? t(
                'Für Live-Sprache und die Prüfung automatischer Klicks.',
                'For live voice and automatic click review.',
              )
            : t(
                'Aufträge und freigegebene Fensterinhalte gehen an DeepSeek.',
                'DeepSeek receives tasks and shared window content.',
              )}
        </p>
        {!fixed && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (value.trim()) void save(value.trim())
            }}
          >
            <input
              aria-label={name + t(' API-Schlüssel', ' API key')}
              autoComplete="off"
              type="password"
              autoFocus={!gateway && !saved}
              value={value}
              placeholder={
                saved ? t('Neuer API-Schlüssel', 'New API key') : t('API-Schlüssel eingeben', 'Enter API key')
              }
              onChange={(e) => update(e.target.value)}
            />
            {saved && !value ? (
              <button type="button" className="remove" onClick={() => void save('')}>
                {t('Entfernen', 'Remove')}
              </button>
            ) : (
              <button className="primary" disabled={!value.trim()}>
                {t('Speichern', 'Save')}
              </button>
            )}
          </form>
        )}
      </div>
    )
  }

  return (
    <main className={compact ? 'compact' : ''}>
      <header>
        {panel === 'home' ? (
          <>
            <div className="brand">
              <Brand />
              Glide
            </div>
            <div className="rule" />
            <button
              className="scope"
              disabled={busyUI}
              title={target || t('Zugriff wählen', 'Select app access')}
              onClick={() => change('scope')}
            >
              <Monitor />
              <span>{target || t('App wählen', 'Choose app')}</span>
              {!busyUI && <ChevronDown />}
            </button>
          </>
        ) : (
          <>
            <button data-action="back" title={t('Zurück', 'Back')} onClick={() => change('home')}>
              <ArrowLeft />
            </button>
            <strong>{panel === 'scope' ? t('App wählen', 'Choose app') : buttonTitle}</strong>
          </>
        )}
        <div className="grow" />
        {busyUI ? (
          <button className="stop" onClick={halt}>
            <Square fill="currentColor" />
            {t('Stopp', 'Stop')}
            {quickStop && <kbd>{quickStop}</kbd>}
          </button>
        ) : (
          <>
            {panel === 'home' && (
              <button data-action="settings" title={buttonTitle} onClick={() => change('config')}>
                <Settings />
              </button>
            )}
            <button title={t('Ausblenden', 'Hide')} onClick={() => api.hide()}>
              <Minus />
            </button>
            <button title={t('Glide beenden', 'Quit Glide')} onClick={() => api.quit()}>
              <X />
            </button>
          </>
        )}
      </header>
      {panel === 'config' ? (
        <section className="settings">
          <div className="row language setting">
            <Globe2 />
            <strong>{t('Sprache', 'Language')}</strong>
            <div className="grow" />
            <div className="segment">
              {(['de', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  data-lang={lang}
                  lang={lang}
                  aria-pressed={lang === language}
                  onClick={() => setLanguage(lang)}
                >
                  {lang === 'de' ? 'Deutsch' : 'English'}
                </button>
              ))}
            </div>
          </div>
          {credential(false)}
          {credential(true)}
          <div className="setting shortcuts">
            <div className="row">
              <strong>{t('Glide einblenden', 'Show Glide')}</strong>
              <kbd>
                {settings?.toggle ? shortcut + t('Leertaste', 'Space') : t('Nicht verfügbar', 'Unavailable')}
              </kbd>
            </div>
            <div className="row">
              <strong>{t('Auftrag sofort stoppen', 'Stop immediately')}</strong>
              <kbd>Esc</kbd>
            </div>
            <p>
              {t(
                'Während eines Auftrags gilt Esc auch in anderen Apps. Ist Esc belegt, versucht Glide F8.',
                'Esc works across apps during a task. If unavailable, Glide tries F8.',
              )}
            </p>
            <p>
              {t(
                'Für lokales Diktat lädt Glide einmalig Whisper von Hugging Face.',
                'On-device dictation downloads Whisper from Hugging Face on first use.',
              )}
            </p>
          </div>
        </section>
      ) : panel === 'scope' ? (
        <section className="settings picker">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (draft.trim()) setTarget(draft.trim())
            }}
          >
            <input
              autoFocus
              aria-label={t('App-Name', 'App name')}
              placeholder={t('Geöffnete App suchen', 'Find an open app')}
              maxLength={128}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="primary" disabled={!draft.trim()}>
              {t('Freigeben', 'Allow')}
            </button>
          </form>
          <div className="targets">
            {apps
              .filter((app) => app.toLowerCase().includes(draft.trim().toLowerCase()))
              .map((app) => (
                <button key={app} type="button" aria-pressed={draft === app} onClick={() => setDraft(app)}>
                  <AppWindow />
                  <span>{app}</span>
                  {draft === app && <Check />}
                </button>
              ))}
          </div>
          <p>
            {t(
              'Öffne genau ein Fenster der App. Glide holt es nach vorn und sendet lesbare Inhalte an DeepSeek. Klicks, Eingaben und Bilder benötigen standardmäßig deine Freigabe.',
              'Open one window of the app. Glide brings it forward and sends readable content to DeepSeek. Clicks, typing and images require approval by default.',
            )}
          </p>
          <p>{desktop ? localize(desktop, language) : t('Zugriff wird geprüft …', 'Checking access…')}</p>
          {target && (
            <button className="remove" onClick={() => setTarget('')}>
              {t('Freigabe aufheben', 'Revoke access')} · {target}
            </button>
          )}
        </section>
      ) : (
        <section className="workspace">
          {hasSession && (
            <div className="activity">
              <div className="row status" role="status">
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
                      ? t('Freigabe erforderlich', 'Approval required')
                      : action
                        ? localize(action.text, language)
                        : t('Starte …', 'Starting…')
                    : result?.status === 'done'
                      ? t('Abgeschlossen', 'Completed')
                      : result?.status === 'stopped'
                        ? t('Gestoppt', 'Stopped')
                        : t('Nicht abgeschlossen', 'Incomplete')}
                </strong>
                <div className="grow" />
                {result && <small>{seconds(result.ms)}</small>}
                <button
                  className="logToggle"
                  title={logTitle}
                  aria-expanded={expanded}
                  onClick={() => expand(!expanded)}
                >
                  <FileText />
                  {entries.length}
                  <ChevronDown className={expanded ? 'reverse' : ''} />
                </button>
              </div>
              <div className="task" title={last}>
                {last}
              </div>
              {approval && (
                <div className="approval">
                  <p>{localizeApproval(approval.approval, language)}</p>
                  <div className="row">
                    <button onClick={() => answer(false)}>{t('Ablehnen', 'Deny')}</button>
                    <button className="primary" onClick={() => answer(true)}>
                      {t('Einmal erlauben', 'Allow once')}
                    </button>
                  </div>
                </div>
              )}
              {result && (
                <p className="message">
                  {result.status === 'done' ? result.message : localize(result.message, language)}
                </p>
              )}
              {expanded && (
                <div className="log" ref={tail} aria-label={logTitle}>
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
                      <span>{localize(item.text, language)}</span>
                    </div>
                  ))}
                </div>
              )}
              {result && (
                <div className="row next">
                  {mode === 'guide' && (
                    <button onClick={() => api.clearMarker()}>
                      <EyeOff />
                      {t('Markierung aus', 'Clear marker')}
                    </button>
                  )}
                  <div className="grow" />
                  <button title={t('Auftrag bearbeiten', 'Edit task')} onClick={() => reset(true)}>
                    <RotateCcw />
                  </button>
                  <button onClick={() => reset()}>
                    <Plus />
                    {t('Neuer Auftrag', 'New task')}
                  </button>
                </div>
              )}
            </div>
          )}
          {!compact && (
            <textarea
              ref={prompt}
              autoFocus
              rows={1}
              maxLength={4000}
              value={task}
              aria-label={t('Auftrag', 'Task')}
              placeholder={placeholder}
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
          )}
          {live.active && (
            <div className="listening" role="status">
              <AudioLines />
              {live.status === 'opening'
                ? t('Verbinde …', 'Connecting…')
                : live.draft ||
                  t('Ich höre zu. Sag „Stopp“ zum Beenden.', 'Listening. Say “stop” to finish.')}
              <button onClick={() => live.close()}>{t('Stumm', 'Mute')}</button>
            </div>
          )}
          {consent && (
            <div className="approval">
              <p>
                {t(
                  'Live sendet Mikrofonton über Vercel an ElevenLabs. Nach einer Pause startet der Auftrag automatisch. Wenn du erneut sprichst, unterbrichst du ihn. Kostenpflichtig, maximal fünf Minuten.',
                  'Live sends audio through Vercel to ElevenLabs. Tasks start automatically after a pause. Speaking again interrupts the task. Charges apply, up to five minutes.',
                )}
              </p>
              <div className="row">
                <button onClick={() => explain(false)}>{t('Abbrechen', 'Cancel')}</button>
                <button
                  className="primary"
                  onClick={() => {
                    allow(true)
                    explain(false)
                    warn('')
                    void live.open()
                  }}
                >
                  {t('Live starten', 'Start live voice')}
                </button>
              </div>
            </div>
          )}
          {!compact && (
            <div className="row controls">
              <div className="segment modes" aria-label={t('Modus', 'Mode')}>
                <button
                  data-mode="drive"
                  disabled={running}
                  aria-pressed={mode === 'drive'}
                  title={t('Aktionen ausführen', 'Perform actions')}
                  onClick={() => {
                    setMode('drive')
                    api.clearMarker()
                  }}
                >
                  <MousePointer2 />
                  {t('Ausführen', 'Act')}
                </button>
                <button
                  data-mode="guide"
                  disabled={running}
                  aria-pressed={mode === 'guide'}
                  title={t('Nur zeigen und erklären', 'Only show and explain')}
                  onClick={() => {
                    setMode('guide')
                    setAuto(false)
                  }}
                >
                  <ScanEye />
                  {t('Zeigen', 'Guide')}
                </button>
              </div>
              {target && (
                <button
                  className={'optionsToggle' + (auto || vision ? ' enabled' : '')}
                  title={t('Zugriffsoptionen', 'Access options')}
                  disabled={busyUI}
                  aria-expanded={options}
                  onClick={() => setOptions(!options)}
                >
                  <SlidersHorizontal />
                </button>
              )}
              <div className="grow" />
              <button
                disabled={dictating}
                title={t('Live-Sprache über Vercel AI Gateway', 'Live voice via Vercel AI Gateway')}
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
                title={t('Auftrag starten', 'Start task')}
                disabled={!task.trim() || dictating}
                onClick={() => void submit()}
              >
                <ArrowUp />
              </button>
            </div>
          )}
          {dictating && (
            <div className="listening">
              {voice.mode === 'recording' ? t('Ich höre zu …', 'Listening…') : micLabel}
              <button onClick={voice.cancel}>{t('Abbrechen', 'Cancel')}</button>
            </div>
          )}
          {target && options && (
            <div className="options">
              <label>
                <input
                  type="checkbox"
                  disabled={busyUI}
                  checked={vision}
                  onChange={(e) => setVision(e.target.checked)}
                />
                {t('Geänderte Fensterbilder an DeepSeek senden', 'Send updated window images to DeepSeek')}
              </label>
              {mode === 'drive' && settings?.gateway && (
                <label>
                  <input
                    type="checkbox"
                    disabled={busyUI}
                    checked={auto}
                    onChange={(e) => setAuto(e.target.checked)}
                  />
                  {t(
                    'Einfache Klicks automatisch erlauben. Auftrag und Aktion über Vercel prüfen.',
                    'Allow simple clicks automatically. Check the task and action via Vercel.',
                  )}
                </label>
              )}
            </div>
          )}
        </section>
      )}
      {stopKey === 'unavailable' && busyUI && (
        <div role="alert" className="notice">
          {t(
            'Globale Einzeltaste nicht verfügbar. Verwende die Stopptaste in Glide.',
            'Global single key unavailable. Use Stop in Glide.',
          )}
        </div>
      )}
      {notice && (
        <div className="notice" role="alert">
          {localize(notice, language)}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
