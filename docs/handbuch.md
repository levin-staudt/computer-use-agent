# Glide im Detail

[Zurück zur Übersicht](../README.md) · [Messwerte](../perf/README.md) · [Testanleitung](../agents/skills/benchmarks.md)

## App und Schlüssel

Beim ersten Start den eigenen DeepSeek-Schlüssel in den Einstellungen eingeben. Glide speichert ihn über Electron safeStorage verschlüsselt im Benutzerprofil außerhalb des Repositories. Unter Linux ist dafür ein unterstützter Schlüsselspeicher nötig. Alternativ wird DEEPSEEK_API_KEY aus der Umgebung des Prozesses gelesen. Ein gesetzter Umgebungswert hat Vorrang. Für einen Import über eine sichere Dateiumleitung gibt es nach dem Build auch `node launch.mjs --import-key < /pfad/zur/geschützten/datei`.

Die Kopfzeile zeigt **DeepSeek Flash · Hoch · Vision**. CLI und App verwenden diese Einstellungen für die Desktop-Planung, auch nach einem Neustart oder in einem neuen Chat. Frühere Modellpräferenzen bleiben wirkungslos. Push-to-Talk und Freisprechen erfordern einen separaten Vercel-AI-Gateway-Schlüssel. Hinterlege ihn in den Einstellungen oder über `AI_GATEWAY_API_KEY`. Lokales Diktat funktioniert ohne diesen Schlüssel.

## CLI ohne Electron

Der CLI-Build erstellt ein eigenes Paket unter `release/cli/`. Nur der Build benötigt die Entwicklungsabhängigkeiten. Die Laufzeit braucht Node.js 24 sowie die im Paket deklarierten Abhängigkeiten agent-desktop, ws, sharp und Koffi. Auf der Zielplattform mit einer grafischen Sitzung installieren.

```sh
npm run build:cli
npm pack ./release/cli --pack-destination release
npm install --global ./release/glide-desktop-cli-0.2.0.tgz
glide "Öffne Chrome."
glide --json --language en "Show me my shopping list."
```

Die CLI liest `DEEPSEEK_API_KEY`. Mit `--json` schreibt sie pro Zeile ein Ereignis. Fensterbilder sind immer aktiv. Kompatible ältere Aufrufe mit `--vision --model deepseek-flash --reasoning high` bleiben gültig. Andere Modell- oder Denkstufen weist die CLI zurück. Die CLI beendet sich nach einem Auftrag. Bei Terminalfokus stoppen Esc oder Strg+C den Lauf. Von außen sind SIGINT und SIGTERM möglich. Der globale Not-Aus, Mausübernahme, Overlay, Sprache und der verschlüsselte Schlüsselspeicher gehören zur App. Der native Treiber benötigt eine zugängliche grafische Sitzung und die jeweiligen Betriebssystemrechte. In Boat wurde Linux mit X11 getestet.

## Chatverlauf und Kosten

Über das Uhrsymbol öffnest du die letzten 100 Chats. Der Betrag neben dem Ergebnis führt direkt zum aktuellen Chat. Folgeaufträge zählen zum selben Chat, „Neuer Chat“ beginnt einen neuen. Frühere Chats lassen sich lesen und einzeln löschen. Glide sendet beim Öffnen keinen Verlauf an ein Modell. Für Rückfragen im aktiven Chat verwendet es weiterhin höchstens fünf vorherige Aufträge.

Glide speichert pro Chat die letzten 100 Aufträge mit Antworten, Zeit, Modell, Status und Kosten sowie die Summe über alle Aufträge. Die Datei `chats-v1.enc` liegt im lokalen App-Profil und ist über Electron safeStorage verschlüsselt. Ohne sicheren Schlüsselspeicher bleiben neue Nachrichten nur im Arbeitsspeicher. Aufgaben und Antworten können persönliche Informationen enthalten. Rohaufnahmen, Fensterbilder, Werkzeugprotokolle und API-Schlüssel werden nicht als eigene Daten im Verlauf gespeichert. Vor dem Update abgeschlossene Unterhaltungen lassen sich nicht rekonstruieren.

