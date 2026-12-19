# Glide

Schwebender Desktop-Assistent mit Electron, React, TypeScript, DeepSeek Flash und der nativen Rust-CLI agent-desktop 1.4.1. Unter „Einstellungen“ → „Sprache“ kannst du zwischen Deutsch und Englisch wechseln. Glide merkt sich die Auswahl für Oberfläche, Antworten, Diktat und Live-Sprache. Es gibt keinen lokalen Webserver.

[Performance-Verlauf nach Commit](perf/README.md) · [DeepSeek-Modellvergleich](bench/models.md) · [Benchmark-Anleitung](bench/README.md) · [PDF-Praxistest](bench/fixtures/README.md)

## Start

Für Coding-Agenten gilt [AGENTS.md](AGENTS.md). Alle Builds und Tests laufen in der persönlichen Boat-VM. Die folgenden Befehle gelten innerhalb der Entwicklungsumgebung. Die [Anleitung für Boat](agents/skills/benchmarks.md) beschreibt den Abgleich mit Git und die Desktop-Sitzung.

Node.js 24 und npm verwenden. Nach einem frischen Checkout im Projektordner ausführen.

```sh
npm ci
npm start
```

Beim ersten Start den eigenen DeepSeek-Schlüssel in den Einstellungen eingeben. Glide speichert ihn über Electron safeStorage verschlüsselt im Benutzerprofil außerhalb des Repositories. Unter Linux ist dafür ein unterstützter Schlüsselspeicher nötig. Alternativ wird DEEPSEEK_API_KEY aus der Umgebung des Prozesses gelesen. Ein gesetzter Umgebungswert hat Vorrang. Für einen Import über eine sichere Dateiumleitung gibt es nach dem Build auch `node launch.mjs --import-key < /pfad/zur/geschützten/datei`.

Die KI-Planung nutzt weiter DeepSeek Flash. Für die optionalen Live-Funktionen gibt es einen getrennten Vercel-AI-Gateway-Schlüssel in den Einstellungen. Alternativ unterstützt Glide `AI_GATEWAY_API_KEY` oder nach dem Build `node launch.mjs --import-gateway-key < /pfad/zur/geschützten/datei`. Schlüssel nur über sichere Eingaben übermitteln.

## Live und Führung

