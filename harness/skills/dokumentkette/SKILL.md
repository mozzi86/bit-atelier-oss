---
name: dokumentkette
description: Bauherren-Unterlagen: Sparpakete, LV, Kostenseite, Antrag
version: 0.1.0
mode: both
tools: [dokumentkette]
platforms: []
---

# /dokumentkette — von Entwurf und LV zum Bauherren-Paket

Die Kette entstand an einem Einfamilienhaus als Handarbeit mit Skripten und läuft jetzt für jedes Projekt
aus den App-Daten. Alles Rechnen und Schreiben passiert im App-Code; das Werkzeug `dokumentkette` ruft
`node scripts/dokumentkette.mjs` auf, das das Projekt über die laufende lokale API liest.

## Erst fragen: was braucht dieses Projekt?

1. `dokumentkette {befehl: "kette", projekt_id}` — Bauaufgabe (Gebäudeart × Maßnahme × Standard, Feld `Project.bauaufgabe`),
   die passenden Glieder in Reihenfolge, Reserve-Satz, Berichtskapitel, Hinweise (Sonderbau, Förderung, Planfeststellung).
   Ohne `bauaufgabe` gilt Einfamilienhaus – Neubau – mittel; das sagen, nicht verschweigen.
2. `dokumentkette {befehl: "stand", projekt_id}` — je Dokument: aktuell, veraltet (mit Grund, vorher → nachher) oder noch nie erzeugt.
   Dazu unter `modellabgleich`, ob das LV noch zum Modell passt (siehe „Modell und LV“).
3. `dokumentkette {befehl: "ketten"}` — alle Glieder mit Zweck, gelesenen Daten, Ergebnis, Ort in der App.

## Nach einer Änderung: erst `stand`, dann `alle`

Hat sich am Projekt etwas geändert (LV, Sätze, Bauaufgabe, Sparplan, Termine, Baupreisindex), stimmen frühere Dokumente nicht mehr.

1. `stand` abfragen und dem Nutzer sagen, was veraltet ist und warum.
2. `dokumentkette {befehl: "alle", projekt_id}` erzeugt Veraltetes und Fehlendes in der Reihenfolge der Kette neu, nach `dokumente/` im
   Projektordner. `nur_veraltet: true` lässt aus, was es noch nie gab. Aktuelles bleibt, wie es ist.
3. Zeilen mit „offen“ weitergeben. Der Bericht wartet auf `lv.pdf` und `kostenseite.pdf`: HTML im Browser öffnen, unter diesem Namen in
   denselben Ordner drucken, dann `alle` noch einmal.

**Ein veraltetes Dokument nie weitergeben** und nie eine Zahl daraus nennen.

## Modell und LV

Die Dokumente entstehen aus dem LV, nicht aus dem Modell. Wer nur im Modell etwas ändert (etwa einen Fenstertyp tauscht), ändert
weder LV noch Kosten. Deshalb merkt sich das Projekt, zu welchem Modellstand das LV zuletzt geprüft wurde (`Project.modellabgleich`).

`stand` meldet unter `modellabgleich` den `status`:

| Status | Bedeutung | Was du sagst |
|---|---|---|
| `gleich` | Das Modell ist das, gegen das das LV geprüft wurde. | nichts Besonderes |
| `anders` | Das Modell wurde danach geändert. `aenderungen` nennt je Gruppe vorher → nachher. | Die Änderungen nennen und klar sagen: Mengen und Kosten stammen aus dem LV und passen noch nicht zum geänderten Modell. |
| `nie` | LV und Modell wurden noch nie abgeglichen. | Das sagen; es ist kein Fehler, aber auch keine Bestätigung. |
| `unbekannt` | Das Modell ließ sich nicht laden. | Das sagen; nicht als „kein Modell“ ausgeben. |
| `kein_modell` | Das Projekt hat kein Modell. | nichts |

- `alle` warnt bei `anders` und erzeugt trotzdem: Die Dokumente passen zum LV. Der Hinweis bleibt, bis jemand das LV geprüft hat.
- **Die Prüfung bestätigt ein Mensch**, in der App unter AVA › Kostenkontrolle › Kettenstand mit „LV geprüft“. Du bestätigst sie
  nie selbst und rufst dafür keinen Befehl auf.
