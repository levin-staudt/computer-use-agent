<div align="center">
  <img src="docs/assets/wing.svg" width="56" alt="">
  <h1>Glide</h1>
  <p><strong>Ein Desktop-Agent, den du per Text und Sprache steuerst.</strong></p>
  <p>
    <a href="#schnellstart">Schnellstart</a> ·
    <a href="#cli">CLI</a> ·
    <a href="docs/handbuch.md">Handbuch</a> ·
    <a href="perf/README.md">Performance-Verlauf</a>
  </p>
  <img src="docs/assets/glide.png" width="432" alt="Glide auf Deutsch mit Eingabefeld, Push-to-Talk und dem aktiven Modell DeepSeek Flash · Hoch · Vision">
</div>

> „Finde heraus, wie das Wetter morgen in Düsseldorf wird, und schreib eine Zeile dazu in meine Notizen.“

Glide wechselt zwischen sichtbaren Fenstern, liest Inhalte und bedient Apps mit Maus und Tastatur. Du kannst im Protokoll verfolgen, welche Teilziele schon bestätigt sind. Im selben Chat kannst du anknüpfen, etwa mit „Ergänze noch die Tiefsttemperatur“.

**DeepSeek Flash mit hohem Denkaufwand und Vision** steuert die Desktop-App und die CLI. Bei jedem Schritt im ausgewählten Fenster erhält das Modell ein aktuelles Bild und die zugehörigen Bedienelemente. Fehlt das Bild, hält Glide an.

## Schnellstart

Du brauchst Node.js 24, npm, einen DeepSeek-API-Schlüssel und eine grafische Desktop-Sitzung. Für den ersten Versuch empfiehlt sich eine VM mit Testdaten.

```sh
git clone https://github.com/levin-staudt/computer-use-agent.git
cd computer-use-agent
npm ci
npm start
```

1. Öffne das Zahnrad und hinterlege den DeepSeek-Schlüssel. Dort kannst du auch zwischen Deutsch und Englisch wechseln.
2. Erlaube die Desktop-Steuerung und die Bildschirmaufnahme für deine Plattform.
3. Probiere „Öffne Chrome“ und anschließend im selben Chat „Öffne GitHub“. Das Protokoll neben der Laufzeit zeigt dir die einzelnen Schritte.

| Plattform | Was du vor dem ersten Auftrag prüfen solltest |
| --- | --- |
| macOS | Unter **Datenschutz & Sicherheit** die Bedienungshilfen und die Aufnahme von Bildschirm & Systemaudio erlauben. Im Entwicklungsmodus heißt die App **Electron**. Nach der Freigabe neu starten. |
| Windows | Glide und die Ziel-App sollten mit derselben Berechtigungsstufe laufen. |
| Linux | Eine aktive X11-Sitzung mit AT-SPI verwenden. Unter Wayland sind Fensteraufnahmen eingeschränkt und Drag & Drop wird nicht unterstützt. |

> [!IMPORTANT]
> Glide führt Aktionen ohne einzelne Rückfragen aus. Aufträge, Fenstertitel, Bilder des ausgewählten Fensters und gelesene Inhalte können an DeepSeek gehen. Schließe vertrauliche Fenster vor dem Start. **Esc** stoppt die App während eines Auftrags. Falls die Taste belegt ist, zeigt Glide die verfügbare Alternative neben „Stopp“ an. Bereits ausgeführte Aktionen bleiben wirksam.

## Bedienung

| Funktion | So verwendest du sie |
| --- | --- |
| Text | Mit **Enter** absenden und mit **Umschalt + Enter** eine neue Zeile beginnen. |
| Push-to-Talk | **Halten** oder im fokussierten Fenster **⌘ D** bzw. **Strg D** gedrückt halten. Beim Loslassen wird der Auftrag transkribiert und gestartet. |
| Lokales Diktat | Über das Mikrofon diktieren, Text prüfen und selbst absenden. Whisper lädt beim ersten Mal die Modellgewichte herunter. |
| Verlauf und Kosten | Über das Uhrsymbol frühere Chats öffnen. Der Betrag neben dem Ergebnis zeigt die geschätzten Modellkosten in USD, ohne Transkription. |
| Fenster | **⌘ ⇧ Leertaste** bzw. **Strg ⇧ Leertaste** blendet Glide ein und aus. Während der Ausführung weicht das Fenster dem Cursor aus. |

