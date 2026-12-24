# Büroprofil und Eingabeplan

Auf Windows baut `./start-windows.cmd --buero` die lokale App mit BIT-Logo, dem öffentlichen Namen des Anbieters und der Berufsbezeichnung „Freiberuflicher Architekt“ und startet sie. Nach einem Update erneut mit dieser Option starten. Für den normalen Start bleibt die erzeugte Version auf dem Rechner. Bei fehlendem Vite installiert der Starter für `--buero` auch die Entwicklungswerkzeuge. Dafür ist ein Netzzugang erforderlich. `--buero` baut bei jedem Aufruf neu und überschreibt für diesen Build die Namens- und Titelangaben aus `.env.local`. Für weitere Starts ohne Update genügt `.\start-windows.cmd`. Für andere Betriebssysteme erzeugt `npm run build -- --mode buero` denselben Stand.

Für den Namen und die Berufsbezeichnung in der lokalen App zwei öffentliche Druckangaben in der Datei `.env.local` im Projektordner setzen.

```dotenv
VITE_BUERO_NAME="Büro Beispiel"
VITE_BUERO_TITEL="Freiberuflicher Architekt"
```

Danach die Entwicklungsversion neu starten oder die App mit `npm run build` neu bauen. Diese Angaben sind im erstellten Programm lesbar. Keine vertraulichen Angaben, Stempel oder Unterschriften in diese Datei eintragen. Das Bild stammt aus dem vorhandenen BIT-Logo.

Der hinterlegte Briefkopf unter **Einstellungen → Büro & Briefkopf** und die Rechnungsdaten bleiben erhalten. Bei älteren Installationen bitte prüfen, ob der vorhandene Absender zur neuen Druckzeile passt. Das Profil setzt die Standardwerte für Installationen ohne gespeicherten Briefkopf. Schriftverkehr ab Layout 3 und Honorarbriefe ab Vorlage 4 verwenden die neue Gestaltung. Für reproduzierbare Ausgaben die Originaldatei mit dem damaligen Büroprofil archivieren.

## Plan ausgeben

1. **Pläne** öffnen und das Blatt für PDF wählen.
2. Unter **Planart** die **Eingabe (Bauantrag)** wählen. Entwurfsverfasser prüfen. Die Kammernummer wird nicht aus einem Bild abgeleitet.
3. Jeweils eine lokale PNG- oder JPEG-Datei bis 5 MB wählen. Bild kontrollieren und den gewünschten Schalter aktivieren.
4. Vorschau, Projekt und Blattumfang prüfen. Bei einem Plansatz oder Paket gilt die Auswahl für sämtliche PDF-Blätter. Das Feld des Bauherrn bleibt frei.
5. Mit **PDF ausgeben** oder der entsprechenden Paketfunktion abschließen.

Die Bilder gelten für die geöffnete Vorschau. Die App speichert sie nicht im Gebäudemodell oder in den Einstellungen. Die erzeugte PDF enthält die aktivierten Grafiken. Eine Abbildung der Unterschrift ist keine digitale Signatur. Die behördliche Genehmigung bleibt ein eigener Planstatus. Fremde PDFs, bereits abgelegte Dateien und strukturierte Daten wie CSV erhalten keinen dekorativen Aufdruck. Die CAD-Ausgabe verwendet Text und IFC verwendet Autorenangaben.
