# Skydive als Referenz für Glide

Stand 19. Dezember 2026. Beschrieben ist das öffentlich dokumentierte Verhalten. Die interne Implementierung von Skydive ist nicht öffentlich.

## Von der Absicht zum Ergebnis

Eine Person nennt ein Ziel, kann während der Arbeit von Sprache zu Text wechseln und einen begonnenen Auftrag korrigieren. Sie kann sich den nächsten Schritt zeigen lassen oder die Ausführung abgeben. OpenAI beschreibt ein Overlay mit Hinweisen und Zeichnungen sowie getrennte Einstellungen für Modell- und Aktionsgeschwindigkeit. [OpenAI Help Center](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows)

Glide wählt aus sichtbaren Fenstern, wechselt bei Bedarf und liest das Ergebnis jeder Eingabe neu. „Zeigen“ erlaubt Markierungen, „Ausführen“ erlaubt Eingaben. In der Kopfzeile sind Modell und Denkstufe sichtbar. Eine neue Anweisung kann den laufenden Auftrag unterbrechen. Bereits ausgeführte Schritte bleiben bestehen.

## Wahrnehmung und Geschwindigkeit

Skydive empfängt laufend Bildschirminhalte und verarbeitet Sprache direkt als Audiotokens. Es kann bereits während der Spracheingabe handeln. [OpenAI, Meet Skydive](https://openai.com/index/meet-skydive/)

Glide nutzt strukturierte Bedienungshilfen und optional veränderte Fensterbilder. Die Live-Transkription ist vom Planer getrennt. Glide beginnt die Ausführung nach dem fertigen Transkript. Ein kontinuierlicher Desktop-Videostream, die Verarbeitung unfertiger Anweisungen und freie Zeichnungen fehlen. Ein Wechsel des DeepSeek-Modells allein schließt diese Lücke nicht.

## Eingreifen und Fehler

Skydive kann bei menschlichen Eingaben pausieren und anschließend fortfahren. Vor einzelnen sensiblen Aktionen sieht OpenAI Zeit zur Prüfung vor. [Bedienung](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows) und [Schutzmechanismen](https://openai.com/index/meet-skydive/)

Glide stoppt bei einmaligem Esc oder erkannter Mausbewegung zwischen Aktionen. Die automatische Wiederaufnahme ist deaktiviert. Glide fragt im Desktop-Modus nicht nach einer Einzelbestätigung. Fokus-, Auswahl- und Wiederholungsprüfungen reduzieren Fehlbedienungen. Sie schützen nicht zuverlässig vor jeder unbeabsichtigten Aktion. Ein ausgelöstes Eingabeereignis lässt sich nicht zurückholen. Systemberechtigungen bleiben erforderlich.

## So testen wir die Zusammenarbeit

- Kurze Ziele in Alltagssprache verwenden. Keine Werkzeugnamen, Hinweise zum Lösungsweg oder versteckte Prüfkriterien in den Auftrag schreiben.
- Aufgaben getrennt auswerten. „Zeig mir die Datei“ gelingt, wenn die richtige Datei im Dateimanager sichtbar markiert ist. Ein erneuter Download oder der Start eines Editors ist eine unerwünschte Nebenwirkung.
- Bei Korrekturen prüfen, welche Schritte vor und nach dem Stopp tatsächlich ausgeführt wurden. Einen neuen Versuch mit geändertem Ausgangszustand getrennt dokumentieren.
- Bei einem Fehlschlag zwischen falsch verstandenem Ziel, fehlendem Fensterinhalt, abgewiesener Eingabe und unzutreffender Erfolgsmeldung unterscheiden.
