// Dictionary parts per area (decision list § 5, D-P79-27): the generic mechanism
// that keeps i18n.jsx out of every area plan. i18n.jsx spreads TEILE_EN as the
// last line of DICT.en; each area writes its English texts into its own part file.
//
// Adding a phase (80–82): create the part files, add ONE import line and ONE
// spread entry per file below — i18n.jsx itself stays untouched. The guard
// (tests/unit/i18nAbdeckung.test.js via tests/unit/helpers/woerterbuch.mjs)
// reads every file of this folder and refuses a key defined twice anywhere.
//
// Sanctioned exception (107-11, entry chunk near its size budget): a LAZY part is NOT listed below. Its file is imported by every
// module that shows its texts, and that module calls englischErgaenzen(EN) of ../i18n.jsx once at module level (existing keys win).
// Today: raeume-107-11.js — imported by BitBimStudio.jsx, WohnungsWerkstatt.jsx and BimPlan2D.jsx (115-02, "Kniestock" of the section); ansicht-107-12.js — imported by BitBimStudio.jsx;
// efh-108.js (all plans of phase 108) — imported by BitBimStudio.jsx, BimPlan2D.jsx, MapLibreMap.jsx, ComplexDesigner.jsx, MassingStudio.jsx and WohnungsWerkstatt.jsx;
// portfolio-112.js — imported by src/pages/AtelierDeveloper.jsx; suche-105.js — imported by src/components/Befehlspalette.jsx and KuerzelHilfe.jsx;
// ueberschreibung-55.js — imported by RegelEditor.jsx, BitBimStudio.jsx, IfcViewer.jsx;
// kalender-laender-w1.js (wave 1, B-81-04) — imported by RegelwerkBereich.jsx, FeiertageReiter.jsx, MonatsRaster.jsx;
// kosten-pauschal-kd09.js (wave 1, KD-09) — imported by CostCalculator.jsx and CostControl.jsx;
// befunde-124.js (phase 124) — imported by BitBimStudio.jsx and BimPlan2D.jsx;
// preissteigerung.js (23.12.2026) — imported by PreisindexEditor.jsx, KostenberechnungTabelle.jsx, PreisSchichtPanel.jsx and CostControl.jsx;
// bauherr-ruhig.js (24.12.2026) — imported by BauherrAnsicht.jsx and SchritteBearbeiten.jsx (/Bauherrenzugang);
// kettenstand.js (23.12.2026) — imported by CostControl.jsx (cards of the document chain, comparison of model and BoQ), AVA.jsx and
// KostenLegende.jsx (the note "Modell geändert, LV prüfen" of the cost lens);
// kosten-brille.js (23.12.2026) — imported by KostenLegende.jsx and CostControl.jsx (group name "Außenwände" of the comparison);
// efh-108.js is also imported by CostControl.jsx (group name "Gauben" of the comparison);
// pdf-anhang-104.js (plan 104-09, lazy since 23.12.2026) — imported by PdfStudio.jsx, the only module that shows its texts.
// A NEW consumer of these keys must import the
// part the same way, else it shows German in EN mode. Move the part into the list below once the entry chunk has headroom.
//
// In:  the part files. Out: TEILE_EN, all English entries of the parts merged.

