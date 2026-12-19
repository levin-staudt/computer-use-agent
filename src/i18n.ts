export type Language = 'de' | 'en'

// The agent, desktop adapter and approval policy share canonical German messages.
// Translate them only for display. User content and model replies are not a dictionary.
const english: Record<string, string> = {
  'Fenster im Vordergrund bestätigt': 'Verified the foreground window',
  'Vordergrundfenster prüfen': 'Checking the foreground window',
  'Die App ist geöffnet. Ich konnte ihr Fenster aber nicht im Vordergrund bestätigen. Bitte wähle das gewünschte Fenster aus.':
    'The app is open. I could not confirm the requested window was in front. Please select the window you want.',
  'Ich sehe noch kein Fenster der App. Prüfe bitte, ob sie noch lädt oder minimiert ist.':
    'I cannot see an app window yet. Check whether the app is still loading or minimized.',
  'Im Fenster ist keine Änderung zu sehen. Das Ergebnis ist nicht bestätigt. Bitte prüfe das Ziel, bevor du es erneut versuchst.':
    'I could not see a change in the window. Please check the target before trying again.',
  'Das Ergebnis ist nicht bestätigt. Im aktuellen Fenster ist nicht erkennbar, ob alle Schritte erledigt sind. Bitte prüfe den letzten Schritt.':
    'The window does not show whether all steps were completed. Please check the last step.',
  'Ich konnte das Fenster nicht bedienen. Bitte prüfe, ob ein Dialog die App blockiert.':
    'I could not interact with the window. Check whether a dialog is blocking the app.',
  'Die App wurde nicht gefunden. Prüfe bitte, ob sie installiert ist.':
    'I could not find the app. Check whether it is installed.',
  'Das Fenster hat sich verändert. Ich muss das Bedienelement neu suchen.':
    'The window changed. I need to locate the control again.',
  'Die App wurde bereits einmal gestartet. Bitte prüfe die offenen Fenster.':
    'I already tried to launch this app. Please check the open windows.',
  'Ich konnte den aktuellen Fensterzustand nicht lesen. Bitte prüfe die Bedienungshilfen.':
    'I could not read the current window. Please check accessibility permissions.',
  'Verbindung zur Planung unterbrochen.': 'Connection to the planner interrupted.',
  'Bereich scrollen': 'Scroll region',
  'Element verschieben': 'Drag element',
  'Bildziel verschieben': 'Drag visual target',
  'Maussteuerung nicht verfügbar.': 'Mouse control unavailable.',
  'Bildziel anklicken': 'Click visual target',
  'Verbindung nach Aktionsstart unterbrochen. Zustand prüfen.':
    'Connection lost after starting an action. Check the current state.',
  'Fensterbild ist veraltet.': 'Window image is stale.',
  Lokal: 'Local',
  'Sitzung konnte nicht geschlossen werden.': 'Could not close the desktop session.',
  'Keine Sprache erkannt. Prüfe Mikrofon und Gateway.':
    'No speech detected. Check your microphone and Gateway.',
  'Aufnahme nach 45 Sekunden verworfen.': 'Recording discarded after 45 seconds.',
  'Datei bereits ausgewählt. Öffnen wurde nicht angefordert.':
    'File already selected. Opening it was not requested.',
  'Download bereits ausgelöst. Ergebnis prüfen.': 'Download already requested. Check the result.',
  'Zuerst ein sichtbares Fenster mit desktop_switch öffnen.': 'Select a visible window first.',
  'Unbekanntes Fenster. desktop_windows erneut aufrufen.': 'Unknown window. Refresh the window list.',
  'Fenster wurde ersetzt. desktop_windows erneut aufrufen.': 'Window replaced. Refresh the window list.',
  'App nicht verfügbar.': 'App unavailable.',
  'Fenster suchen': 'Finding windows',
  'Fenster auswählen': 'Selecting window',
  'App öffnen': 'Opening app',
  'Maus bewegt · Auftrag gestoppt': 'Mouse moved · task stopped',
  'Ungültiger Auftrag oder Modellwahl.': 'Invalid task or model.',
  'Auftrag verstehen': 'Understanding the request',
  'Ergebnis auswerten': 'Checking the result',
  'Fenster beobachten': 'Waiting for the window to change',
  'Fenster auslesen': 'Reading the window',
  'Bildbereich vergrößern': 'Magnifying an image region',
  'Fensterbild zur Prüfung verwenden': 'Checking the window image',
  'Fensterbild ist veraltet oder der Ausschnitt liegt außerhalb des Fensters.':
    'The image is outdated or the crop is outside this window.',
  'Das Fenster hat sich verändert. Bitte erneut einlesen.': 'The window changed. Read it again.',
  'Fensterbild nicht verfügbar.': 'Window image unavailable.',
  'Fensterbild auswerten': 'Reviewing the screenshot',
  'Element anklicken': 'Clicking the element',
  'Text eingeben': 'Typing text',
  'Taste drücken': 'Pressing a key',
  'Zustand erfasst': 'Window state captured',
  'Ungültige Aktion verworfen': 'Invalid action discarded',
  'Maus bewegt · weitere Klicks benötigen Freigabe': 'Mouse moved · further clicks need approval',
  'Fensterbilder für diesen Auftrag aktiviert': 'Screenshots enabled for this task',
  'Ein Auftrag läuft bereits.': 'A task is already running.',
  'Ungültiger Auftrag oder App-Name.': 'Invalid task or app name.',
  'Bitte gib einen Auftrag ein.': 'Enter a task.',
  'Auftrag gestoppt. Bisherige Änderungen bleiben erhalten.': 'Task stopped. Changes made so far are kept.',
  'Unterbrochen. Bisherige Änderungen bleiben erhalten.': 'Interrupted. Changes made so far are kept.',
  'Auftrag fehlgeschlagen.': 'Task failed.',
  'Aufgabe nicht abgeschlossen.': 'Task incomplete.',
  'Das Ergebnis konnte nicht bestätigt werden.': 'Could not verify the result.',
  'Aktion abgelehnt. Auftrag angehalten.': 'Action declined. Task stopped.',
  'Aktion fehlgeschlagen.': 'Action failed.',
  'Aktionslimit erreicht. Bitte teile den Auftrag auf.':
    'Action limit reached. Split the task into smaller parts.',
  'Schrittlimit erreicht. Bitte teile den Auftrag auf.':
    'Step limit reached. Split the task into smaller parts.',
  'Das Modell hat wiederholt ungültige Aktionen angefordert.':
    'The model repeatedly requested invalid actions.',
  'Verbindung zur App unterbrochen.': 'Lost connection to the app.',

  'DeepSeek-API-Schlüssel fehlt.': 'Missing DeepSeek API key.',
  'DeepSeek hat keine gültige Antwort geliefert.': 'DeepSeek returned an invalid response.',
  'Antwort zu lang. Bitte teile den Auftrag auf.': 'Response too long. Split the task into smaller parts.',
  'DeepSeek hat die Anfrage abgelehnt.': 'DeepSeek declined the request.',
  'DeepSeek hat den API-Schlüssel abgelehnt.': 'DeepSeek rejected the API key.',
  'Das DeepSeek-Guthaben reicht nicht aus.': 'Insufficient DeepSeek credit.',
  'DeepSeek hat nicht rechtzeitig geantwortet.': 'DeepSeek timed out.',
  'Unlesbare Antwort von DeepSeek.': 'Could not read the response from DeepSeek.',
  'DeepSeek ist nicht erreichbar. Prüfe deine Verbindung.':
    'Could not reach DeepSeek. Check your connection.',
  'DeepSeek ist ausgelastet oder offline. Neuer Versuch …': 'DeepSeek is busy or offline. Retrying…',
  'Schlüssel konnte nicht gespeichert werden. Prüfe den Schlüssel und den Systemschlüsselspeicher.':
    'Could not save the key. Check your key and the system keychain.',
  'Gateway-Schlüssel fehlt. Öffne nach dem Auftrag die Einstellungen.':
    'Missing Gateway key. Open settings when this task finishes.',
  'Gateway-Schlüssel konnte nicht gespeichert werden.': 'Could not save the Gateway key.',
  'Gateway-Schlüssel gespeichert.': 'Gateway key saved.',
  'Gateway-Schlüssel entfernt.': 'Gateway key removed.',

  'Mikrofon nicht verfügbar. Bitte prüfe die Systemfreigabe.':
    'Microphone unavailable. Check your system permissions.',
  'Diktat nicht erkannt. Prüfe beim ersten Start auch die Internetverbindung für den Modelldownload.':
    'Could not understand the dictation. The first use requires an internet connection to download the model.',
  'Live-Sprache nicht verfügbar. Prüfe Gateway-Schlüssel und Guthaben.':
    'Live voice unavailable. Check your Gateway key and credit.',
  'Fünf Minuten erreicht. Starte die Spracheingabe bei Bedarf erneut.':
    'Five-minute limit reached. Start voice input again to continue.',
  'Zugriff verweigert. Prüfe deinen Vercel AI Gateway-Schlüssel.':
    'Access denied. Check your Vercel AI Gateway key.',
  'Das Budget im Vercel AI Gateway reicht nicht aus.': 'Insufficient Vercel AI Gateway budget.',
  'Spracherkennung zurzeit ausgelastet. Bitte versuche es später erneut.':
    'Speech recognition is busy. Try again later.',
  'Live-Transkription unterbrochen. Prüfe Netzwerk, Gateway-Schlüssel und Guthaben.':
    'Live transcription interrupted. Check your network, Gateway key and credit.',
  'Vercel AI Gateway-Schlüssel fehlt.': 'Missing Vercel AI Gateway key.',
  'Diese Sprachsitzung ist nicht verfügbar.': 'This voice session is unavailable.',
  'Audio konnte nicht rechtzeitig übertragen werden. Bitte neu starten.':
    'Audio transmission timed out. Restart voice input.',
  'Der Sprachauftrag ist zu lang. Bitte in kürzere Sätze aufteilen.':
    'Voice request too long. Split it into shorter sentences.',
  'Sprachsitzung beendet. Bitte bei Bedarf neu starten.': 'Voice session ended. Restart to continue.',

  'Bedienungshilfen in den Systemeinstellungen erlauben': 'Allow accessibility access in System Settings',
  'Desktop-Steuerung bereit': 'Desktop control ready',
  'Desktop-Berechtigung ungeklärt': 'Desktop permission unknown',
  'agent-desktop nicht erreichbar': 'Could not reach agent-desktop',
  'Berechtigung fehlt. Bitte die Bedienungshilfen und ggf. Bildschirmaufnahme prüfen.':
    'Missing permission. Check accessibility and screen recording permissions.',
  'Mehrere mögliche Ziele. Bitte nur ein Fenster der gewählten App offen lassen.':
    'Multiple targets found. Leave only one window of the selected app open.',
  'Ansicht geändert. Bitte neu einlesen.': 'View changed. Read the window again.',
  'Bitte die App öffnen und ihren genauen Namen prüfen.': 'Open the app and check its exact name.',
  'Kein Fenster gefunden. Bitte die App öffnen.': 'No window found. Open the app.',
  'Diese Aktion ist auf diesem Desktop nicht verfügbar.': 'This action is unavailable on this desktop.',
  'Zeitlimit für die Desktop-Aktion erreicht.': 'Desktop action timed out.',
  'Fensterinhalt zu groß. Bitte das Fenster verkleinern.':
    'Too much window content. Make the window smaller.',
  'agent-desktop konnte nicht gestartet werden.': 'Could not start agent-desktop.',
  'Eingabe konnte nicht übermittelt werden.': 'Could not send input.',
  'Die Texteingabe könnte verspätet erscheinen. Ich habe sie nicht wiederholt. Bitte prüfe das Feld.':
    'The text may appear late. I did not type it again. Please check the field.',
  'Keine gültige Antwort von agent-desktop.': 'Invalid response from agent-desktop.',
  'Ziel-Fenster stimmt nicht überein.': 'Target window mismatch.',
  'Ungültiger Elementverweis.': 'Invalid element reference.',
  'Mehrdeutiger Elementverweis.': 'Ambiguous element reference.',
  'Bitte einen gültigen App-Namen eingeben.': 'Enter a valid app name.',
  'Das freigegebene Fenster wurde ersetzt. Bitte neuen Auftrag starten.':
    'The shared window was replaced. Start a new task.',
  'Das freigegebene Fenster ist nicht im Vordergrund.': 'The shared window is no longer in front.',
  'Unbekannter oder veralteter Verweis. Bitte Fenster neu einlesen.':
    'Unknown or outdated reference. Read the window again.',
  'Element nicht sichtbar.': 'The element is not visible.',
  'Das Element hat keine aktuelle Bildschirmposition.': 'The element has no current screen position.',
  'Element liegt außerhalb des freigegebenen Fensters.': 'The element is outside the shared window.',
  'Element nicht bedienbar.': 'Cannot interact with this element.',
  'Bitte ein sichtbares Textfeld wählen.': 'Choose a visible text field.',
  'Keine Konsolenbefehle in der Dateiverwaltung.': 'Console commands are not allowed in the file manager.',
  'Element oder Fenster geändert. Bitte neu einlesen.': 'Element or window changed. Read the window again.',
  'Fokus oder Position geändert. Bitte neu einlesen.': 'Focus or position changed. Read the window again.',
  'Zuerst das aktive Fenster prüfen.': 'Check the active window first.',
  'Auswahl nicht eindeutig erkennbar.': 'Could not identify the selection.',
  'Fenster oder Auswahl geändert. Bitte neu einlesen.': 'Window or selection changed. Read the window again.',
  'Kein PNG-Fensterbild verfügbar.': 'No PNG screenshot available.',
  'Ungültiger App-Name.': 'Invalid app name.',
  'Desktop-Sitzung ungültig.': 'Invalid desktop session.',
  'Desktop-Sitzung beendet.': 'Desktop session ended.',
  'Fensterbild nicht freigegeben oder ungültig.': 'Screenshot invalid or not approved.',
  'Kein aktuelles Fensterbild. Bitte Bildschirmaufnahme erlauben und das Fenster sichtbar lassen.':
    'No current window image. Allow screen recording and keep the window visible.',
  'Das Fensterbild konnte nicht ausgewertet werden.': 'The window image could not be analyzed.',
  'Texteinfügemarke geändert. Bitte neu einlesen.': 'The insertion point changed. Read the window again.',
  'Ungültige Aktion verworfen. Prüfe die verfügbaren Elemente und Tastenkürzel.':
    'Invalid action discarded. Check the available elements and keyboard shortcuts.',
  'CSV mit unterschiedlicher Spaltenzahl. Bei Dezimalkommas Semikolon als Trennzeichen verwenden oder Werte in Anführungszeichen setzen.':
    'CSV column counts differ. Quote decimal commas or use a semicolon delimiter.',
}

