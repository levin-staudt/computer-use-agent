import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines,
  History,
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
import { localize, type Language } from '../i18n'
import './style.css'
import { ChatHistory, costLabel } from './history'
import { usePush } from './push'
import { useLive } from './live'
import { Turns, voiceCommand } from './turns'
import { useVoice } from './voice'
import type { Settings as Preferences, Entry, Result, Progress } from '../shared'

import type { DeepSeekModel, Reasoning } from '../core/types'

const api = window.glide
const models = {
  auto: 'DeepSeek Auto',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek-flash': 'DeepSeek Flash',
} as const
const levels = ['off', 'low', 'high', 'max'] as const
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
  const [panel, open] = useState<'home' | 'config' | 'history'>('home')
  const [selected, select] = useState<string>()
  const [key, setKey] = useState('')
  const [gatewayInput, enterGateway] = useState('')
  const [mode, setMode] = useState<'guide' | 'drive'>('drive')
  const [model, setModel] = useState<DeepSeekModel | 'auto'>(() => {
    const saved = localStorage.getItem('glide.model')
    return saved === 'deepseek-flash' || saved === 'deepseek-v4-pro' ? saved : 'auto'
  })
  const [reasoning, setReasoning] = useState<Reasoning>(
    () => levels.find((level) => level === localStorage.getItem('glide.reasoning')) ?? 'low',
  )
  const [choosing, setChoosing] = useState(false)
  const [used, setUsed] = useState<Pick<Progress, 'engine' | 'reasoning'>>()
  const levelName = { off: t('Aus', 'Off'), low: t('Niedrig', 'Low'), high: t('Hoch', 'High'), max: 'Max' }
  const [vision, setVision] = useState(false)
  const modelLabel =
    models[vision ? 'deepseek-flash' : model] +
    ' · ' +
    levelName[vision && model === 'auto' ? 'off' : reasoning]
  const lastModel =
    used?.engine === 'local'
      ? t('Lokal', 'Local')
      : used?.engine
        ? models[used.engine] + ' · ' + levelName[used.reasoning ?? 'off']
        : modelLabel
  useEffect(() => {
    localStorage.setItem('glide.model', model)
    localStorage.setItem('glide.reasoning', reasoning)
  }, [model, reasoning])
  const [last, remember] = useState('')
  const [task, edit] = useState('')
  const [desktop, setDesktop] = useState('')
  const [notice, warn] = useState('')
  const [running, setRunning] = useState(false)
  const [entries, log] = useState<Entry[]>([])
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
      phrase: spoken,
      error: warn,
    },
    language,
  )
  function spoken(text: string) {
    const command = voiceCommand(text)
    if (command === 'stop') halt()
    else if (command === 'clear') api.clearMarker()
    else void submit(text)
  }
  const [handsFree, setHandsFree] = useState(false)
  const push = usePush(spoken, warn)
  function press(source: 'pointer' | 'key' | 'space') {
    if (handsFree || dictating || panel !== 'home' || push.active) return
    if (!settings?.gateway || !settings.hasKey) {
      change('config')
      return
    }
    if (busy.current) interrupt()
    setOptions(false)
    setChoosing(false)
    warn('')
    void push.press(source)
  }
  function interrupt() {
    turns.stop()
    busy.current = false
    setRunning(false)
    finish({ status: 'stopped', message: 'Unterbrochen. Bisherige Änderungen bleiben erhalten.', ms: 0 })
  }
  function halt() {
    push.cancel()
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
    warn('')
    setChoosing(false)
    void live.open()
  }
  const mac = settings?.platform === 'darwin'
  const shortcut = mac ? '⌘ ⇧ ' : t('Strg ⇧ ', 'Ctrl ⇧ ')
  const action = entries.at(-1)
  function change(panel: 'home' | 'config' | 'history') {
    select(undefined)
    open(panel)
    setOptions(false)
    setChoosing(false)
    enterGateway('')
    warn('')
    setKey('')
    if (panel === 'config') void api.desktop().then(setDesktop)
    if (panel === 'home') requestAnimationFrame(() => prompt.current?.focus())
  }
  useEffect(() => {
    void api.settings().then((info) => {
      configure(info)
      if (!info.hasKey) open('config')
    })
    const unsubscribe = api.onProgress((e) => {
      if (!busy.current) return
      if (e.engine) setUsed({ engine: e.engine, reasoning: e.reasoning })
      log((list) => [...list, e.entry])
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
        if (!e.repeat) {
          if (handsFree) toggleLive()
          else press('key')
        }
        return
      }
      if (e.key !== 'Escape') return
      if (running || audioActive) halt()
      else if (choosing) setChoosing(false)
      else if (options) setOptions(false)
      else if (panel === 'history' && selected) select(undefined)
      else if (panel !== 'home') change('home')
      else api.hide()
    }
    window.addEventListener('keydown', escape)
    const release = (e: KeyboardEvent) => {
      if (e.code === 'KeyD' || e.key.toLowerCase() === 'd' || e.key === 'Control' || e.key === 'Meta')
        push.release('key')
      if (e.code === 'Space' || e.code === 'Enter') push.release('space')
    }
    window.addEventListener('keyup', release)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('keyup', release)
    }
  })

  useEffect(() => api.onHalt(halt))
  async function submit(spoken?: string) {
    const text = (spoken ?? task).trim()
    if ((!spoken && push.active) || !text || voice.mode !== 'idle') return
    if (!settings?.hasKey) {
      change('config')
      return
    }
    setOptions(false)
    busy.current = true
    const followUp = !!last
    remember(text)
    setUsed(undefined)
    edit('')
    log([])
    expand(false)
    finish(undefined)
    setRunning(true)
    warn('')
    setChoosing(false)
    const result = await turns.submit({
      task: text,
      language,
      model,
      reasoning,
      mode,
      vision,
      followUp,
    })
    if (!result) return
    finish(result)
    setRunning(false)
    busy.current = false
  }
  async function storeGateway(value: string) {
    if (!(await api.key(value, true))) {
      warn('Gateway-Schlüssel konnte nicht gespeichert werden.')
      return
    }
    configure(await api.settings())
    enterGateway('')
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
  function reset(reuse = false) {
    setOptions(false)
    setVision(false)
    finish(undefined)
    log([])
    expand(false)
    edit(reuse ? last : '')
    remember('')
    api.clear()
    setChoosing(false)
    warn('')
    requestAnimationFrame(() => prompt.current?.focus())
  }
  const dictating = voice.mode !== 'idle'
  const audioActive = live.active || dictating || push.active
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
  const buttonTitle = t('Einstellungen', 'Settings')
  const historyTitle = t('Chatverlauf', 'Chat history')
  const back = () => (panel === 'history' && selected ? select(undefined) : change('home'))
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
    const name = gateway ? 'Vercel AI Gateway' : 'DeepSeek'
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
                'Halten und sprechen. Beim Loslassen transkribiert MAI 2.5 über Vercel und Glide startet den Auftrag. Freisprechen nutzt ElevenLabs. Luna prüft Aktionen und Ergebnisse mit Ziel und kurzen Fensterauszügen.',
                'Hold to talk. On release MAI 2.5 transcribes via Vercel and Glide starts the task. Hands-free uses ElevenLabs. Luna reviews actions and results using your task and short window excerpts.',
              )
            : t(
                'DeepSeek erhält Aufträge, sichtbare App-Namen und Inhalte der verwendeten Fenster. Glide führt Aktionen ohne Rückfrage aus.',
                'DeepSeek receives tasks, visible app names and content of windows in use. Glide acts without asking for confirmation.',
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
              className="model"
              data-action="model"
              disabled={busyUI}
              title={t('Modell und Denkstufe', 'Model and reasoning') + ' · ' + model}
              aria-expanded={choosing}
              onClick={() => {
                setChoosing(!choosing)
                setOptions(false)
              }}
            >
              <span>{running && lastModel ? lastModel : modelLabel}</span>
              {!busyUI && <ChevronDown />}
            </button>
          </>
        ) : (
          <>
            <button data-action="back" title={t('Zurück', 'Back')} onClick={back}>
              <ArrowLeft />
            </button>
            <strong>{panel === 'history' ? historyTitle : buttonTitle}</strong>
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
              <button data-action="history" title={historyTitle} onClick={() => change('history')}>
                <History />
              </button>
            )}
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
      {panel === 'history' ? (
        <ChatHistory
          language={language}
          selected={selected}
          select={select}
          removed={() => {
            if (last) {
              reset()
              edit(task)
            }
          }}
        />
      ) : panel === 'config' ? (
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
          <div className="setting">
            <strong>{t('Computersteuerung', 'Computer control')}</strong>
            <p>{desktop ? localize(desktop, language) : t('Zugriff wird geprüft …', 'Checking access…')}</p>
            <p>
              {t(
                'Esc stoppt sofort. Bewegst du die Maus zwischen Aktionen, übernimmt Glide keine weiteren Schritte.',
                'Esc stops immediately. Moving the mouse between actions stops the task.',
              )}
            </p>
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
      ) : (
        <section className="workspace">
          {choosing && (
            <div className="modelMenu">
              <div className="row">
                <strong>{t('Modell', 'Model')}</strong>
                <div className="segment">
                  {(Object.keys(models) as (keyof typeof models)[]).map((id) => (
                    <button key={id} data-model={id} aria-pressed={model === id} onClick={() => setModel(id)}>
                      {id === 'auto' ? 'Auto' : id === 'deepseek-v4-pro' ? 'V4 Pro' : 'Flash'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="row">
                <strong>{t('Denkstufe', 'Reasoning')}</strong>
                <div className="segment">
                  {levels.map((level) => (
                    <button
                      key={level}
                      data-reasoning={level}
                      aria-pressed={reasoning === level}
                      onClick={() => setReasoning(level)}
                    >
                      {levelName[level]}
                    </button>
                  ))}
                </div>
              </div>
              <p>
                {t(
                  'Auto nutzt Flash für kurze Befehle und Pro für komplexe Ziele. Fensterbilder erfordern Flash.',
                  'Auto uses Flash for short commands and Pro for complex tasks. Window images require Flash.',
                )}
              </p>
            </div>
          )}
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
                    ? action
                      ? localize(action.text, language)
                      : t('Starte …', 'Starting…')
                    : result?.status === 'done'
                      ? t('Abgeschlossen', 'Completed')
                      : result?.status === 'stopped'
                        ? t('Gestoppt', 'Stopped')
                        : t('Nicht abgeschlossen', 'Incomplete')}
                </strong>
                <div className="grow" />
                {result?.chat && (
                  <button
                    className="chatCost"
                    title={t('Chatkosten in USD', 'Chat cost in USD')}
                    onClick={() => {
                      change('history')
                      select(result.chat?.id)
                    }}
                  >
                    {costLabel(result.chat.cost, language)}
                  </button>
                )}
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
              {result && (
                <p className="message">
                  {result.status === 'done' ? result.message : localize(result.message, language)}
                </p>
              )}
              {expanded && (
                <div className="log" ref={tail} aria-label={logTitle}>
                  <small>{lastModel}</small>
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
              onFocus={() => setChoosing(false)}
              rows={1}
              maxLength={4000}
              readOnly={push.active}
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
          {!compact && (
            <div className="row controls">
              <div className="segment modes" aria-label={t('Modus', 'Mode')}>
                <button
                  data-mode="drive"
                  disabled={busyUI}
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
                  disabled={busyUI}
                  aria-pressed={mode === 'guide'}
                  title={t('Nur zeigen und erklären', 'Only show and explain')}
                  onClick={() => {
                    setMode('guide')
                  }}
                >
                  <ScanEye />
                  {t('Zeigen', 'Guide')}
                </button>
              </div>
              <button
                className={'optionsToggle' + (vision ? ' enabled' : '')}
                title={t('Zugriffsoptionen', 'Access options')}
                disabled={busyUI}
                aria-expanded={options}
                onClick={() => {
                  setOptions(!options)
                  setChoosing(false)
                }}
              >
                <SlidersHorizontal />
              </button>
              <div className="grow" />
              <button
                disabled={dictating || push.phase === 'processing'}
                title={
                  handsFree
                    ? t('Freisprechen mit ElevenLabs', 'Hands-free with ElevenLabs')
                    : t('Zum Sprechen halten · ', 'Hold to talk · ') + (mac ? '⌘' : 'Ctrl') + '+D · MAI 2.5'
                }
                className="live"
                aria-pressed={live.active || push.active}
                onPointerDown={(e) => {
                  if (!handsFree && e.button === 0 && e.isPrimary) {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    press('pointer')
                  }
                }}
                onPointerUp={(e) => {
                  if (e.isPrimary) push.release('pointer')
                }}
                onPointerCancel={() => push.cancel()}
                onLostPointerCapture={push.lostPointer}
                onKeyDown={(e) => {
                  if (!handsFree && (e.code === 'Space' || e.code === 'Enter')) {
                    e.preventDefault()
                    if (!e.repeat) press('space')
                  }
                }}
                onClick={() => {
                  if (handsFree) toggleLive()
                }}
              >
                <AudioLines />
                {handsFree ? 'Live' : t('Halten', 'Hold')}
              </button>
              {push.active && (
                <span className="pushState" role="status">
                  {push.phase === 'recording'
                    ? t('Sprich …', 'Speak…')
                    : push.phase === 'asking'
                      ? t('Start …', 'Starting…')
                      : 'MAI…'}
                </span>
              )}
              {!live.active && !push.active && (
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
              {!push.active && (
                <button
                  className="send"
                  title={t('Auftrag starten', 'Start task')}
                  disabled={!task.trim() || dictating || push.active}
                  onClick={() => void submit()}
                >
                  <ArrowUp />
                </button>
              )}
            </div>
          )}
          {dictating && (
            <div className="listening">
              {voice.mode === 'recording' ? t('Ich höre zu …', 'Listening…') : micLabel}
              <button onClick={voice.cancel}>{t('Abbrechen', 'Cancel')}</button>
            </div>
          )}
          {options && (
            <div className="options">
              <label>
                <input
                  type="checkbox"
                  checked={handsFree}
                  disabled={busyUI}
                  onChange={(e) => setHandsFree(e.target.checked)}
                />
                {t(
                  'Freisprechen statt Halten · ElevenLabs Live',
                  'Hands-free instead of hold · ElevenLabs Live',
                )}
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={busyUI}
                  checked={vision}
                  onChange={(e) => setVision(e.target.checked)}
                />
                {t(
                  'Fensterbilder an Flash senden und Bildklicks erlauben',
                  'Share window images with Flash and allow visual clicks',
                )}
              </label>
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