Push-to-Talk und optionales Freisprechen verwenden das Vercel AI Gateway. Dafür kannst du in den Einstellungen einen zweiten Schlüssel hinterlegen. Für Text und lokales Diktat genügt der DeepSeek-Schlüssel.

## CLI

Die CLI verwendet dieselbe Agentenlogik wie das schwebende Fenster. Sie läuft ohne Electron, benötigt aber weiterhin einen sichtbaren Desktop. Setze `DEEPSEEK_API_KEY` in der Prozessumgebung und führe im Projektordner Folgendes aus.

```sh
npm run build:cli
node release/cli/glide.cjs "Öffne Chrome."
node release/cli/glide.cjs --json --language en "Find the shipping policy on this page."
```

Jeder Aufruf bearbeitet einen Auftrag. Mit `--json` erhältst du ein Ereignis pro Zeile. **Strg + C** oder **Esc** im fokussierten Terminal bricht den Lauf ab. [CLI als eigenes Paket installieren](docs/handbuch.md#cli-ohne-electron)

## Wie Glide arbeitet

```mermaid
flowchart LR
    A[App oder CLI] --> B[Fenster auswählen]
    B --> C[Fensterbild]
    B --> D[Bedienelemente]
    C --> E[DeepSeek Flash]
    D --> E
    E --> F[Aktion ausführen]
    F --> G[Neue Ansicht prüfen]
    G -->|Weiter| B
    G -->|Fertig oder blockiert| H[Ergebnis]
```

Der [Desktop-Client](src/core/desktop.ts) prüft Fenster, Fokus und Ziel vor der Eingabe. Über [agent-desktop](https://github.com/vercel-labs/agent-desktop) kann Glide Elemente anklicken, Text eingeben, gezielt scrollen und Objekte innerhalb eines Fensters verschieben. Auch Dateioperationen laufen über die sichtbare Oberfläche. Das Modell hat keinen direkten Dateizugriff und keine Shell.

Die [Planung](src/brain/server.ts) läuft in einem eigenen Prozess. Glide [prüft jedes Teilziel](src/core/goals.ts) anhand der sichtbaren Ergebnisse. **Nicht bestätigt** heißt, dass ein Beleg fehlt. Prüfe vor einem erneuten Versuch, ob die Aktion bereits wirksam war. Ein gespeichertes Dokument kann beispielsweise korrekt sein, obwohl Glide den Wechsel der Titelzeile nicht erkannt hat.

## Entwicklung und Benchmarks

Die [Projektregeln](AGENTS.md) und die [Boat-Anleitung](agents/skills/benchmarks.md) beschreiben die isolierte Entwicklungsumgebung. Die folgenden Befehle laufen dort ohne bezahlte Modellaufrufe.

```sh
npm run verify
sh scripts/boat-desktop.sh npm run smoke
sh scripts/boat-desktop.sh npm run test:interaction
sh scripts/boat-desktop.sh npm run test:gestures
```

Der [Performance-Verlauf](perf/README.md) vergleicht Latenz, Ressourcenverbrauch und Erfolgsraten über Git-Commits hinweg. Die Offline-Läufe verwenden simulierte Modellantworten. Ihre Zeiten messen die Software ohne Netzwerklatenz und Modellinferenz.

[Messmethodik](perf/METHOD.md) · [Benchmark-Szenarien](bench/README.md) · [PDF-Praxistest](bench/fixtures/README.md) · [Architektur und Grenzen](docs/handbuch.md#architektur-und-speicher)