// Match the fixed frame of the approval only. Names, escaped JSON strings,
// coordinates, key combinations and selection contents must remain verbatim.
export function localizeApproval(text: string, language: Language): string {
  if (language === 'de') return text
  const shot = /^Ein Fenster von (.+) als Bild an DeepSeek senden\?$/s.exec(text)
  if (shot) return `Send a screenshot of the ${shot[1]} window to DeepSeek?`
  if (!text.includes(' · ')) return text
  const keyboard = ' mit Enter aktivieren?'
  if (text.endsWith(keyboard)) return `Activate ${text.slice(0, -keyboard.length)} with Enter?`
  const click = ' anklicken?'
  if (text.endsWith(click)) return `Click ${text.slice(0, -click.length)}?`
  const type = /^(.+) · ("(?:[^"\\]|\\.)*") eingeben\?$/s.exec(text)
  if (type) return `Type ${type[2]} into ${type[1]}?`
  const press = /^(.+) · ([a-z0-9+]+) drücken\?$/s.exec(text)
  const trash =
    /^(.+) · Auswahl mit (delete|cmd\+backspace) löschen\? Je nach Laufwerk kann die Löschung endgültig sein\.$/s.exec(
      text,
    )
  const match = press ?? trash
  if (!match) return text
  const target = match[1].replace(/^(.+) · Auswahl (\[".*"\])$/s, '$1 · Selection $2')
  return press
    ? `${target} · Press ${match[2]}?`
    : `${target} · Delete the selection with ${match[2]}? Depending on the drive, deletion may be permanent.`
}