import { EN as BUCHHALTUNG_FUNDAMENT } from "./buchhaltung-fundament.js";
import { EN as BUCHHALTUNG_RECHNUNGEN } from "./buchhaltung-rechnungen.js";
import { EN as BUCHHALTUNG_MAHNWESEN } from "./buchhaltung-mahnwesen.js";
import { EN as BUCHHALTUNG_UMSATZSTEUER } from "./buchhaltung-umsatzsteuer.js";
import { EN as BUCHHALTUNG_BANK } from "./buchhaltung-bank.js";
import { EN as BUCHHALTUNG_JAHRESUHR } from "./buchhaltung-jahresuhr.js";
import { EN as BUCHHALTUNG_AUSGABEN } from "./buchhaltung-ausgaben.js";
import { EN as BUCHHALTUNG_ENTNAHMEN } from "./buchhaltung-entnahmen.js";
import { EN as BUCHHALTUNG_FUHRPARK } from "./buchhaltung-fuhrpark.js";
import { EN as BUCHHALTUNG_ANLAGEN } from "./buchhaltung-anlagen.js";
import { EN as BUCHHALTUNG_JAHRESUEBERSICHT } from "./buchhaltung-jahresuebersicht.js";
import { EN as BUCHHALTUNG_WEITERGABE } from "./buchhaltung-weitergabe.js";
import { EN as BUCHHALTUNG_GESAMT } from "./buchhaltung-gesamt.js";
// Phase 80 (80-01): lane A settings, lane B personnel — one part file per plan.
import { EN as EINSTELLUNGEN } from "./einstellungen.js";
import { EN as PERSONAL_ALLGEMEIN } from "./personal-allgemein.js";
import { EN as PERSONAL_MITARBEITENDE } from "./personal-mitarbeitende.js";
import { EN as PERSONAL_VERTRAEGE } from "./personal-vertraege.js";
import { EN as PERSONAL_SUCHE } from "./personal-suche.js";
import { EN as PERSONAL_EINTRITT } from "./personal-eintritt.js";
import { EN as PERSONAL_DATENSCHUTZ } from "./personal-datenschutz.js";
// Phase 75 (75-15): massing studio / apartment focus.
import { EN as MASSING_STUDIO } from "./massing-studio.js";
// Plan 66-14: check suite findings list (CSV / Excel).
import { EN as MODELCHECK_EXPORT } from "./modelcheck-export.js";
// Plan 83-02: open source — feedback dialog, registration request, footer link.
import { EN as OPEN_SOURCE } from "./open-source.js";
// Plan 86-05b: workshop tab "Vorschläge" (building proposals) + figure labels.
import { EN as WERKSTATT_VORSCHLAEGE } from "./werkstatt-vorschlaege.js";
import { EN as WERKSTATT_INNENWAENDE } from "./werkstatt-innenwaende.js";
import { EN as WERKSTATT_RANDBEBAUUNG } from "./werkstatt-randbebauung.js";
import { EN as MASSING_ACHSE } from "./massing-achse.js";
import { EN as WERKSTATT_ADERN } from "./werkstatt-adern.js";
import { EN as WERKSTATT_BEWERTUNG } from "./werkstatt-bewertung.js";
import { EN as BAUTEILE_WERKSTATT } from "./bauteile-werkstatt.js";
import { EN as EINE_WAHRHEIT } from "./eine-wahrheit.js";
import { EN as WERKPLANUNG_BAUTAGEBUCH } from "./werkplanung-bautagebuch.js";
import { EN as WERKPLANUNG_GENEHMIGUNGEN } from "./werkplanung-genehmigungen.js";
import { EN as PROJEKTAKTE_FOKUS } from "./projektakte-fokus.js";
import { EN as KI_LOKAL } from "./ki-lokal.js";
// Plan 72-03: accessible names of fields and icon buttons (aria-label).
import { EN as A11Y_NAMEN } from "./a11y-namen.js";
// Plan 96-02: VOB/B § 2 Abs. 3 rating against the contracted quantity (AVA).
import { EN as VOB_MENGEN_96 } from "./vob-mengen-96.js";
import { EN as PDF_PLANKOPF } from "./pdf-plankopf.js";
import { EN as REGENWASSER } from "./regenwasser.js";
import { EN as AVA_ANGEBOTIMPORT } from "./ava-angebotimport.js";
import { EN as AVA_ANGEBOTPRUEFUNG } from "./ava-angebotpruefung.js";
import { EN as AVA_VERGABEVORSCHLAG } from "./ava-vergabevorschlag.js";
import { EN as BETEILIGTE } from "./beteiligte.js";
import { EN as AVA_VHB } from "./ava-vhb.js";
import { EN as AVA_KOSTENKG } from "./ava-kostenkg.js";
import { EN as PLANNER_GANTT } from "./planner-gantt.js";
import { EN as PROTOKOLL } from "./protokoll.js";
import { EN as KONTAKT_ADRESSE } from "./kontakt-adresse.js";
import { EN as SELBST_UPDATE } from "./selbst-update.js";
// 93-03: office mode (pairing page, header marker, settings card).
import { EN as BUERO_MODUS } from "./buero-modus.js";
import { EN as NACHHALTIGKEIT } from "./nachhaltigkeit.js";
import { EN as BESTAND } from "./bestand.js";
import { EN as MODELCHECK_VERGLEICH } from "./modelcheck-vergleich.js";
import { EN as GESAMTEXPORT } from "./gesamtexport.js";
// Phase 81 (81-01): time, fees & controlling — foundation plus one part file per plan/lane.
import { EN as ZEIT_HONORAR_FUNDAMENT } from "./zeit-honorar-fundament.js";
import { EN as ZEIT_ERFASSUNG } from "./zeit-erfassung.js";
import { EN as ZEIT_CONTROLLING } from "./zeit-controlling.js";
import { EN as HONORAR_ANGEBOTE } from "./honorar-angebote.js";
import { EN as HONORAR_RECHNER } from "./honorar-rechner.js";
import { EN as HONORAR_VERTRAEGE } from "./honorar-vertraege.js";
import { EN as HONORAR_NACHTRAEGE } from "./honorar-nachtraege.js";
import { EN as ZEIT_HONORAR_ABSCHLUSS } from "./zeit-honorar-abschluss.js";
// Phase 82 (82-01): deadlines, absences, correspondence & rights — foundation plus one part file per lane.
import { EN as BUERO_ORGA_FUNDAMENT } from "./buero-orga-fundament.js";
import { EN as RECHTE } from "./rechte.js";
import { EN as FRISTEN } from "./fristen.js";
import { EN as ABWESENHEITEN } from "./abwesenheiten.js";
import { EN as SCHRIFTVERKEHR } from "./schriftverkehr.js";
import { EN as MEINE_WOCHE } from "./meine-woche.js";
// Plan 72-21: windowed lists — filter fields (check suite findings, AVA positions).
import { EN as LISTEN_FENSTER } from "./listen-fenster.js";
// Plan 66-15: finding ↔ construction section (order by section date, storeys per delivery).
import { EN as BEFUND_ABSCHNITT } from "./befund-abschnitt.js";
// Plan 71-06: attribute editor + change journal in the IFC viewer.
import { EN as IFC_ATTRIBUTE } from "./ifc-attribute.js";
// Phase 70 (70-02/70-03): desktop client — profile dialog, storage location.
import { EN as DESKTOP_CLIENT } from "./desktop-client.js";
// Plan 57-06: access request confirmation with the full text (no silent loss).
import { EN as ZUGANG_RECHT } from "./zugang-recht.js";
// Plan 74-01: bidder portal for external roles.
import { EN as BIETER_PORTAL } from "./bieter-portal.js";
// Plan 74-01 Task 14: office controls for bidder access, deadline, release, opening.
import { EN as VERGABE_ZUGRIFF } from "./vergabe-zugriff.js";
// Plan 76-07: cost-group open list (TypeSafe rollback D-P76-03).
import { EN as AVA_KG_RUECKBAU } from "./ava-kg-rueckbau.js";
// Plan 72-04: attribute check before the quantity takeover (IFC viewer).
import { EN as NACHWEIS_HAERTUNG } from "./nachweis-haertung.js";
// Plan 89-04: status visibility in the IFC viewer.
import { EN as BAUTEIL_STATUS } from "./bauteil-status.js";
// Plan 89-07: store of truth line in Settings → Data.
import { EN as SPEICHER_WAHRHEIT } from "./speicher-wahrheit.js";
// Plan 89-06: 4D timeline construction section × trade.
import { EN as ZEITSTRAHL } from "./zeitstrahl.js";
// Plan 72-05: sketch tool (freehand + constraint mode).
import { EN as SKIZZE } from "./skizze.js";
// Energy screening wording (liability fix 12.10.2026, 78-12 lane).
import { EN as ENERGIE_SCREENING } from "./energie-screening.js";
// Plan 88-03: change order review path (VOB/B § 2 Abs. 5/6).
import { EN as NACHTRAG_PRUEFPFAD } from "./nachtrag-pruefpfad.js";
// Plan 88-08: cost stages DIN 276 + construction cost ceiling.
import { EN as AVA_KOSTENSTAENDE } from "./ava-kostenstaende.js";
// Plan 88-06: page "Werkplanung & Baustelle" + plan list.
import { EN as WERKPLANUNG_PLAENE } from "./werkplanung-plaene.js";
// Plan 88-01: openings planning (Durchbrüche) on the page Werkplanung.
import { EN as WERKPLANUNG_DURCHBRUECHE } from "./werkplanung-durchbrueche.js";
// Plan 88-05: sampling + room book per room type.
import { EN as WERKPLANUNG_BEMUSTERUNG } from "./werkplanung-bemusterung.js";
// Plan 88-09: project feasibility figures (BauNVO, full storeys, residual value).
import { EN as MACHBARKEIT_KENNZAHLEN } from "./machbarkeit-kennzahlen.js";
// Plan 88-07: health & safety basics (BaustellV), forms and hints only (D-RE-04).
import { EN as WERKPLANUNG_SIGE } from "./werkplanung-sige.js";
// Plan 89-05: construction sequence chain (predecessors, award units, coverage).
import { EN as BAUABLAUF } from "./bauablauf.js";
// Plan 93-01: XRechnung export of outgoing invoices (lever 156).
import { EN as BUCHHALTUNG_XRECHNUNG } from "./buchhaltung-xrechnung.js";
// Plan 93-06: automatic local backup in Settings › Data (lever 161).
import { EN as AUTO_SICHERUNG } from "./auto-sicherung.js";

