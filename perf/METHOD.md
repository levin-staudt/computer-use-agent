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

## CLI, Oberfläche und Sprache am 19.12.2026

[Einzelmessungen und Umgebung](runtime-2026-12-19.json) aus der Entwicklung von `dc768d3`. Die später ergänzten Modellprüfungen und Bildklicks sind in diesen Zahlen noch nicht enthalten.

- **Oberfläche** in Boat mit `sh scripts/boat-desktop.sh npm run bench:resources -- --idle-seconds 8 --active-seconds 10`. Gegenüber `a359d69` sank der durchschnittliche RAM-Verbrauch im Leerlauf von 475,8 auf 442,0 MiB und im simulierten Betrieb von 496,2 auf 462,5 MiB. Eine Messung pro Stand. Die vier Electron-Prozesse können gemeinsame Speicherseiten mehrfach zählen. Software-Rendering wurde nur unter Linux eingeschaltet.
- **CLI** als separates Paket auf derselben VM, ohne Schlüssel. Vor jedem Durchgang war GNOME Calculator geschlossen. Auf „Öffne bitte den Taschenrechner.“ folgte eine unabhängige Prüfung der aktiven Fenster-ID mit X11. 20 von 20 Aufträgen gelangen. Median der Laufzeit von Prozessstart bis Ende 916,5 ms, P95 1.220 ms. Median der RSS-Spitzen bei 10-ms-Abtastung über Node und seine laufenden agent-desktop-Kindprozesse 76,1 MiB. Die Ziel-App selbst ist ausgenommen. Ein erster Messversuch erfasste auch den Rechner, daher wurde die Prozesszuordnung korrigiert und die Serie wiederholt. Die CLI endet mit dem Auftrag.
- **Klicktest** mit der nativen GTK-Aufgabe ohne Modellwartezeit. Zwei aufeinanderfolgende Messblöcke lieferten widersprüchliche Werte gegenüber den ersten Messungen der VM. Deshalb wurden `a359d69` und `dc768d3` in zehn Durchgängen A B B A verglichen. Alle 40 Aufgaben bestanden. Median 664 gegenüber 628 ms, P95 851 gegenüber 794 ms. Der kleine Unterschied kann durch VM-Last entstehen.
- **Sprache** mit vier von espeak-ng bei 155 Wörtern pro Minute erzeugten Sätzen, Mono und 16 kHz. Drei deutsche und ein englischer Satz, identisches Audiomaterial. Scribe v2 Realtime traf bei der ersten finalen Ausgabe einen Satz wortgetreu, MAI-Transcribe 2.5 bei der Verarbeitung der ganzen Aufnahme alle vier. Die Spalte `ms` misst den Gateway-Aufruf für MAI. Keine Aussagen zu Dialekten, echten Mikrofonen oder Geräuschen. Beide Modelle liefen über Vercel AI Gateway.

## Parallele Ergebnisprüfung am 19.12.2026 (historisch)

[Einzelmessungen](review-2026-12-19.json) aus der persönlichen Boat-VM unter Linux x64 mit Node 24.22.1. Verglichen wurden der Quellstand von `3e5b26c` und der unveränderte Produktcode von `ae70ea2`. Beide Varianten liefen im selben Node-Prozess abwechselnd in der Reihenfolge A B B A. Die erste Serie nach Wiederaufnahme der VM wurde wegen Zeitüberschreitungen auf beiden Ständen abgebrochen. Nach einem Neustart des AT-SPI-Dienstes erkannte ein Probelauf das Ziel nicht. Vier weitere Probeläufe gelangen. Erst danach begann die vollständige Messung.