function message(text: string): string {
  if (Object.hasOwn(english, text)) return english[text]
  if (text.includes('Vercel AI Gateway')) {
    const direct = text.replace('Vercel AI Gateway', 'DeepSeek')
    if (Object.hasOwn(english, direct) || /^DeepSeek-Anfrage fehlgeschlagen \(HTTP \d+\)\.$/.test(direct))
      return message(direct).replace('DeepSeek', 'Vercel AI Gateway')
  }
  const http = /^DeepSeek-Anfrage fehlgeschlagen \(HTTP (\d+)\)\.$/.exec(text)
  if (http) return `DeepSeek request failed (HTTP ${http[1]}).`
  const desktop = /^Desktop-Aktion fehlgeschlagen \(([A-Z_]+)\)\.$/.exec(text)
  if (desktop) return `Desktop action failed (${desktop[1]}).`
  const window = /^Kein sichtbares, bedienbares Fenster von (.+) gefunden\.$/s.exec(text)
  if (window) return `No visible, accessible window found for ${window[1]}.`
  return localizeApproval(text, 'en')
}

export function localize(text: string, language: Language): string {
  if (language === 'de') return text
  const reading = 'Fenster lesen · '
  const automatic = 'Automatisch freigegeben · '
  const failed = 'Mehrere Aktionen fehlgeschlagen. '
  if (text.startsWith(reading)) return 'Reading window · ' + text.slice(reading.length)
  if (text.startsWith(automatic))
    return 'Approved automatically · ' + localizeApproval(text.slice(automatic.length), language)
  if (text.startsWith(failed)) return 'Several actions failed. ' + message(text.slice(failed.length))
  return message(text)
}

