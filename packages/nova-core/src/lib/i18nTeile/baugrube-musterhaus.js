// Musterhaus 07.12.2026: English texts of the Komplex-Designer tab "Baugrube" (BaugrubePanel.jsx, building pit, @core/lib/massing/baugrube.js).
// Keys that already exist elsewhere are reused, not repeated (duplicate guard in tests/unit/i18nAbdeckung.test.js).
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Das Gebäudemodell hat kein Untergeschoss – eine Baugrube entsteht erst mit Keller.": "The building model has no basement – a building pit only arises with a basement.",
  "Für die Baugrube fehlt das Bestandsgelände.": "The existing ground is missing for the building pit.",
  "Im Gebäudemodell unter Ebenen → „Gelände je Gebäudeecke“ die Bestandshöhen an den Hausecken eintragen (oder ein Gelände im Massing-Sandkasten aufnehmen).":
    "Enter the existing heights at the house corners in the building model under Layers → “Terrain per building corner” (or record a terrain in the massing sandbox).",
  "Gelände Bestand aus": "Existing ground from",
  "Geländeaufnahme": "terrain survey",
  "Grundriss Baugrube": "Building pit plan",
  "Norden oben": "north up",
  "Gefüllt: Baugrube bis Böschungsoberkante · gestrichelt: Sohle mit Arbeitsraum · grau: Haus, Streifen- und Einzelfundamente.":
    "Filled: pit up to the top of the slope · dashed: formation level with working space · grey: house, strip and pad footings.",
  "Schnitt 1 (West – Ost)": "Section 1 (west – east)",
  "Schnitt 2 (Nord – Süd)": "Section 2 (north – south)",
  "Linien: Gelände Bestand (dick), Baugrube (blau), Unterkante Mutterboden (gestrichelt), Fels (gepunktet).":
    "Lines: existing ground (thick), pit (blue), bottom of topsoil (dashed), rock (dotted).",
  "Baugrube (Aushub ohne Randstreifen)": "Pit (excavation without edge strip)",
  "davon Mutterboden inkl. Randstreifen": "of which topsoil incl. edge strip",
  "bindiger Boden inkl. Fundamentgräben": "cohesive soil incl. footing trenches",
  "Aushub gesamt, fest": "Total excavation, solid",
  "Mutterboden lose → Lager auf der Baustelle": "Topsoil loose → stored on site",
  "Verfüllung Arbeitsraum / Böschung": "Backfill working space / slope",
  "davon Kies 0/32 anliefern": "of which gravel 0/32 delivered",
  "davon eigener Boden": "of which own soil",
  "Abfuhr, lose": "Haulage, loose",
  "Beton Fundamente unter der Bodenplatte": "Concrete footings below the slab",
  "Fläche Baugrube oben": "Pit area at the top",
  "größte Aushubtiefe": "greatest excavation depth",
  "Böschungswinkel (DIN 4124)": "Slope angle (DIN 4124)",
  "– weich bindig / nichtbindig": "– soft cohesive / non-cohesive",
  "– steif bindig": "– stiff cohesive",
  "– Fels": "– rock",
  "Verfüllung": "Backfill",
  "Kies 0/32 (Boden wird abgefahren)": "Gravel 0/32 (soil is carted away)",
  "eigener Boden (nach Freigabe Gutachter)": "own soil (after the soil expert's approval)",
  "Fels ab (unter Gelände)": "Rock from (below ground)",
  "Auflockerungsfaktor": "Bulking factor",
  "Fußbodenaufbau Keller": "Basement floor build-up",
  "Schotter / Sauberkeitsschicht": "Gravel / blinding",
  "Streifenfundament Breite": "Strip footing width",
  "Streifenfundament Höhe": "Strip footing height",
  "Einzelfundament Kante": "Pad footing edge",
  "Einzelfundament Höhe": "Pad footing height",
  "Höhe Mutterbodenmiete": "Topsoil stockpile height",
  "Annahmen ohne Bodengutachten: Schichtgrenzen, Böschungswinkel und Fundamente bestätigen Baugrundgutachter und Tragwerksplaner.":
    "Assumptions without a soil report: layer boundaries, slope angle and footings are to be confirmed by the geotechnical and structural engineers.",
  "Hanglage: geneigtes Gelände ist nach DIN 4124 ein störender Einfluss – Standsicherheit der Böschung nachweisen (Baugrundgutachter).":
    "Hillside: sloping ground is a disturbing influence under DIN 4124 – prove the stability of the slope (geotechnical engineer).",
  "Böschungshöhe über 5 m: Böschungswinkel ohne Nachweis nach DIN 4124 nicht zulässig.":
    "Slope height over 5 m: slope angles without proof are not permitted under DIN 4124.",
  "Böschung steiler als 60° nur im Fels (DIN 4124: 80°) – die Bodenschicht darüber braucht 45° bzw. 60°.":
    "Slopes steeper than 60° only in rock (DIN 4124: 80°) – the soil layer above needs 45° or 60°.",
  "Verfüllung mit eigenem bindigem Boden: schwer verdichtbar, vor der Perimeterdämmung nur nach Freigabe des Gutachters.":
    "Backfill with own cohesive soil: hard to compact, in front of the perimeter insulation only after the soil expert's approval.",
  "Kein rechteckiger Grundriss: gerechnet mit dem umschreibenden Rechteck (Baugrube eher zu groß).":
    "No rectangular footprint: computed with the bounding rectangle (pit rather too large).",
  // "Gelände 3D" strip (TerrainView3D, baugrubeAusModell)
  "Noch kein Gebäudemodell.": "No building model yet.",
  "Das Gebäudemodell hat keinen Grundriss.": "The building model has no footprint.",
  "Im Reiter Baugrube öffnen": "Open in the Excavation pit tab",
  // terrace on driven piles
  "Terrasse: Pfahlabstand höchstens": "Terrace: pile spacing at most",
  "Terrasse: UK Streifen unter Belag": "Terrace: strip underside below paving",
  "Pfahl-Einbindung in gewachsenen Boden": "Pile embedment in undisturbed ground",
  "Terrasse: Streifenfundament auf Rammpfählen": "Terrace: strip footing on driven piles",
  "Terrasse: Rammpfähle": "Terrace: driven piles",
  "Terrasse: Pfahllängen gesamt": "Terrace: total pile length",
  "Terrasse: Streifenfundament an den freien Außenkanten auf Rammpfählen (Punkte; rot = über der Baugrube, Pfahl durch die Verfüllung bis in den gewachsenen Boden).":
    "Terrace: strip footing along the free outer edges on driven piles (dots; red = above the pit, pile through the backfill into undisturbed ground).",
  "Keine Terrasse im Modell – Terrassenflächen kommen aus dem Exposé-Umfeld (Fläche „Terrasse“).":
    "No terrace in the model – terrace areas come from the exposé surroundings (area “Terrace”).",
};
