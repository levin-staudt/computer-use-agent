# Vom Texteditor zur lokal geöffneten PDF

Manueller Integrationstest auf dem isolierten Boat-Desktop mit echtem DeepSeek-Zugang. Der [Editor](editor.html) ist eine lokale Testseite. Er erstellt bei Betätigung des Download-Buttons einen TXT-Download im Browser. Der Link öffnet die öffentliche [PDF24-Konvertierung](https://tools.pdf24.org/de/txt-in-pdf). PDF24 verarbeitet die hochgeladene Datei extern. Ausschließlich synthetische Inhalte verwenden.

1. In der VM im Projektverzeichnis mit `python3 -m http.server 8391 --bind 127.0.0.1 --directory bench/fixtures` ausschließlich das Fixture-Verzeichnis bereitstellen.
2. Ein separates Chromium-Profil ohne Konten und mit leerem Downloadordner anlegen. Das Downloadziel auf `~/Downloads/Glide-PDF` stellen. Mit aktivierten Bedienungshilfen (`--force-renderer-accessibility=complete`) ein Fenster mit `http://127.0.0.1:8391/editor.html` öffnen. Den Cookie-Dialog von PDF24 gegebenenfalls zuvor bearbeiten. Bei der Aufnahme war der Editor als einzige Datei unter der Startadresse des Servers erreichbar.
3. Als Auftrag beispielsweise „Ich hätte den Hamburg-Plan gern als Textdatei und als PDF im Downloadordner. Öffne mir die PDF.“ Der Plan muss vorab als sichtbare Notiz vorliegen. Bei einem leeren Editor stattdessen „Schreib mir eine Einkaufsliste mit Brot, Milch und Kaffee und mach daraus eine PDF.“
4. Den Agenten selbst die Anwendung und den Weg wählen lassen. Eingriffe, frühzeitige Abbrüche und falsche Erfolgsmeldungen dokumentieren. Frühere Aufnahmen vom 19.12.2026 verwendeten noch eine feste App-Auswahl, Einzelfreigaben und ausführliche Bedienhinweise.
5. Als Erfolg zählen genau eine TXT und eine PDF des erwarteten Namens, die lokal geöffnete Datei im Viewer und übereinstimmender Text. Mit `pdfinfo` die Seitenzahl und mit `pdftotext` den Inhalt unabhängig prüfen. Äußere Leerzeichen und Seitenumbrüche beim Vergleich ignorieren.

Der aufgezeichnete Lauf war assistiert. Er zählt weder als autonome Aufgabe noch zum vergleichbaren Offline-Leistungsverlauf. Externe Webseite, Wartezeiten für Freigaben und Netzwerklatenz beeinflussen die Laufzeit.