// Turn driver diagnostics into instructions for the operator. Keep the original
// code in the activity log for troubleshooting, not in the chat summary.
export function explainFailure(text: string, language: Language): string {
  const de = language === 'de'
  const detail = text.replace(/^Mehrere Aktionen fehlgeschlagen\. /, '')
  if (/^Desktop-Aktion fehlgeschlagen \([A-Z_]+\)\.$/.test(detail))
    return de
      ? 'Die App hat die Aktion nicht bestätigt. Bitte prüfe im Fenster, ob sie bereits ausgeführt wurde.'
      : 'The app did not confirm the action. Check the window to see if it already took effect.'
  if (
    [
      'Unbekannter oder veralteter Verweis. Bitte Fenster neu einlesen.',
      'Ansicht geändert. Bitte neu einlesen.',
      'Element oder Fenster geändert. Bitte neu einlesen.',
      'Fokus oder Position geändert. Bitte neu einlesen.',
      'Fenster wurde ersetzt. desktop_windows erneut aufrufen.',
      'Unbekanntes Fenster. desktop_windows erneut aufrufen.',
    ].includes(detail)
  )
    return de
      ? 'Die Ansicht hat sich geändert. Ich konnte das Ziel nicht mehr sicher erkennen. Bitte bringe das gewünschte Fenster nach vorne.'
      : 'The view changed and I lost track of the target. Bring the intended window to the front.'
  if (
    detail === 'Zuerst ein sichtbares Fenster mit desktop_switch öffnen.' ||
    detail === 'Das freigegebene Fenster ist nicht im Vordergrund.'
  )
    return de
      ? 'Das gewünschte Fenster ist nicht im Vordergrund. Bitte wähle es aus und versuche es erneut.'
      : 'The target window is not in front. Select it and try again.'
  if (detail === 'DeepSeek-Anfrage fehlgeschlagen (HTTP 429).')
    return de
      ? 'DeepSeek nimmt gerade zu viele Anfragen entgegen. Bitte warte kurz und versuche es erneut.'
      : 'DeepSeek is rate-limiting requests. Wait a moment and try again.'
  if (detail === 'Das Modell hat wiederholt ungültige Aktionen angefordert.')
    return de
      ? 'Ich habe kein passendes Bedienelement gefunden. Bitte nenne die App und das gewünschte Ziel.'
      : 'I could not find a suitable control. Please specify the app and the target.'
  return localize(text, language)
}
