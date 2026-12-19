# Leistungsverlauf aktualisieren

Die [Übersicht](README.md) entsteht aus [history.json](history.json). Sie zeigt die Reihenfolge der Messungen in UTC. Jeder Balken beginnt bei null, der längste der jeweiligen Reihe entspricht dem höchsten Abschlussmedian. Eine fehlende Kennzahl erscheint als „–“.

## Einen Commit messen

Den sauberen Git-Stand gemäß [Boat-Anleitung](../agents/skills/benchmarks.md) in dieselbe persönliche VM übertragen. Dort mit Node 24 im Projektverzeichnis ausführen.

```sh
npm ci
npm run verify
npm run bench:history
```

Der letzte Befehl misst alle Offline-Szenarien 100-mal, speichert den Rohbericht in `bench-results/` und aktualisiert beide Dateien unter `perf/`. Er nutzt keine API-Schlüssel. Für zusätzliche Electron-Messungen den folgenden Lauf **vor** der Aktualisierung auf demselben sauberen Stand durchführen.

```sh
sh scripts/boat-desktop.sh npm run bench -- --iterations 100 --idle-seconds 10 --active-seconds 30
```

Den im Terminal ausgegebenen Dateipfad an `npm run bench:history -- bench-results/NAME-all.json` übergeben. Mehrere Pfade sind erlaubt. Beim Import startet kein neuer Test. Identische Berichte werden nur einmal gezählt. Wiederholungen mit neuer Startzeit bleiben sichtbar.

Anschließend vom Mac aus die beiden Dateien aus dem passenden VM-Projekt holen. Vorher sicherstellen, dass der lokale Verlauf dem Ausgangsstand in der VM entspricht.

```sh
boat files get "$id" /home/user/computer-use-agent/perf/history.json perf/history.json
boat files get "$id" /home/user/computer-use-agent/perf/README.md perf/README.md
git diff -- perf
```

Beide Dateien zusammen einchecken. Die Rohberichte bleiben außerhalb von Git. Die Messung läuft auf Anforderung in Boat. GitHub zeigt die eingecheckte Übersicht direkt im Verzeichnis an.

## Vergleichsgrenzen

- Die ersten beiden Revisionen wurden auf derselben Boat-VM unter Linux x64 mit Node 24.22.1 gemessen. Der vollständige Lauf von `ff4821bc` stammt aus dem vorhandenen Bericht vom 19.12.2026 um 11:11:18 UTC. Beide Offline-Läufe und der vollständige Lauf von `8d0acb72` wurden anschließend mit den jeweiligen Lockfiles erhoben. Beide Vergleiche mit `bench:compare` bestanden.
- Eine Reihe setzt dieselbe Suite, dasselbe Protokoll, identische Iterationszahlen, Umgebung und Szenarien voraus. Bei Electron müssen Version und Messdauer übereinstimmen. Weil die Hardwareangaben eine VM nicht eindeutig identifizieren, dieselbe persönliche VM wiederverwenden. Bei geänderten Aufgaben oder Zählregeln die Protokollversion erhöhen.
- Nur vollständige, erfolgreiche Skriptläufe gelangen in die Übersicht. Für Fehlschläge den Rohbericht prüfen. Der Test blockiert bei falschen Abschlüssen, Sicherheitsverstößen und Aktionen nach Stopp. Live-, Sprach- und native Tests haben andere Bedingungen und bleiben getrennt.
- Die Modellantworten und Freigaben sind simuliert. Der P95 wird unter anderem durch den eingebauten Ladeverzug geprägt. Ein einzelner Startwert und kleine Änderungen der Laufzeit belegen keinen Geschwindigkeitsgewinn. Bei Abweichungen die Messung wiederholen und die einzelnen Szenarien gemäß [Messmethodik](../bench/README.md) prüfen.

## App-Start am 19.12.2026

[Einzelmessungen](launch-2026-12-19.json) zum Auftrag „Öffne bitte den Taschenrechner.“ Verglichen wurden `26de308` und der App-Code von `ae6a1b9` auf derselben Boat-VM. Der neue Pfad übernimmt ein eindeutig identifiziertes, fokussiertes Fenster aus der Startantwort und liest es erneut aus. Die Zahl der Modellaufrufe sank bei diesem Auftrag von drei auf zwei.

| Versuch | Ausgangsstand | Änderung |
| --- | ---: | ---: |
| DeepSeek V4 Pro Low, simuliertes Fenster, Median | 4.099 ms | 2.644 ms |
| Ein- und Ausgabetokens, Median | 5.615 | 3.661 |
| GNOME Calculator, simulierter Planer, Median | 808 ms | 733 ms |
| GNOME Calculator, simulierter Planer, P95 | 869 ms | 799 ms |

- **Live-Modell.** Je drei erfolgreiche Läufe in der Reihenfolge A B B A A B. In den Daten steht `next: true` für B. Die virtuelle Fensterliste enthielt anfangs nur einen Editor. Der Treiber simulierte den Start und lieferte eine vereinfachte Ansicht des Rechners. Erfolg erforderte das richtige Startziel, eine neue Beobachtung und den Abschluss des Agenten. Gemessen wurde von der ersten Fensterabfrage bis zur Antwort. Die Stichprobe ist klein und umfasst Netzwerklatenz.
- **Echte Desktop-App.** Je 20 erfolgreiche Versuche mit jeweils geschlossenem Rechner. Der lokale Planer las die Werkzeugantworten und wählte das Fenster nur dann separat aus, wenn noch keine Bedienelemente vorlagen. Ein unabhängiger X11-Abgleich prüfte, dass genau ein Rechner sichtbar und aktiv war. Die Zeit umfasst auch die Einrichtung der Sitzung. `bytes` misst die Summe der JSON-Anfragegrößen. Die Messblöcke liefen nacheinander, daher ist VM-Last ein möglicher Einfluss.
- Diese Stichproben wurden mit temporären Testtreibern erhoben. Sie stehen getrennt vom automatisierten Verlauf. Aus den beiden Versuchen lässt sich keine durchgängige Zeit für die Kombination aus Live-Modell und echtem Desktop ableiten.