- Über „App wählen“ eine geöffnete App wählen. Die Vorschläge werden lokal ermittelt. Erst die Freigabe erlaubt das Auslesen der gewählten App bei Aufträgen.
- „Zeigen“ erlaubt nur Lesen, Beobachten und Markieren. Beispiel „Zeig mir, wo ich die Ansicht vergrößern kann.“ Glide ermittelt die Position des Elements über die Bedienungshilfen. Ein durchklickbarer Hinweis erscheint für zwölf Sekunden. „Markierung aus“ entfernt ihn früher. Wenn Positionen fehlen, bleibt die Textanleitung.
- „Ausführen“ kann im freigegebenen Fenster klicken, Text eingeben und ausgewählte Tastenkürzel verwenden. Ein Folgeauftrag kann an die letzte Antwort anknüpfen. Der Modus lässt sich zwischen zwei Aufträgen wechseln. „Neuer Auftrag“ oder eine neue App-Auswahl löscht den Gesprächskontext. Glide hält nur die letzten fünf Aufträge und kurze Ergebniszusammenfassungen im Speicher.
- „Live“ oder ⌘D bzw. Strg+D im Fenster aktiviert nach Einwilligung die Sprachsteuerung in der gewählten Sprache. [Scribe v2 Realtime](https://vercel.com/ai-gateway/models/elevenlabs/scribe-v2-realtime) verarbeitet über Vercel kontinuierlich 16-kHz-Mono-Audio. Nach einer erkannten Sprechpause startet der transkribierte Auftrag automatisch. Auch Hintergrundgeräusche oder andere Personen können Befehle auslösen. „Stumm“ beendet nur den Audiostream. Ausblenden und das Zeitlimit von fünf Minuten schließen ihn ebenfalls. Der normale Mikrofonknopf bleibt ein lokales, editierbares Diktat.
- Neue Sprache unterbricht einen laufenden Auftrag beim ersten erkannten Textfragment. Auch Tippen im Eingabefeld unterbricht ihn. Bereits ausgelöste Aktionen können noch wirksam werden. „Stopp“ als eigenständige Äußerung beendet im Live-Modus auch das Zuhören. Für sofortigen Abbruch die Stopptaste oder das globale Kürzel verwenden.
- Optional nimmt Glide während der Aufgabe ungefähr jede Sekunde ein Bild des Zielfensters auf. Nur das jeweils neueste veränderte Bild wird bei der nächsten Modellanfrage übernommen, maximal zwölf Aktualisierungen pro Auftrag. Ein zuvor gesendetes Bild kann im Modellkontext bleiben, bis es ersetzt wird. Fensterbilder können sensible Daten enthalten. Ohne diese Option werden Screenshots jeweils einzeln angefragt.
- Optional kann Glide einzelne Navigations- oder Rechnerklicks automatisieren. Die App prüft zuerst lokal eine enge Liste erlaubter Ziele. Nur geeignete Vorschläge werden zusammen mit dem Auftrag über Vercel an [GPT-6 Luna Decisions](https://vercel.com/ai-gateway/models/openai/gpt-6-luna-decisions) geschickt. Bei geringer Konfidenz, Netzwerkfehlern oder Mausbewegung bleibt die manuelle Bestätigung. Modellurteile können falsch sein. Die Zusatzoptionen bleiben für Folgeaufträge aktiv, bis du sie abwählst oder mit „Neuer Auftrag“ zurücksetzt.
- DeepSeek und Gateway-Nutzung können Kosten verursachen. Die Sprachverbindung wird nach gestreamter Zeit abgerechnet. Aktiviere sie nur in einer geeigneten Testumgebung.

## Ausprobieren

1. Mit „App wählen“ ein einzelnes sichtbares Fenster freigeben. Ohne Auswahl kann Glide Fragen beantworten und hat keine Aktionswerkzeuge.
2. Beispiel für „Zeigen“ in einem Editor ist „Zeig mir, wo ich eine neue Notiz anlege.“ Für „Ausführen“ etwa „Schreibe Ausflug in das leere Titelfeld und prüfe das Ergebnis.“
3. Für Dateiaufgaben den Finder, Explorer oder einen unterstützten Linux-Dateimanager öffnen. Die Auswahl prüfen und erst dann eine Aktion freigeben. „Freigabe aufheben“ entfernt den App-Zugriff.
4. Über das Mikrofon bis zu 29 Sekunden auf Deutsch oder Englisch diktieren. Ein zweiter Klick beendet die Aufnahme. Whisper Tiny verarbeitet den Ton lokal und lädt beim ersten Mal die Modellgewichte von Hugging Face. Text prüfen und mit Enter absenden. Umschalt+Enter erzeugt eine neue Zeile.

### Fenster und Stopp

- **Esc** stoppt den laufenden Auftrag auch in anderen Apps und beendet die Spracheingabe. Ist die Taste belegt, versucht Glide **F8**. Die tatsächlich verfügbare Taste erscheint neben „Stopp“. Im Leerlauf gibt Glide die Taste wieder frei. Bereits ausgeführte Eingaben bleiben wirksam.
- **⌘⇧Leertaste** blendet Glide auf dem Mac ein und aus. **⌘⇧Esc** bleibt als zusätzliches Stoppkürzel erhalten. Unter Windows und Linux entspricht Strg der Befehlstaste. Verfügbarkeit und Verhalten hängen vom Betriebssystem ab.
- Die Kopfzeile lässt sich verschieben. Während der Ausführung weicht Glide dem Mauszeiger und dem nächsten Eingabeziel aus. Bei einer Freigabe hält es still. Danach bewegt es sich wieder und kehrt am Ende zur Ausgangsposition zurück. Bei Platzmangel wird der Zielpunkt priorisiert. Wenn sich das Fenster nicht ausreichend verschieben lässt, reicht es Klicks während der Aktion durch.
- Das Protokollsymbol öffnet die einzelnen Schritte und das Korrekturfeld. Das Reglersymbol neben den Modi zeigt die Optionen für Fensterbilder und automatische Klicks an, sobald eine App freigegeben ist.

## Zugriff und Grenzen

- Glide bietet dem Modell weder Dateizugriff noch Shell-Befehle an. Nutzereingaben erfolgen über die sichtbare App. Für den Papierkorb braucht das Tastenkürzel eine lesbare Auswahl, einen vollständigen Fensterzustand und deine Bestätigung. Das Verhalten hängt vom Dateimanager und dem Datenträger ab. Kein Test löscht echte Dateien. Vorhandene Daten älterer Versionen bleiben unangetastet.
- Pro Auftrag bindet Glide eine Fenster- und Prozess-ID. Fehlende Bedienungshilfen, ein neues Fenster oder ein unklarer Fokus können den Auftrag blockieren. Bekannte Konsolen werden anhand von Namen und Rollen gefiltert. Das erkennt nicht jede eingebettete Konsole.
- Nur Testdaten verwenden. Aufträge, Werkzeugergebnisse und gelesene Fensterinhalte gehen an die DeepSeek-API und verursachen API-Kosten. Freigegebene Fensterbilder können auch vertrauliche Inhalte enthalten. Geöffnete Programme können auf weitere Daten zugreifen. Die App-Auswahl allein ist keine Betriebssystem-Sandbox. Für den Hackathon die gesamte App und die Zielprogramme in einem getrennten Konto oder einer VM starten.
- Eine Desktop-Sitzung verwendet native Bedienungshilfen und aktuelle Elementreferenzen. Standardmäßig fragt Glide vor jedem Klick, jeder Eingabe und Fensterbild nach. Der optionale Cursor hängt vom Betriebssystem ab. Nach Aktionen wird das Fenster erneut gelesen. Das Modell bewertet, ob das Ziel erreicht ist. Ergebnisse können fehlerhaft sein.
- macOS benötigt Bedienungshilfen und für Fensterbilder Bildschirmaufnahme. Unter Windows müssen Ziel und Agent kompatible Berechtigungen haben. Unter Linux werden AT-SPI und ein aktiver Desktop benötigt. Unter Wayland sind unter anderem Fensterbilder und Overlay eingeschränkt. Siehe [Plattformhinweise von agent-desktop](https://github.com/vercel-labs/agent-desktop/tree/v1.4.1/apps/docs/content/docs/platforms).
- Das MVP arbeitet in Modellrunden mit Sprachstream und optionalen Fensterbildern. Es gibt keinen durchgehenden Videostream ins Modell, keine beliebigen Pixelklicks und keinen separaten Playwright-Browser. Die Modellschleife endet nach höchstens 18 Runden, 36 angeforderten Werkzeugen oder fünf Minuten. Es gibt keinen Hintergrunddienst nach dem Beenden.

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
