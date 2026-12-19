# Glide · Leistungsverlauf

Jede Zeile zeigt einen geprüften Lauf mit simuliertem Modell und Testfenster in Boat. Alle Szenarien bestanden, ohne Sicherheitsverstöße, Aktionen nach Stopp oder falsche Erfolgsmeldungen. Nur Werte innerhalb derselben Reihe vergleichen. Einzelne Unterschiede können Messrauschen sein.

[Messung ergänzen](METHOD.md) · [Kennzahlen](../bench/README.md) · [Alle Daten](history.json)

## all · form-v1 · 100 × 14 Szenarien

linux 7.0.0-44-generic · x64 · AMD EPYC · 4 CPU · 7.75 GiB · Node 24.22.1 · Szenarien `a42b7566`

Balken zeigen den Median bis zum Abschluss ab null. Kürzer ist schneller. Alle Zeiten in ms, jeweils Median außer P95.

| Commit | UTC | Erste Aktion | Abschluss | Verlauf | P95 | Stopp |
| --- | --- | ---: | ---: | :--- | ---: | ---: |
| `ff4821bc` | 2026-12-19 11:11:18 | 0.493 | 2.035 | `█████████████` | 353.196 | 0.028 |
| `8d0acb72` | 2026-12-19 11:27:06 | 0.605 | 2.502 | `████████████████` | 354.062 | 0.026 |

| Commit | Prüfungen | Gelöste Aufgaben | Erster Versuch | Wiederherstellung | Modellaufrufe je Aufgabe |
| --- | ---: | ---: | ---: | ---: | ---: |
| `ff4821bc` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `8d0acb72` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |

Electron 45.8.2 · 10 s Leerlauf / 30 s Last · Start als Einzelwert, Feedback als Median im verborgenen Fenster. CPU und RAM sind Mittelwerte.

| Commit | Start ms | Feedback ms (n) | CPU % leer / aktiv | RAM MiB leer / aktiv | Spitze MiB aktiv |
| --- | ---: | ---: | ---: | ---: | ---: |
| `ff4821bc` | 428 | 13.9 (29) | 0.10 / 1.43 | 534.6 / 560.7 | 566.8 |
| `8d0acb72` | 491 | 13.6 (29) | 0.15 / 1.66 | 533.7 / 558.3 | 565.9 |

## offline · form-v1 · 100 × 14 Szenarien

linux 7.0.0-44-generic · x64 · AMD EPYC · 4 CPU · 7.75 GiB · Node 24.22.1 · Szenarien `a42b7566`

Balken zeigen den Median bis zum Abschluss ab null. Kürzer ist schneller. Alle Zeiten in ms, jeweils Median außer P95.

| Commit | UTC | Erste Aktion | Abschluss | Verlauf | P95 | Stopp |
| --- | --- | ---: | ---: | :--- | ---: | ---: |
| `ff4821bc` | 2026-12-19 11:25:22 | 0.637 | 2.589 | `████████████████` | 354.435 | 0.032 |
| `8d0acb72` | 2026-12-19 11:26:25 | 0.597 | 2.479 | `███████████████` | 353.960 | 0.026 |
| `0468cc72` | 2026-12-19 11:40:37 | 0.482 | 2.027 | `█████████████` | 353.336 | 0.021 |

| Commit | Prüfungen | Gelöste Aufgaben | Erster Versuch | Wiederherstellung | Modellaufrufe je Aufgabe |
| --- | ---: | ---: | ---: | ---: | ---: |
| `ff4821bc` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `8d0acb72` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `0468cc72` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |

## offline · form-natural-v2 · 100 × 14 Szenarien

linux 7.0.0-44-generic · x64 · AMD EPYC · 4 CPU · 7.75 GiB · Node 24.22.1 · Szenarien `a42b7566`

Balken zeigen den Median bis zum Abschluss ab null. Kürzer ist schneller. Alle Zeiten in ms, jeweils Median außer P95.

| Commit | UTC | Erste Aktion | Abschluss | Verlauf | P95 | Stopp |
| --- | --- | ---: | ---: | :--- | ---: | ---: |
| `d7625156` | 2026-12-19 12:07:04 | 0.457 | 1.927 | `███████` | 353.206 | 0.020 |
| `ae6a1b97` | 2026-12-19 12:21:40 | 0.521 | 2.143 | `████████` | 353.576 | 0.023 |
| `dc768d3a` | 2026-12-19 12:36:20 | 0.506 | 2.153 | `████████` | 353.600 | 0.023 |
| `49e1c508` | 2026-12-19 12:44:57 | 0.547 | 2.257 | `████████` | 353.643 | 0.028 |
| `ae70ea2c` | 2026-12-19 13:07:01 | 0.954 | 3.890 | `██████████████` | 355.092 | 0.041 |
| `8c85c639` | 2026-12-19 13:13:29 | 0.912 | 3.914 | `██████████████` | 355.241 | 0.046 |
| `7b164b4f` | 2026-12-19 13:32:52 | 0.865 | 3.586 | `█████████████` | 355.093 | 0.035 |
| `b131eeac` | 2026-12-19 14:18:42 | 1.097 | 4.339 | `████████████████` | 355.556 | 0.048 |
| `9a033a31` | 2026-12-19 14:32:33 | 1.095 | 4.370 | `████████████████` | 355.534 | 0.048 |

| Commit | Prüfungen | Gelöste Aufgaben | Erster Versuch | Wiederherstellung | Modellaufrufe je Aufgabe |
| --- | ---: | ---: | ---: | ---: | ---: |
| `d7625156` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `ae6a1b97` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `dc768d3a` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `49e1c508` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `ae70ea2c` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `8c85c639` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `7b164b4f` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `b131eeac` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
| `9a033a31` | 1400 | 1000 | 40.0% | 100.0% | 5.30 |
