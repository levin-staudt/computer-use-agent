# Glide

Schwebender Desktop-Assistent mit Electron, React, TypeScript, DeepSeek Flash und der nativen Rust-CLI agent-desktop 1.4.1. Die Oberfläche ist deutsch. Es gibt keinen lokalen Webserver.

## Start

Node.js 24 und npm verwenden. Nach einem frischen Checkout im Projektordner ausführen.

```sh
npm ci
npm start
```

Beim ersten Start den eigenen DeepSeek-Schlüssel in den Einstellungen eingeben. Glide speichert ihn über Electron safeStorage verschlüsselt im Benutzerprofil außerhalb des Repositories. Unter Linux ist dafür ein unterstützter Schlüsselspeicher nötig. Alternativ wird DEEPSEEK_API_KEY aus der Umgebung des Prozesses gelesen. Ein gesetzter Umgebungswert hat Vorrang. Für einen Import über eine sichere Dateiumleitung gibt es nach dem Build auch `node launch.mjs --import-key < /pfad/zur/geschützten/datei`.

Die KI-Planung nutzt weiter DeepSeek Flash. Für die optionalen Live-Funktionen gibt es einen getrennten Vercel-AI-Gateway-Schlüssel in den Einstellungen. Alternativ unterstützt Glide `AI_GATEWAY_API_KEY` oder nach dem Build `node launch.mjs --import-gateway-key < /pfad/zur/geschützten/datei`. Schlüssel nur über sichere Eingaben übermitteln.

## Live und Führung

