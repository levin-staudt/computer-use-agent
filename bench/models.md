# DeepSeek im Glide-Testformular

Am 19. Dezember 2026 speicherten alle sechs Varianten die Notiz in allen drei Durchläufen korrekt und genau einmal. Glide meldete keinen falschen Erfolg und der Test erkannte keinen Sicherheitsverstoß. **Flash ohne Reasoning** hatte auf diesem Formular die niedrigste mediane Laufzeit und die geringsten geschätzten Kosten. Das war die frühere Voreinstellung. Die Desktop-App startet jetzt mit V4 Pro und niedriger Denkstufe. Der historische Test liefert keinen Qualitätsvergleich für komplexe Aufgaben.

| Modell | Reasoning | Erste Aktion | Abschluss | Spanne bis Abschluss | API-Aufrufe gesamt | Token je Aufgabe | Davon Reasoning | USD je Aufgabe¹ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Flash | off | 0,57 s | 2,92 s | 2,90–3,19 s | 12 | 6.263 | – | 0,000441 |
| Flash | low | 1,15 s | 3,14 s | 2,73–3,50 s | 12 | 6.779 | 54 | 0,000494 |
| Flash | high | 1,14 s | 3,40 s | 2,92–3,47 s | 12 | 6.678 | 77 | 0,000476 |
| Pro | off | 2,05 s | 6,60 s | 6,55–7,01 s | 12 | 6.677 | – | 0,002057 |
| Pro | low | 1,95 s | 6,92 s | 6,22–8,00 s | 13 | 7.553 | 74 | 0,002161 |
| Pro | high | 4,59 s | 10,07 s | 8,93–15,89 s | 16 | 11.436 | 368 | 0,003038 |

Die Zeiten sind Mediane ab Aufgabenstart einschließlich Modellaufrufen und Prüfung des Ergebnisses. Die Spanne zeigt Minimum und Maximum. Bei Pro mit `high` benötigte ein Durchlauf fünf Aktionen, darunter drei Klicks. Alle übrigen Durchläufe kamen mit drei Aktionen aus. In den Token-Mittelwerten sind Eingaben und Ausgaben einschließlich Reasoning enthalten. Bei `off` lieferte die API keinen separaten Reasoning-Zähler.

¹ Schätzung aus den gemeldeten Cache-Treffern, übrigen Eingabe- und Ausgabetoken zum [DeepSeek-Wochenendtarif](https://api-docs.deepseek.com/quick_start/pricing/) am Testtag. Für 77 Aufrufe ergibt sich insgesamt rund 0,026 USD. Die tatsächliche Abrechnung wurde nicht ausgelesen.

## Aussagekraft

Der Live-Test verwendete die DeepSeek Chat Completions API, den Glide-Agenten und ein simuliertes Formular (`form-v1`, Deutsch, Titel und Inhalt eintragen und speichern). Jede Variante lief dreimal hintereinander. Netzwerk, Auslastung und Prompt-Cache können das Ergebnis beeinflussen. Die Stichprobe erlaubt keine belastbare Rangfolge bei komplexen Aufgaben, keine Aussage über native Eingabelatenz und keine Schätzung von p95. Es gab keine Bildschirmbilder und keine Sprachverarbeitung. [DeepSeek dokumentiert](https://api-docs.deepseek.com/guides/thinking_mode/) zusätzlich die Stufe `max`. Für diesen Vergleich blieben die kostenpflichtigen Läufe auf `off`, `low` und `high` begrenzt.

## Neue Messreihe

Seit `form-natural-v2` ist die Aufgabe kürzer und enthält keine Bedienhinweise. Die folgenden Befehle messen jetzt diese neue Version.

Boat mit Ubuntu 24.04.4 LTS x64, vier AMD-EPYC-vCPUs, 8 GB RAM, Node 24.22.1 für den Build und Electron 45.8.2 mit Node 24.24.0 für den Live-Test. Isolierter Klon von `8d0acb72` mit uncommitteten Änderungen für Modellauswahl und Messung. Die Abhängigkeiten stammten per Symlink aus der Installation mit dem gleichen Lockfile in derselben VM. Die sechs lokalen JSON-Berichte liegen im ignorierten Verzeichnis `bench-results/models/` und enthalten Modell, Stufe, Laufzeiten und Tokenzahlen.

Ausführung in der persönlichen Boat-VM im vorbereiteten Projektverzeichnis mit dem DeepSeek-Schlüssel im Glide-Tresor. Die Schleife verursacht API-Kosten.

```sh
set -eu
npm run build
for effort in off low high; do
  for model in deepseek-flash deepseek-v4-pro; do
    sh scripts/boat-desktop.sh node launch.mjs --bench-live \
      --model="$model" --reasoning="$effort" --iterations=3
  done
done
```

Für eine einzelne Kombination genügt in der VM etwa `sh scripts/boat-desktop.sh npm run bench:live -- --model=deepseek-v4-pro --reasoning=low --iterations=3`. Die Berichte entstehen unter `bench-results/`. Der reguläre Regressionsvergleich verlangt weiterhin identische Testbedingungen einschließlich Modell und Reasoning-Stufe.
