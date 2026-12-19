import { test } from 'node:test'
import assert from 'node:assert/strict'
import { explainFailure, localize, localizeApproval } from '../src/i18n'
import { eligibleAction } from '../src/core/decisions'

test('runtime translations preserve uninterpreted names, values and error codes', () => {
  const title = 'Fenster lesen · TextEdit'
  assert.equal(localize(title, 'de'), title)
  assert.equal(localize(title, 'en'), 'Reading window · TextEdit')
  assert.equal(
    localize('DeepSeek-Anfrage fehlgeschlagen (HTTP 429).', 'en'),
    'DeepSeek request failed (HTTP 429).',
  )
  assert.equal(
    localize('Mehrere Aktionen fehlgeschlagen. Element nicht sichtbar.', 'en'),
    'Several actions failed. The element is not visible.',
  )
  for (const text of ['__proto__', 'constructor', 'Text: Fenster auslesen']) {
    assert.equal(localize(text, 'en'), text)
  }
})

test('English approval text preserves quoted input and the real desktop decision stays in German', () => {
  const click = 'Editor · tab "Hilfe" anklicken?'
  assert.equal(localize(click, 'en'), 'Click Editor · tab "Hilfe"?')
  assert.equal(eligibleAction(localize(click, 'de')), true)
  assert.equal(eligibleAction(localize(click, 'en')), false)
  assert.equal(
    localizeApproval('Fenster lesen · tab "Hilfe" anklicken?', 'en'),
    'Click Fenster lesen · tab "Hilfe"?',
  )
  assert.equal(
    localize('Automatisch freigegeben · ' + click, 'en'),
    'Approved automatically · Click Editor · tab "Hilfe"?',
  )
  const value = JSON.stringify('Müll · "Titel" · Auswahl ["A"] anklicken?\n$1')
  const target = 'Editor · textfield "Titel" (x 20, y 15)'
  assert.equal(
    localize(target + ' · ' + value + ' eingeben?', 'en'),
    'Type ' + value + ' into ' + target + '?',
  )
  assert.equal(
    localize('Ein Fenster von Editor als Bild an DeepSeek senden?', 'en'),
    'Send a screenshot of the Editor window to DeepSeek?',
  )
  assert.equal(localize('Editor · ctrl+s drücken?', 'en'), 'Editor · Press ctrl+s?')
  const selection = 'Files · Auswahl ["Eintrag · Auswahl A"]'
  const warning = ' · Auswahl mit delete löschen? Je nach Laufwerk kann die Löschung endgültig sein.'
  assert.equal(
    localize(selection + warning, 'en'),
    'Files · Selection ["Eintrag · Auswahl A"] · Delete the selection with delete? Depending on the drive, deletion may be permanent.',
  )
})

test('keyboard activation is explicit and requires user approval', () => {
  const request = 'chrome · button "Download" mit Enter aktivieren?'
  assert.equal(localizeApproval(request, 'en'), 'Activate chrome · button "Download" with Enter?')
  assert.equal(eligibleAction(request), false)
})

test('chat messages explain driver problems without hiding diagnostics from the log', () => {
  const text = 'Desktop-Aktion fehlgeschlagen (UNKNOWN_ERROR).'
  assert.match(explainFailure(text, 'de'), /Bitte prüfe/)
  assert.match(explainFailure(text, 'en'), /Check the window/)
  assert.match(localize(text, 'en'), /UNKNOWN_ERROR/)
  assert.doesNotMatch(
    explainFailure('Fenster wurde ersetzt. desktop_windows erneut aufrufen.', 'de'),
    /desktop_windows/,
  )
  assert.equal(explainFailure('Missing document “Kosten”.', 'en'), 'Missing document “Kosten”.')
})
