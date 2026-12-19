# Glide

Schwebender Desktop-Assistent mit Electron, React, TypeScript, DeepSeek und der nativen Rust-CLI agent-desktop 1.4.1. Unter „Einstellungen“ → „Sprache“ kannst du zwischen Deutsch und Englisch wechseln. Glide merkt sich die Auswahl für Oberfläche, Antworten, Diktat und Live-Sprache. Es gibt keinen lokalen Webserver.

[Performance-Verlauf nach Commit](perf/README.md) · [DeepSeek-Modellvergleich](bench/models.md) · [Benchmark-Anleitung](bench/README.md) · [PDF-Praxistest](bench/fixtures/README.md) · [Vergleich mit Skydive](agents/skydive.md)

## Start

Für Coding-Agenten gilt [AGENTS.md](AGENTS.md). Alle Builds und Tests laufen in der persönlichen Boat-VM. Die folgenden Befehle gelten innerhalb der Entwicklungsumgebung. Die [Anleitung für Boat](agents/skills/benchmarks.md) beschreibt den Abgleich mit Git und die Desktop-Sitzung.

Node.js 24 und npm verwenden. Nach einem frischen Checkout im Projektordner ausführen.

```sh
npm ci
npm start
```

Beim ersten Start den eigenen DeepSeek-Schlüssel in den Einstellungen eingeben. Glide speichert ihn über Electron safeStorage verschlüsselt im Benutzerprofil außerhalb des Repositories. Unter Linux ist dafür ein unterstützter Schlüsselspeicher nötig. Alternativ wird DEEPSEEK_API_KEY aus der Umgebung des Prozesses gelesen. Ein gesetzter Umgebungswert hat Vorrang. Für einen Import über eine sichere Dateiumleitung gibt es nach dem Build auch `node launch.mjs --import-key < /pfad/zur/geschützten/datei`.

Die Kopfzeile zeigt das aktive Modell und die Denkstufe. Ein Klick öffnet den Wechsel zwischen DeepSeek V4 Pro und Flash sowie aus, niedrig, hoch oder maximal. Voreingestellt ist V4 Pro mit niedriger Denkstufe. Glide speichert die Auswahl lokal. Im Protokoll bleibt die Auswahl des letzten Laufs sichtbar. Für die optionalen Live-Funktionen gibt es einen getrennten Vercel-AI-Gateway-Schlüssel in den Einstellungen. Alternativ unterstützt Glide `AI_GATEWAY_API_KEY` oder nach dem Build `node launch.mjs --import-gateway-key < /pfad/zur/geschützten/datei`. Schlüssel nur über sichere Eingaben übermitteln.

## Live und Führung