/**
 * English entries of all dictionary parts (German source text → English).
 * @type {Readonly<Record<string, string>>}
 */
// Plan 93-10: .bitproj file association (double-click import, save back).
import { EN as DATEI_OEFFNEN } from "./datei-oeffnen.js";
// Plan 93-11: app window mode ("Programm beenden").
import { EN as APP_MODUS } from "./app-modus.js";
// Phase 94: acceptance findings stations 0–2.
import { EN as ABNAHME_94 } from "./abnahme-94.js";
import { EN as STECKBRIEF_97 } from "./steckbrief-97.js";
import { EN as MASSING_98 } from "./massing-98.js";
import { EN as LAGEPLAN_95 } from "./lageplan-95.js";
import { EN as BEFEHLSZEILE_101 } from "./befehlszeile-101.js";
// Phase 99 (99-01…03): apartments, special requests, decision deadlines.
import { EN as SONDERWUNSCH_99 } from "./sonderwunsch-99.js";
import { EN as BAUHERR_110 } from "./bauherr-110.js";
import { EN as PLAN_ABLAGE_110 } from "./plan-ablage-110.js";
import { EN as HUELLE_112 } from "./huelle-112.js";
// 114-01: group name of the catalogue materials (component catalogue in the app)
import { EN as BAUTEILKATALOG_114 } from "./bauteilkatalog-114.js";
import { EN as ZEIGEN_SAGEN_ZS1 } from "./zeigenSagen-zs1.js";
import { EN as SPLATS_104 } from "./splats-104.js";
import { EN as PFAD_RICHTLINIE } from "./pfad-richtlinie.js";
// Phase 103: 3D terrain study (orientation, exaggeration, water level) and design flood levels.
import { EN as GELAENDE_103 } from "./gelaende-103.js";
// B-103-03: earthworks / pit panels of the terrain view.
import { EN as ERDMASSEN_103 } from "./erdmassen-103.js";
// Plan 104-06 + 101-03: DXF export (site plan, floor plan) and parcel import from DXF with union.
import { EN as DXF_104 } from "./dxf-104.js";
import { EN as KOSTENDRIFT_96 } from "./kostendrift-96.js";
// Plan 104-05: object snap (switches, right-click group, command line chips).
import { EN as OBJEKTFANG_104 } from "./objektfang-104.js";
import { EN as PLANSATZ_W111821 } from "./plansatz-w111821.js";
import { EN as VORDACH_W111829 } from "./vordach-w111829.js";
import { EN as EXPOSE_W111828 } from "./expose-w111828.js";
import { EN as UNDO_11505D } from "./undo-11505d.js";
import { EN as MOEBELRUECKEN_W111822 } from "./moebelruecken-w111822.js";
// 115-10: plan preview dialog, plan types and disciplines of the title block.
import { EN as PLANVORSCHAU_11510 } from "./planvorschau-115-10.js";
import { EN as BEWEGUNG_W111811 } from "./bewegung-w111811.js";
import { EN as LEISTE_11509 } from "./leiste-11509.js";
// 105-12: personnel key in "Daten & Sicherung" (fingerprint, open folder, locked store).
import { EN as SCHLUESSEL_105 } from "./schluessel-105.js";
// 106-01: labels of the pointing states (zeigen/zustaende.js)
import { EN as ZEIGEN_106 } from "./zeigen-106.js";
// 106-03: sentences of the change proposals (zeigen/aenderungen.js, pruefung.js)
import { EN as AENDERUNGEN_106 } from "./aenderungen-106.js";
// 106-09: sync between devices (conflict card, note from another device).
import { EN as ABGLEICH_106 } from "./abgleich-106.js";
// 107-01: texts of the component core (reference line values; later 107 plans add keys to the same file)
import { EN as BAUTEILKERN_107 } from "./bauteilkern-107.js";
import { EN as BAUGRUBE_MUSTERHAUS } from "./baugrube-musterhaus.js"; // 07.12.2026: Komplex-Designer tab "Baugrube"
import { EN as LV_PRUEFUNG_MUSTERHAUS } from "./lv-pruefung-musterhaus.js"; // 07.12.2026: LV check "OZ mehrfach vergeben"
import { EN as KOSTENSCHAETZUNG_LV_MUSTERHAUS } from "./kostenschaetzung-lv-musterhaus.js"; // 07.12.2026: cost estimate from the LV
import { EN as AUFBAU_LV } from "./aufbau-lv.js"; // 22.12.2026: library build-ups in sketch → quantities → LV
import { EN as PLAN_2030 } from "./plan-2030.js"; // Plan 2030 work list, A6 and later
import { EN as SKIZZE_LV } from "./skizze-lv.js"; // 12.12.2026: sketch → quantities → LV
import { EN as SPAR_BIBLIOTHEK } from "./spar-bibliothek.js"; // 12.12.2026: office library of savings blocks
import { EN as MASSING_10X } from "./massing-10x.js"; // 12.12.2026: massing studio additions of PLAN-10X stage 2
import { EN as KOLLISION_V8 } from "./kollision-v8.js"; // 13.12.2026: clash tick list structure ↔ building services (PLAN-10X V8)
import { EN as BAUTEILZEICHNUNGEN } from "./bauteilzeichnungen.js"; // 15.12.2026: component sheets tab
import { EN as GELAENDER_SEITLICH_MUSTERHAUS } from "./gelaender-seitlich-musterhaus.js"; // 08.12.2026: side-mounted stair railing
import { EN as DOKUMENTKETTEN } from "./dokumentketten.js"; // 12.12.2026: client document chains (savings packages, LV print, report)