- **Auftrag** „Bestätige bitte den Test.“ Pro Durchgang startete ein neues GTK-Fenster aus `bench/window.py`. Ein temporärer Treiber nutzte `beginComputer` und `runAgent`, identifizierte das Fenster aus der Liste und las die Referenz aus der Beobachtung. Erfolg erforderte die richtige Antwort und genau einen GTK-Klick. Alle 40 Durchgänge bestanden.
- **Modellzeiten** wurden im Treiber simuliert. Jede der drei gestreamten Planerantworten wartete 240 ms, jede der zwei unabhängigen Prüfungen 120 ms. Es gab keine Netzwerkanfragen. Die Eingaben wurden über agent-desktop tatsächlich ausgeführt. Gemessen wurde ab der ersten Fensterabfrage nach dem Sitzungsaufbau. `firstEffectMs` endet bei Rückkehr des Klickbefehls. `totalMs` endet mit der geprüften Agentenantwort.
- **Ergebnis** Der Abschlussmedian sank von 1.619 auf 1.496 ms, P95 von 1.751 auf 1.611 ms. Die Klickzeit blieb ähnlich. Das Ergebnis gilt für den einzelnen Klick mit den angegebenen Verzögerungen. Bei weiteren Schritten wird die frühe Prüfung verworfen und kann einen zusätzlichen Gateway-Aufruf kosten. Die tatsächliche Zeitersparnis und Abrechnung im Live-Betrieb sind offen.
- **Kontrollmessung ohne Prüfmodell** Der ältere Verlauf vor dem VM-Neustart zeigt niedrigere Offline-Zeiten. Beim erneuten Vergleich auf derselben wiederaufgenommenen VM lag der Abschlussmedian von `3e5b26c` bei 4,046 ms und von `ae70ea2` bei 3,890 ms. P95 betrug in beiden Fällen etwa 355 ms. Die Vergleichsprüfung mit `npm run bench:compare` bestand. Der ältere Stand wurde wegen eines unverfolgten Symlinks zu denselben Abhängigkeiten als geändert markiert. Sein Quellcode war unverändert. Diese Kontrollmessung ist deshalb außerhalb des automatischen Verlaufs dokumentiert.

## Fensterwahl und Zielprüfung am 19.12.2026

[Einzelmessungen](desktop-2026-12-19.json) auf der persönlichen Boat-VM. A ist `23422e0` mit früher Ergebnisprüfung und B ist `8c85c63` mit zusätzlicher Optimierung der Fensterwahl und der Zielprüfung. Beide nutzten Node 24.22.1, dieselbe agent-desktop-Installation und GTK unter Linux x64. Mit einer separaten Kopie des Treibers schlug der Sitzungsabschluss zweimal mit `ACTION_FAILED` fehl. Die erste gemeinsame Installation löste das Problem. Es wurden ausschließlich Testfenster bedient.

- **Messaufgabe** „Bestätige bitte den Test.“ Pro Durchgang genau ein bestätigter Klick. Lokaler Planer ohne Modellwartezeit oder externen Prüfer. Die Zeit bis zur ersten Aktion endet beim Aufruf des Klickwerkzeugs, vor dem sichtbaren Klick. Die Gesamtzeit endet nach der Überprüfung. Die Spalten enthalten Zeiten in Millisekunden. Die beiden Revisionen wurden in jeder Serie jeweils 20-mal gemessen.
- **Blöcke** mit `sh scripts/boat-desktop.sh npm run bench:native -- --computer --iterations 10` in der Reihenfolge A B B A. Alle 40 Aufgaben bestanden. Der Median bis zur ersten Aktion sank von 181 auf 161 ms, der Abschlussmedian stieg von 755 auf 784 ms. Die beiden A-Blöcke allein lagen bei 632 und 859 ms. Die Felder `blocks` und `medianAndP95Ms` enthalten diese erste Serie.
- **Einzelwechsel** in einem temporären tsx-Treiber mit beiden Versionen von `nativeTrial(true)` im selben Prozess. Zehn Wiederholungen A B B A mit je einem Auftrag pro Buchstabe. Alle 40 Aufgaben bestanden. Median bis zur ersten Aktion 214,6 gegenüber 167,9 ms, Abschlussmedian 919,6 gegenüber 833,1 ms und P95 1.392,9 gegenüber 1.251,8 ms. Die Werte stehen unter `interleaved`. Der Vorteil bis zur ersten Aktion zeigte sich in beiden Serien. Aussagen zur Gesamtdauer bleiben wegen der schwankenden VM-Last unsicher.
- **Treiber** bei fünf weiteren Aufträgen pro Stand. Summe der RSS-Werte der aktiven agent-desktop-Kindprozesse aus `/proc`, Abtastpause 5 ms, ohne Ziel-App und Node. Die Spitze stieg von 11,1 auf 20,5 MiB. Zwei gleichzeitige Prüfungen sparen einen seriellen Aufruf und können gemeinsame Speicherseiten doppelt zählen. Die Messung lief teilweise parallel zum Offline-Verlauf und fließt nicht in die Latenzwerte ein.
- **Oberfläche** mit `sh scripts/boat-desktop.sh npm run bench:resources -- --idle-seconds 5 --active-seconds 8` auf A und `7aff18c` (Produktcode von B). Durchschnitt im Leerlauf 488,6 gegenüber 486,8 MiB, bei simulierter Arbeit 510,5 gegenüber 507,9 MiB. Ein Messlauf pro Stand belegt keine RAM-Ersparnis. Beide Ressourcenberichte bestanden `bench:compare`.
