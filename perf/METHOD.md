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