export const TEILE_EN = Object.freeze({
  ...BUCHHALTUNG_FUNDAMENT,
  ...BUCHHALTUNG_RECHNUNGEN,
  ...BUCHHALTUNG_MAHNWESEN,
  ...BUCHHALTUNG_UMSATZSTEUER,
  ...BUCHHALTUNG_BANK,
  ...BUCHHALTUNG_JAHRESUHR,
  ...BUCHHALTUNG_AUSGABEN,
  ...BUCHHALTUNG_ENTNAHMEN,
  ...BUCHHALTUNG_FUHRPARK,
  ...BUCHHALTUNG_ANLAGEN,
  ...BUCHHALTUNG_JAHRESUEBERSICHT,
  ...BUCHHALTUNG_WEITERGABE,
  ...BUCHHALTUNG_GESAMT,
  ...EINSTELLUNGEN,
  ...PERSONAL_ALLGEMEIN,
  ...PERSONAL_MITARBEITENDE,
  ...PERSONAL_VERTRAEGE,
  ...PERSONAL_SUCHE,
  ...PERSONAL_EINTRITT,
  ...PERSONAL_DATENSCHUTZ,
  ...MASSING_STUDIO,
  ...MODELCHECK_EXPORT,
  ...OPEN_SOURCE,
  ...WERKSTATT_VORSCHLAEGE,
  ...PDF_PLANKOPF,
  ...REGENWASSER,
  ...AVA_ANGEBOTIMPORT,
  ...AVA_ANGEBOTPRUEFUNG,
  ...AVA_VERGABEVORSCHLAG,
  ...BETEILIGTE,
  ...AVA_VHB,
  ...AVA_KOSTENKG,
  ...PLANNER_GANTT,
  ...PROTOKOLL,
  ...KONTAKT_ADRESSE,
  ...SELBST_UPDATE,
  ...NACHHALTIGKEIT,
  ...BESTAND,
  ...MODELCHECK_VERGLEICH,
  ...GESAMTEXPORT,
  ...ZEIT_HONORAR_FUNDAMENT,
  ...ZEIT_ERFASSUNG,
  ...ZEIT_CONTROLLING,
  ...HONORAR_ANGEBOTE,
  ...HONORAR_RECHNER,
  ...HONORAR_VERTRAEGE,
  ...HONORAR_NACHTRAEGE,
  ...ZEIT_HONORAR_ABSCHLUSS,
  ...BUERO_ORGA_FUNDAMENT,
  ...RECHTE,
  ...FRISTEN,
  ...ABWESENHEITEN,
  ...SCHRIFTVERKEHR,
  ...MEINE_WOCHE,
  ...LISTEN_FENSTER,
  ...BEFUND_ABSCHNITT,
  ...IFC_ATTRIBUTE,
  ...DESKTOP_CLIENT,
  ...ZUGANG_RECHT,
  ...BIETER_PORTAL,
  ...VERGABE_ZUGRIFF,
  ...AVA_KG_RUECKBAU,
  ...NACHWEIS_HAERTUNG,
  ...BAUTEIL_STATUS,
  ...SPEICHER_WAHRHEIT,
  ...ZEITSTRAHL,
  ...SKIZZE,
  ...ENERGIE_SCREENING,
  ...NACHTRAG_PRUEFPFAD,
  ...AVA_KOSTENSTAENDE,
  ...WERKPLANUNG_PLAENE,
  ...WERKPLANUNG_DURCHBRUECHE,
  ...WERKPLANUNG_BEMUSTERUNG,
  ...MACHBARKEIT_KENNZAHLEN,
  ...WERKPLANUNG_SIGE,
  ...BAUABLAUF,
  ...WERKSTATT_INNENWAENDE,
  ...WERKSTATT_RANDBEBAUUNG,
  ...MASSING_ACHSE,
  ...WERKSTATT_ADERN,
  ...WERKSTATT_BEWERTUNG,
  ...BAUTEILE_WERKSTATT,
  ...EINE_WAHRHEIT,
  ...WERKPLANUNG_BAUTAGEBUCH,
  ...WERKPLANUNG_GENEHMIGUNGEN,
  ...PROJEKTAKTE_FOKUS,
  ...BUERO_MODUS,
  ...BUCHHALTUNG_XRECHNUNG,
  ...AUTO_SICHERUNG,
  ...KI_LOKAL,
  ...DATEI_OEFFNEN,
  ...APP_MODUS,
  ...A11Y_NAMEN,
  ...ABNAHME_94,
  ...VOB_MENGEN_96,
  ...KOSTENDRIFT_96,
  ...STECKBRIEF_97,
  ...MASSING_98,
  ...LAGEPLAN_95,
  ...BEFEHLSZEILE_101,
  ...SPLATS_104,
  ...PFAD_RICHTLINIE,
  ...GELAENDE_103,
  ...ERDMASSEN_103,
  ...DXF_104,
  ...OBJEKTFANG_104,
  ...PLANSATZ_W111821,
  ...VORDACH_W111829,
  ...EXPOSE_W111828,
  ...UNDO_11505D,
  ...MOEBELRUECKEN_W111822,
  ...PLANVORSCHAU_11510,
  ...BEWEGUNG_W111811,
  ...LEISTE_11509,
  ...SCHLUESSEL_105,
  ...ZEIGEN_106,
  ...AENDERUNGEN_106,
  ...ABGLEICH_106,
  ...BAUTEILKERN_107,
  ...SONDERWUNSCH_99,
  ...BAUHERR_110,
  ...PLAN_ABLAGE_110,
  ...HUELLE_112,
  ...BAUTEILKATALOG_114,
  ...ZEIGEN_SAGEN_ZS1,
  ...BAUGRUBE_MUSTERHAUS,
  ...LV_PRUEFUNG_MUSTERHAUS,
  ...KOSTENSCHAETZUNG_LV_MUSTERHAUS,
  ...GELAENDER_SEITLICH_MUSTERHAUS,
  ...DOKUMENTKETTEN,
  ...SKIZZE_LV,
  ...AUFBAU_LV,
  ...PLAN_2030,
  ...MASSING_10X,
  ...SPAR_BIBLIOTHEK,
  ...KOLLISION_V8,
  ...BAUTEILZEICHNUNGEN,
});