- Über „Arbeitsordner“ eine geöffnete App wählen. Die Vorschläge werden lokal ermittelt. Erst die Freigabe erlaubt das Auslesen der gewählten App bei Aufträgen.
- „Zeigen“ erlaubt nur Lesen, Beobachten und Markieren. Beispiel „Zeig mir, wo ich die Ansicht vergrößern kann.“ Glide ermittelt die Position des Elements über die Bedienungshilfen. Ein durchklickbarer Hinweis erscheint für zwölf Sekunden. „Markierung aus“ entfernt ihn früher. Wenn Positionen fehlen, bleibt die Textanleitung.
- „Tun“ kann zusätzlich Dateien anlegen, Felder ersetzen und Bedienelemente anklicken. Ein Folgeauftrag kann an die letzte Antwort anknüpfen. Der Modus lässt sich zwischen zwei Aufträgen wechseln. „Neuer Auftrag“ oder eine neue App-Auswahl löscht den Gesprächskontext. Glide hält nur die letzten fünf Aufträge und kurze Ergebniszusammenfassungen im Speicher.
- „Live“ oder ⌘D bzw. Strg+D im Fenster aktiviert nach Einwilligung die deutsche Sprachsteuerung. [Scribe v2 Realtime](https://vercel.com/ai-gateway/models/elevenlabs/scribe-v2-realtime) verarbeitet über Vercel kontinuierlich 16-kHz-Mono-Audio. Nach einer erkannten Sprechpause startet der transkribierte Auftrag automatisch. Auch Hintergrundgeräusche oder andere Personen können Befehle auslösen. „Stumm“ beendet nur den Audiostream. Ausblenden und das Zeitlimit von fünf Minuten schließen ihn ebenfalls. Der normale Mikrofonknopf bleibt ein lokales, editierbares Diktat.
- Neue Sprache unterbricht einen laufenden Auftrag beim ersten erkannten Textfragment. Auch Tippen im Eingabefeld unterbricht ihn. Bereits ausgelöste Aktionen können noch wirksam werden. „Stopp“ als eigenständige Äußerung beendet im Live-Modus auch das Zuhören. Für sofortigen Abbruch die Stopptaste oder das globale Kürzel verwenden.
- Optional nimmt Glide während der Aufgabe ungefähr jede Sekunde ein Bild des Zielfensters auf. Nur das jeweils neueste veränderte Bild wird bei der nächsten Modellanfrage übernommen, maximal zwölf Aktualisierungen pro Auftrag. Ein zuvor gesendetes Bild kann im Modellkontext bleiben, bis es ersetzt wird. Fensterbilder können sensible Daten enthalten. Ohne diese Option werden Screenshots jeweils einzeln angefragt.
- Optional kann Glide einzelne Navigations- oder Rechnerklicks automatisieren. Die App prüft zuerst lokal eine enge Liste erlaubter Ziele. Nur geeignete Vorschläge werden zusammen mit dem Auftrag über Vercel an [GPT-6 Luna Decisions](https://vercel.com/ai-gateway/models/openai/gpt-6-luna-decisions) geschickt. Bei geringer Konfidenz, Netzwerkfehlern oder Mausbewegung bleibt die manuelle Bestätigung. Modellurteile können falsch sein. Die Zusatzoptionen bleiben für Folgeaufträge aktiv, bis du sie abwählst oder mit „Neuer Auftrag“ zurücksetzt.
- DeepSeek und Gateway-Nutzung können Kosten verursachen. Die Sprachverbindung wird nach gestreamter Zeit abgerechnet. Aktiviere sie nur in einer geeigneten Testumgebung.

## Ausprobieren

1. Starte im Modus „Arbeitsordner“. Beispielauftrag „Lege den Ordner Winter an, schreibe das heutige Datum in Winter/notizen.txt und lies die Datei zur Kontrolle erneut ein.“
2. Über „Ordner öffnen“ kannst du die Ergebnisse prüfen und weitere Testdateien hineinlegen. Probiere einen zweiten Auftrag wie „Lies die Rechnungen aus den PDFs und erstelle eine CSV mit Nummer und Betrag. Liste fehlende Beträge separat auf.“
3. Für Desktop-Aufgaben in einer VM oder einem separaten Testbenutzer ein einzelnes Fenster öffnen. In Glide auf „Arbeitsordner“ klicken, den genauen Namen der laufenden App eintragen und freigeben. Beispiel „Lies die sichtbare Notiz und speichere eine Zusammenfassung als zusammenfassung.md im Arbeitsordner.“ Die Freigabe bleibt bis zum Abwählen oder Beenden bestehen. Wähle „Nur Arbeitsordner verwenden“, um die App wieder zu entfernen.
4. Über das Mikrofon bis zu 29 Sekunden auf Deutsch diktieren. Ein zweiter Klick beendet die Aufnahme. Whisper Tiny verarbeitet den Ton lokal und lädt beim ersten Mal die Modellgewichte von Hugging Face. Text prüfen und mit Enter absenden. Umschalt+Enter erzeugt eine neue Zeile.

Auf dem Mac blendet ⌘⇧Leertaste das Fenster ein und aus. ⌘⇧Esc stoppt einen laufenden Auftrag. Unter Windows und Linux entspricht Strg der Befehlstaste. Bei belegten oder vom System gesperrten Kürzeln zeigt die App die Verfügbarkeit in den Einstellungen an. Mit Fokus auf Glide funktionieren Esc und die Stopptaste. Bereits ausgeführte Aktionen bleiben erhalten. Zum Verschieben die Titelleiste ziehen.

## Zugriff und Grenzen

- Der Arbeitsordner liegt unter dem Electron-Benutzerprofil im Unterordner „Arbeitsordner“. Dateien werden ausschließlich neu angelegt. Es gibt kein Löschen, Überschreiben oder Ausführen von Shell-Befehlen. Erlaubte Ausgabeformate sind TXT, MD, CSV, TSV, JSON und LOG. Texte bis 1 MiB und PDFs mit Textebene bis 12 MiB werden unterstützt. Kein OCR. Vermeide parallel veränderte oder von Dritten beschreibbare Ordner.
- Nur Testdaten verwenden. Aufträge, Werkzeugergebnisse und gelesene Fensterinhalte gehen an die DeepSeek-API und verursachen API-Kosten. Freigegebene Fensterbilder können auch vertrauliche Inhalte enthalten. Geöffnete Programme können auf weitere Daten zugreifen. Die App-Auswahl allein ist keine Betriebssystem-Sandbox. Für den Hackathon die gesamte App und die Zielprogramme in einem getrennten Konto oder einer VM starten.
- Eine Desktop-Sitzung verwendet native Bedienungshilfen und aktuelle Elementreferenzen. Standardmäßig fragt Glide vor jedem Klick, Ersetzen eines Feldes und Fensterbild nach. Der optionale Cursor hängt vom Betriebssystem ab. Nach Aktionen wird das Fenster erneut gelesen. Das Modell bewertet, ob das Ziel erreicht ist. Ergebnisse können fehlerhaft sein.
- macOS benötigt Bedienungshilfen und für Fensterbilder Bildschirmaufnahme. Unter Windows müssen Ziel und Agent kompatible Berechtigungen haben. Unter Linux werden AT-SPI und ein aktiver Desktop benötigt. Unter Wayland sind unter anderem Fensterbilder und Overlay eingeschränkt. Siehe [Plattformhinweise von agent-desktop](https://github.com/vercel-labs/agent-desktop/tree/v1.4.1/apps/docs/content/docs/platforms).
- Das MVP arbeitet in Modellrunden mit Sprachstream und optionalen Fensterbildern. Es gibt keinen durchgehenden Videostream ins Modell, keine beliebigen Pixelklicks und keinen separaten Playwright-Browser. Die Modellschleife endet nach höchstens 18 Runden, 36 angeforderten Werkzeugen oder fünf Minuten. Es gibt keinen Hintergrunddienst nach dem Beenden.

## Entwicklung

| Kommando | Zweck |
| --- | --- |
| `npm run check` | TypeScript prüfen |
| `npm test` | Lokale Tests mit simulierten Modell- und Desktop-Antworten sowie echten temporären Dateien |
| `npm run build` | Renderer mit Vite und Electron-Prozesse mit esbuild bauen |
| `npm run smoke` | Electron mit verborgenem Fenster starten und Navigation sowie IPC prüfen |
| `npm run test:live` | Kostenpflichtige DeepSeek-Anfrage mit zufälligem Testwert, Dateierstellung und Lesen im temporären Verzeichnis |

Der Renderer hat keinen direkten Node-Zugriff. Das Preload-Skript bietet eine begrenzte IPC-Schnittstelle. Der Hauptprozess koordiniert Modell, Abbruch, Bestätigungen und Sitzungen. Die Werkzeugadapter liegen unter `src/core`. Die Tests für den API-Zugriff benötigen keinen Schlüssel, außer dem ausdrücklich gestarteten Live-Test.
