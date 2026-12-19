export type Language = 'de' | 'en'

// The agent, desktop adapter and approval policy share canonical German messages.
// Translate them only for display. User content and model replies are not a dictionary.
const english: Record<string, string> = {
  'Verbindung zur Planung unterbrochen.': 'Connection to the planner interrupted.',
  'Bereich scrollen': 'Scroll region',
  'Element verschieben': 'Drag element',
  'Bildziel verschieben': 'Drag visual target',
  'Maussteuerung nicht verfügbar.': 'Mouse control unavailable.',
  'Bildziel anklicken': 'Click visual target',
  'Aktion prüfen': 'Review action',
  'Aktion nicht unabhängig bestätigt.': 'Action could not be independently approved.',
  'Ergebnis unabhängig prüfen': 'Verify outcome independently',
  'Ergebnis nicht ausreichend belegt.': 'Insufficient evidence of completion.',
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
  'Element markieren': 'Highlighting the element',
  'Fenster auslesen': 'Reading the window',
  'Fensterbild auswerten': 'Reviewing the screenshot',
  'Element anklicken': 'Clicking the element',
  'Text eingeben': 'Typing text',
  'Taste drücken': 'Pressing a key',
  'Zustand erfasst': 'Window state captured',
  'Ungültige Aktion verworfen': 'Invalid action discarded',
  'Maus bewegt · weitere Klicks benötigen Freigabe': 'Mouse moved · further clicks need approval',
  'Fensterbilder für diesen Auftrag aktiviert': 'Screenshots enabled for this task',
  'Klick über AI Gateway prüfen': 'Checking the click with AI Gateway',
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
  'Fensterbild nicht verfügbar. Glide nutzt die Bedienungshilfen.':
    'Screenshot unavailable. Glide is using accessibility information.',
  'Unter Wayland ist kein zuverlässiger Zeiger verfügbar. Bitte den Weg im Text erklären.':
    'The pointer is unreliable on Wayland. Explain the steps in text.',
  'Das Element liegt außerhalb des sichtbaren Bildschirms.': 'The element is outside the visible screen.',
  'Der Hinweis konnte nicht eingeblendet werden.': 'Could not show the marker.',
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