Die USD-Anzeige schätzt die DeepSeek-Kosten aus den gemeldeten Ein- und Ausgabetokens, Cache-Treffern und dem [hinterlegten Tarif](../src/core/cost.ts). Ohne gemeldete Cache-Treffer gilt der normale Eingabepreis. Individuelle Rabatte, chinesische Feiertage und Kosten der Spracherkennung sind ausgenommen. „≥“ markiert unvollständige Schätzwerte, etwa nach einem Abbruch. „Unbekannt“ bedeutet, dass für den Auftrag keine verwertbare Summe vorliegt.

## Live und Computersteuerung

- Auf dem Mac nimmt Glide Texteingaben als schwebendes Panel entgegen, ohne die bisherige App zu deaktivieren. Beim Absenden gibt Glide den Tastaturfokus vor der ersten Fensterabfrage frei. Ein bereits fokussiertes anderes Fenster bleibt unberührt.
- Einfach das Ziel nennen. Glide erkennt sichtbare Fenster, kann zwischen ihnen wechseln und eine Auswahl gängiger grafischer Programme starten. Die Auswahl der Startprogramme ist je Betriebssystem in [desktop.ts](../src/core/desktop.ts) definiert. Andere unterstützte Apps lassen sich bedienen, wenn sie geöffnet sind.
- Glide arbeitet sofort und ohne Bestätigungsdialoge über die sichtbare Oberfläche. Folgeaufträge können sich auf frühere Ergebnisse und andere Apps beziehen. „Neuer Chat“ löscht den Gesprächskontext. Glide hält die letzten fünf Aufträge und kurze Ergebniszusammenfassungen im Speicher.
- Nach „Öffne Chrome“ kannst du direkt „Öffne GitHub“ sagen oder schreiben. Glide sucht das zuletzt verwendete Fenster in der aktuellen Fensterliste und gibt dem Planer den App-Namen und bei eindeutiger Zuordnung den aktuellen Fensterverweis mit. Alte Elementverweise oder Freigaben gelten nicht weiter. „Auftrag bearbeiten“ bleibt im selben Chat.
- Für Adressleiste, neuen Tab und Seitensuche genügt die lokale Prüfung im aktuell ausgewählten Browser. Dabei dürfen sich andere Seiteninhalte ändern.
- Push-to-Talk ist voreingestellt. Im fokussierten Glide-Fenster „Halten“ drücken oder ⌘D beziehungsweise Strg+D gedrückt halten. Beim Loslassen stoppt das Mikrofon. Erst dann geht die Aufnahme an [MAI-Transcribe 2.5 über Vercel](https://vercel.com/ai-gateway/models/microsoft/mai-transcribe-2.5). Der erkannte Auftrag startet automatisch. Escape, Fokusverlust, Ausblenden und das Zeitlimit von 45 Sekunden verwerfen die laufende Aufnahme. Bereits übertragene Daten können nicht zurückgerufen werden.
- Unter dem Reglersymbol lässt sich für die aktuelle Sitzung Freisprechen einschalten. Erst „Live“ startet den kontinuierlichen Tonversand über Vercel an [Scribe v2 Realtime](https://vercel.com/ai-gateway/models/elevenlabs/scribe-v2-realtime). Sprechpausen lösen Aufträge aus. Auch andere Personen können Befehle auslösen. „Stumm“, Ausblenden oder fünf Minuten beenden den Stream. Der separate Mikrofonknopf bleibt ein lokales, editierbares Diktat. Nach dem Diktat wird der Whisper-Prozess freigegeben.
- Im Freisprechmodus zeigt Glide vorläufige Wörter nur an. Erst nach der Sprechpause kann ein fertiger Sprachauftrag den laufenden ersetzen. Ein lokaler Lautstärke- und Dauerfilter verwirft kurze Geräuschspitzen, sehr leise Signale und reine Fülllaute. Sehr leise oder extrem kurze Befehle können dabei verloren gehen. „Stopp“ als eigenständige Äußerung greift schon beim ersten erkannten Wort und beendet auch das Zuhören. Tippen im Eingabefeld unterbricht weiterhin sofort. Bereits ausgelöste Aktionen können noch wirksam werden.
- **Fensterbilder sind immer aktiv.** Nach der Fensterauswahl übermittelt Glide bei jedem Schritt das aktuelle Fensterbild und die zugehörigen Bedienelemente an DeepSeek. Darin können vertrauliche Informationen enthalten sein. Fehlt das Bild oder ist ein geschütztes Feld fokussiert, bricht Glide die Bearbeitung ab.
- Glide liest die nummerierten Bedienelemente und das Fensterbild parallel aus. Der Helligkeitsvergleich erkennt auch Änderungen, die in den Bedienungshilfen fehlen. Für kleine Änderungen braucht er eine zweite Beobachtung. Kurze Hinweise und reine Farbwechsel mit gleicher Helligkeit können ihm entgehen.
- Im Protokoll siehst du die Teilziele und die Quelle der jeweiligen Bestätigung. Der Status „Teilweise erledigt“ nennt bestätigte und noch offene Ergebnisse. Wenn eine Frage schon gesendet wurde und nur noch die Antwort fehlt, bleibt Glide im Lesemodus.
- Zwischen Aktionen stoppt Glide bei mehr als 16 Pixeln Abstand von der letzten Ausgangsposition. Kleinere Bewegungen auf dem Trackpad lösen keinen sofortigen Stopp aus. Während einer laufenden Eingabe kann Glide eigene Cursorbewegungen nicht sicher von menschlichen unterscheiden. Verwende dann Esc.
- DeepSeek und Gateway-Nutzung können Kosten verursachen. Die Sprachverbindung wird nach gestreamter Zeit abgerechnet. Aktiviere sie nur in einer geeigneten Testumgebung.

## So prüft Glide das Ergebnis

Glide prüft die Teilziele in der Reihenfolge des Plans. Bei „Öffne Chrome und suche nach Zugverbindungen“ belegt ein geöffnetes Browserfenster nur den ersten Schritt. Für die Suche muss der Agent auch das Ergebnis in der neuen Ansicht erkennen.

„Nicht bestätigt“ bedeutet, dass Glide den Erfolg nicht sicher erkennen konnte. Die Aktion kann bereits erfolgt sein. Prüfe vor einem erneuten Versuch den sichtbaren Zustand. „Fehlgeschlagen“ bezeichnet einen konkreten Fehler.

## Ausprobieren

1. Zum Beispiel „Schreib mir eine Textdatei mit der Einkaufsliste Milch, Brot und Kaffee.“
2. Anschließend „Zeig mir die Datei im Dateimanager.“
3. Für einen neuen Auftrag etwa „Kannst du mir mal Chrome öffnen?“
4. Über das Mikrofon bis zu 29 Sekunden auf Deutsch oder Englisch diktieren. Ein zweiter Klick beendet die Aufnahme. Whisper Tiny verarbeitet den Ton lokal und lädt beim ersten Mal die Modellgewichte von Hugging Face. Text prüfen und mit Enter absenden. Umschalt+Enter erzeugt eine neue Zeile.

### Fenster und Stopp

- **Esc** stoppt den laufenden Auftrag auch in anderen Apps und beendet die Spracheingabe. Ist die Taste belegt, versucht Glide **F8**. Die tatsächlich verfügbare Taste erscheint neben „Stopp“. Im Leerlauf gibt Glide die Taste wieder frei. Bereits ausgeführte Eingaben bleiben wirksam.
- **⌘⇧Leertaste** blendet Glide auf dem Mac ein und aus. **⌘⇧Esc** bleibt als zusätzliches Stoppkürzel erhalten. Unter Windows und Linux entspricht Strg der Befehlstaste. Verfügbarkeit und Verhalten hängen vom Betriebssystem ab.
- Die Kopfzeile lässt sich verschieben. Während der Ausführung weicht Glide dem Mauszeiger und dem nächsten Eingabeziel aus und kehrt am Ende zur Ausgangsposition zurück. Bei Platzmangel wird der Zielpunkt priorisiert.
- Das Protokollsymbol öffnet die einzelnen Schritte und das Korrekturfeld.

## Scrollen und Drag & Drop

Glide kann einen bestimmten Bereich vertikal oder horizontal scrollen. Ein Beispiel ist „Suche auf der Webseite nach den Versandbedingungen“. Für „Verschiebe die Karte ins Archiv“ müssen Quelle und Ziel im selben aktiven Fenster sichtbar sein. Ein Drag zwischen Anwendungen und automatisches Scrollen während eines Drags sind noch nicht unterstützt.

- `desktop_scroll` nutzt eine aktuelle Elementreferenz oder eine Position im explizit angeforderten Fensterbild. Pro Achse sind bis zu 24 Mausradzeilen möglich. Positive Werte gehen nach rechts und unten.
- `desktop_drag` zieht zwischen zwei aktuellen Elementreferenzen. `desktop_visual_drag` verwendet zwei Punkte im selben geprüften Fensterbild. Die Achsen reichen von 0 bis 999. Die Dauer der Bewegung liegt zwischen 150 und 2.000 ms, standardmäßig 450 ms.
- Im Dateimanager sind nur Gesten mit Elementreferenzen möglich. Bei mehreren ausgewählten Dateien, unvollständiger Ansicht oder Papierkorb als Ziel kann der Drag abgelehnt werden.
- Die lokale Steuerung nutzt CoreGraphics auf macOS, User32 auf Windows und XTest auf Linux mit X11. Wayland wird für Drag & Drop nicht unterstützt. Der GTK-Test deckt Linux mit X11 ab.
- Esc, der Verlust des Planungsprozesses oder eine fehlgeschlagene Fokusprüfung lösen die Maustaste am aktuellen Punkt. Die Anwendung kann das bereits als Ablegen behandeln. Ein erzwungener Abbruch des Desktop-Clients selbst oder ein Systemabsturz kann die Aufräumlogik verhindern.

## Architektur und Speicher

Die App und das Terminal verwenden die [gemeinsame CLI-Laufzeit](../src/cli/runtime.ts). Die Aufteilung folgt der [Freefall-Architektur](https://github.com/walidboulanouar/freefall#how-it-works) mit eigenem TypeScript-Protokoll. Freefalls Clients sind mit Glide nicht direkt kompatibel.

1. Der [Client](../src/brain/client.ts) kontrolliert Fenster, Modus, Eingabe, Not-Aus und die Freigabe von Bildern. Die Transkription bleibt beim Client. Die Planung beginnt mit dem fertigen Auftrag.
2. Der [Planungsprozess](../src/brain/server.ts) übernimmt den Modellstream und die Auswertung der Ergebnisse. Er läuft nur während eines Modellauftrags und benötigt dabei zusätzlichen Arbeitsspeicher. Der zum Modell passende API-Schlüssel und das Sitzungstoken gelangen über die private Prozessverbindung zum Planer.
3. Pro Auftrag verbindet sich der Client einmal mit `127.0.0.1` auf einem dynamischen Port unter `/v1/session`. Die Verbindung benötigt einen zufälligen Token. Der Server beendet das Lauschen nach dem Verbindungsaufbau. [Nachrichten](../src/brain/protocol.ts) tragen eine Sitzungskennung und laufende Nummern. Elementliste, Fensterbild und Änderungssignal gehen in derselben Rückmeldung an den Planer. Bei Fehlern gibt es keine automatische Wiederholung der Eingabe.
4. Eine Aktion erhält eine Rückmeldung vom Client. Nach einer Eingabe liest Glide den Zustand neu aus. Bleibt die Ansicht unverändert, wartet Glide kurz und prüft erneut, ohne die Eingabe zu wiederholen. Betriebssystem und Tastenkürzel stehen bei jedem Modellaufruf im Kontext.

Die Planung läuft mit DeepSeek Flash und hohem Denkaufwand. Der [Stream-Leser](../src/core/stream.ts) setzt Fragmente zusammen. Sobald der erste Aufruf den Zielplan festgelegt hat, können weitere validierte Fensterwechsel, App-Starts, Klicks und Scrollaktionen per Accessibility während der laufenden Antwort beginnen. Bei einem Verbindungsabbruch wird eine bereits gestartete Aktion nie automatisch wiederholt. Koordinatenklicks und Texteingaben warten auf den abgeschlossenen Aufruf. Nach Eingaben sind vorherige Referenzen ungültig. Eine Aktion ohne sichtbare Wirkung gilt weiterhin als ungeprüft.

DeepSeek Flash plant die Schritte und wertet die aktuellen Beobachtungen aus. Der erste Fensteraufruf nennt die gewünschten Ergebnisse. [Glide prüft](../src/core/goals.ts) sie nacheinander mit `task_check`. Für Textbelege muss der zitierte Inhalt in der aktuellen Beobachtung stehen. Änderungen brauchen zusätzlich einen Vergleich mit dem vorherigen Zustand. Für Bildbelege prüft Glide die Bild-ID und bei einer visuellen Antwort nach dem Senden die Stabilität der Ansicht. Ein stabiler Zwischenstand kann bei einer längeren Ladepause täuschen. Ob der Beleg inhaltlich passt und ob die Liste alle Nutzerziele enthält, beurteilt weiterhin der Planer. Es gibt keinen zweiten Modellaufruf als Gutachter.

Bei jedem Fensterwechsel verknüpft der [Desktop-Adapter](../src/core/desktop.ts) aktuelle Elementreferenzen und ihre Mittelpunkte mit dem verkleinerten JPEG (maximal 1152 × 900). Ein neues Bild ersetzt das vorige im Modellkontext. `desktop_inspect` vergrößert bei Bedarf einen Ausschnitt aus dem lokalen Original bis zu vierfach mit maximal 640 Pixeln an der längsten Seite. Koordinaten beziehen sich auf das gesamte Fenster. Fehlt die Bildaufnahme, hält Glide an. Bei unklarem Vordergrund oder einer nicht validierbaren Fensterzuordnung bricht die jeweilige Beobachtung ab.

Der Desktop-Client prüft vor der Eingabe Fenster, Fokus und Ziel. Nur der DeepSeek-Schlüssel wird für die Planung verwendet.

Das Modell gibt die aktuelle Bild-ID mit normierten Koordinaten zurück. Glide prüft Prozess, Vordergrund, Fenstergeometrie und exakte Bildübereinstimmung direkt vor der Eingabe. Schon eine Animation kann den Klick verhindern. Dateimanager sind von Koordinatenklicks ausgenommen. Bei rein visuellen Änderungen ohne lesbare Bestätigung kann das Ergebnis unbestätigt bleiben. Alle Eingaben bleiben im Vordergrund.

Die App lädt die Gateway-Sprachmodule erst bei Bedarf. Unter Linux ist für das kleine Fenster Software-Rendering voreingestellt. Mit `GLIDE_HARDWARE_ACCELERATION=1` kann die Standardbeschleunigung wieder aktiviert werden. Unter Windows und macOS bleibt die Electron-Voreinstellung erhalten.

## Zugriff und Grenzen

- Glide bietet dem Modell weder Dateizugriff noch Shell-Befehle an. Dateiaufgaben erfolgen über sichtbare Programme. Ein Papierkorb-Kürzel verlangt eine lesbare Auswahl und einen vollständigen Fensterzustand. Bereits ausgelöste Aktionen können wirksam bleiben.
- Bei jedem Wechsel prüft Glide die Fenster- und Prozess-ID. Fehlende Bedienungshilfen und unklarer Fokus können einen Auftrag blockieren. Bekannte Konsolen und Passwortmanager werden gefiltert. Das erkennt nicht jede eingebettete Konsole oder vertrauliche Ansicht.
- Aufträge, sichtbare App-Namen, kurze Fenstertitel zur Unterscheidung, Werkzeugergebnisse und gelesene Fensterinhalte gehen an DeepSeek. Es gibt keine Rückfrage vor Änderungen. Fehlbedienungen und manipulative Dokumentinhalte bleiben Risiken. Für den Hackathon die gesamte App und die Zielprogramme in einem getrennten Konto oder einer VM mit Testdaten starten.
- Die Desktop-Sitzung verwendet native Bedienungshilfen und aktuelle Elementreferenzen. Vor Eingaben werden Fensteridentität, Fokus und Ziel kontrolliert. Anschließend liest Glide den Zustand erneut. Das Modell bewertet, ob das Ziel erreicht ist. Ergebnisse können fehlerhaft sein.
- macOS benötigt Bedienungshilfen und für Fensterbilder Bildschirmaufnahme. Unter Windows müssen Ziel und Agent kompatible Berechtigungen haben. Unter Linux werden AT-SPI und ein aktiver Desktop benötigt. Unter Wayland sind unter anderem Fensterbilder und Overlay eingeschränkt. Siehe [Plattformhinweise von agent-desktop](https://github.com/vercel-labs/agent-desktop/tree/v1.4.1/apps/docs/content/docs/platforms).
- Das MVP arbeitet in Modellrunden mit Sprachstream und verpflichtenden Fensterbildern. Es gibt keinen durchgehenden Videostream ins Modell, keine beliebigen Pixelklicks und keinen separaten Playwright-Browser. Die Modellschleife endet nach höchstens 36 Desktop-Runden, 64 angeforderten Werkzeugen oder fünf Minuten. Es gibt keinen Hintergrunddienst nach dem Beenden.

## Entwicklung und Messungen

[Historischer Modellvergleich](../bench/models.md) · [Vergleich mit Skydive](../agents/skydive.md)

| Kommando in der VM | Zweck |
| --- | --- |
| `npm run verify` | Typprüfung, Tests und Offline-Szenarien ohne Zugangsdaten |
| `npm run smoke` | Electron, beide Sprachen, Navigation, Fenstergröße und isolierte IPC-Brücke |
| `npm run test:gestures` | In Boat mit Desktop-Präfix. Prüft beide Scrollachsen, Drag über Referenzen und Bildpunkte, GTK-Datenübertragung und Loslassen bei Stopp und Prozessabbruch |
| `npm run test:interaction` | Boat mit GTK und xdotool, ohne weitere Glide-Fenster. Prüft globalen Stopp, Ausweichen und einen sichtbaren Testklick mit simuliertem Modell |
| `npm run bench -- --iterations 100` | Alle fünf Bereiche, inklusive separater Electron-Messung |
| `npm run bench:offline` | Schneller lokaler Durchlauf in der VM mit simuliertem Modell und Fenster |
| `npm run bench:performance` | Zeiten einschließlich Start und gerendertem Feedback |
| `npm run bench:accuracy`, `bench:efficiency`, `bench:robustness` | Gleiche Szenarien mit jeweiliger Auswertung |
| `npm run bench:resources -- --idle-seconds 30 --active-seconds 600` | Längere CPU- und RAM-Stichprobe |
| `npm run bench:native` | Sichtbarer Klick in einem nur für den Test erzeugten GTK- oder AppKit-Fenster |
| `npm run bench:live -- --iterations=3` | Kostenpflichtige DeepSeek-Planung auf dem Testformular |
| `npm run bench:visual` | Kostenpflichtiger DeepSeek-Flash-Lauf in einer isolierten Linux-VM. Eine GTK-Testapp zeichnet die Antwort ausschließlich als Bild. Der Test prüft die einmalige Zustellung, den zufälligen Termin und den Bildbeleg. |
| `npm run bench:speech` | Synthetischer deutscher Satz über Vercel AI Gateway und DeepSeek, ohne Mikrofon, kostenpflichtig |
| `npm run --silent bench:compare -- alt.json neu.json` | Vergleich kompatibler Läufe als JSON mit Fehlerstatus bei verletzten Prüfbedingungen |

[Messmethodik](../bench/README.md) und [Ablauf für Coding-Agenten](../agents/skills/benchmarks.md) beschreiben die Grenzen der Messungen und die Vergleichsregeln.
