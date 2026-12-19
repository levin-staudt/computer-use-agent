import { useEffect, useState } from 'react'
import { ChevronRight, MessageSquare, Trash2 } from 'lucide-react'
import type { History } from '../main/archive'
import type { Cost } from '../core/cost'
import { explainFailure, type Language } from '../i18n'

export function costLabel(cost: Cost, language: Language) {
  if (!cost.usd)
    return cost.missing
      ? language === 'de'
        ? 'Unbekannt'
        : 'Unknown'
      : language === 'de'
        ? '$0,00'
        : '$0.00'
  const digits = cost.usd < 0.0001 ? 7 : cost.usd < 0.01 ? 5 : 4
  const value = new Intl.NumberFormat(language === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(Math.max(cost.usd, 0.0000001))
  return (cost.missing ? '≥ ' : cost.usd < 0.0000001 ? '< ' : '≈ ') + '$' + value
}

export function ChatHistory({
  language,
  selected,
  select,
  removed,
}: {
  language: Language
  selected?: string
  select: (id?: string) => void
  removed: () => void
}) {
  const [history, update] = useState<History>()
  const [confirm, ask] = useState(false)
  const [failed, fail] = useState(false)
  const t = (de: string, en: string) => (language === 'de' ? de : en)
  useEffect(() => {
    window.glide.history().then(update, () => fail(true))
  }, [])
  useEffect(() => {
    ask(false)
    fail(false)
  }, [selected])
  if (!history)
    return (
      <p className="archive-note">{failed ? t('Verlauf nicht verfügbar.', 'History unavailable.') : '…'}</p>
    )
  const chat = history.chats.find((c) => c.id === selected)
  const date = new Intl.DateTimeFormat(language === 'de' ? 'de-DE' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const price = (cost: Cost) => <span className="price">{costLabel(cost, language)}</span>
  const memory = history.temporary && (
    <p className="archive-note caution">
      {t(
        'Speichern nicht möglich. Neue Nachrichten bleiben nur bis zum Beenden erhalten.',
        'Storage unavailable. New messages are kept only until you quit.',
      )}
    </p>
  )
  async function remove(id: string) {
    if (!(await window.glide.deleteChat(id).catch(() => false))) return fail(true)
    update((prev) => prev && { ...prev, chats: prev.chats.filter((c) => c.id !== id) })
    select()
    if (history?.active === id) removed()
  }
  if (!chat)
    return (
      <section className="archive">
        {memory}
        {!history.chats.length ? (
          <div className="emptyChats">
            <MessageSquare />
            <strong>{t('Noch keine Chats', 'No chats yet')}</strong>
            {t('Dein erster Auftrag erscheint hier.', 'Your first task will appear here.')}
          </div>
        ) : (
          history.chats.map((item) => {
            const last = item.turns.at(-1)!
            return (
              <button className="chatRow" key={item.id} onClick={() => select(item.id)}>
                <span className="chatTitle">
                  <strong>{item.title}</strong>
                  <small>
                    {date.format(last.at)} · {item.count}{' '}
                    {item.count === 1 ? t('Auftrag', 'task') : t('Aufträge', 'tasks')}
                  </small>
                </span>
                {price(item.cost)}
                <ChevronRight />
              </button>
            )
          })
        )}
        <p className="archive-note">
          {t(
            'Die letzten 100 Chats auf diesem Gerät. Kosten in USD, ohne Spracherkennung.',
            'Last 100 chats on this device. Costs in USD excluding transcription.',
          )}
        </p>
      </section>
    )
  return (
    <section className="archive" key={chat.id}>
      {memory}
      <div className="receipt">
        <div className="row">
          <strong>{t('Chatkosten', 'Chat cost')}</strong>
          <span className="grow" />
          {price(chat.cost)}
        </div>
        <small>
          {chat.cost.tokens.toLocaleString(language)} {t('DeepSeek-Tokens', 'DeepSeek tokens')} ·{' '}
          {chat.cost.reviews} {t('Prüfungen', 'reviews')}
        </small>
        <small>
          {t(
            'DeepSeek geschätzt, Gateway laut Anbieter. Ohne Spracherkennung.',
            'DeepSeek estimated, Gateway as reported. Excludes transcription.',
          )}
        </small>
        {!!chat.cost.missing && (
          <small className="caution">
            {t('Für einige Anfragen fehlen Kostendaten.', 'Some request costs are unavailable.')}
          </small>
        )}
      </div>
      {chat.count > chat.turns.length && (
        <p className="archive-note">
          {t(
            'Die Summe umfasst auch ältere Nachrichten. Hier siehst du die letzten 100 Aufträge.',
            'The total includes older messages. Showing the last 100 tasks.',
          )}
        </p>
      )}
      {chat.turns.map((turn, i) => (
        <article key={i} className="chatTurn">
          <small>{date.format(turn.at)}</small>
          <p className="userText">{turn.task}</p>
          <div className="row">
            <strong>
              {turn.model === 'local'
                ? t('Lokal', 'Local')
                : turn.model === 'deepseek-flash'
                  ? 'DeepSeek Flash'
                  : turn.model === 'deepseek-v4-pro'
                    ? 'DeepSeek V4 Pro'
                    : 'Glide'}
            </strong>
            <span className="grow" />
            {turn.status !== 'done' && (
              <small className="caution">
                {turn.status === 'stopped'
                  ? t('Gestoppt', 'Stopped')
                  : turn.status === 'unverified'
                    ? t('Nicht bestätigt', 'Unverified')
                    : t('Fehler', 'Error')}
              </small>
            )}
            {price(turn.cost)}
          </div>
          <p>{turn.status === 'done' ? turn.message : explainFailure(turn.message, language)}</p>
        </article>
      ))}
      <div className="row removeChat">
        {failed && <small role="alert">{t('Löschen fehlgeschlagen.', 'Could not delete.')}</small>}
        <span className="grow" />
        {confirm && <button onClick={() => ask(false)}>{t('Abbrechen', 'Cancel')}</button>}
        <button onClick={() => (confirm ? void remove(chat.id) : ask(true))}>
          <Trash2 />
          {confirm ? t('Endgültig löschen', 'Delete permanently') : t('Chat löschen', 'Delete chat')}
        </button>
      </div>
    </section>
  )
}
