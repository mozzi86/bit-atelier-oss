# Änderungsliste

Alle nennenswerten Änderungen an BIT-Atelier stehen in dieser Datei.
Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionsnummern
folgen [Semantic Versioning](https://semver.org/lang/de/).

Der Release-Lauf übernimmt den Abschnitt der getaggten Fassung wörtlich als Release-Notiz, und
der Update-Hinweis der installierten App zeigt dieselben Zeilen. Neue Einträge kommen deshalb
zuerst unter **Unveröffentlicht** und wandern beim nächsten Release unter die neue Nummer.

## [Unveröffentlicht]

## [1.19.0] - 2026-12-24

- **Kosten-Brille im BIM-Studio:** Die 3D-Ansicht zeigt unter „Kosten“ an jedem Bauteil, was es kostet, als Farbe und als Betrag auf der Fläche. Die Beträge kommen aus dem bepreisten LV: je Position an die verknüpften Bauteile, sonst an die Treffer des Mengenfilters, sonst an die Bauteile der Kostengruppe, geteilt nach Menge. Was auf kein Bauteil passt (Baustelleneinrichtung, Reserve, GU-Zuschlag, Baunebenkosten), steht in der Legende als eigene Zeile; die Legende ergibt immer die Summe der Kostenschätzung. Umschaltbar sind brutto oder netto, mit oder ohne Preissteigerung, drei Farbskalen und Betrag absolut oder je m². Bedarfspositionen zählen nicht mit. Ohne bepreistes LV erscheint ein Hinweis statt leerer Farben.
- **Modell und LV:** AVA › Kostenkontrolle zeigt über dem Kettenstand, ob das Modell noch dem Stand entspricht, zu dem das LV zuletzt geprüft wurde. Wird nur das Modell geändert, steht dort „Modell geändert, LV prüfen“ mit vorher → nachher, zum Beispiel „Fenster: 4 × Dreiflügelig → 4 × Zweiflügelig“. Der Hinweis bleibt, bis jemand „LV geprüft“ wählt; Dokumente neu zu erzeugen löscht ihn nicht. Verschieben, Ansicht und Möbel lösen ihn nicht aus. Mengen und Preise ändert der Abgleich nie selbst. Die Legende der Kosten-Brille zeigt denselben Hinweis. Bestehende Projekte beginnen ohne Abgleich und ohne Warnung. Das Skript `scripts/dokumentkette.mjs` nennt den Abgleich unter `stand` und kennt den Befehl `lv-geprueft`.
- **Bekannte Grenze:** Kosten-Brille und Kostenkarten rechnen mit dem LV. Nach einer Änderung nur im Modell zeigen sie den alten Stand, bis das LV nachgezogen ist; der Hinweis oben macht das sichtbar. Eine nur geladene IFC-Datei zählt für den Abgleich nicht.
- **Geändert – Kettenstand einzelner Projekte:** War die Begründung einer Befreiung oder die Liste der vorgelegten Unterlagen als ein Text statt als Liste gespeichert (durch Skript oder KI-Agent), oder enthielt die Liste der Unterlagen leere Zeilen, gelten Antrag auf Befreiung oder Nachbarbeteiligung einmal als veraltet. Ein solcher Text wurde vorher nicht gelesen.
- **Behoben:** 13 Befunde aus dem Gegenlesen, unter anderem im Bauablauf (Geschosse aus Vorgangsnamen mit Gebäudekennung), im Raumprogramm, in der Zugriffsanzeige und im Kettenstand.
- **Behoben:** Der Bürostart unter Windows (`start-windows.cmd --buero`) ist gegen ein fehlendes Vite abgesichert.
- **Behoben:** Im BIM-Studio konnte die 3D-Ansicht nach dem Öffnen der Mappe über ihren Bereich hinausragen und Klicks auf die Seitenleiste abfangen; sie folgt jetzt der Größe ihres Bereichs.
- **Behoben – dunkler Modus:** Im IFC-Viewer waren das Feld „Status“ und der Knopf „zurücksetzen“ hell auf hell und nicht lesbar. Etiketten wie „Entwurfsplanung“, „Auftragnehmer“ und „Im Bau“ sowie die Parameterfelder der Skizze blieben hell.
- **Behoben – schmale Bildschirme:** In der Kopfleiste ist das Konto-Symbol am Handy nicht mehr angeschnitten, der Projektname endet mit Auslassungspunkten, die Auswahl „Ansicht als“ ragt am Tablet nicht mehr hinaus, und der Pfad zeigt am Desktop den ganzen Seitennamen statt eines Stummels. In der KI-Zentrale passen die Kennzahlen am Handy in ihre Kacheln, der Projektvergleich zeigt unter 1024 px je Projekt einen Block mit beschrifteten Werten. In der Projektübersicht bleibt „Leistungsverzeichnis“ in seiner Kachel. Auf der Skizzen-Seite hat der Balken „Skizzenfoto → Modell“ einen Rand.
- **Behoben:** Unter Projekte war der Filter für den Energiestandard leer beschriftet und filterte nicht; er bietet jetzt alle Standards an und findet auch ältere Einträge wie „KfW-55“ oder „KfW-40 Plus“. „PDF & Ablage“ zeigt die Klimazone in Worten und die HOAI-Phase einheitlich als „HOAI 5/9“; ohne Phase steht dort „HOAI-Phase offen“. Die Prüf-Suite zählt ihre Schritte 1, 2, 3. In Controlling und Zeiterfassung stehen keine internen Entwicklungshinweise mehr.
- **Leistungsphasen unter Pläne** lassen sich je Projekt ein- und ausschalten. Die Planliste hat Vorrang vor Titel und Blattart. Unklare Fälle bleiben sichtbar.
- **Pläne:** Neuer Menüpunkt unter „Komplex-Designer“ mit allen Plänen des Projekts: Grundrisse, Schnitte, Ansichten, Isometrie und Exposé aus dem Modell, gespeicherte Ausschnitte, Bauteilzeichnungen und die Planliste mit Status und Modellstand. Ein Klick öffnet das Blatt in der Planvorschau.
- **Alle Formate (ZIP):** Ein Paket mit dem Plansatz als PDF, jedem Grundriss und Schnitt als DXF und dem Modell als IFC. Ansichten, Isometrie und Exposé gibt es nur im PDF, DWG ist in Vorbereitung; die Datei LIESMICH.txt nennt alles, was fehlt.
- **Abgelegte Plan-PDFs** öffnen sich von der Seite „Pläne“ direkt oder in „PDF & Ablage“.
- **Behoben:** In der 3D-Leiste trugen „Exposé-Bild speichern“ und „Exposé-Bilder der gespeicherten Blickpunkte“ dasselbe Kamera-Symbol.
- **Behoben:** Das Ziehen ausgewählter Bauteile im Grundriss konnte nach dem ersten Stück abreißen; Esc stellte die Lage dann nicht wieder her.

- **Dokumente ziehen nach:** AVA › Kostenkontrolle beginnt mit der Karte „Kettenstand“. Sie zeigt je Dokument (Kostenschätzung + LV, Kostenseite, Antrag auf Befreiung, Nachbarbeteiligung, Bericht), ob es noch zu den Daten passt, und nennt, was sich geändert hat. „Alle veralteten neu erzeugen“ führt in der richtigen Reihenfolge durch die Dokumente, je Klick eines. Skript und KI-Agent können dasselbe (`stand`, `alle`).
- **Eine Zahl in allen Kostenkarten:** Kostenschätzung, Sparpakete und Ausdrucke rechnen mit derselben Eingabe, auch vor dem Speichern, und übernehmen Änderungen aus anderen Fenstern beim Zurückkehren. Änderungen des Sparplans am aktuellen Entwurf gelten jetzt auch in Kostenschätzung und LV-Druck und sind im Formular bearbeitbar.
- **Geändert – Kostensummen einzelner Projekte:** Bedarfspositionen zählen nicht mehr in Kostenschätzung, Gewerkesummen und Kosten je KG; Umsatzsteuersätze in Prozent (7 statt 0,07) werden richtig gelesen; der Kostenvoranschlag enthält die Reserve auch dann, wenn nur eine Bauaufgabe festgelegt ist. Der LV-Druck zeigt Cent und „offen“ statt 0 € bei fehlendem Einheitspreis; die Karte nennt die Zahl solcher Positionen.
- **Behoben:** In den Feldern des Sparplans ließen sich „12,5“ und „850.000“ nicht eingeben. Eingaben in einer Karte gingen beim Speichern einer anderen verloren. Ein neuer Preis oder Indexwert kam erst später im LV an. Die Reserve blieb nach einem Wechsel der Bauaufgabe auf dem alten Satz stehen. Projekte ohne Sparplan druckten ein Beispiel. Eine doppelt vergebene OZ änderte die falsche Position; sie wird jetzt gemeldet.
- **Preissteigerung bis zur Ausführung:** AVA › Kostenkontrolle rechnet jede LV-Position von ihrem Preisstand bis zur Ausführung ihres Gewerks fort (Bauzeitenplan, sonst Baubeginn und Fertigstellung), in den Szenarien niedrig, mittel und hoch. Nach „Einrechnen“ steht der Betrag als eigene Zeile mit Spanne in Kostenschätzung, Sparpaketen, LV-Druck und Kostenseite, getrennt von Reserve und GU-Zuschlag. Beauftragte und abgerechnete Preise bleiben fest; bestehende Projekte zeigen zuerst nur eine Vorschau und behalten ihre Summen.
- **Amtlicher Baupreisindex:** Der Katalog Preisindexreihe enthält die Reihen des Statistischen Bundesamts für Wohn-, Büro- und gewerbliche Betriebsgebäude (2021 = 100, bis August 2026) statt geschätzter Werte. Ist-Werte und Jahresraten je Szenario sind im Katalog änderbar; „mittel“ und „hoch“ sind Annahmen. Bestehende Büros übernehmen die Reihen über das Katalog-Update, eigene Werte bleiben.

- **Sicherheit:** Abhängigkeiten aktualisiert (unter anderem Vite 6.4.6 und DOMPurify 3.5.2); sieben von zehn gemeldeten Lücken sind damit geschlossen. Die übrigen drei schließt diese Fassung: React Router ist auf Version 7.18.8 gehoben, und zod ist entfernt, weil die App es nicht benutzte.
- **Geführte Erstprojekte:** Die Projektübersicht bietet drei Lernpfade (Entwurf, Kosten und Ausschreibung, Modellprüfung). Eine Leiste über jeder Seite zeigt den nächsten Schritt, bis man ihn abhakt oder den Pfad beendet.
- **Behoben:** Der Lernpfad „Vom Grundstück zum Grundriss“ nennt den richtigen Reiter („Standort & Karte“) und die richtige Stelle der Karte „Mehrfamilienhaus aus dem Baukörper“.
- **Lösungen je Kollision:** Zu jedem offenen Befund Tragwerk / Haustechnik schlägt die Kollisionsliste vor, die Leitung tiefer oder um das Bauteil zu führen oder einen Durchbruch zu beantragen. Übernommene Lösungen gehen als erledigte Themen in den BCF-Export.
- **Behoben:** Kollisionsliste, Lösungsvorschläge und Plansatz rechnen mit der Höhe des jeweiligen Geschosses; vorher nahm die Liste immer 3,0 m an, übersah Kollisionen in niedrigen Geschossen und behielt gelöste.
- **Behoben:** Ein aus der Kollisionsliste beantragter Durchbruch und die Kamera im BCF-Export liegen auch bei unterschiedlichen Geschosshöhen auf der richtigen Höhe.
- **Behoben:** Wer direkt nach dem Zeichnen einer Leitung den Reiter wechselte und dort weiterarbeitete, verlor die letzte Eingabe. Der neue Reiter wartet jetzt auf das Speichern des alten.
- **Ständerwerk:** Unter den Bauteilzeichnungen stehen Ständer, Schwellen, Stürze, Platten und Dämmung der Holzrahmenwände, auch als CSV. Leichtbauwände sind im BIM-Studio noch nicht wählbar. Konzeptmengen, keine Statik.
- **Behoben:** Das Ständerwerk zieht per Klick gesetzte Türen, Fenster und Durchbrüche ab; vorher zählten nur Öffnungen mit eigenen Maßen.
- **Behoben:** Das Ständerwerk rechnet mit der Wandhöhe des Geschosses, auch wenn die Geschosshöhe nach dem Zeichnen geändert wurde.
- **Behoben:** Die leere Karte „Ständerwerk“ verlangt nur noch den Aufbau „Holzrahmen“, den es im BIM-Studio gibt.
- **Mehrfamilienhaus aus dem Baukörper:** Das Massing-Studio schlägt zu einem Baukörper Wohnungen, Fenster je Raum, Dachform und Treppen in den Treppenräumen vor und schreibt sie erst auf „Übernehmen“. Danach gibt es je Wohnung möblierte Varianten (Standard, barrierefrei, Rollstuhl). Konzept, kein Nachweis.
- **Behoben:** Beim Spänner ab vier Geschossen lag die vorgeschlagene Treppe teilweise im Aufzugsschacht; sie steht jetzt im freien Teil des Treppenraums.
- **Behoben:** Ein zweiter Vorschlag nach geändertem Baukörper ersetzt die Fenster und Treppen des ersten; von Hand Gesetztes oder Geändertes bleibt. Reste aus älteren Fassungen meldet die Karte als Hinweis.
- **Behoben:** Nach „Übernehmen“ erscheinen Wohnungen, Innenwände und Türen sofort im Entwurf, nicht erst nach dem Neuladen.
- **Behoben:** „Möblierung übernehmen“ stellt die Möbel in die Räume des übernommenen Grundrisses. Ändert sich der Baukörper, verschwindet der veraltete Vorschlag.
- AR-Brillen (an keinem Gerät abgenommen): auf durchsichtigen Anzeigen helle Kanten statt Flächen und dunkle Tafel; Sprechen-Knopf für die Bedienung nur mit Händen; die Tafel folgt in AR dem Blick.
- **Außenraum-Karten:** Das Massing-Studio zeigt Straßenlärm (vereinfacht nach RLS-19), Sonnenstunden und Wind auf der Freifläche als Farbkarte im Plan und in 3D. Lärm und Sonne lassen sich im Variantenraum als zusätzliche Ziele einschalten.
- **Behoben:** „Lokale Einstellungen löschen“ entfernt auch die Eingaben der Außenraum-Karten (Verkehrszahlen, Wind, Tag), und die Cookie-Richtlinie nennt sie.
- **Behoben:** Der Nordwinkel des Projekts wirkt auf Sonnen- und Windkarte und lässt sich im Massing-Studio eintragen, solange die Wohnungs-Werkstatt keinen eigenen hat. Trägt sie aus älteren Fassungen eine 0, dort unter „Himmelsrichtung je WE“ das Feld leeren.
- **Trassen und Gelände austauschen:** Der IFC-Viewer liest Achsen aus IFC 4.3 (Radien, Übergangsbögen, Gradiente) und Geländeflächen und schreibt beides als LandXML. Das BIM-Studio gibt Bestands- und neues Gelände mit Gebäudekante als LandXML aus.
- **Behoben:** „Gelände als LandXML“ schrieb für „Gelände neu“ ohne eingetragene OKFF eine erfundene NHN-Höhe, wenn der Höhendienst nicht erreichbar war. Ohne Bezug stehen die Höhen jetzt auf ±0,00; ein aus dem Höhenmodell angenommener Bezug steht in der Datei.
- **Behoben:** IFC-Dateien, die nur Trassenachsen oder nur Gelände enthalten, lassen sich im IFC-Viewer öffnen.
- **Behoben:** Bei gedrehtem Plan (Drehung in der Bauaufnahme) lag das Gelände aus dem Höhenmodell verdreht unter dem Gebäude, in 3D, Schnitt, IFC und LandXML.
- **Behoben:** Fehlt in der Bauaufnahme die Drehung, weisen Bauaufnahme, LandXML und Befund-Tickets darauf hin; der Nordwinkel des Projekts lässt sich als Vorschlag übernehmen.
- **Behoben:** Die LandXML nennt nur noch einen eingetragenen EPSG-Code; aus „ETRS89/UTM 32N, DHHN2016“ wurde vorher das Koordinatensystem 2016.
- **Baufortschritt je Bauteil:** Baustelle › 4D/5D stellt gemeldeten und geplanten Stand je Bauteilart und Geschoss gegenüber. Meldungen kommen per Klick, mit Foto oder als Vorschlag aus dem Bautagebuch; Verzug wird zum Ticket. Im BIM-Studio zeigt „Bauzustand“ auch den gemeldeten Stand und meldet das ausgewählte Bauteil.
- **Behoben:** Ein künftiger Tag zeigt im Baufortschritt keinen Verzug mehr und legt dafür keine Tickets an; der heutige Tag wird mit dem Stand von jetzt verglichen.
- **Behoben:** Importierte Vorgänge gelten am letzten geplanten Tag als laufend, nicht schon morgens als fertig und damit als Verzug.
- **Behoben:** Beim Projektwechsel bleiben Meldungen und Vorgänge des vorigen Projekts nicht mehr in Baustelle › 4D/5D stehen.
- **Modell vor Ort in AR:** Auf Geräten mit WebXR-AR stellt „Vor Ort in AR“ das Modell in 1:1 ins Kamerabild, ausgerichtet über zwei Passpunkte (am Modell gezeigt oder vermessen aus der Bauaufnahme). „Befund (Blick)“ legt aus Brille oder AR ein Ticket am angesehenen Bauteil an. Noch nicht am Gerät abgenommen.
- **Behoben:** „Vor Ort in AR“ blendet Gelände, Nachbargebäude, Stadtfiguren und Raster aus; sie verdeckten das Kamerabild und die Bodenmarken. Nicht am Gerät geprüft.
- **Behoben:** „Befund (Blick)“ verwendet einen gesprochenen Satz nur noch für einen Befund als Titel; der nächste Befund ohne neuen Satz heißt nach seinem Bauteil. Ausgeführte Befehle werden kein Titel, ein Mangel wie „Tür klemmt“ schon.
- **Behoben:** Beim Ausrichten mit vermessenen Passpunkten genügen zwei: „Überspringen“ lässt eine unzugängliche Marke aus, „Fertig“ richtet mit den gezeigten aus.
- **Behoben:** „Befund (Blick)“ aus dem IFC-Viewer setzt keine Markierung mehr an eine falsche Stelle; das Ticket bleibt über die GUID am Bauteil.
- **Tickets als BCF:** BIM-Viewer & Tickets schreibt alle offenen Tickets als BCF-Datei.
- **Behoben:** Der BCF-Export der Kollisionsliste schrieb die Kamera mit vertauschten Achsen; andere Programme öffneten die falsche Stelle.
- **Ablauf mit mehreren KI-Rollen:** KI-Zentrale › Workflows lässt Prüfer, Kostenplaner, Planer und Gegenleser nacheinander am Projekt arbeiten – mit Status je Schritt, Übergabe erst nach Ihrer Freigabe, Vorschlägen als Tickets und Aufrufprotokoll. NDA-Projekte laufen nur mit „Nur lokale KI“.
- **Behoben:** „Bisherige Abläufe“ öffnet den zuletzt bearbeiteten Stand; vorher konnte ein alter Stand die neue Antwort überschreiben oder ein Ticket doppelt anlegen.
- **Behoben:** Projektdaten eines NDA-Projekts gehen auch dann nicht an ein Sprachmodell außerhalb des Rechners, wenn der NDA-Merker gerade erst gesetzt wurde. Der Server prüft das bei jedem Aufruf, auch bei der KI-Projektprüfung und der Bewertung der Entwurfsvarianten.
- **Behoben:** Ein wegen NDA abgelehnter KI-Ablauf hinterlässt keinen leeren Eintrag mehr unter „Bisherige Abläufe“.
- **Datenfreigabe (Prototyp):** Projektstände › Datenfreigabe gibt Modellstand, Prüfbericht oder LV mit Nutzungsbedingungen als Datei heraus (DCAT/ODRL wie in Datenräumen), führt Buch über Freigaben und prüft erhaltene Pakete. Versendet wird nichts, NDA-Projekte sind ausgenommen.
- **Lerndaten aus Freigaben:** Die Modellfreigabe schreibt geprüfte Vorschläge und ihre Korrekturen als Beispielpaare in eine lokale Datei (.jsonl) – ohne Namen und NDA-Projekte, ein Fünftel zum Messen zurückgehalten. Im Klartext stehen nur Werte mit festem Bereich wie Status, Kostengruppe oder Feuerwiderstand.
- **Behoben:** Die Lerndaten enthielten Notiztexte, Statik-Vermerke, Raumnamen und Orte im Klartext. Jeder frei eingegebene Text, auch der Befehlssatz, steht dort jetzt als „[Freitext]“; ältere Dateien bitte löschen und neu speichern.
- **Büro-Wissen:** „Wie haben wir das zuletzt gelöst?“ – Berichte & Dokumente › Büro-Wissen durchsucht Schreiben, Protokolle, Bautagebuch, Prüfberichte, Tickets, Nachträge und LV-Texte aller Projekte und hält eigene Bürostandards fest. Die Suche läuft auf dem eigenen Rechner; KI-Agenten fragen über `wissen_suchen`; diese Suche lässt NDA-Projekte aus. Andere Lesewerkzeuge verbundener Agenten (`list_records`, `lv_lesen` …) liefern Texte aus NDA-Projekten weiterhin, der NDA-Merker sperrt dort nur Bilder.
- **Behoben:** Büro-Wissen findet Bautagebuch-Einträge auch über die ausgeführten Arbeiten, nicht nur über Vorkommnisse, Mängel und Behinderungen.
- **Behoben:** Ein Treffer im Büro-Wissen wechselt in sein Projekt, bevor die Seite aufgeht; vorher blieb das bisherige Projekt offen. Auch ein neuer Tab öffnet das Projekt des Treffers. Durchbrüche und Bautagebuch öffnen ihren eigenen Reiter.
- **Behoben:** Große Prüfberichte sind im Büro-Wissen und über `wissen_suchen` auch nach ihren Regeln auffindbar. Ältere, von denen nur der Titel durchsucht wird, nennt der Reiter.
- **Bürostatistik:** Projektcontrolling › Statistik zeigt, was abgeschlossene Projekte wirklich gekostet und gedauert haben – je Bauaufgabe und Gewerk, ohne Projektnamen, NDA-Projekte ausgenommen. Im Bauablauf lassen sich dafür tatsächlicher Beginn und tatsächliches Ende eintragen.
- **Behoben:** Der Export der Bürostatistik enthält nur noch den gerundeten Median und nennt die Rundungsstufe (Kosten auf 100 €/m², Bauzeit auf 10 Tage, alles andere auf 5). Mit kleinstem und größtem Wert ließen sich bei drei Projekten alle drei Einzelwerte ablesen.
- **Behoben:** Die Bürostatistik nennt eine Bauzeit nur, wenn alle Vorgänge des Projekts tatsächliche Daten haben; vorher ergaben wenige gepflegte Vorgänge eine viel zu kurze Bauzeit.
- **Behoben:** IFC-Modelle ließen sich in der Prüf-Suite nicht mehr laden („node:module ist im Browser nicht verfügbar“).
- **Übergabe an den Betrieb:** Die Prüf-Suite schreibt aus dem geladenen IFC-Modell eine COBie-Arbeitsmappe (Räume, wartungsrelevante Bauteile, Hersteller, Gewährleistung, Wartungsaufgaben). Fehlende Angaben trägt man je Bauteiltyp nach; Lücken stehen als Hinweis dabei und werden nicht erfunden.
- **Behoben:** Die COBie-Arbeitsmappe nennt die Liegenschaft auch, wenn der Projektstandort als Adresse und Ort gespeichert ist.
- **Funktionale Ausschreibung:** Im AVA-Reiter „Ausschreibung“ entsteht neben dem LV ein Leistungsprogramm: Anforderungen aus Raumprogramm, Raumbuch und eigenen IDS-Regeln, Zuschlagskriterien mit Gewichten (Preis, Qualität, Lebenszykluskosten, Bauzeit, CO₂, Klimaresilienz), Wertungsmatrix der Angebote und Druckfassung. Angebote mit Lücken bekommen keinen Rang.
- **Behoben:** Wertungsmatrix und Summenzeile im Preisspiegel rechnen Bedarfs- und Eventualpositionen nicht mehr in den Angebotspreis; vorher konnten sie die Rangfolge umdrehen. Tabelle und CSV-Datei des Preisspiegels kennzeichnen diese Zeilen.
- **Behoben:** Holt man die Anforderungen nach einer Änderung am Raumprogramm erneut, verdrängt ein von Hand geänderter Text keinen anderen Raum mehr. Gibt es seinen Raum nicht mehr, bleibt er mit Hinweis stehen.
- **Skizzenfoto → Modell:** Auf der Skizzenseite liest ein bildfähiges KI-Modell Foto oder Scan einer Handskizze mit Maßen und schlägt Wände, Öffnungen und Räume vor, mit Vorschau, Rückfragen und Hinweis auf ungesicherte Maße. Geschrieben wird erst mit „Übernehmen“; NDA-Projekte senden nie ein Bild.
- **Behoben:** Skizzenfoto → Modell: Außenwände, die als einzelne Wände gezeichnet werden, ragten um die halbe Wanddicke über das gemessene Außenmaß hinaus.
- **Bauzustand im 3D-Modell (4D bauteilgenau):** Im Gebäudemodell blendet ein Datumsregler die Bauteile ein, die laut Bauzeitenplan an diesem Tag in Bau oder fertig sind; die 4D-Ansicht der Bauleitung zeigt dazu die Anzahl je Bauteilart. Zuordnung über IFC-GUIDs im Vorgang, sonst über den Wortlaut (Bauteilart, Geschoss; Richtwert).
- **Behoben:** Ein Sammelvorgang aus dem Planner-Import (z. B. „1 Rohbau“) setzt nicht mehr alle Wände und Decken über seine ganze Dauer auf „läuft“; in 4D und Baufortschritt zählen seine Untervorgänge.
- **Behoben:** Vorgänge wie „Mauerwerk 1. Obergeschoss“, „OG 1“, „1. und 2. OG“, „1-3 OG“ oder „1. OG bis 3. OG“ gelten in 4D nur noch für die genannten Geschosse statt für alle Obergeschosse. Zahlen für Los, Takt, Kalenderwoche oder Dauer gelten nicht als Geschoss.
- **Behoben:** Vorgänge der Haustechnik wie „Leitungen Decke EG“ (Gewerk Elektro) oder „TGA Rohbau“ verlängern in 4D nicht mehr den Rohbau. Rohbauvorgänge, die Technik nur erwähnen („Mauerwerk EG inkl. HLS-Schlitze“), zählen weiter für ihr Bauteil.
- **Behoben:** Baustelle › 4D/5D zählt für Projekte ohne Gebäudemodell keine Bauteile eines Ersatzhauses mehr und bietet dafür keine Meldungen an.
- **Behoben:** „Bauzustand“ im 3D-Modell blendete automatische Fenster und die Eingangstür an jedem Datum aus. Sie folgen jetzt dem Vorgang „Fenster“ und lassen sich melden.
- **Variantenräume mit Pareto-Front:** Der Generativ-Reiter rechnet je Strategie ein Parameterraster (GRZ bzw. Proportion und Geschosse, Effizienz) und zeigt die Varianten, die keine andere zulässige Variante in Lebenszykluskosten, CO₂, A/V, Fassade je WE und Wohnfläche/BGF zugleich schlägt, mit Begründung und „Übernehmen“.
- **Behoben:** Im Variantenraum war der Fußabdruck oft größer als die geprüfte BGF; Varianten über der GFZ-Grenze galten dadurch als zulässig. Fußabdruck × Geschosse entspricht jetzt der BGF, die Tabelle nennt die tatsächliche GRZ, gleiche Baukörper stehen nur einmal darin.
- **Behoben:** „Übernehmen“ in der Pareto-Front speichert die Effizienz der gewählten Variante statt der eingestellten und markiert genau diese Zeile als übernommen.

- **Belegung im 3D-Massing:** Die Wohnungen der Wohnungs-Werkstatt erscheinen auf allen Geschossen des Hauptbaukörpers als farbige Körper je Wohnungstyp, live mit dem Modell.
- **Oberirdische Stellplätze:** Der Tiefgaragenplaner erzeugt auf einem Feld (Länge × Breite, Sperrstreifen) Stellplatzreihen mit Fahrgasse und Bäumen und zählt live gegen den Stellplatzbedarf; „übernehmen“ setzt die Zahl in den Nachweis.
- **Behoben:** Die Hinweise zu oberirdischen Stellplätzen und Bauteilzeichnungen erscheinen in der englischen Oberfläche auf Englisch.
- **Lebenszykluskosten (DIN 18960):** Neue Dimension der Variantenbewertung — Herstellkosten plus Barwert von Betrieb (KG 310/330/350) und Instandsetzung (KG 400) über 50 Jahre, je m² Wohnfläche. Richtwerte (Annahme), Gewicht 0 im Bürostandard.
- **CO₂ aus dem Bauteilkatalog:** GWP je Wandaufbau aus Schichtdicke, Rohdichte und ÖKOBAUDAT-Größenordnungen (A1–A3, C3–C4), je Variante und m² Wohnfläche. Richtwerte (Annahme), Gewicht 0, kein DGNB/QNG-Nachweis.
- **Behoben:** Die CO₂-Werte in Vorschlägen und Variantenraum rechnen mit dem Wandaufbau der Projekthülle statt immer mit der zweischaligen Standardwand; der verwendete Aufbau steht dabei, auch wenn der des Projekts noch lädt, nicht geladen werden konnte oder fehlt.
- **Aufbauten aus der Bürobibliothek im LV:** Die Karte „Skizze → Mengen → LV“ nimmt für Außenwand, Innenwand, Decke und Dach einen Typ aus der Bauteilbibliothek; jede Schicht wird eine LV-Position mit Menge, Kostengruppe und Richtpreis (Annahme). Bei der Übernahme bekommt die Hülle im BIM-Modell die gewählte Außenwand als Projektaufbau.
- **Bürowerte je Aufbau:** In Einstellungen › Kataloge bekommt jeder Wand-, Decken- und Dachtyp einen eigenen Preis (€/m² ohne Beton) und Bewehrungsgrad (kg/m³); „Skizze → Mengen → LV“ rechnet damit in allen Projekten statt mit den Annahmen. Beton, Schalung und Betonstahl haben je einen Büropreis.
- **App kleiner:** Die IFC-Bibliothek liegt nur noch einmal in der App statt zweimal, kyrillische und vietnamesische Schriftdateien entfallen (Systemschrift), die Chunk-Liste des Builds wird nicht mehr mitgeliefert — zusammen rund 455 KB (gzip) weniger.
- **Behoben:** Die gemeinsame IFC-Bibliothek ist wieder in der Syntax des übrigen Builds gebaut. Ausschreibung, IFC-Viewer und Prüf-Suite scheitern in älteren Browsern (z. B. Safari vor 16.4) nicht mehr schon beim Laden dieser Datei.
- **Offline ab dem ersten Start:** Seiten, die beim ersten Öffnen der Browser-Fassung geladen wurden, funktionieren danach auch ohne Netz; bisher erst nach dem zweiten Öffnen.
- **Behoben:** Prüf-Suite und IFC-Viewer der Browser-Fassung funktionieren ohne Netz, auch wenn sie seit der Installation oder dem letzten Update nicht geöffnet waren. Die App lädt ihre Dateien kurz nach dem Start im Hintergrund (einmal je Fassung, rund 1,8 MB komprimiert); im Datensparmodus des Browsers bleibt das aus. Prüfbericht, Befund-Paket und Befundkarte als PDF gehören dazu; die Ansicht in der VR-/AR-Brille braucht nach einem Update einmal Netz.
- **Behoben:** Ein geändertes Musterprojekt oder Icon kommt in der installierten Browser-Fassung mit dem nächsten Update an, auch wenn sich sonst nichts geändert hat.
- **Textbausteine fürs Büro:** Begründungen für Befreiungen, Erklärung und Unterlagenliste der Nachbarn und Einleitungen für Berichte kommen aus einer Bibliothek (Kostenkontrolle › Unterlagen, gepflegt in Einstellungen › Kataloge). Eigene Texte lassen sich ablegen, Projektangaben werden dabei zu Platzhaltern und beim Drucken aus dem Projekt gefüllt.
- **Behoben:** Wer aus einem NDA-Projekt einen Textbaustein ablegt, wird deutlich gewarnt. Der Baustein trägt den Vermerk „aus NDA-Projekt“, und der Agenten-Befehl für Textbausteine gibt ihn nicht aus. Früher abgelegte Texte haben den Vermerk nicht und sind bitte durchzusehen.
- **Behoben:** Die Karte „Unterlagen für Bauherren und Behörde“ stürzt nicht mehr ab, wenn ein Agent Begründung oder Unterlagenliste als Text statt als Liste gespeichert hat; auch der Druck zeigt sie.
- **Behoben:** Im Antrag auf Befreiung füllt der Druck [Datum] auch in der Begründung.
- **Behoben:** Ein Textbaustein bei „Erklärung der Nachbarn“ ersetzt selbst geschriebenen Text erst nach Rückfrage.
- **Behoben:** Bei zweiläufigen Treppen mit Linkswende und tiefem Podest zeigt der Halter des Wandhandlaufs am Auge zur Mittelwand, nicht mehr ins Podest.
- **Objekte aus der Bürobibliothek:** Der Reiter Bauteilzeichnungen bietet auch die eigenen Vorlagen an und übernimmt ihren Preis, solange die Maße stimmen; „Als LV-Position anlegen“ schreibt das Objekt ins LV. Ein abgeleiteter Kaminofen bleibt ein Kaminofen.
- **Behoben:** Ein mit dem LV verknüpftes Zaunblatt rechnet das Einfahrtstor nicht mehr doppelt, wenn danach ein Maß geändert wird. Das Blatt weist darauf hin, dass die LV-Position noch für die alten Maße gilt, bis Text oder Preis der Position berichtigt sind.
- **Behoben:** Eine abgeleitete Zaunvorlage nennt in LV-Kurztext und Preiszeile ihre eigene Höhe und ihr Tor, nicht die der Grundvorlage. Schon gespeicherte Bürovorlagen stimmen damit auch.
- **Behoben:** „1.250“ in einem Büropreis gilt als 1.250 €, nicht mehr als 1,25 €. Ein unlesbarer Preis einer Objektvorlage wird gemeldet statt still durch den Grundpreis ersetzt. Vorhandene Büropreise bitte einmal ansehen.
- **Behoben:** Ein eigener Büropreis für ein Objekt in Standardmaßen steht jetzt als Bürovorlage zur Wahl; vorher wurde er gespeichert, aber verworfen. Ein zweiter Preis für dieselben Maße ändert die vorhandene Vorlage nach Rückfrage; ihr eigener Titel bleibt, wenn man ihn nicht ändert. Nicht übernommene Einträge lassen sich löschen.
- **Behoben:** Ein unveränderter Zaun ohne Tor wird nicht mehr ein zweites Mal als Bürovorlage gespeichert.
- **Skizze → Modell:** Alle gewählten Aufbauten (Außenwand, Innenwand, Decke, Dach) stehen nach der Übernahme als Projektaufbau bereit, die Decke gibt der Hülle ihre Rohdeckendicke, wenn ihr Aufbau eine tragende Schicht nennt.
- **Behoben:** Die abgehängte Holzdecke setzt keine falsche Rohdeckendicke mehr (vorher 29,2 cm samt Trittschalldämmung und Luftraum); die Dicke der Hülle bleibt dann, wie sie ist. Folie und Trittschalldämmung stehen im LV in KG 353 statt 351, ebenso Parkett und Estrich über einer Decke ohne ausgewiesene tragende Schicht.
- **Behoben:** Scheitert „Umriss und LV ins Projekt übernehmen“, nimmt die App die schon angelegten LV-Positionen zurück; vorher verdoppelte ein zweiter Klick das LV.
- **Agent:** Ein erfundener Wandaufbau wird mit den passenden Typen der Bibliothek abgelehnt.
- **Behoben:** Strg+Z im Innenausbau holt nach einem Projektwechsel nicht mehr die Möbel des vorigen Projekts ins neue. Auch ein von anderswo übernommener oder verworfener Stand wird nicht mehr überschrieben.
- **Behoben:** Im Schnitt fehlten Innentüren und -fenster, die per Klick gesetzt wurden; die Wand war geschlossen gezeichnet. Bildschirm, PDF, DXF und Plansatz zeigen sie jetzt, auch mit einer Brüstung ab Rohdecke oder Fertigfußboden.
- **Behoben:** Raumprogramm „Aus Gebäudemodell übernehmen“ ließ Räume neben einem L-förmigen Flur oder mit einem Schacht darin weg; NUF, BGF und GFZ waren zu klein. Ausgelassene Wohnungszonen nennt der Reiter jetzt mit Namen.
- **Behoben:** Raumprogramm, Wohnungsmix und Varianten rechneten nach einem Projektwechsel mit Geschoss- und Grundstücksfläche des vorigen Projekts, und „Speichern“ konnte dessen Raumprogramm überschreiben. „Übernehmen“ im Reiter Varianten ist gesperrt, bis das Gebäudemodell des Projekts geladen ist.
- **Behoben:** Das Stacking im Raumprogramm füllte halbleere Untergeschosse mit Wohnräumen auf, und die GFZ zählte den Keller mit. Räume aus dem Gebäudemodell bleiben jetzt über oder unter der Erde, wie sie gezeichnet sind (auch Waschküche oder Gästezimmer im Keller); von Hand angelegt kommen nur Keller, Parken und Lager ins Untergeschoss. Die GFZ ist als Programmwert ohne UG gekennzeichnet.
- **Behoben:** Ein neues Ofenblatt erkennt auch „Kinderbad“, „Elternbad“ oder „Gästebad“ und schlägt dann den Unterdruckwächter vor; vorher fehlten Hinweis und Preis.
- **Behoben:** Das Blatt für lange Zäune (auf A4 ab etwa 125 m) lief aus dem Papier. Grundriss und Ansicht zeigen dann Anfang, Tor und Ende mit Bruchlinien; die Maße nennen die ganze Länge.
- **Behoben:** Das Exposé-Bild teilt ein Gaubenfenster dort, wo eine Innenwand es trifft, wie Plan, Ansicht und 3D; vorher zeichnete es gleich breite Felder.
- **Behoben:** „Als Variante B kopieren“ übernahm die LV-Position, das Vergleichsblatt zeigte deshalb 0 € Unterschied. Die Kopie rechnet jetzt mit eigenen Maßen; haben A und B dieselbe LV-Position oder verschiedene Preisquellen, weisen Reiter und Blatt darauf hin.
- **Behoben:** Wer direkt nach „Als LV-Position anlegen“ weitertippte, verlor die Eingabe; nach einem schnellen Projektwechsel konnten Blätter im falschen Projekt landen.
- **Behoben:** Bewegungsflächen in Büro- und Gewerbeprojekten: Räume wie „Open Space“ oder „Raum 1.01“ werden nach ASR A1.2 geprüft (1,00 m statt 0,90 m), wenn das Projekt eine entsprechende Bauaufgabe hat. Ohne Bauaufgabe sagt der Innenausbau, dass er als Wohnung prüft.

## [1.18.0] - 2026-12-01

### Neu

- **Fenster raumhoch mit Festverglasung unten:** neuer Fenstertyp mit absturzsichernder Verglasung (Hinweis DIN 18008-4); die Absturzhöhe (0,90 m bis 12 m Fallhöhe, darüber 1,10 m) wird je Fenster aus dem Gelände vor der Wand berechnet.
- **Verglasung Ug/Uw/g** als Projektvorgabe, je Fenster überschreibbar; das Raumklima rechnet mit dem g-Wert.
- **Linien lichter Höhe 1,00/2,00 m** im Dachgeschoss-Grundriss (Bildschirm, PDF, DXF) und **Wohnfläche nach WoFlV je Raum** im Raum-Inspektor und in der DIN-277-Tabelle.
- **Gauben:** fassadenbündig, bodentiefes Gaubenfenster als echte Öffnung im Kniestock, Grenzen aus dem Hauptdach, Gaube im Schnitt; **Zwerchgiebel** als zweite Gaubenart mit First und Kehlen im Grundriss; Deckung am Bauteil wählbar.
- **Gelände je Gebäudeecke** (Bestand und Neu) mit **Ansichten Süd/Ost/Nord/West** samt Geländelinie, Kellersockel und Außentreppe; vier Ansichtsblätter im Plansatz.
- **Kellerfenster mit Lichtschacht** (Rost auf dem Gelände, Warnung bei Brüstung unter Gelände) und **lichte Höhe je Geschoss** in der Geschosstabelle.
- **Treppen:** viertelgewendelte Treppe, Geländer für alle Treppenarten (IFC `IfcRailing`, Mengen KG 359), Treppen im Schnitt, Treppen-Werkzeug mit 15°-Fang.
- **Kleine Bauteile:** Durchgang mit eigenem Symbol, niedrige Wand (Vorwand) als Ansichtslinie, Kamin als durchgehender Schaft (Warnung Mündung < 0,40 m über First), Fußbodenheizung je Raum, Fensterflächen-Nachweis 1/8 nach BayBO Art. 45 Abs. 2.
- **Möbelkatalog nach Räumen** mit Größenvarianten in 14 Familien, Grundriss-Symbolen und Studio-Ebene „Möblierung“.
- **Bewegungsflächen je Möbel** (Standard / barrierefrei / rollstuhlgerecht nach DIN 18040-2) mit Kollisionswarnung im Grundriss und auf dem Blatt (Ebene `A_BEWEGUNGSFLAECHE`); Möbel jetzt auch auf dem Planblatt.
- **Bauherr rückt Möbel, Stufe 2:** Größenleiste, Einrasten an Nachbarmöbeln, Bewegungsfläche beim Ziehen, Grundriss und 3D (braucht Migration 0019 in der Cloud).
- **Schnittlinie im Grundriss** nach DIN 1356-1, verschiebbar und umkehrbar; Schnitt, Blatt, Plansatz und Transparenzpause folgen ihr.
- **Materialien** für Dach, Gaube, Fassade, Sockel und Fensterrahmen aus dem Katalog (3D, Ansicht, IFC, Mengen); fünf neue Baustoffe und ein Wandtyp HLZ 36,5 dämmgefüllt.
- **Planvorschau vor jeder Ausgabe** (PDF, DXF, Plansatz) mit Maßstab, Format, Ebenen und **Planart** (Entwurf, Eingabe, Genehmigung, Werkplanung, Bestand) im Plankopf; **Abbruchlinie x—x—x**.

### Geändert

- **Regelfenster und Eingang aus einer Quelle:** Plan, Schnitt, Ansicht, 3D, IFC, Mengen und Exposé lesen dieselbe Liste; eine Wandkante mit eigener Öffnung bekommt keine Regelfenster mehr (je Kante umstellbar); der Eingang steht laut Eingangs-Einstellungen. Der Schnitt zeigt alle Öffnungen der Rückwand.
- **Rückgängig in der Lage:** Ein übernommener fremder Stand leert den Verlauf nur noch, wenn er die Lage selbst ändert; eine getippte Zahl ist ein Schritt.
- **Exposé** liest Materialien, Kamin und Fensterteilung aus dem Gebäudemodell; das Bild zeigt jetzt auch Wohnmöbel.

### Behoben

- Treppen endeten 25 cm unter dem fertigen Fußboden (stehen jetzt auf der Deckenoberkante; Deckenlöcher werden dadurch länger).
- Feste UI-Farben auf Design-Tokens umgestellt.

## [1.17.0] - 2026-11-29

### Neu

- **Grenzgaragen und Carports nach BayBO Art. 6 Abs. 7:** Baukörper in der Baufeld-Planung bekommen eine Rolle (Garage, Carport, Nebenanlage). Erfüllen sie die Grenzen (mittlere Wandhöhe bis 3 m, je Grundstücksgrenze bis 9 m, insgesamt bis 15 m), brauchen sie keine eigenen Abstandsflächen und dürfen in fremden stehen; wer die Grenzen überschreitet, wird mit Grund markiert. Rollenwechsel und Entfernen lassen sich rückgängig machen.
- **Maßgebliche Grundstücksfläche mit Quelle:** Im Reiter „Standort“ lässt sich die Grundstücksfläche mit Quelle (z. B. B-Plan, Dokument, Seite) festlegen. Sie gilt dann in Standort, Massing, Baufeld-Planung und für GRZ/GFZ; das gezeichnete Grundstück bleibt als Abweichung sichtbar. Eine Fläche ohne Quelle wird nicht angenommen.
- **Typologie und Wohneinheiten am Projekt:** Haustyp (EFH, DHH, RH, MFH) und Zahl der Wohneinheiten werden einmal in der Werkstatt gepflegt; Werkstatt-Hinweis und Variantengenerator lesen sie von dort.
- **Deckenrandschale bei monolithischem Mauerwerk:** Ein Wandaufbau kann das Maß der Deckenrandschale angeben; die Geschossdecke endet dann dahinter, auch ohne Dämmschicht im Aufbau. Schnitt und Exposé zeigen die eingerückte Decke. Ein dämmgefüllter Ziegel zählt nicht mehr als Dämmschicht.
- **Vordach im Schnitt:** Das Vordach erscheint jetzt auch in den Schnitten A-A und B-B, am Bildschirm, im Plan und im DXF (Ebene A_VORDACH).

### Geändert

- **BGF überall gleich gerechnet und benannt:** Massing, Baufeld, Generativ und Projektübersicht zeigen „BGF gesamt (DIN 277, inkl. KG)“ und „BGF oberirdisch“ aus derselben Rechnung; die GFZ heißt „GFZ (Vollgeschosse)“. Weichen Baufeld- und Massing-BGF voneinander ab, sagt die App jetzt, welche Baukörper den Unterschied machen.
- **Variantengenerator startet beim Projekt:** Geschosszahl, Nutzfläche und feste Wohneinheiten kommen aus dem Gebäudemodell und der Werkstatt statt aus festen Werkzeugwerten. Ein Einfamilienhaus bekommt eigene Strategien (Kubus/Stadtvilla, Langhaus mit Satteldach, Winkelhaus).
- **Wohnfläche nach WoFlV aus den Räumen:** Die Werkstatt rechnet die Wohnfläche aus den lichten Raumflächen (Treppen mit mehr als drei Steigungen heraus, Höhenfaktoren nach § 4) statt aus der Summe der Raumzonen. Die Wohnungskarte zeigt dieselbe Fläche und zählt nur Wohnräume.
- **„Auf Einfamilienhaus umstellen“** erzeugt das Haus mit Räumen (EG: Wohnen/Essen, Küche, HWR, Gäste-WC, Diele, Treppe; OG: Eltern, zwei Kinder, Bad, Diele, Treppe). Die Werkstatt vergleicht ihre Wohnungen mit den Wohneinheiten des Projekts und bietet den Wechsel an, statt still umzuschalten.
- **Raumqualität:** Bei Wohnprojekten gilt die Wohn-Vorgabe statt der Büro-Vorgabe.

### Behoben

- **HOAI-Fortschritt geht nicht mehr verloren:** Eingaben im Planer werden automatisch und beim Reiterwechsel gespeichert.
- **Grundstücksfläche:** Der Reiter „Standort & Karte“ rundet ein in der Baufeld-Planung bearbeitetes Grundstück nicht mehr auf 1,25-m-Raster und überschreibt es nicht mehr beim Übernehmen.
- **Statusleiste im Gebäudemodell** zählt erzeugte Decken und das Gesamtdach mit (vorher „Decken 0 · Dächer 0“ bei einem Haus mit Satteldach).
- **Exposé-Bild:** Das Ersatz-Gelände ohne Netz (Demo-Höhen) erscheint nicht mehr 250 m unter dem Haus.

## [1.16.0] - 2026-11-23

Enthält auch alle Änderungen der Fassung 1.15.0, die nicht als Release erschienen ist (siehe unten).

### Neu

- **Entwurfsmodus im Gebäudemodell und im Lageplan:** Änderungen sind ein Entwurf, bis „Speichern“ gedrückt wird. Ungespeichertes bleibt im Browser erhalten, beim Verlassen fragt die App nach, und hat inzwischen jemand anderes gespeichert, werden beide Stände abgeglichen statt überschrieben.
- **Rückgängig mit 99 Schritten:** Der Verlauf übersteht den Wechsel des Reiters. Grundstück, Baufelder, Baukörper und Standort teilen sich einen Verlauf; ein Ziehen mit gedrückter Maustaste ist ein Schritt. Nach jedem Schritt sagt ein Hinweis, was zurückgenommen wurde.
- **Plansatz mit Maßketten:** Im Gebäudemodell unter „Mappe“ entsteht ein PDF mit einem Grundriss je Geschoss und beiden Schnitten, maßstäblich in 1:50 oder 1:100. Je Fassade stehen Maßketten für Öffnungen, Wandlagen und das Gesamtmaß; die Stücke gehen auf das Gesamtmaß auf.
- **Der Bauherr rückt Möbel:** Das Büro kann die Möblierung der Räume für den Bauherrn freigeben. Er verschiebt und dreht Möbel im Portal und schickt seine Fassung als Vorschlag; das Büro prüft ihn und übernimmt ihn ins Modell oder nicht. Im Cloud-Betrieb braucht das die Datenbank-Fassung 0018.
- **Vordach als Bauteil** im Gebäudemodell, in Plan, 3D und IFC.
- **Exposé-Bild aus dem Modell:** Außen- und Innenbilder mit Möbeln, Leuchten und Bepflanzung für das Exposé.
- **Zweiläufige Treppe** mit Zwischenpodest und Treppenauge; die Kopfhöhe wird über den Stufenvorderkanten geprüft.
- **Gelände:** Bestand und neues Gelände als zwei Ebenen in 3D, Schnitt, DXF und IFC; Erdbewegung (Abtrag, Auftrag, KG 310) in den Mengen; Öffnungen unter Gelände und die 1,40-m-Regel gegen das maßgebende Gelände.
- **Grundriss drehen** in 90°-Schritten, mit eigener Blattausrichtung für PDF und DXF.
- **Trackpad:** Wischen verschiebt, Spreizen zoomt.
- **Wohnungsplaner:** Räume direkt wählen, in der Größe ändern und verschieben.
- **Navigation:** Das Gebäudemodell steht unter „3 · Gebäude“, die Projektkarte führt direkt in den Grundriss, die Reiter richten sich nach der Projektart.
- **Modell aus einer Geometrie-Datei:** Prüfung, Probelauf und Einlesen eines Gebäudemodells aus JSON, auch über die KI-Schnittstelle.
- **Befehlspalette:** Volltextsuche über Datensätze und eine Kurzbefehl-Hilfe aus dem Befehlsregister.
- **PDF:** Jedes erzeugte PDF trägt Dokumentsprache und Titel.

### Geändert

- **Schnitt:** Das Dach ist auch im Längsschnitt zu sehen (Dachflächen in Ansicht, Giebelwände bis zum Dach); Maßtexte überlappen sich nicht mehr.
- **Kalender:** Feiertage aller 16 Bundesländer.
- **Brief:** Die Betragstabelle steht vor dem Schlusstext.

### Behoben

- **Speichern mischt keine alten Bauteile zurück:** Ein Tab mit älterem Stand überschreibt den neueren nicht mehr; ein Speichern bleibt bei seinem Projekt.
- **Möbel bleiben in ihrem Raum,** auch wenn die Räume neu aufgebaut werden.
- **Massing-Studio:** Rückgängig nach dem Ziehen von Grundstück oder Baufeld ersetzte den Baukörper durch den alten Umriss, und ein Strg+Z nahm zwei Schritte zurück.
- **Bauherrenportal:** Downloads tragen den lesbaren Titel; der Hinweis an den Bauherrn bleibt nach dem Neuladen erhalten.
- **Datenablage:** Eine leere oder beschädigte Hauptdatei ersetzt nie eine Sicherung, die noch Datensätze enthält.

## [1.15.0] - 2026-11-11

### Neu

- **Neues Erscheinungsbild:** flache App-Hülle, Schrift Inter, überarbeitete Farben und Kopfzeilen; das Logo steht in der Seitenleiste.
- **3D-Fenster im Gebäudemodell:** eine Leiste mit Durchlaufen (F3), Ganzes Modell, Auswahl zeigen, Axonometrie (Parallelprojektion), 3D-Schnitt (waagerecht oder senkrecht, mit Schieberegler), Exposé-Bild und Render-Modus. Das Rad zoomt zum Zeiger, Rad drücken schiebt, Umschalt + Rad drücken dreht um den Punkt unter dem Zeiger; dieselbe Navigation gilt im IFC-Viewer.
- **Brillen in 3D:** Im Bestandsprojekt färbt, blendet oder verbirgt die gewählte Brille die Bauteile auch in der 3D-Ansicht nach ihrem Status; grafische Regeln lassen sich je Projekt als Vorlage anlegen und wirken in 3D.
- **Zeigen und Sagen legt Bauteile an:** Mit dem Werkzeug „Punkte“ im Grundriss zeigen und per Knopf oder Sprache eine Wand, eine Tür oder eine Notiz vorschlagen lassen. Angelegt wird erst nach „Übernehmen“.
- **Grundriss-Bedienung:** Auswahl im Plan ziehen (mit Fang, Umschalt-Sperre, Esc), Alt beim Ziehen hinterlässt Kopien, Griffe ziehen mit Objektfang, Länge tippen bei offener Wandkette, Umschalt + Rahmen ergänzt die Auswahl, die Tür schlägt zur geklickten Wandseite auf.
- **Planstände:** DXF-Leser für Plangrundlagen, Planserie und Stand aus dem Dateinamen, Ausrichten eines Stands auf die Referenz, Vorschlag für Basis und Revisionsindex.
- **Prüfen ohne Oberfläche:** `bit-check` prüft eine IFC-Datei von der Kommandozeile gegen Regeln und IDS.
- **Katalogtypen im IFC-Export:** Wände, Decken und Beläge mit Katalogtyp werden mit IfcWallType, IfcSlabType oder IfcCoveringType geschrieben, mit denselben Kennungen wie in der Typbibliothek des Python-Bauers (elmonkey-core).

### Geändert

- **Räume im IFC-Export:** Räume hängen jetzt über IfcRelAggregates an ihrem Geschoss, wie IFC4 es verlangt. Vorher standen sie in der Liste der Geschossbauteile, was Schema- und IDS-Prüfungen als Fehler meldeten. Bestehende Projekte exportieren dadurch eine leicht andere Datei; Inhalt und Geometrie sind gleich.
- **Geschossdecken enden an der Dämmebene der Hülle:** ein Umriss für 3D, IFC und Mengen.

### Behoben

- **Dunkelmodus im Gebäudemodell:** Werkzeugleiste und Ebenenpanel waren fast weiß mit heller Schrift und kaum lesbar.
- **Gelöschte Wand nimmt ihre Türen und Fenster mit;** Wandende ziehen und Länge tippen halten Öffnungen im Raum.
- **Kontextmenü** schloss sich in manchen Fällen sofort wieder; **Duplizieren** im Gebäudemodell griff auf eine veraltete Auswahl zu; im PDF-Studio ging ein gewählter Upload beim Neuzeichnen des Dialogs verloren.
- **Schmale Fenster:** Kopfzeilen und die 3D-Leiste bleiben stabil.

## [1.14.0] - 2026-11-08

### Neu

- **Giebelwände bis unter das Dach:** Die Außenwände an den Giebeln reichen jetzt bis zur Dachkontur (3D, Grundriss, IFC, Mengen). Fenster im Giebeldreieck werden gegen die Dachlinie geprüft, statt nur in der Kniestockwand zu liegen.
- **Bauteilkatalog im Gebäudemodell:** Die App kennt den Bauteilkatalog des Python-Bauers (elmonkey-core) mit 42 Wand-, Decken-, Belags-, Tür- und Fenstertypen und 113 Baustoffen. Eine Wand kann auf einen Katalogtyp verweisen und bekommt dann dessen Schichtaufbau und Dicke; die Katalog-Baustoffe stehen als eigene Gruppe „Katalog“ bereit.
- **Nachgetragen, seit 1.13.0 enthalten:**
  - **KI-Werkzeuge schreiben sicher:** Über die KI-Anbindung (MCP) legt ein Agent Datensätze nur nach einer Vorschau an oder ändert sie; Löschen geht in einen Papierkorb, aus dem sich der Datensatz mit derselben Kennung zurückholen lässt. Doppelte Datensätze und doppelte Aufrufe werden erkannt. Jeder Werkzeugaufruf steht in einem Protokoll im Datenordner (Schlüssel und Passwörter geschwärzt), und eine angeschlossene KI bekommt beim Verbinden die Arbeitsregeln der App.
  - **Bauteilkatalog im KI-Werkzeug (Harness):** Der lokale KI-Dienst liest den Katalog, baut Wände aus Katalogtypen als IFC-Datei, legt geänderte Typen als neue Fassung im Projekt ab und prüft IFC-Dateien (Skill `/bauteilkatalog`).

### Geändert

- **Türsymbol nach DIN 1356-1:** Türen werden im Grundriss am Bildschirm, im PDF und im DXF aus derselben Vorlage gezeichnet.

### Behoben

- **Beschriftungen im Grundriss wachsen beim Zoomen nicht mehr mit:** Wandlängen gezeichneter Wände, der Treppentext und die Länge beim Zeichnen bleiben auf dem Bildschirm gleich groß.
- **AVA-Übergabe:** Das Datum im Kurztext steht immer als TT.MM.JJJJ (vorher an den Tagen 1 bis 9 ohne führende Null).
- **KI-Werkzeuge schreiben in die laufende App** (seit 1.13.0): Lokale Programme ohne Browser wurden vom Sitzungsschutz für einen Browser gehalten und beim Schreiben abgewiesen; Browser bleiben weiter geschützt.

## [1.13.0] - 2026-11-08

### Neu

- **Treppe als Bauteil im Gebäudemodell:** „Treppe einfügen“ setzt einen geraden Lauf; Steigungen, Auftritt und Lauflänge folgen der Geschosshöhe und der Schrittmaßregel (2 s + a = 63 cm), Abweichungen von DIN 18065 werden als Hinweis gezeigt, nie gesperrt. Die Decke darüber bekommt das Deckenloch (Kopfhöhe 2,00 m) in 3D, IFC und Mengen. Grundriss mit Lauflinie, Pfeil, Schnittlinie und Beschriftung „n Stg s/a“, im Geschoss darüber der obere Teil mit dem Loch; PDF und DXF (Ebene A_TREPPE); IFC als IfcStair mit IfcStairFlight.
- **Gauben auf dem Gebäudedach:** „Gaube einfügen“ setzt eine Schleppgaube auf eine Traufseite; Lage, Neigung, Rücksprung, Fronthöhe und Fenster sind im Inspektor einstellbar, Abstände zum Giebel und unter dem First werden angezeigt. Gauben erscheinen in 3D, im Grundriss des obersten Geschosses, in PDF/DXF (Ebene A_GAUBE), im IFC (je Gaube ein IfcRoof) und in den Mengen (KG 361).

## [1.12.0] - 2026-11-08

### Neu

- **Bauherrenzugang (Cloud):** Das Büro gibt einem Bauherrn ausgewählte Projektinhalte frei (Kosten, Termine, Pläne, Dokumente, Gebäudemodell) und lädt ihn per Einladelink ein, auch ohne E-Mail-Versand. Der Bauherr sieht nur das Freigegebene in einem eigenen Portal und kann Rückmeldungen geben; das Büro sieht seine Ansicht vorab über „Ansicht als … Bauherr“.
- **3D-Ansicht für den Bauherrn:** Ist das Gebäudemodell freigegeben, sieht der Bauherr im Portal dieselbe Szene wie im Gebäudemodell; sie wird nach jeder gespeicherten Änderung erneuert.
- **Plan aus dem Gebäudemodell ablegen:** Ein Plan-PDF aus dem Gebäudemodell lässt sich direkt einem Plan der Planliste zuordnen.
- **Massing-Kennzahlen fürs Einfamilienhaus:** Wohneinheiten und Stellplätze kommen aus Wohnungsmix und Stellplatzschlüssel der Baufeld-Planung und lassen sich von Hand überschreiben. Unterschiedliche Geschosshöhen werden je Geschoss gezeigt. Die BGF nach DIN 277 enthält den Keller; die Fläche für die GFZ zählt nur die Vollgeschosse.

### Geändert

- **Portfolio-Seite:** Zeigt nur noch Zahlen aus echten Projektangaben (Projektanzahl, Fläche laut Projektangaben, Screening) und die zuletzt geänderten Projekte. Kennzahlen ohne Datenquelle und der feste „Systemzustand“ sind entfernt.
- **Schneller Start:** Die Module der lokalen Browser-Datenbank werden nur noch geladen, wenn sie gebraucht werden; die PDF-Bibliothek liegt in einem eigenen Paket.
- **Kostenansicht für den Bauherrn:** Zeilen ergeben die Summe, Mehrwertsteuer je Position, Reserve und Nebenkosten (KG 700) sind sichtbar.

### Behoben

- **Kopfzeile:** Der Hinweis „Seite über alle Projekte“ neben der Projektauswahl erscheint ab 1440 px wieder (eine Tailwind-Einstellung hatte ihn seit Oktober unsichtbar gemacht).
- **Gleichzeitiges Bearbeiten:** Änderungen an Personaldaten werden wie andere Datensätze gegen einen zwischenzeitlich geänderten Stand geprüft; eigene Kopfzeilen einer Anfrage überschreiben nicht mehr die Kennung des Tabs.
- **Deinstallation:** Der Installer wartet, bis der Server wirklich beendet ist, bevor er Daten sichert oder löscht. Unter Windows erscheinen Fehlermeldungen mit Umlauten wieder lesbar.

## [1.11.0] - 2026-11-06

### Neu

- **Einfamilienhaus mit Satteldach:** Am obersten Geschoss lässt sich ein Kniestock eintragen. Das Dach sitzt dann auf der Traufe (Oberkante Rohdecke plus Kniestock), die Räume im Dachgeschoss behalten ihre volle Geschosshöhe, und die Decke über dem Dachgeschoss bleibt als Kehlbalkenlage, beschnitten auf die Dachschräge. Eine Anzeige prüft, ob das Dachgeschoss ein Vollgeschoss ist (Annahme: zwei Drittel der Fläche mit 2,30 m lichter Höhe; Landesrecht prüfen).
- **Satteldach im Schnitt:** Bildschirm- und PDF-Schnitt zeigen das Dach mit Trauf- und Firstkote. Der Schnitt lässt sich zwischen A-A und B-B umschalten und steht bei Steildach von Anfang an quer zum First.
- **Massing-Studio mit Dach:** Die Iso und das kleine 3D-Massenmodell zeigen das Dach des Gebäudemodells statt einer Kiste. Die Kennzahlen nennen die Höhe bis zum First, den umbauten Raum mit Dach und die Abstandsflächen je Seite (Regeln für Giebel und steile Dächer als Annahme markiert).
- **Haus startet auf dem Grundstück:** Im Massing-Studio liegt der Baukörper an der Stelle aus der Baufeld-Planung (sonst in der Grundstücksmitte), und seine Lage zum Grundstück wird gespeichert. Die Kennzahl heißt „außerhalb des Baufelds“.
- **Untergeschosse im Grundriss:** Keller als eigene Geschosse in Grundriss, Tragwerk, Haustechnik, Möblierung, Brandschutz und IFC.
- **Bauteil-Kern:** Mehrschichtige Wände mit Schichtbändern im Plan und echten Verschneidungen in 3D (Schichtrangfolge, Wand unter Dach, Keller mit Geländeabzug), Raumvorschläge aus den Wänden mit Flächen nach DIN 277 und Wohnfläche aus der Dachschräge, Ansichtsausschnitte, die 3D, Plan, PDF und DXF gleich steuern (auch 1:20).
- **Massing-Studio zeichnet genauer:** Push/Pull an Seiten und Basis, Hilfslinien und Spurstrahlen, Reihen und Kopien, Körper werden auf Wunsch zu Bauteilen mit Typ und GUID.
- **Mehrere Geräte, ein Modell:** Änderungen erscheinen in Echtzeit auf gekoppelten Geräten; im Headset lässt sich das Modell über WebXR ansehen (am Gerät noch nicht abgenommen).
- **Prüfen und Freigeben:** Die Seite „Modellfreigabe“ listet jeden bestätigten Änderungsschritt mit Herkunft, vorher/nachher und Prüfung; Pläne tragen den Modellstand und vermerken ungeprüfte KI-Änderungen.
- **Bauteilkatalog für den KI-Harness (Python):** 113 Baustoffe und 42 Bauteiltypen; daraus entstehen Material- und Typbibliothek sowie Muster-Projekte als IFC4/IFC4X3, geprüft gegen die IFC-Regeln. Installation über das optionale Extra `[katalog]`.

### Geändert

- **3D-Verschneidung:** Der Rechenkern für Verschneidungen ist ausgetauscht und wird erst geladen, wenn er gebraucht wird.
- **Eingangstür:** Liegt bei einem neuen Projekt eine eigene Tür im Erdgeschoss, entfällt die automatische Eingangstür; bei bestehenden Projekten erscheint ein Hinweis.
- **Baufeld-Planung:** Eine Baufeld-Fläche überschreibt das gezeichnete Haus nicht mehr ungefragt; bei Änderungen fragt das Programm nach.
- **Werkzeugleiste und Karte:** Die Leiste im Gebäudemodell bricht bei schmalen Fenstern um, der Grundriss füllt das Panel; die Karte zeigt einen Hinweis, wenn keine Kacheln geladen werden können.

### Behoben

- **Geschosszahl:** „Rückgängig“ im Gebäudemodell setzte Geschosse und Untergeschosse zurück, die auf einem anderen Gerät geändert worden waren. Gespeichert werden jetzt nur noch die Felder, die tatsächlich geändert wurden.
- **Massing-Studio:** Rückgängig/Wiederholen wird gespeichert, und beim Verschieben einer Ecke mit den Pfeiltasten geht kein Schritt mehr verloren.

## [1.10.2] - 2026-11-01

### Sicherheit

- **Gespeicherte KI-Zugangsschlüssel und Personaldaten geschützt:** Der lokale Server konnte gespeicherte Zugangsschlüssel der KI-Anbindung und Personaldaten herausgeben (und Personaldaten ändern lassen), wenn der Datensatztyp in der Anfrage mit kodierten Zeichen geschrieben war. Erreichbar war das nur von diesem Rechner aus oder von gekoppelten Bürogeräten im lokalen Netz, nicht aus dem Internet. Behoben: Die Sperre gilt jetzt für jede Schreibweise.
- **PDF-Ausgabe:** Eine Komponente, die beim Erzeugen von PDFs Inhalte bereinigt, ist auf eine Version ohne bekannte kritische Sicherheitslücke aktualisiert.

## [1.10.1] - 2026-10-26

1.10.0 wurde nicht ausgeliefert: Der Release-Lauf brach an der Sicherheitsprüfung und am Größen-Budget ab. 1.10.1 enthält alles aus 1.10.0 und die zwei Korrekturen unter „Behoben“.

### Neu

- **Zeigen am Modell:** Im IFC-Viewer und im BIM-Studio zeigt das Programm beim Überfahren, welches Bauteil getroffen wird, und hält die Auswahl sichtbar. Fokus, Auswahl, Warnung und Fehler unterscheiden sich in Farbe und Form, damit sie auch bei Farbsehschwäche lesbar bleiben. Maus, Stift und Finger nutzen denselben Weg.
- **Änderungen mit Vorschau und Bestätigung:** Eigenschaft setzen, Verschieben/Drehen/Skalieren und Teilen laufen als Vorschlag: erst ein Satz in Worten und eine Prüfung (Prüfregeln, Kollision), dann „Übernehmen“ oder „Verwerfen“. Jeder Schritt trägt seine Herkunft (von Hand, Textbefehl, Spracheingabe, Agent, Bildkontext) und lässt sich einzeln zurücknehmen. Nichts ändert sich ohne Bestätigung durch eine Person — auch nicht durch einen KI-Agenten.
- **Sprache am Modell:** Drücken und sprechen („mach die Wand 30 cm dicker“). Zuerst versteht die eingebaute Befehlsgrammatik, nur sonst fragt der lokale KI-Harness. Ein gesprochenes „ja“ zeigt den Vorschlag kurz an und lässt sich abbrechen. Spracherkennung lokal (mit Testmikrofon geprüft, am Gerät noch nicht abgenommen).
- **Bild als Kontext:** Auf Wunsch geht ein Bild der Ansicht an ein Sprachmodell, das Bilder versteht. Vor dem ersten Bild eines Projekts fragt das Programm einmal; Projekte mit NDA-Merker senden nie Bilder; „Nur lokale KI“ und der Büro-Schalter „Bilder nach außen“ sperren zusätzlich.
- **KI-Werkzeuge über MCP:** Ein KI-Assistent kann die Auswahl lesen, Bauteile per GUID wählen, Vorschläge machen und prüfen und ein Bild der Ansicht anfordern. Bestätigen kann er nie.
- **Tablet:** Stift-Zeiger mit Hover, Antippen, Zwei-Finger-Gesten und ein großer Sprech-Knopf (mit Stift- und Touch-Emulation geprüft, am Gerät noch nicht abgenommen).
- **Projektmerker NDA** im Projektformular.
- **Schichtaufbau:** Schichten haben eine Funktion (Kern, Bekleidung, Sonstiges) und eine Verschneidungspriorität; eigene Aufbauten je Projekt im Wand-Inspektor. Die Referenzlinie kann auf der Außen-, Innen- oder Mittelfläche des Kerns liegen.
- **Öffnungen:** Öffnung ohne Füllung (Durchbruch), Höhenanker für Brüstung und Sturz, Deckenöffnungen, Durchbrüche im IFC-Export.
- **Geschosse:** eigene Höhe je Geschoss (Geschosstabelle), neue Wände folgen der Geschosshöhe, Decke und Dach mit Dicke und Bezug.
- **Schnitt als Vektor-PDF** im wahren Maßstab mit Höhenkoten; **Steckbrief** auch im TGA-, Tragwerk- und Durchbruch-Editor.
- **Personal-Schlüssel in der Sicherung:** Fingerabdruck des Schlüssels in der Sicherung, Ordner-Knopf, verständlicher Sperrgrund.

### Geändert

- **Eine Ableitung für alle Ausgaben:** Wandlage (Referenzlinie), Höhen, Schichten und Öffnungen werden einmal berechnet und gleich in 3D, Grundriss, Schnitt, PDF und IFC verwendet.
- **Schnitt der Gebäudehülle:** folgt jetzt der Referenzlinie wie Grundriss und 3D. Ältere Schnitte rücken dadurch um die halbe Wanddicke nach außen.
- **Dachklasse im IFC:** Dächer werden immer nach ihrer echten Neigung eingestuft (vorher bei älteren Dächern teils als Flachdach).
- **IFC-Export:** Schichtsätze mit Kategorie und Priorität, Materialkennwerte (Dichte, Wärmeleitfähigkeit) und ein Datenblatt zur Referenzlinie.

### Behoben

- **Sicherheitsupdate:** Eine Server-Bibliothek (Verarbeitung von Anfragen) ist auf eine Fassung ohne bekannte Schwachstelle aktualisiert.
- **Schnellerer Start:** Die Sprachfunktion lädt erst nach dem Start nach, das Startpaket bleibt kleiner.
- **Lizenzliste:** Das ausgelieferte Quellarchiv der Zeichen-Bibliothek entspricht jetzt genau der ausgelieferten Fassung.

## [1.9.2] - 2026-10-22

### Behoben

- **Große IFC-Modelle in der Prüf-Suite:** Beim Laden eines großen Modells stockte die Seite kurz (bis ~0,1 s am Stück), weil das Ergebnis in einem Stück übergeben und die ganze Seite bei jeder Fortschrittsmeldung neu aufgebaut wurde. Das Ergebnis kommt jetzt in Paketen, die Fortschrittszeile aktualisiert sich allein, und die Ergebnisansicht baut sich stückweise auf — die Seite bleibt bedienbar.
- **Cloud-Anmeldung:** Die Anmeldeseite der Cloud-Fassung zeigte „Rechte konnten nicht geladen werden: Anmeldung abgelaufen“, weil die Büro-Rechte schon vor der Anmeldung abgefragt wurden. Sie werden jetzt erst nach der Anmeldung geladen; externe Rollen (Bieter, Bauherr …) fragen sie gar nicht mehr ab.

## [1.9.1] - 2026-10-22

### Neu

- **Büro-Katalog-Update:** Kataloge aus älteren Installationen führen Abbruch noch unter LB 040 (das ist Wärmeversorgung) und ohne KG 212 — der Katalog-Editor zeigt das und bringt den Katalog nach Bestätigung auf LB 084 / KG 212; nichts wird still überschrieben.
- **Honorarnachtrag im Entwurf:** Der Vertrag sagt jetzt, wenn ein Nachtrag zur Kostenänderung nur als Entwurf vorliegt und noch nicht beim Bauherrn ist (vorher schwieg der Hinweis zur Kostenänderung dann ganz).

### Geändert

- **Farben für Farbsehschwache:** Die Leitungsfarben der Haustechnik (Heizung, Lüftung, Trinkwasser, Abwasser, Elektro) sind neu gewählt, sodass sie auch bei Rot-Grün- und Blau-Gelb-Schwäche unterscheidbar bleiben; an jeder Leitung und in der Legende steht zusätzlich das Kürzel (HZ, LÜ, TW, AW, EL). Die Ampelfarben der Oberfläche (Warnung, Fehler, Erfolg, Hinweis) sind im hellen und dunklen Modus so angepasst, dass keine zwei verwechselbar sind.

### Behoben

- **Erdmassen und Standard-Planum** in „Gelände 3D“ tasten das Gelände jetzt an der echten Lage des Baufelds ab und nicht mehr Nord-Süd gespiegelt am Projektstandort — am Hang konnten Abtrag und Auftrag vorher vertauscht sein.
- **IFC-Import liest die Projekteinheiten:** Mengen und Schichtdicken aus Modellen in Millimetern (oder anderen Einheiten) werden in m, m² und m³ umgerechnet; vorher waren sie 1000-fach (Längen) bzw. millionenfach (Flächen) zu groß. Eine Meldung nennt die Einheit der Datei.
- Kann ein Modul nicht geladen werden (z. B. direkt nach einem Update), lädt die Seite einmal selbst neu, statt sofort die Fehlerkarte zu zeigen.
- Hilfetexte nennen die heutigen Reiter („Standort & Karte“, „Baufeld-Planung“, „Gebäude & Nutzung“).
- **IFC-Import liest die Georeferenz** (Kartenprojektion oder Grundstückskoordinaten) und rechnet UTM-Werte in Grad um; fehlt sie, sagt der Import das.
- **Haustechnik aus IFC** (Kanäle, Kabel, Heizkörper, Sanitärobjekte, Rohre) zählt jetzt zur Kostengruppe 400 und zum Gewerk TGA statt zu KG 390 / Rohbau.
- **Rückgängig nach Projektwechsel:** Wer oben das Projekt wechselt, bekommt einen leeren Verlauf — vorher holte Strg+Z den Stand des vorigen Projekts zurück und das automatische Speichern legte ihn im neuen ab (Massing-Studio, Umriss, Baufeld-Planung).
- **Plan als PDF/DXF druckt, was zu sehen ist:** ausgeblendete Ebenen werden nicht mehr mitgedruckt, Wände aus der Wohnungs-Werkstatt (mit Status) sind im Plan enthalten.
- **PDF-Studio:** Das Textfeld bleibt nach dem Klick auf die Seite offen (vorher verschwand es sofort).
- **Gelände 3D:** Riegel und Blockränder stehen auf dem Gelände und zählen bei „Was überflutet zuerst“; die Erdmassen-Angaben sind übersetzt; das Exposé-Bild nennt in einer Fußzeile Datenquelle, Überhöhung und Maßstab.
- Der Update-Hinweis verlinkt nur noch auf Release-Seiten bei GitHub; eine Projektdatei, die beim Öffnen ausgetauscht wird, wird abgewiesen.
- **Eingaben ohne Wirkung behoben:** Schneelast und Schneelastzone gehen in die Tragwerks-Vorbemessung ein, Ladepunkte in den Elektro-Anschlusswert, die Feuerwehr-Zufahrt in die Prüfung der Außenanlagen; die Haustechnik zeigt den Schmutzwasserabfluss aus den Sanitärobjekten. Die Windzone ist als „informativ“ gekennzeichnet.
- **Dunkelmodus:** farbige Hinweis- und Statusflächen, Kennzeichen und Diagrammachsen sind im dunklen Modus dunkel und gut lesbar (vorher helle Pastellflächen bzw. zu schwache Achsenschrift).
- Die Erdbeben-Simulation schließt mit Escape und hält den Fokus; der DÖE-Import nimmt nur gültige Jahreszahlen an; 3D-Ansichten geben ihren Grafikspeicher vollständig frei.

## [1.9.0] - 2026-10-21

### Neu

- **PDF-Studio: „Im PDF speichern“:** Pins, Freihand und Texte werden als echte PDF-Anmerkungen in die Datei geschrieben — die Originaldatei bleibt Byte für Byte erhalten, die Änderung wird hinten angehängt (inkrementelle Aktualisierung). Jedes weitere Speichern hängt erneut an; der Knopf zeigt, wie viele Änderungen noch nicht im PDF sind. Daneben „PDF herunterladen“ für die gespeicherte Datei. Festgeschriebene Dokumente (versendete Schreiben, Honorarangebote, Auftragsbestätigungen mit Prüfsumme) bleiben unangetastet: Anmerkungen darauf sind möglich und lassen sich annotiert exportieren, „Im PDF speichern“ ist dort gesperrt und ein Hinweis erklärt warum.
- **PDF-Studio: Wiederherstellen nach Absturz:** ein begonnener Kommentar und Anmerkungen, die der Server nicht angenommen hat, werden im Browser gesichert. Beim nächsten Öffnen derselben Datei bietet das Studio „Wiederherstellen“ oder „Verwerfen“ an.
- **Gelände 3D zeigt das Grundstück von oben:** Die Kamera kreist schräg von Süden über dem Gelände und kommt nie mehr darunter; Grundstücksumriss und Baukörper stehen auf dem Gelände, dazu Nordpfeil, Maßstabsleiste, Höhenkoten (tiefster/höchster Punkt, Grundstücksmitte) und die Datenquelle. Ein Demo-Gelände ohne Höhendaten ist deutlich als „erfundene Höhen“ markiert.
- **Überhöhung als Schieber** 1× (echt) bis 10× mit Anzeige „Überhöhung 3×“; der Startwert richtet sich nach dem Relief, die eigene Einstellung gilt. Ausschnitt 300 m oder 1 km umschaltbar.
- **Wasserpegel-Studie** in „Gelände 3D“: Pegel in m ü. NHN per Schieber oder Zahl, halbtransparente Wasserfläche mit markierten überfluteten Bereichen, überflutete Grundstücksfläche in m² und %, Reihenfolge „Was überflutet zuerst“ (Grundstück, Baukörper, EG-Fußboden) mit Wassertiefe. Badewannen-Modell, kein Hochwassernachweis.
- **Bemessungswasserstände (HQ)** im Reiter „Hochwasser“ eintragen (Bezeichnung, Wasserstand, Quelle) — sie erscheinen als Marken am Pegel-Schieber.
- **Lageplan als DXF:** Knopf „DXF“ in der Baufeld-Planung (auch im Rechtsklick-Menü) speichert Grundstück, Flurstücke, Baufelder, Baukörper und Riegel als DXF R12 in Metern — der Ursprung ist der Projektstandort, jede CAD-Software öffnet die Datei.
- **Grundriss als DXF:** „Aktuellen Plan als DXF“ im BIM-Studio (Mappe › Pläne / Output) — Wände, Stützen, Decken, Dächer und Raumtexte je auf eigener Ebene, geschnittene Wände gefüllt.
- **Flurstücke aus DXF:** der Flurstück-Import liest jetzt auch DXF-Dateien (z. B. ALKIS-Auszug in ETRS89/UTM). Die passende Ebene wird vorgeschlagen und lässt sich umstellen; Flurstücksnummern werden aus den Texten übernommen.
- **Mehrere Flurstücke werden eine Grundstücksgrenze:** benachbarte Flurstücke werden zu einem Grundstück vereinigt, das sofort als gezeichnet gilt und bearbeitbar ist. Liegen Lücken oder Überschneidungen vor, sagt die App das, statt eine Grenze zu erfinden. „Als Grundstück übernehmen“ ersetzt auf Wunsch auch ein bereits gezeichnetes Grundstück.
- **Objektfang wie im CAD** im Massing-Studio und in der Baufeld-Planung (Karte und Plan ohne Karte): Punkte rasten auf Endpunkt, Mitte, Schnittpunkt und Lot ein, auf Wunsch auch auf den nächsten Punkt einer Kante; ein Symbol am Mauszeiger zeigt, was gefangen wird (Quadrat = Endpunkt, Dreieck = Mitte, X = Schnittpunkt, ⊥ = Lot). Polarfang zeigt eine Spurlinie mit Winkel (Standard 90°, z. B. „polar 15“), Ortho zwingt auf die Achsen, das Raster (Standard 0,25 m) lässt sich mit „raster 0,5“ ändern. Alt gedrückt = ohne Fang.
- **Fang schalten:** F3 Objektfang, F8 Ortho, F9 Raster, F10 Polar, die Schalter FANG · ORTHO · POLAR · RASTER rechts in der Befehlszeile, die Gruppe „Fang“ im Rechtsklick-Menü (mit Häkchen) oder getippt: „fang“, „ortho“, „polar 45“, „raster 1m“. Einmal-Fang für den nächsten Klick über das Eingabefeld: „end“, „mit“, „sch“, „lot“, „nae“ (Esc oder ein Werkzeugwechsel heben ihn wieder auf). Die Einstellung gilt für beide Zeichenflächen und bleibt im Browser gespeichert.
- In der Baufeld-Planung fangen auch die Ecken von Grundstück, Baufeldern und Riegeln beim Ziehen.
- **Wohnungen als feste Objekte:** Werkplanung → „Wohnungen & Sonderwünsche“ übernimmt die Wohnungen aus der Wohnungs-Werkstatt oder den Riegeln mit festen Nummern (W-001 …). Bei einem neuen Zuschnitt gleicht „Mit dem Modell abgleichen“ ab statt neu zu nummerieren: geänderte Fläche, Typ oder Zimmerzahl wird gemeldet (Warnung bei verkauften/reservierten Wohnungen oder solchen mit Sonderwünschen), entfallene Wohnungen werden markiert, nie gelöscht. Wird eine Wohnung geteilt, behält die größere Hälfte die Nummer. Je Wohnung Verkaufsstand, Käufer und Bauabschnitt. Ein Doppelklick auf „Abgleich übernehmen“ oder „Speichern“ legt keine Nummer doppelt an.
- **Sonderwünsche je Wohnung mit Freigabekette:** Ausstattungskatalog je Projekt (Standard und Optionen je Gewerk mit Mehr-/Minderpreis). Ein Wunsch läuft angefragt → geprüft → angeboten → freigegeben/abgelehnt → eingearbeitet → abgenommen; welche technische Prüfung nötig ist, richtet sich nach dem Eingriff (Ausstattung: Bauleitung; Grundriss/Installation: + Architektur; Wand, Decke, Durchbruch, Last: + Tragwerksplanung), Stichworte wie „Durchbruch“, „Wand … entfernen“, „Fenster vergrößern“ oder „Steckdose“ heben die Stufe an; ein freier Wunsch ohne Einstufung bekommt mindestens die Architektur. Preise dürfen mit Tausenderpunkt eingegeben werden („1.250“ = 1 250 €). Ein freigegebener Wunsch mit Produkt/Farbe wird als freigegebenes Muster der Wohnung gespeichert; Bemusterungsprotokoll je Wohnung als PDF. Liste und Protokoll im Reiter Bemusterung zeigen weiter nur die Projektmuster – Käufermuster und Käufernamen erscheinen dort nicht.
- **Entscheidungsfrist aus dem Bauablauf:** spätester Freigabetermin je Wohnung und Gewerk = Beginn des Gewerks im Bauabschnitt minus 4 Wochen; Ampel im Wohnungsplan, in der Wunschliste und in einer Übersicht Wohnung × Gewerk. Wird ein Vorgang verschoben, wandert die Frist mit („verschoben um 14 Tage“); eine Freigabe nach Fristablauf wird als Nachtrag mit Rückbau-/Terminrisiko markiert.

### Geändert

- PDF-Studio: Kommt eine neue Anmerkung oder ein Löschen nicht beim Server an, geht es nicht mehr verloren, sondern bleibt im Browser gesichert (Hinweis über der Werkzeugleiste) und wird beim Speichern oder Wiederherstellen nachgetragen.
- **Projektdateien nur noch von lokalen Laufwerken:** Doppelklick auf eine `.bitproj` im Netzwerk (`\\Server\Freigabe`), eine `file:`-Adresse mit Rechnernamen oder ein Gerätepfad wird mit einem Klartext-Grund abgewiesen („bitte die Datei auf ein lokales Laufwerk kopieren“) — Windows schickt sonst schon beim Nachsehen die Anmeldedaten an den fremden Rechner. Gilt auch für „Zurück in die Datei speichern“ und die Desktop-App.
- Sicherungsordner, Datenordner und Ablageort der Desktop-App dürfen weiter auf einer Netzfreigabe (NAS) liegen; Gerätenamen wie `NUL` oder Pfade wie `\\?\…` werden dort abgewiesen.
- Importierte Flurstücke werden auf etwa einen Zentimeter genau übernommen (vorher bis zu 60 cm Rundung) und im Maßstab des aktuellen Lageplans abgelegt.
- Eine beschädigte oder nur teilweise lesbare DXF-Datei wird beim Flurstück-Import mit der Zeile gemeldet, ab der nichts mehr gelesen wurde; die Grundstücksgrenze erscheint dann als Warnung („kann zu klein sein“) statt als Erfolg. Sehr große Dateien mit vielen Eckpunkten brechen nicht mehr mit einem technischen Fehler ab, sondern melden das Flurstück-Limit im Klartext.
- Baufeld-Ecken werden auf 1/100 Planeinheit genau gespeichert statt auf ganze Einheiten gerundet — eine eingerastete Ecke bleibt genau auf ihrem Ziel.

### Behoben

- **Dokumente öffnen sicher:** Berichte › Dokumente, die Beleg-Vorschau der Buchhaltung, der Download im Schriftverkehr und die Befundfotos zeigen nur eingebettete Dateien (PDF, Bild, bei Belegen XML). Ein Eintrag, der stattdessen einen Verweis oder ein Skript enthält, wird nicht ausgeführt; das Fenster nennt den Grund.
- **Andere Dateitypen bleiben erreichbar:** Gespeicherte Dokumente, die der Browser aus Sicherheitsgründen nicht anzeigt (z. B. SVG-Zeichnungen, TIFF-Scans), bietet Berichte › Dokumente zum Herunterladen an, statt nur den Grund zu nennen.
- Die Desktop-App fragt auch beim Lesen einer per Doppelklick geöffneten Datei kein Netzlaufwerk mehr an, bevor der Pfad geprüft ist.
- Gelände 3D war von unten zu sehen und Nord-Süd gespiegelt; die Begehung startet jetzt wirklich am Südrand.
- Die Fußzeile „Höhe 5× überhöht“ stimmte nicht — die automatische Streckung ist entfallen, die angezeigte Überhöhung ist die echte.
- Die Reiter der Werkplanung sind wieder gut lesbar (Kontrast der nicht gewählten Reiter).

## [1.8.0] - 2026-10-19

### Neu

- **Baukörper aufziehen:** In der Baufeld-Planung spannt Ziehen einen Baukörper in eigener Größe auf (Vorschau mit Maßen in m); ein einfacher Klick setzt weiter die Standardgröße. Beschriftung „3 Geschosse / 900 m² BGF“ statt „3G“.
- **Riegel und Blockrand:** neues Werkzeug „Riegel“ — Pfad klicken, Enter oder Doppelklick ergibt einen Wohnriegel, Klick auf den Startpunkt einen Blockrand mit Hof; Wohnungsmix farbig, Eckpunkte nachträglich ziehbar, Geschosse/Erschließung/Mix in der Liste; Grundfläche und BGF zählen in GRZ/GFZ.
- **Grundstück zeichnen:** „Grundstück zeichnen“ und die Ecken entlang der amtlichen Flurstücksgrenze klicken — danach gilt das Grundstück als gezeichnet und lässt sich bearbeiten.
- **CAD-Koordinaten im Massing-Studio:** `#x;y` absolut, `@dx;dy` relativ, `@abstand<winkel` polar (Norden oben), eine Länge allein gilt in Zeigerrichtung.
- **Befehle tippen:** ohne laufenden Befehl gehen Buchstaben in die Befehlszeile — „l“ = Linie, „pp“ = Push/Pull, Anfänge werden ergänzt, Vorschlagsliste; Enter wiederholt den letzten Befehl.
- **Drohnenscans als Gaussian Splats** in „Gelände 3D“: `.ply` (3D Gaussian Splatting) oder `.splat` laden oder das Beispiel ansehen, Maßstab/Drehung/Höhe einstellen; eigener Renderer, keine zusätzliche Bibliothek.
- **KI-Agenten steuern die Zeichenfläche:** ein lokaler Agent (z. B. über den MCP-Server: `zeichenflaeche_befehle`, `zeichenflaeche_ausfuehren`) kann die Befehle des geöffneten Massing-Studios ausführen — nur auf diesem Rechner, mit Token aus dem Datenordner.

### Geändert

- **Karte wie ein CAD-Plan:** Links-Ziehen verschiebt die Karte nicht mehr (es zeichnet, setzt oder wählt); verschoben wird mit gedrücktem Mausrad oder Leertaste + Ziehen.
- Ein nur geschätztes Grundstück wird nicht mehr als grünes Quadrat gezeichnet und begrenzt nichts; seine Fläche bleibt als „geschätzt“ für die Kennzahlen.
- Die Werkzeugleiste des Lageplans bricht um statt Knöpfe abzuschneiden.

### Behoben

- Im Lageplan ohne Karte brach das Verschieben eines Blocks nach einer Rahmenauswahl nach wenigen Pixeln ab.
- Ein früher Rechtsklick auf die Karte zeigte kein Menü, solange die Karte noch lud.
- Speichern übersteht kurze Dateisperren (Cloud-Synchronisierung, Virenscanner) — vorher konnte eine halbe Zwischendatei liegen bleiben.

## [1.7.2] - 2026-10-18

### Neu

- **Amtliche Flurstücke als Kartenebene (Bayern):** In der Baufeld-Planung liegen die Flurstücksgrenzen der Bayerischen Vermessungsverwaltung unter dem Plan (frei nutzbar, CC BY 4.0, Quelle in der Karte); bei einem Standort in Bayern automatisch an, per Schalter abschaltbar.
- **Grundstücksgrenze bearbeiten:** Die Ecken des Grundstücks lassen sich ziehen — auf die amtlichen Grenzen gezogen gilt das Grundstück als gezeichnet, Fläche und GRZ/GFZ rechnen neu.
- **Befehlszeile** unter dem Plan (Massing-Studio, Baufeld-Planung): welcher Befehl läuft, was als Nächstes erwartet wird, Eingabefeld für Maße.
- **Eigenes Rechtsklick-Menü** auf Plänen und Karte: Befehl beenden, letzten Befehl wiederholen, Rückgängig/Wiederholen, Auswahl aufheben, Löschen, Alles einpassen.

### Geändert

- **Zeichenseiten wie ein Programmfenster:** Standort & Karte, Baufeld-Planung, Massing-Studio und Gebäudemodell füllen das Fenster, die Seite scrollt nicht mehr — nur die Spalten in sich (ab 760 px Fensterhöhe).
- **Standort & Karte:** schmales Formular, die Karte nimmt den Rest der Breite und die volle Höhe.

### Behoben

- Die gestrichelte Grundstückslinie im Massing-Studio hieß „Baufeld“; sie heißt jetzt Grundstücksgrenze bzw. trägt die Flurstücksnummern.
- Im Lageplan ohne Karte lag der untere Teil der Zeichenfläche außerhalb des sichtbaren Bereichs.

## [1.7.1] - 2026-10-18

### Geändert

- **Mehr Platz zum Arbeiten:** Seiten nutzen auf breiten Bildschirmen die Breite (bis 1.920 px, Zeichenseiten ganz), die Seitentitel sind kompakter.
- **Komplex-Designer aufgeräumt:** eine schmale Kopfzeile mit Phase 1–5, den Schritten der Phase und „Entwurf speichern“ statt Titelblock und mehrfach geschachtelter Kästen; die Baufeld-Planung zeigt die Karte in Fensterhöhe, Kennzahlen und Prüfung stehen in einer schmalen Spalte, Konflikte sind zusammengefasst.
- **3D wie in CAD-Programmen:** die linke Maustaste gehört den Werkzeugen (Körper anklicken, Push/Pull ziehen); Mausrad gedrückt verschiebt, Umschalt + Mausrad gedrückt dreht.
- Die erzeugten Demo-Höhenpunkte auf der Karte sind ausgeblendet (per Schalter einblendbar); „Erste Schritte“ im Massing-Studio startet eingeklappt.

### Neu

- **Alles einpassen:** zwei- oder dreimal auf das Mausrad klicken zeigt den ganzen Plan bzw. das Grundstück — in allen 2D-Plänen, auf der Karte und in 3D.

### Behoben

- Rechtsklick auf Plänen, Karte und 3D öffnete das Browser-Menü („Bild speichern unter …“).
- Der Hinweis bei den Flurstücken sagte noch „erst mit ‚Entwurf speichern‘ dauerhaft“, obwohl automatisch gespeichert wird.

## [1.7.0] - 2026-10-17

### Neu

- **Massing-Studio als Modellierer (wie SketchUp):** Linie zeichnen schließt zur Fläche (mit Vorschlag im Goldenen Schnitt), Push/Pull, Folge mir, Verschieben, Drehen, Skalieren und Aufstocken. Strg beim Verschieben = Kopie; danach `*3` tippt drei Kopien im selben Abstand, `/3` teilt die Strecke in drei. Maße lassen sich während des Zeichnens eintippen, Ecken rasten mit grüner Markierung ein. Eine Karte „Erste Schritte“ führt durch die Werkzeuge.
- **Gruppen mit Nummern:** Körper lassen sich zu Gruppen zusammenfassen. Alle Körper derselben Gruppennummer ändern sich gemeinsam; „Eindeutig“ löst einen Körper aus seiner Gruppe.
- **Parametrik mit Knoten** (ähnlich Grasshopper): Bausteine wie Zahl, Reihe, Rechteck und Extrusion werden verbunden, das Ergebnis erscheint im Modell.
- **Gelände-Sandbox:** Gelände anheben, absenken und glätten, mit Erdmengen (Abtrag/Auftrag).
- **Wohnriegel entlang eines Pfads:** Pfad zeichnen ergibt einen Mittelflur- oder einhüftigen Riegel mit farbigem Wohnungsmix (1- bis 4-Zimmer, Eckwohnungen), gestapelt nach Geschossen, mit Kennzahlen.
- **Push/Pull direkt im 3D** durch Ziehen am Körper; Massing-Körper und Gruppen gehen in den IFC-Export.
- **Baufeld-Planung mit CAD-Bedienung:** neuer Modus „Auswahl“ — Klick, Umschalt+Klick, Rahmen nach rechts (ganz drin) oder links (berührt); Ziehen verschiebt (Strg = Kopie, Alt = ohne Fang), oranger Griff dreht in 15°-Schritten, Pfeiltasten 0,1 m (Umschalt 1 m), Entf löscht, Strg+A/C/V, Rückgängig/Wiederholen mit Strg+Z/Y. Fang an Grundstücksgrenze, Baufeld, anderen Blöcken und an der Abstandstiefe.
- **Prüfung nach jeder Bewegung:** GRZ und GFZ über alle Blöcke; gemeldet werden Blöcke außerhalb des Grundstücks, Überlappungen, Abstandsflächen über der Grenze und Abstandsflächen, die sich treffen (Studie, kein Nachweis).

### Geändert

- **Komplex-Entwurf speichert automatisch** etwa 1,5 Sekunden nach einer Änderung, sobald Name und Standort gesetzt sind — „Entwurf speichern“ ist nicht mehr nötig.
- **Zoom:** Pläne lassen sich unter 100 % verkleinern; Leertaste + Ziehen verschiebt die Ansicht (wie in den gängigen Zeichenprogrammen).
- Massing-Studio und Baufeld-Planung rechnen die Abstandsflächen mit derselben Funktion.

### Behoben

- **Gezeichnete Parzelle verschwand** beim Wechsel zwischen den Reitern; sie bleibt jetzt erhalten.
- **Geschätzte Parzelle war auf der Karte etwa 18-mal zu groß** dargestellt; sie erscheint jetzt im richtigen Maßstab, ebenso die Geschoss-Beschriftung der Baukörper.
- **3D-Umschalter im Massing-Studio** war bei schmalem Fenster nicht anklickbar.
- Das Massing-Studio schrieb beim bloßen Öffnen das Modell zurück in die Datenbank; es speichert jetzt nur echte Änderungen.

## [1.6.0] - 2026-10-17

### Neu

- **Bauteil-Steckbrief für alle Bauteile:** Jedes Bauteil im Gebäudemodell zeigt IFC-Klasse, Bauteiltyp, Kostengruppe (DIN 276), Gewerk (STLB-Bau-Leistungsbereich mit Stelle im Bauablauf), Material und Schichtaufbau, Menge, Bauabschnitt und eine stabile GUID — auch Haustechnik, Tragwerk, Durchbrüche und Brandschotts. Werte, die nur aus dem Bauteiltyp abgeleitet sind, tragen einen orangen Punkt („bitte bestätigen“).
- **Brillen:** Ein Modell, mehrere Sichten — Eingabe, Bestand, Abbruchplan, Bauantrag (auch schwarz-weiß), Ausführung 1:50 (Materialschraffuren), Ausschreibung, Bauleitung. Bestand grau, Neubau rot, Abbruch gelb nach den Bauvorlagenverordnungen; Bauteile ohne Status werden nie ausgeblendet und nie als Neubau gezählt.
- **Prüfregeln gegen Fehlplanung:** Hinweise im Gebäudemodell und in der AVA, z. B. Fenster in einer Wand, die abgebrochen wird; Abbruch tragender Bauteile ohne Statik-Vermerk; Durchbruch durch eine Brandwand ohne Brandschott oder mit schwächerem Schott; Leitung kreuzt eine Wand ohne geplanten Durchbruch; LV-Position mischt Abbruch mit Neubau.
- **Brandschott** als eigenes Bauteil am Durchbruch (Feuerwiderstand, System, Zulassung abZ/aBG/ETA mit Nummer, Hersteller, Kennzeichnung).
- **Status je Schicht** (z. B. Bestandswand mit neuer Dämmung), Zumauerung als eigenes Bauteil, neue Öffnung in einer Bestandswand als eigene Abbruchmenge.
- **Grundriss als Vektor-PDF im echten Maßstab** mit Plankopf, Brille und Statuslegende (A3 bis A0 nach Größe).

### Geändert

- **IFC-Export:** stabile GUIDs, Eigenschaften, Material-Schichten und DIN-276-Klassifizierung für alle Bauteile; Umbaustatus nach IFC4 in `Pset_*Common.Status` (ohne Status „NOTKNOWN“, nie „NEW“); Abwasserleitungen als Rohr statt Dachrinne.
- **Rückbau:** Kostengruppe 394 (wählbar je Projekt: 394, 212 oder bei den betroffenen Gruppen), Leistungsbereich 084, DIN 18459.

### Behoben

- **Abbruch stand im Gewerke-Katalog unter LB 040** (Wärmeversorgung); jetzt LB 084. Bereits gespeicherte Bauablauf-Vorgänge mit „040“ bitte prüfen.
- **„Plan als PDF“ war nicht maßstäblich:** Der Grundriss wurde als Bild aufs Blatt gestreckt, trug aber „1:100“. Der Grundriss kommt jetzt als Vektor im echten Maßstab; der Schnitt ist bis auf Weiteres als „nicht maßstäblich“ beschriftet.

## [1.5.1] - 2026-10-16

### Neu

- **Desktop-App für Windows (Vorschau):** `BIT-Atelier-Desktop-Setup.exe` startet BIT-Atelier in einem eigenen Fenster, ohne Node.js; die Daten liegen in einem Ordner, den Sie beim ersten Start wählen. Der Installer ist nicht signiert — Windows SmartScreen fragt einmal („Weitere Informationen“ → „Trotzdem ausführen“). Der bisherige Installer und das ZIP bleiben der empfohlene Weg.
- **Problem melden:** Einstellungen › System & Info bereitet eine Meldung für GitHub vor — Version, Seite, Browser und die letzten Protokollzeilen, ohne Projektdaten und bereinigt um Benutzerordner und E-Mail-Adressen. Sie sehen den ganzen Text und schicken ihn selbst ab.

### Geändert

- **Seitenleiste:** Skizze steht jetzt unter Entwurf & Genehmigung, der Baustellen-Leitstand unter Bauüberwachung, PDF & Ablage und das KI Tool unter Büro. Im Labor bleiben Investment und Portfolio.

## [1.5.0] - 2026-10-16

### Wichtig vor dem Update

- **Personaldaten werden verschlüsselt.** Beim ersten Start nach dem Update verschlüsselt die App `personal.json` und `personal-blobs/` (AES-256). Der Schlüssel liegt **außerhalb** des Datenordners — Windows: `%APPDATA%\BIT-Atelier\personal.key`, macOS: `~/Library/Application Support/BIT-Atelier/personal.key`, Linux: `~/.config/bit-atelier/personal.key`. **Diesen Schlüssel einmal getrennt sichern** (USB-Stick, Passwort-Safe). Ohne ihn sind die Personaldaten einer Sicherung nicht lesbar. Einstellungen › Daten & Sicherung zeigt den Pfad; beim Rechnerwechsel gehört die Datei mit an denselben Ort (docs/NOTFALL.md).

### Neu

- **VOB/B § 2 Abs. 3 in der AVA:** Beim Zuschlag wird die Vertragsmenge jeder Position festgehalten. Die Mengenregeln zeigen danach Mehrmengen über 110 % (mit der Spitzenmenge für einen neuen Einheitspreis) und Mindermengen unter 90 % — als Hinweis, keine Sperre.
- **Anrechenbare Kosten eingefroren:** „Aus LV übernehmen“ hält den Kostenstand im Honorarvertrag fest. Ändert sich das LV um mehr als 1 %, erscheint ein Hinweis mit „Als Honorarnachtrag übernehmen“ (§ 10 HOAI); gestellte Rechnungen bleiben unverändert.
- **Leistungsstand im Architektenvertrag pflegen** — ohne den Komplex-Designer; es ist derselbe Stand wie im Designer-Reiter „Planer“.
- **Bauherr aus dem Adressbuch** im Angebots-Assistenten; fehlt das Projekt, lässt es sich direkt im Assistenten anlegen.
- **Steuernummer, USt-IdNr. und IBAN** auch unter Einstellungen › Büro & Briefkopf, die Einstellungs-Suche findet sie.

### Geändert

- **Ein Büroname:** Buchhaltung, XRechnung und DATEV-Export lesen den Namen aus dem Briefkopf; das eigene Feld in den Buchhaltungs-Einstellungen entfällt (ein alter Name lässt sich mit einem Klick übernehmen).
- **Rechnung: „Stand (%)“ rechnet den Betrag** der Leistungsphase mit; eine neue Zeile nimmt die nächste Leistungsphase, Zeilen mit 0,00 € werden markiert.
- **Steuertermine** verschieben sich nach dem Bürokalender (Landesfeiertage, § 108 Abs. 3 AO), wie Fristen und Abwesenheiten.
- Adressbuch: E-Mail ist kein Pflichtfeld mehr. „Termin anlegen“ übernimmt das aktive Projekt.
- **Sicherheit der lokalen App:** Schreibende Anfragen aus dem Browser brauchen ein Sitzungs-Token; eine fremde Webseite kann keine Daten mehr in die lokale App schreiben.

### Behoben

- Ein neu angelegtes Projekt wurde nicht aktiv — die Kopfzeile sprang zurück zum vorherigen Projekt.
- Das Download-Paket enthielt die Vergleichsbilder der Tests (33 statt 17 MB).

## [1.4.0] - 2026-10-13

### Geändert

- **Seitenleiste nach dem Büro-Ablauf:** Die Module stehen jetzt in der Reihenfolge, in der ein Projekt durchs Büro läuft — Übersicht · Akquise & Auftrag · Entwurf & Genehmigung · Ausführungsplanung · Ausschreibung & Vergabe · Bauüberwachung, danach die Querschnitts-Gruppen Zeit & Schriftverkehr, Büro und Labor. Jedes Modul ist einer Leistungsphase (0–10) oder dem Querschnitt zugeordnet.
- **Werkplanung und Baustelle getrennt:** „Werkplanung & Baustelle“ ist in zwei Seiten geteilt — **Werkplanung** (Planliste, Durchbrüche, Bemusterung, SiGe, Genehmigungen) unter Ausführungsplanung und **Baustelle** (Bautagebuch) unter Bauüberwachung. Alte Links mit `?tab=` führen automatisch auf die richtige Seite.

## [1.3.0] - 2026-10-13

### Neu

- **Behinderung an den Bauherrn melden:** zweite Vorlage im Bautagebuch neben der Behinderungsanzeige nach VOB/B — die Bauleitung informiert den Bauherrn mit Zeitraum und Bautagebuch-Auszug (Richtwert, vor Versand prüfen).

### Geändert

- **Technik auf aktuellem Stand:** React 19, Kartenbibliothek MapLibre 6, three.js r186, pdf.js 6.4, web-ifc 0.0.78 und kleinere Bibliotheken aktualisiert. Arabische und hebräische Kartenbeschriftungen kommen ohne Zusatzmodul aus.
- Die erste Ladung der App ist durch React 19 rund 36 KB (gzip) größer.

### Behoben

- PDF-Studio: Beim schnellen Wechsel zwischen zwei Dokumenten konnte „PDF konnte nicht geladen werden“ erscheinen; das Dokument wird jetzt sauber freigegeben.
- Karte: keine Warnungen mehr in der Konsole durch fehlende Straßennummern im Kartenstil.

## [1.2.0] - 2026-10-12

### Neu

- **Eigenes Programmfenster:** BIT-Atelier startet in einem eigenen Fenster mit Logo, ohne Browser-Tab und ohne Konsolenfenster; ein zweiter Start öffnet kein zweites Programm. „Programm beenden“ in Einstellungen › System & Info.
- **Projektdateien `.bitproj`:** Doppelklick öffnet die Import-Vorschau (aktualisieren, als Kopie, abbrechen), „Zurück in die Datei speichern“ mit Konfliktwarnung, „Als Datei sichern / Aus Datei laden“ in den Einstellungen.
- **Lokale KI:** LM Studio und Ollama mit einem Klick, Modellerkennung, Schalter „Nur lokale KI“, Empfehlung des passenden Modells für diesen Rechner, geführte Ollama-Einrichtung, KI-Harness aus den Einstellungen starten.
- **Zeit & Honorar:** Zeiterfassung, HOAI-Angebote, Architektenvertrag, Nachträge, Projektcontrolling; im Bestand Umbauzuschlag und mitzuverarbeitende Bausubstanz aus dem Modell.
- **Büro:** Fristen & Termine (.ics), Schriftverkehr mit Postbuch, Rollen und „Ansicht als“, Abwesenheiten, „Meine Woche“, XRechnung für öffentliche Auftraggeber.
- **Werkplanung & Baustelle:** Planliste, Durchbrüche mit BCF, Bemusterung und Raumbuch, SiGe-Formulare, Bautagebuch, Genehmigungen; Kostenstände nach DIN 276, Nachtrags-Prüfpfad.
- **Modell:** Wände, Türen und Räume der Wohnungs-Werkstatt als Bauteile in IFC und AVA, Bauteilstatus ohne Vorgabe, Zeitstrahl nach Bauabschnitt und Gewerk, IFC-Lesen im Hintergrund, größeres Musterprojekt.
- **Sicherheit & Daten:** automatische tägliche Sicherung des Datenordners, Büro-Modus für einen zweiten Arbeitsplatz oder ein Tablet im LAN nur mit Kopplungscode, Schutz gegen DNS-Rebinding.
- **Barrierefreiheit:** alle Auswahlfelder, Symbolknöpfe und Beschriftungen benannt, sichtbarer Fokus, Erklärung zur Barrierefreiheit unter `/barrierefreiheit`.

- Änderungsliste (diese Datei): Die Release-Notiz entsteht aus dem Abschnitt der jeweiligen
  Fassung, die Installationsanleitung steht als zweiter Absatz darunter.
- Update-Hinweis zeigt die ersten Zeilen der Änderungen und klappt auf Wunsch alle auf.
- Einstellungen › System & Info: installierte Fassung, letzte Update-Prüfung, „Jetzt prüfen“,
  automatische Prüfung abschaltbar und „Fassung festhalten bis …“ (z. B. bis zur Submission).
- Umgebungsvariable `BIT_KEIN_UPDATECHECK=1` schaltet die Update-Prüfung vollständig ab.
- Update mit Gesundheitsprüfung: Vor dem Tausch wird `daten/` gesichert; antwortet die neue Fassung
  nach dem Neustart nicht binnen 60 s, holt die App Programm und Daten aus der Sicherung zurück und
  startet die vorige Fassung. Es bleiben die zwei neuesten Sicherungen.
- Deinstallation: `BIT-Atelier-Installer.cmd /entfernen` (auch als Startmenü-Eintrag „BIT-Atelier
  entfernen“) und `install.sh --entfernen` — beendet die laufende App, fragt, ob die Daten bleiben
  (Vorgabe ja, Sicherungskopie vor dem Löschen), entfernt Programm, `.update/`, `node_modules/` und
  Verknüpfungen.
- Einstellungen › Daten & Sicherung zeigt den tatsächlichen Datenordner mit „Ordner öffnen“.
- Einstellungen › KI-Verbindungen › „Mit einem KI-Assistenten verbinden“: fertiger MCP-Eintrag für
  Claude Code und Claude Desktop mit den echten Pfaden dieser Installation, mit Kopierknopf.
- Büro-Modus (Mehrplatz) unter Einstellungen › System & Info: ein zweiter Arbeitsplatz oder ein Tablet
  im selben Büro-Netz nutzt die App mit — erst nach Kopplung mit einem Code vom Büro-Rechner, nur aus
  privaten Netzen, Geräte einzeln widerrufbar. Kennung in der Kopfzeile („Büro-Modus an“ bzw.
  „Gerät: <Name>“). Ohne Verschlüsselung im LAN: nur in vertrauenswürdigen Netzen. Hinweis nach dem
  Speichern, wenn ein Eintrag inzwischen anderswo geändert wurde.
- Erster Start ohne Netz: Scheitert das Laden der Laufzeitpakete, unterscheiden `start-windows.cmd` und
  `start.sh` den Netzfall (kein Internet, Firmen-Proxy, gesperrte Paketquelle) und erklären auf Deutsch
  und Englisch, was hilft.
- Abhängigkeiten unter Aufsicht: Dependabot schlägt wöchentlich gebündelte Aktualisierungen vor; ein
  Release mit bekannter hoher oder kritischer Lücke in einem Laufzeitpaket bricht vor dem Veröffentlichen ab.
- Modelle von Bestandsgebäuden: Bauart einmal ermitteln, Erfassungsgrad und Herkunft der
  Werte, IFC-Übernahme als Modellstand.
- Nachhaltigkeitskonzept-Blatt (Regenwasser, Gründach, PV, Versiegelung) als Karte und PDF.
- Wie ein eigenes Programm: Die Verknüpfungen starten BIT-Atelier ohne Konsolenfenster in einem eigenen
  App-Fenster (Edge/Chrome im App-Modus, eigenes Taskleistensymbol; sonst Standardbrowser, `BIT_FENSTER=0`
  für den Browser-Tab). Nur der erste Start zeigt die Paketinstallation. Ein zweiter Klick öffnet nur ein
  Fenster. Der Server läuft nach dem Schließen weiter; „Programm beenden“ in Einstellungen › System & Info.
  Ausgabe in `daten/server.log`. Auch der Neustart nach einem Update kommt ohne Konsolenfenster aus.
- Projektdateien per Doppelklick: Der Installer meldet `.bitproj` pro Benutzer an (Windows ohne
  Administratorrechte, Linux über `~/.local/share`); ein Doppelklick startet BIT-Atelier bei Bedarf und
  zeigt die Import-Vorschau. Schon vorhandenes Projekt: „Aktualisieren“, „Als Kopie“ oder „Abbrechen“.
  „Zurück in die Datei speichern“ (Einstellungen › Daten & Sicherung) fragt nach, wenn die Datei inzwischen
  geändert wurde. Vor jedem Import eine Kopie der Datenbank unter `daten/vor-import/`. Die Deinstallation
  meldet den Dateityp wieder ab. Desktop-Client: `.bitproj` im Installationspaket hinterlegt.

### Geändert

- `API_HOST` öffnet die API nicht mehr ohne Anmeldung: Anfragen von anderen Geräten brauchen auch dann
  den Büro-Modus und eine Kopplung.

## [1.1.0] - 2026-10-11

### Neu

- Installer für Windows (`BIT-Atelier-Installer.cmd`, ohne Administratorrechte, mit
  Verknüpfungen) und für macOS/Linux (`install.sh`).
- Update per Klick: Die installierte App erkennt neue Fassungen, lädt sie selbst, prüft die
  SHA-256-Prüfsumme und tauscht die Programmdateien aus; Daten und `.env` bleiben.
- Jedes Release trägt eine Prüfsummendatei `BIT-Atelier.zip.sha256`.
- Regenwassernutzung nach DIN 1989-1: Ertrag, Bedarf, Speicher, Zisterne unter der
  Tiefgarage, eigener Technikraum; Mengen als CSV für die AVA (auch Tiefgarage, Keller,
  TGA-Netz).
- AVA: GAEB-Angebote (X84) in den Preisspiegel einlesen, Angebotsprüfung mit Prüfvermerk,
  Vergabevorschlag und Auftrags-LV als PDF-Entwurf, VHB-Formulare als Entwurf ausfüllen,
  Kostenkontrolle je Kostengruppe nach DIN 276.
- Projektbeteiligtenliste aus dem Adressbuch, Besprechungsprotokolle je Serie mit
  Übernahme offener Punkte, Planner-Import in den Bauzeitenplan mit Großformat-PDF.
- PDF-Studio: Plankopf-Werkzeug und „PDF unveränderbar“ (Formulare festschreiben oder als
  Bild-PDF).
- Komplex-Designer: Türen in allen Typologien, Bäder mit Bewegungsfläche nach DIN 18040-2,
  Laubengang und Spänner mit erreichbaren Räumen, Eingangshalle im Erdgeschoss, Riegel-Netz
  für nicht rechteckige Grundflächen, Vorschläge mit Vergleich von zwei bis vier Varianten.
- Kontakte mit Postanschrift.

### Behoben

- Prüfregeln normalisieren den Status auf beiden Seiten; Zahlenfelder geben ihr Maximum an
  das Eingabefeld weiter.
- IFC-Import zählt übersprungene Bauteile, statt sie still zu verwerfen; die Datenbank
  schreibt beim Beenden zuverlässig.
- Maßketten laufen beim Herauszoomen nicht mehr über ihr Ende hinaus.

## [1.0.1] - 2026-10-07

### Neu

- Breite Zeichenflächen: eine Breitenregel und ein Füllmodus für Pläne.
- Rettungsweg führt durch Zimmertür, Flur und Wohnungstür.

## [1.0.0] - 2026-10-07

### Neu

- Erste öffentliche Fassung unter MIT-Lizenz.
- Start auf einem Port: `start-windows.cmd` bzw. `start.sh` prüfen Node.js 22.9, installieren
  beim ersten Start die Laufzeitpakete und öffnen den Browser; die Daten liegen im Ordner
  `daten/` neben der App.
- KI-Verbindungen mit Vorlagen für beliebige Modelle (Cloud-Anbieter und lokale Server).
- MCP-Server (`tools/mcp-server.mjs`): andere KI-Assistenten lesen Projekte, mit
  `--schreiben` auch schreibend.
- Feedback-Dialog in jeder Fassung.

[Unveröffentlicht]: https://github.com/mozzi86/bit-atelier-oss/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/mozzi86/bit-atelier-oss/releases/tag/v1.1.0
[1.0.1]: https://github.com/mozzi86/bit-atelier-oss/releases/tag/v1.0.1
[1.0.0]: https://github.com/mozzi86/bit-atelier-oss/releases/tag/v1.0.0