- Einfach das Ziel nennen. Glide erkennt sichtbare Fenster, kann zwischen ihnen wechseln und eine Auswahl gängiger grafischer Programme starten. Die Auswahl der Startprogramme ist je Betriebssystem in [desktop.ts](src/core/desktop.ts) definiert. Andere unterstützte Apps lassen sich bedienen, wenn sie geöffnet sind.
- „Zeigen“ kann Fenster in den Vordergrund holen, lesen und Elemente markieren. Es tippt und klickt nicht. Das Overlay verschwindet nach zwölf Sekunden oder über „Markierung aus“.
- „Ausführen“ arbeitet sofort und ohne Bestätigungsdialoge über die sichtbare Oberfläche. Folgeaufträge können sich auf frühere Ergebnisse und andere Apps beziehen. „Neuer Auftrag“ löscht den Gesprächskontext. Glide hält die letzten fünf Aufträge und kurze Ergebniszusammenfassungen im Speicher.
- „Live“ oder ⌘D bzw. Strg+D im Fenster aktiviert die Sprachsteuerung in der gewählten Sprache. [Scribe v2 Realtime](https://vercel.com/ai-gateway/models/elevenlabs/scribe-v2-realtime) verarbeitet über Vercel kontinuierlich 16-kHz-Mono-Audio. Nach einer erkannten Sprechpause startet der transkribierte Auftrag automatisch. Auch Hintergrundgeräusche oder andere Personen können Befehle auslösen. „Stumm“ beendet nur den Audiostream. Ausblenden und das Zeitlimit von fünf Minuten schließen ihn ebenfalls. Der normale Mikrofonknopf bleibt ein lokales, editierbares Diktat.
- Neue Sprache unterbricht einen laufenden Auftrag beim ersten erkannten Textfragment. Auch Tippen im Eingabefeld unterbricht ihn. Bereits ausgelöste Aktionen können noch wirksam werden. „Stopp“ als eigenständige Äußerung beendet im Live-Modus auch das Zuhören. Für sofortigen Abbruch die Stopptaste oder das globale Kürzel verwenden.
- Das Reglersymbol aktiviert bei Bedarf Fensterbilder. Nur dann kann Glide Bilder der verwendeten Fenster an DeepSeek schicken. Bei einem Fensterwechsel wird die Erfassung neu gestartet. Bilder können sensible Daten enthalten.
- Wenn du die Maus zwischen Aktionen bewegst, stoppt Glide. Während einer laufenden Eingabe kann Glide eigene Cursorbewegungen nicht sicher von menschlichen unterscheiden. Verwende dann Esc.
- DeepSeek und Gateway-Nutzung können Kosten verursachen. Die Sprachverbindung wird nach gestreamter Zeit abgerechnet. Aktiviere sie nur in einer geeigneten Testumgebung.

## Ausprobieren

1. Zum Beispiel „Schreib mir eine Textdatei mit der Einkaufsliste Milch, Brot und Kaffee.“
2. Anschließend „Zeig mir die Datei im Dateimanager.“
3. Im Modus „Zeigen“ etwa „Wo ändere ich hier die Schriftgröße?“
4. Über das Mikrofon bis zu 29 Sekunden auf Deutsch oder Englisch diktieren. Ein zweiter Klick beendet die Aufnahme. Whisper Tiny verarbeitet den Ton lokal und lädt beim ersten Mal die Modellgewichte von Hugging Face. Text prüfen und mit Enter absenden. Umschalt+Enter erzeugt eine neue Zeile.

### Fenster und Stopp

- **Esc** stoppt den laufenden Auftrag auch in anderen Apps und beendet die Spracheingabe. Ist die Taste belegt, versucht Glide **F8**. Die tatsächlich verfügbare Taste erscheint neben „Stopp“. Im Leerlauf gibt Glide die Taste wieder frei. Bereits ausgeführte Eingaben bleiben wirksam.
- **⌘⇧Leertaste** blendet Glide auf dem Mac ein und aus. **⌘⇧Esc** bleibt als zusätzliches Stoppkürzel erhalten. Unter Windows und Linux entspricht Strg der Befehlstaste. Verfügbarkeit und Verhalten hängen vom Betriebssystem ab.
- Die Kopfzeile lässt sich verschieben. Während der Ausführung weicht Glide dem Mauszeiger und dem nächsten Eingabeziel aus und kehrt am Ende zur Ausgangsposition zurück. Bei Platzmangel wird der Zielpunkt priorisiert.
- Das Protokollsymbol öffnet die einzelnen Schritte und das Korrekturfeld.

## Zugriff und Grenzen

- Glide bietet dem Modell weder Dateizugriff noch Shell-Befehle an. Dateiaufgaben erfolgen über sichtbare Programme. Ein Papierkorb-Kürzel verlangt eine lesbare Auswahl und einen vollständigen Fensterzustand. Bereits ausgelöste Aktionen können wirksam bleiben.
- Jeder Wechsel bindet eine neue Fenster- und Prozess-ID. Fehlende Bedienungshilfen und unklarer Fokus können einen Auftrag blockieren. Bekannte Konsolen und Passwortmanager werden gefiltert. Das erkennt nicht jede eingebettete Konsole oder vertrauliche Ansicht.
- Aufträge, sichtbare App-Namen, kurze Fenstertitel zur Unterscheidung, Werkzeugergebnisse und gelesene Fensterinhalte gehen an DeepSeek. Es gibt keine Rückfrage vor Änderungen. Fehlbedienungen und manipulative Dokumentinhalte bleiben Risiken. Für den Hackathon die gesamte App und die Zielprogramme in einem getrennten Konto oder einer VM mit Testdaten starten.
- Die Desktop-Sitzung verwendet native Bedienungshilfen und aktuelle Elementreferenzen. Vor Eingaben werden Fensteridentität, Fokus und Ziel kontrolliert. Anschließend liest Glide den Zustand erneut. Das Modell bewertet, ob das Ziel erreicht ist. Ergebnisse können fehlerhaft sein.
- macOS benötigt Bedienungshilfen und für Fensterbilder Bildschirmaufnahme. Unter Windows müssen Ziel und Agent kompatible Berechtigungen haben. Unter Linux werden AT-SPI und ein aktiver Desktop benötigt. Unter Wayland sind unter anderem Fensterbilder und Overlay eingeschränkt. Siehe [Plattformhinweise von agent-desktop](https://github.com/vercel-labs/agent-desktop/tree/v1.4.1/apps/docs/content/docs/platforms).
- Das MVP arbeitet in Modellrunden mit Sprachstream und optionalen Fensterbildern. Es gibt keinen durchgehenden Videostream ins Modell, keine beliebigen Pixelklicks und keinen separaten Playwright-Browser. Die Modellschleife endet nach höchstens 36 Desktop-Runden, 64 angeforderten Werkzeugen oder fünf Minuten. Es gibt keinen Hintergrunddienst nach dem Beenden.

## Entwicklung und Messungen

| Kommando in der VM | Zweck |
| --- | --- |
| `npm run verify` | Typprüfung, Tests und Offline-Szenarien ohne Zugangsdaten |
| `npm run smoke` | Electron, beide Sprachen, Navigation, Fenstergröße und isolierte IPC-Brücke |
| `npm run test:interaction` | Boat mit GTK und xdotool, ohne weitere Glide-Fenster. Prüft globalen Stopp, Ausweichen und einen sichtbaren Testklick mit simuliertem Modell |
| `npm run bench -- --iterations 100` | Alle fünf Bereiche, inklusive separater Electron-Messung |
| `npm run bench:offline` | Schneller lokaler Durchlauf in der VM mit simuliertem Modell und Fenster |
| `npm run bench:performance` | Zeiten einschließlich Start und gerendertem Feedback |
| `npm run bench:accuracy`, `bench:efficiency`, `bench:robustness` | Gleiche Szenarien mit jeweiliger Auswertung |
| `npm run bench:resources -- --idle-seconds 30 --active-seconds 600` | Längere CPU- und RAM-Stichprobe |
| `npm run bench:native` | Sichtbarer Klick in einem nur für den Test erzeugten GTK- oder AppKit-Fenster |
| `npm run bench:live -- --iterations=3` | Kostenpflichtige DeepSeek-Planung auf dem Testformular |
| `npm run bench:speech` | Synthetischer deutscher Satz über Vercel AI Gateway und DeepSeek, ohne Mikrofon, kostenpflichtig |
| `npm run --silent bench:compare -- alt.json neu.json` | Vergleich kompatibler Läufe als JSON mit Fehlerstatus bei verletzten Prüfbedingungen |

[Messmethodik](bench/README.md) und [Ablauf für Coding-Agenten](agents/skills/benchmarks.md) beschreiben die Grenzen der Messungen und die Vergleichsregeln.