- Mengen oder Preise im LV änderst du wegen einer Modelländerung nie von dir aus; schlage dem Nutzer vor, das LV zu öffnen.

## Die Glieder

| Glied | Liest | Ergebnis |
|---|---|---|
| `sparpakete` | `Project.sparpakete`, `kosten_zuschlaege`, LV | Basis, Bausteine, Pakete brutto gegen `deckel_brutto` |
| `preissteigerung` | Preisstand, Termine, Baupreisindex | JSON: Mehrbetrag niedrig / mittel / hoch, je Gewerk Zeitraum und Faktor, Quelle |
| `stand` | alle Eingaben, `Project.kettenstand`, Modell und `Project.modellabgleich` | JSON: `modellabgleich` (Status, Änderungen); Status, Gründe und Vorgänger je Dokument |
| `alle` | alle Eingaben | Veraltetes und Fehlendes neu, in Kettenreihenfolge |
| `lv` | LV, Zuschläge, Preissteigerung | Kostenschätzung DIN 276 + LV nach Gewerken, HTML → PDF |
| `kostenseite` | Kostenstände, Sparplan, LV, Preissteigerung | Kostenverlauf, Bausteine, Pakete, Iso-Blätter, HTML → PDF |
| `befreiung` | `Project.genehmigung`, `befreiungen` | Antrag § 31 Abs. 2 BauGB (Entwurf, gelbe Platzhalter) |
| `nachbarn` | dieselben | Unterschriftenblatt, Vorschrift je Bundesland |
| `bericht` | PDF-Dateien | Titel, Inhalt, Seitenzahlen, Lesezeichen (nur Skript: `bericht <out.pdf> "<Titel>" <teil.pdf>=Titel …`) |

## Regeln

- **Rechnung wie die Kostenschätzung der App:** Reserve auf KG 300 + 400 ohne KG 442 (PV), GU-Zuschlag auf KG 300 + 400,
  USt je Position. Zahlen nie selbst nachrechnen und anders nennen als die App.
- **Preissteigerung bis zur Ausführung** steht als eigene Zeile, getrennt von Reserve und GU-Zuschlag, und ist nur enthalten, wenn das
  Projekt sie einrechnet (`preissteigerung.aktiv`; Karte „Preissteigerung bis Ausführung“ in AVA → Kostenkontrolle). Vor jeder
  Kostenaussage `preissteigerung` abfragen und sagen, ob sie enthalten ist, zu welchem Preisstand und in welchem Szenario. Immer die
  Spanne niedrig bis hoch nennen; es ist eine Prognose, keine Zusage („mittel“ und „hoch“ sind Annahmen). `nicht` nennt Positionen ohne
  Steigerung mit Grund: fehlt Preisstand oder Termin, den Nutzer danach fragen, nie selbst einsetzen.
- **Erzeugen schreibt einen Vermerk:** `lv`, `kostenseite`, `befreiung`, `nachbarn` und `alle` halten am App-Projekt fest, aus welchem
  Stand das Dokument entstand (`kettenstand`). Sonst ändern sie dort nichts.
- **Ein Sparbaustein** ändert Menge oder Einheitspreis einer LV-Position (`{position_id?, oz, quantity?, unit_price?}`). Fehlt die OZ im LV
  oder kommt sie mehrfach vor, meldet das Ergebnis das und rechnet die Änderung nicht – dem Nutzer sagen, nicht raten.
- **`sparpakete.basis`** sind Änderungen des aktuellen Entwurfs: Sie gelten in Kostenschätzung, LV-Druck, Blättern und Paketen.
- **Bedarfspositionen und Positionen ohne Einheitspreis** sind nicht in der Summe; das Ergebnis nennt ihre Zahl – mit angeben.
- **Befreiung und Nachbarn sind Entwürfe.** Gelbe `[Platzhalter]` bleiben, bis der Nutzer sie füllt; nie etwas erfinden
  (Flurnummer, Eigentümer, Behörde).
- **Nichts verschicken.** Die Dokumente gehen an Bauherren und Behörden erst nach Freigabe durch den Nutzer.
- **Keine echten Namen** in Code oder Repo; Projektdaten stehen nur im Projekt.
- Fehler `fetch failed` = lokale App-API läuft nicht → App starten (`start-windows.cmd`), dann erneut.
