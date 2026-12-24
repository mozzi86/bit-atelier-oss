// 107-01 rule (spec VI.3): the stored model (a, b, thickness or build-up, refLine, openings …) is the BASE
// GEOMETRY; every mesh in this studio, the plan, the PDF plan and the IFC are derived from it again on each
// change (the 3D effects clear their group and rebuild); a computed mesh lies at most as a discardable intermediate
// store with a hash of the base inputs (csg_cache_layer, 107-14, D-BK-08a), never as the source. The wall offset against the reference line has
// ONE derivation: @core/lib/bauteil/referenz.js.
// 107-09 (D-BK-07/08/08a/08b/15): switch "Wände verschneiden" (element field `verschneidung`, written by this studio like envThickness;
// absent = off = today's behaviour). On: the cleaned layer bands (@core/lib/bauteil/verschneidung.js) and the CSG solids
// (solidAbleitung.js) are loaded LAZILY (own chunk; the csg chunk only when the first solid is computed); plan, section, 3D and quantities
// of walls with a build-up come from the solid when its volume comparison passed, else from the bands, while today's meshes stay the
// preview; the IFC gets the extruded bands. The mesh cache is useCsgCache (first caller of 107-14). Off: nothing of it is loaded.
// 107-12 (view state, D-BK-21): saved views ("Ausschnitte") live in the fachlayer ansicht_layer (this studio is the one writer) with
// the six parameters of @core/lib/plan/ansichtszustand.js — layers/combination, scale, structure display, lens, options, rules —
// and never with geometry (D-BK-08a). PDF and DXF are built from the SAVED view while the studio shows it (else from the state as
// before), wait for the solid derivation (time limit, fallback to the bands with a note on the sheet), and saving / deleting a
// view is one step of the drawing undo (bimHistorie).
import { createPortal } from "react-dom";
import React, { useRef, useEffect, useState, useMemo, useCallback, useSyncExternalStore } from "react";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js"; // lazy part
import { flushSync } from "react-dom";
import * as THREE from "three";
import { Card, CardContent } from "@core/components/ui/card";
import {
  Boxes, WifiOff, Layers, Box, Grid2x2, Scissors,
  MousePointer2, RectangleHorizontal, Columns3, Square, Triangle,
  DoorOpen, AppWindow, Frame, Eye, EyeOff, Lock, LockOpen, Ruler, Type, PenLine, Trash2, Undo2, Redo2,
  Sparkles, Sun, Focus, Keyboard, Camera, Images, Copy, Star, RotateCcw, RotateCw, SquareDashed, Footprints, Maximize, Crosshair,
  Home, ChevronDown, Plus,
  CalendarClock,
} from "lucide-react";
import { hausZusammenfassung, geschossSchritt, WERKZEUG_GRUPPEN } from "@designer/lib/studioLeiste.js";
import { FACADE_PRESETS, facadeMaterial, sunFromHour, createCityLife, updateCityLife } from "@designer/components/renderModeAssets";
import { bodenBelag, wandOberflaechen, rahmenBaustoffe, glasBaustoffe, bodenBelaege } from "@core/lib/bauteil/erscheinung.js";
import { materialFuerSchluessel } from "@designer/lib/erscheinungTextur.js";
import { huellMeshWeg } from "@designer/lib/huellErscheinung.js";
import { EN as ERSCHEINUNG_EN } from "@core/lib/i18nTeile/erscheinung-material.js";

// ---- Ebenen (Layers, ArchiCAD-Stil) — getrennt von Geschossen (Storeys) ----
/**
 * 110-05: pause after opening the studio / the last saved model change before the client's 3D file is rewritten, in ms
 * [ASSUMED: long enough for a scene rebuild with CSG solids, short enough that the client sees a change within seconds].
 */
const BAUHERR_NACHZIEHEN_MS = 4000;
/** Id of the message that offers the IFC export (page "Pläne"), so there is never more than one. */
const IFC_ANGEBOT_ID = "bim-ifc-angebot";
/** View state the plan set draws its floor plans with when no saved view is applied: opening symbols of the level of detail. */
const SATZ_ANSICHT = Object.freeze({ strukturdarstellung: "gesamt", optionen: null, regeln: null });

const DEFAULT_LAYERS = [
  // 108-10: two terrain layers. "terrain" keeps its id (stored layer switches of older projects still apply) and is the existing ground.
  { id: "terrain", name: "Gelände Bestand", visible: true, locked: false },
  { id: "terrainNeu", name: "Gelände neu", visible: true, locked: false },
  { id: "context", name: "Umgebung", visible: true, locked: false },
  { id: "shell", name: "Gebäudehülle", visible: true, locked: false },
  { id: "attika", name: "Attika", visible: true, locked: false },
  { id: "walls", name: "Wände", visible: true, locked: false },
  { id: "columns", name: "Stützen", visible: true, locked: false },
  { id: "zones", name: "Räume/Zonen", visible: true, locked: false },
  // 115-11 (D-115-46): the furniture of the interior plan as white-model bodies (lib/moebelSzene.js)
  { id: "moebel", name: "Möblierung", visible: true, locked: false },
  // W-1118-11: movement areas per object on the floor plan sheet (PDF / DXF A_BEWEGUNGSFLAECHE); no 3D object carries it
  { id: "bewegung", name: "Bewegungsflächen", visible: true, locked: false },
  { id: "openings", name: "Fenster/Türen", visible: true, locked: false },
  { id: "dimensions", name: "Bemaßung", visible: true, locked: false },
  { id: "labels", name: "Beschriftung", visible: true, locked: false },
];

/** 115-10: the layers a plan sheet reads (planGrafik / schnittGrafik switches) — the ones the preview dialog offers. */
const PLAN_EBENEN = ["shell", "attika", "walls", "columns", "zones", "moebel", "bewegung", "openings", "dimensions", "labels"];

// Layer-Kombinationen: welche Ebenen je Kombination sichtbar sind.
const LAYER_COMBOS = {
  "Alle zeigen": ["terrain", "terrainNeu", "context", "shell", "attika", "walls", "columns", "zones", "moebel", "bewegung", "openings", "dimensions", "labels"],
  "Architektur 1:100": ["shell", "attika", "walls", "columns", "zones", "moebel", "bewegung", "openings", "dimensions", "labels"],
  "Lageplan": ["terrain", "terrainNeu", "context", "shell", "attika"],
  "Rohbau": ["shell", "attika", "walls", "columns"],
  "Plan-Ausgabe": ["shell", "attika", "walls", "columns", "zones", "openings", "dimensions", "labels"],
};

// ---- Tastaturkürzel (BIM-D): zentrale Map — Quelle für Handler UND Hilfe-Popover ----
const SHORTCUTS = [
  { keys: "V", desc: "Pfeil (Auswahl)" },
  { keys: "W", desc: "Werkzeug Wand" },
  { keys: "S", desc: "Werkzeug Stütze" },
  { keys: "D", desc: "Werkzeug Decke" },
  { keys: "F", desc: "Zoom auf Auswahl" },
  { keys: "F3", desc: "Durchlaufen" }, // F-23-01: handled by the BIM-D listener (261110-mzj); label already in i18nTeile/navigation-3d.js
  { keys: "Strg+D", desc: "Auswahl duplizieren (+1 m)" },
  { keys: "Strg+Z", desc: "Rückgängig" },
  { keys: "Strg+Y", desc: "Wiederholen" },
  { keys: "Pfeiltasten", desc: "Auswahl verschieben (0,1 m)" },
  { keys: "Shift+Pfeil", desc: "Auswahl verschieben (1 m)" },
  { keys: "Shift+Klick", desc: "Auswahl erweitern/reduzieren" },
  { keys: "Shift+Rahmen", desc: "Rahmen zur Auswahl hinzufügen" },
  { keys: "⌘A / Strg+A", desc: "Alle Bauteile des Geschosses wählen" },
  { keys: "Auswahl ziehen", desc: "Verschieben (Umschalt = 0°/45°/90°, Esc bricht ab)" },
  { keys: "Alt+Ziehen", desc: "Kopie am Ziel" },
  { keys: "Zahl + Enter", desc: "Wandkette: nächster Punkt in dieser Länge (m)" },
  { keys: "Entf", desc: "Auswahl löschen" },
  { keys: "Esc", desc: "Auswahl aufheben · Pfeil-Werkzeug" },
  { keys: "Bild↑ / Bild↓", desc: "Geschoss höher / tiefer" }, // 115-09 (D-115-03): the storey strip at the drawing
];

/** 108-08 (finding 12): programme fields of the drawing-history snapshot that follow a change of another device (historieUmbasieren). */
/** 261111-zs1: the drawing functions the proposal kind "anlegen" builds with (handed to @core, which must not import @designer). */
const ZEICHEN_FUNKTIONEN = Object.freeze({ wandAnlegen, oeffnungAnlegen, notizAnlegen });
/** 261111-zs1: width of the quick button "Tür" in m [ASSUMED: Rohbaurichtmaß 1,01 m n. DIN 18100 for a door of Baurichtmaß 1,00 m]. */
const SCHNELL_TUER_BREITE_M = 1.01;
const HISTORIE_PROGRAMM_FELDER = Object.freeze(["storeys", "untergeschosse", "geschosse", "storeyHeight", "footprintM", "footprintQuelle"]);
// Deutsche Werkzeugnamen (Favoriten-Labels, BIM-F)
const TOOL_NAMES = { wall: "Wand", column: "Stütze", window: "Fenster", door: "Tür", oeffnung: "Öffnung", zone: "Zone", slab: "Decke", roof: "Dach" };
import { useProject } from "@core/lib/ProjectContext";
import { raumNutzungFuerProjekt } from "@core/lib/bauaufgaben.js";
import { elementeAusPlan, schluesselAusAuswahl, schluesselAusMesh } from "@designer/lib/bauteil4d"; // Plan 2030 A4
import BauzustandLeiste from "@designer/components/BauzustandLeiste";
import { bauartVon } from "@core/lib/bauart";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
englischErgaenzen(EN_PLAN_2030_D);
englischErgaenzen(ERSCHEINUNG_EN);
import MaterialWahl from "@designer/components/MaterialWahl.jsx"; // 115-06: material roles of the building model
import { MATERIAL_LEER, huellMaterial, gaubeMaterial } from "@core/lib/bauteil/materialZuweisung.js";
import { zustandFelder } from "@designer/components/ZustandFelder";
import { steckbriefFelder } from "@designer/components/SteckbriefFelder";
import { aufbauEditorFelder, AUFBAUTEN_LEER } from "@designer/components/AufbauEditor";
import { useFachlayer } from "@designer/lib/useFachlayer";
import { wandEndeVerschieben, wandLaengeSetzen, aufschlagZurKlickseite, innenSeiteVon, auswahlVerschieben, auswahlGetroffen, zugBezugspunkt, fangQuellenDerAuswahl, massEingabeLesen, punktInRichtung } from "@core/lib/bauteil/grundrissBearbeiten.js"; // Grundriss-Bedienung parts 1–3
import { leereHistorie, historieAblegen, historieHolen, historieVergessen, vorAenderung, zieheStart, zieheEnde, zieheAbbrechen, schrittZurueck, schrittVor, historieUmbasieren, historieElementeUmbasieren, historieNaechsteIdx, altGuidsVerwerfen, relationenUmschluesseln } from "@designer/lib/bimHistorie";
import {
  wandAnlegen, wandAusRichtung, oeffnungAnlegen, deckeAnlegen, zoneAnlegen, elementAendern, elementLoeschen, notizAnlegen,
  geschossKopieren, zaehleGeschoss, abfragen, fussabdruckNachDoppelklick, griffLoeschenErlaubt, editorKuerzel, fokusImEditor, elementFuerApi, oeffnungenOhneWaende, alleWaehlenKuerzel, alleImGeschoss, auswahlErgaenzen,
} from "@designer/lib/zeichnenModell.js";
import ZeichenMasszeile from "@designer/components/ZeichenMasszeile";
import ZahlFeld from "@designer/components/ZahlFeld";
import { setzeProjektAufbauten, gibProjektAufbautenFrei, overridesNachEntfernen } from "@core/lib/bauteil/aufbauten.js";
import { steckbrief, typFuerWand, guidsAnheften, guidsUebernehmen, bauteilGuid } from "@core/lib/bauteil/steckbrief.js";
import { useCsgCache } from "@designer/lib/useCsgCache"; // 107-09: mesh cache of the CSG solids (cache modules load lazily)
import { attributeVon, attributPatch, mitAttributen, werkstattMitAttributen } from "@core/lib/bauteil/attribute.js";
import { statusFarbe } from "@core/lib/plan/statusDarstellung.js";
import { wandGeometrie, wandDicke_m, eckfueller } from "@core/lib/bauteil/referenz.js";
// 107-02: every storey elevation, wall/column height, slab thickness and roof slope comes from this one file (no own level × storeyHeight here)
import { elevationOf, unterkante, wandHoehe, stuetzenHoehe, geschosshoehe, deckenLage, oberkanteFolgtGeschoss, dachFirsthoehe_m, dachNeigung_grad, dachMigrieren, geschosseAus, MAX_NEIGUNG_GRAD, FLACHDACH_BIS_GRAD, DECKEN_STANDARD, kniestockAus, kniestockVerwaist, patchKniestock, MAX_KNIESTOCK_M } from "@core/lib/bauteil/hoehen.js";
import { vollgeschossAusDach } from "@core/lib/bauteil/vollgeschoss.js"; // 108-02: full-storey rule of the attic from the roof geometry
import { dachgeschossHoehen, woflvRaum, woflvSummen } from "@core/lib/bauteil/hoehenLinien.js"; // 124-12: living area after WoFlV per room
import { dachBerechnen, dachDreiecke, dachVonDachelement, globalesDach, schnittAchseQuerZumFirst, dachEbenen } from "@core/lib/bauteil/dachGeometrie.js"; // 107-10: one roof library for 3D, IFC and solid relations
import { schnittRahmenAus, schnittLinieAus, schnittFlaechenImRahmen, schnittLinieSetzen } from "@core/lib/bauteil/schnittRahmen.js"; // 115-08: stored section position
import { EN as EN_SCHNITTLINIE_11508 } from "@core/lib/i18nTeile/schnittlinie-115-08.js"; // 115-08: lazy i18n part
import { gelaendeEbenen, erdmassenZwischen, gelaendeProfil, hoeheBei } from "@core/lib/massing/gelaendeEbenen.js"; // 108-10: existing and new ground
import { fallhoeheVorOeffnung, oeffnungGegenGelaende, geschosseGegenGelaende, umrissUeberGelaende, UNTER_GELAENDE_TOL_M, VOLLGESCHOSS_UEBER_GELAENDE_M } from "@core/lib/massing/gelaendePruefung.js"; // 108-10: checks against the ground
import { rasterGeometrie, gelaendeMaterial } from "@designer/lib/gelaendeEbenenNetz"; // 108-10
import { punktSetzen, eckZeilen } from "@core/lib/massing/gelaendeEcken.js"; // W-1118-23: terrain heights per building corner
import { sockelJeSeite, aussentreppeBedarf, ANSICHT_RICHTUNGEN } from "@core/lib/massing/gelaendeSockel.js"; // W-1118-23: plinth per side, outside stair
import { ansichtGrafik, ANSICHT_NAMEN } from "@designer/lib/ansichtGrafik"; // W-1118-23: elevations with the terrain line
import AnsichtSvg from "@designer/components/AnsichtSvg";
import GelaendeEckenKarte from "@designer/components/GelaendeEckenKarte";
import { startLageSite } from "@core/lib/massing/lage.js"; // 108-10: site position of the model origin for the sandbox terrain
import { treppeBerechnen, mitTreppenLoechern, treppeKoerper, neueTreppe, STANDARD_BREITE_M } from "@core/lib/bauteil/treppe.js"; // 108-06: stairs as elements, derived slab openings
import { istUTreppe, TREPPE_U } from "@core/lib/bauteil/treppeU.js"; // 115-13: two-flight stair with landing (3D, stair tool)
import { istWTreppe, TREPPE_W } from "@core/lib/bauteil/treppeW.js"; // 115-13 part 2: winder stair
import { treppenBezug } from "@core/lib/bauteil/treppeRegeln.js"; // 124-39: the floor a stair stands on
import { gelaenderLinien, gelaenderStaebe, gelaenderPfosten, wandHandlaufLinien, handlaufMaterial, STAB_M, FLACHSTAHL_M, HANDLAUF_ROHR_M, GELAENDER_EINZUG_M, HANDLAUF_WANDABSTAND_M, RUNDSTAB_M, RUNDPFOSTEN_M,
  PFOSTEN_FLACHSTAHL_M, PFOSTEN_PLATTE_M, PLATTE_MITTE_UNTER_M, SEITLICH_ABSTAND_M, SEITLICH_UNTERGURT_M } from "@core/lib/bauteil/treppeGelaender.js"; // 115-13 part 2: railings; Musterhaus 06.12.2026: flat steel, wall handrail; evening: round stainless bars, handrail look; 08.12.: side-mounted posts with plates
import { treppeErgebnis, treppePrismen } from "@core/lib/plan/treppePlan.js";
import { treppenKoerperGeo } from "@designer/lib/treppenKoerperGeo.js"; // review 06.12.2026: every stair body with walking-surface group
import { GAUBE_WANDPFOSTEN_AB_M, gaubenEinzelfenster, gaubeBerechnen, gaubenDreiecke, neueGaube, GAUBE_STANDARD, gaubeGrenzen, gaubenHuellOeffnungen, gaubeBuendig, gaubenAutoTeilung } from "@core/lib/bauteil/gauben.js"; // 108-13: dormers on the global roof; 2.3: flush, limits, knee-wall openings
import { vordachBerechnen, quaderDreiecke, neuesVordach, VORDACH_STANDARD } from "@core/lib/bauteil/vordach.js"; // W-1118-29: canopies on a hull wall
// 2.8 (block 2): chimney element (W-1118-07), window-area proof (W-1118-26), underfloor heating (W-1118-12)
import { kaminElement, kaminPruefung } from "@core/lib/bauteil/kamin.js";
import { lichteHoehenJeGeschoss, geschosshoeheFuerLichteHoehe } from "@core/lib/bauteil/lichteGeschosshoehe.js"; // W-1118-27: clear height per storey
import { lichtschachtVon, lichtschachtKoerper, lichtschachtGrundriss as lichtschachtGrundriss3d, kellerfensterPruefung, LICHTSCHACHT_STANDARD, LICHTSCHACHT_ROSTE } from "@core/lib/bauteil/lichtschacht.js"; // W-1118-24: light well of a basement window
import { fensterFuerNachweis, fensterflaechenNachweis, aufenthaltsraumVon } from "@core/lib/bauteil/fensterNachweis.js";
import { hatFussbodenheizung } from "@core/lib/bauteil/fussbodenheizung.js";
import { mitGiebelProfilen, mitWandProfilen, eckfuellerAmDach } from "@core/lib/bauteil/giebel.js"; // 108-03: hull walls of the top storey up to the roof contour; drawn attic walls cut at the roof
import { SOLIDRELATIONEN_LEER, relationenVon, relationAnlegen, relationAktivSetzen, aktiveRelationenFuer, relationWirkt, istSeoCacheSchluessel } from "@core/lib/bauteil/seoRelationen.js"; // 107-10: stored solid relations (pure; seo.js loads lazily)
import { csgWarnungText } from "@core/lib/bauteil/csgWarnung.js";
import { BRILLEN, brilleVon, sichtbarUnter, zeigtStatus, STANDARD_BRILLE } from "@core/lib/plan/brillen.js";
import BrillenLeiste from "@designer/components/BrillenLeiste";
// 23.12.2026: the cost lens of the 3D view ("Kosten-Brille") — amounts from the document chain, laid over layers, lens and rules
import { KOSTEN_BRILLE, kostenText } from "@core/lib/plan/kostenDarstellung.js";
import KostenLegende from "@designer/components/KostenLegende";
import { netzSchluessel, netzSchluesselAusAuswahl } from "@designer/lib/kostenBrille.js";
import { kostenAnwenden, kostenAufraeumen, kostenSzeneZustand, kostenZuruecknehmen } from "@designer/lib/kostenBrille3d.js";
import { useKostenBrille } from "@designer/lib/useKostenBrille.js";
import FehlplanungHinweise from "@designer/components/FehlplanungHinweise";
import { planGrafik, vektorPlanPdf, schnittGrafik, plansatzPdf } from "@designer/lib/vektorPlan";
import { isoGrafik } from "@designer/lib/isoGrafik";
import { exposeBlatt, kostenstandFuerExpose } from "@designer/lib/exposeBlatt";
import { grobkostenAusBgf } from "@core/lib/massing/grobkosten";
import { dachBelegungAus, dachFlaecheM2 } from "@designer/lib/dachBelegung";
import { wohnungsFarbenAuf } from "@designer/lib/wohnungsFarben";
import { kollisionenTragwerkTga, kollisionenAuf } from "@designer/lib/kollisionTragwerkTga";
import { erledigteSchluessel } from "@designer/lib/kollisionStatus";
import { planSchluessel, planartAusLayer, planartInLayer, planartKopf, PLANART_VORGABE } from "@core/lib/plan/planart.js"; // 115-10 (D-115-42): plan type per plan
import { objektFreigeben } from "@core/lib/threeFreigeben";
// 106-01: one ray pick and one highlighter for every viewer (hover, click, later VR controllers).
import { identitaetAus, pickDrossel, zeigerPick, zeigerArt, TIPP_TOLERANZ_PX, strahlPick, sichtbareZiele, weltNormale } from "@core/lib/zeigen/strahlPick.js";
import { zweiFingerGeste } from "@core/lib/zeigen/zweiFinger.js";
import { useZeigerArt, TABLETT_PLATZ } from "@core/lib/zeigen/useZeigerArt.js";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { useAuth } from "@core/lib/AuthContext";
import { protokollAnbinden } from "@core/lib/zeigen/aenderungsProtokollSpeicher.js";
import { ansichtAlsPng, xrZeigtGerade } from "@core/lib/zeigen/ansichtBild.js";
import { hervorhebung } from "@core/lib/zeigen/hervorheben.js";
import { ZEIGE_ZUSTAENDE, ZEIGE_CSS_RAND } from "@core/lib/zeigen/zustaende.js";
import { bauteilInfoAus, bauteilSchluessel, huellwandGuid } from "@designer/lib/bauteilInfo.js";
import { auswahlBefehleRegistrieren } from "@core/lib/zeigen/auswahlBefehle.js";
import { befehlsRegister, registerAnmelden } from "@core/lib/befehlsregister.js";
// 107-07: plan clicks go through the shared snap core first (no second snap mechanism), and duplicate knows typed "*n" / "/n"
// through the shared array core of the massing modeller.
import { fangIndex, fangPunkt, segmenteAusRingen, zeichenWinkel, QUELLE_URSPRUNG } from "@core/lib/objektfang.js";
import { useFangEinstellungen, FANG_LABEL } from "@core/lib/fangEinstellungen.js";
import FangGlyphe, { strahlEnden } from "@core/components/FangGlyphe";
import { reihenFaktoren, eingabeLesen } from "@core/lib/massing/massingModell.js";
// 106-03: change tools - proposal, check, preview in words and at the model, confirmation, origin, undo per step.
import { aenderungsBefehleRegistrieren } from "@core/lib/zeigen/aenderungsBefehle.js";
import PlanVorschau from "@core/components/zeigen/PlanVorschau.jsx";
import KiVermerkHinweis from "@core/components/zeigen/KiVermerkHinweis.jsx";
import KiVermerkPlan from "@core/components/zeigen/KiVermerkPlan.jsx";
import { aktuellenModellStandLaden, modellstandAusPdf } from "@core/lib/zeigen/planStandLaden.js";
import { dokumentAblegen } from "@core/lib/ablage";
import { planWahlText, passenderPlan, planPdfDateiname, pdfDataUrl } from "../lib/planAblage.js";
import { KENNUNG_FELDER, kiMarkierungen, modellStandUnbekannt, ungespeicherteFelder, vermerkNoetig } from "@core/lib/zeigen/planStand.js";
// 107-12: view state (saved views, structure display, options, rules) and the export derivation with time limit
import {
  ANSICHT_LEER, ANSICHT_MASSSTAEBE, EIGENE_KOMBINATION, MAX_AUSSCHNITTE, STANDARD_REGELN, RUECKFALL_VERMERK, ableitungFuerAusgabe, rueckfallAnzahl, ausschnitteWiederherstellen,
  ebenenSichtbarkeit, optionenOhneStandard, strukturAufMeshAnwenden, ansichtLayerNormalisieren, ausschnittGleich, ausschnittNormalisieren,
  ebenenAnwenden, naechsteAusschnittId, optionenFuer, tragendVon, wandFunktionen, darstellungsWerte, dreiDElementDarstellung, regelnKlonen,
} from "@core/lib/plan/ansichtszustand.js";
import { detailgradFuer } from "@core/lib/plan/massstab.js";
import { vorschlagSpeicher } from "@core/lib/zeigen/vorschlagSpeicher.js";
import { bauteilImModell, naechsteFreieIdx, transformZentrum } from "@core/lib/zeigen/aenderungen.js";
import { punkteHinzu, wandAmPunkt, tuerLage } from "@core/lib/zeigen/anlegen.js"; // 261111-zs1: pointing points and door snapping
import ZeigePunktePlan, { ZeigenSchnellKnoepfe } from "@designer/components/ZeigePunktePlan.jsx";
import { geisterMatrix, geisterKlon, schnittMarke, geisterEntsorgen } from "@core/lib/zeigen/geisterVorschau.js";
import { umrissLinie } from "@core/lib/zeigen/hervorheben.js";
import { AenderungsFeld } from "@core/components/zeigen/AenderungsVorschau.jsx";
/** 106-09: notes and conflicts of the sync between devices - loaded only when there is something to show. */
const AbgleichHinweise = React.lazy(() => import("@core/components/abgleich/AbgleichHinweise.jsx"));
// 107-12: the view-parameter block of the navigator, lazy so the studio chunk does not grow
const AnsichtOptionen = React.lazy(() => import("@designer/components/AnsichtOptionen.jsx"));
// 115-13: inspector rows of a stair (type choice with preview, U stair fields) — lazy, the designer chunk is the largest of the build
const TreppeInspektor = React.lazy(() => import("@designer/components/TreppeInspektor.jsx"));
const PlanVorschauDialog = React.lazy(() => import("@designer/components/PlanVorschauDialog.jsx")); // 115-10: preview before every plan output
// 115-13 review 20.11. (finding 7): the lazily loaded stair rows get their own boundary — a chunk that fails to load (deploy, offline)
// shows a hint in place of the rows; the inspector frame (title, "Löschen") and the studio keep working
import { TeilFehlergrenze } from "@core/components/ModulFehlergrenze";
// 106-05: speech and typed sentences at the model (grammar first, model fallback, confirmation only by the person).
import SprechFeld from "@core/components/zeigen/SprechFeld.jsx";
// 106-08: "In VR ansehen" (only with a WebXR device; the session code loads on demand)
import { drehungFehlt, modellZuGeo, passpunkteAus } from "@core/lib/zeigen/xrPasspunkte.js";
import { blickTicket } from "@ifc/lib/ticketBcf.js";
import XrKnopf from "@core/components/zeigen/XrKnopf.jsx";
// 261110-mzj step A: the same pointer-anchored pan / orbit / wheel zoom and walk mode as the IFC viewer
import { kameraSteuerung } from "@core/lib/zeigen/kameraSteuerung.js";
import { LAUF_STUFEN, LAUF_STUFE_VORGABE, parallelHoehe } from "@core/lib/zeigen/kameraNavigation.js";
import LaufModusHinweis from "@core/components/zeigen/LaufModusHinweis.jsx";
// 261110-mzl: the "3D-Fenster" bar (walk through, fit, picture, style) at the top of the 3D view
import DreiDLeiste from "@core/components/zeigen/DreiDLeiste.jsx";
// 261110-vf3 (step D): one section plane in the 3D view — horizontal or vertical, position by slider
import { schnittEbene, SCHNITT_AUS } from "@core/lib/zeigen/schnittEbene.js";
import { eingabeBefehlRegistrieren } from "@core/lib/zeigen/eingabe.js";
import { bibliothekLaden } from "@core/lib/zeigen/befehlsBibliothekLaden.js";
import { personName } from "@core/lib/zeigen/aenderungsProtokoll.js";
import { ANSICHT_GRUNDRISS, ansichtAusKamera } from "@core/lib/zeigen/ansichtRichtung.js";
import { pruefeAttributeVorUebernahme } from "@ifc/lib/mengenAttributPruefung.js";
import { starteSteuerungsBruecke } from "@core/lib/steuerungsBruecke.js";
import { bimBauteil, bimPerGuid, bimModellUebersicht, bimAuswahlKontext } from "@designer/lib/auswahlBim.js";
// 104-06: floor plan as DXF R12 (own writer, no dependency).
import { grundrissDxfDaten, dxfDatei, dxfDateiname, DXF_MIME } from "@designer/lib/dxfPlaene";
import { ansichtDrehung, blattDrehungWirksam, drehePunktZurueck, drehungWeiter } from "@core/lib/plan/planDrehung.js"; // 115-04: plan rotation (screen) and sheet orientation (PDF / DXF)
import { dateiAnbieten } from "@core/lib/tabellenExport";
import { planWunschZiel } from "@designer/lib/planWunsch.js"; // page "Pläne": a sheet asked for by link
import { ausschnittBlaetter } from "@designer/lib/modellBlaetter.js"; // saved 2D views, named in the package as not included
import { fehlplanungPruefen } from "@core/lib/bauteil/pruefregeln.js";
// 107-04: sizes, host and height anchor of an opening come from this one file (3D hole, plan symbol, room module and IFC read the same numbers);
// the click in the plan and the click on a wall face in 3D create the record through the same function (neueOeffnung).
import { oeffnungsMasse, oeffnungMitte_m, oeffnungPasst, lochImWand, ankerFuerWand, wirtVon, neueOeffnung, wandPunkt, rechteckAufWand, deckenLochRechteck, durchbruchImWirt, durchbruchTiefe, lochInDecke, lochUeberlappt, istOeffnungOhneFuellung, BRUESTUNG_BEZUEGE, DURCHBRUCH_TIEFE_OHNE_WIRT_M } from "@core/lib/bauteil/oeffnungen.js";
import { festverglasungUnten, ABSTURZ_NORM, verglasungVon, VERGLASUNG_STANDARD, MAX_U_GLAS } from "@core/lib/bauteil/verglasung.js"; // 124-10: fixed lower glazing; 124-11: glazing values
import { EN as EN_BEFUNDE_124 } from "@core/lib/i18nTeile/befunde-124.js"; // 124-10: lazy part of phase 124 (entry chunk budget)
import { bitApi } from "@core/api/bitApi";
import { useElevationGrid } from "@designer/lib/useElevationGrid";
import { useOsmBuildings } from "@designer/lib/useOsmBuildings";
import { useOsmEnvironment } from "@designer/lib/useOsmEnvironment";
import { ebenenListe, ebeneKlemmen, ebenenGrenzen, ebeneName, untergeschosseAnzahl, huellwandDaten, MAX_UNTERGESCHOSSE } from "@core/lib/bauteil/ebenen.js"; // 107-13: storey levels incl. basements
// 107-11: the ONE room detection (click and proposal per storey), measuring rule, net area, DIN 277 group; English texts of this plan
import { raumBeiKlick, raeumeAusWaenden, zoneAusVorschlag, vorschlagVorhanden, meldungText, nettoFlaeche_m2, messregelVon, din277Gruppe, din277Flaechen, DIN277_ZU_NUTZUNG } from "@core/lib/bauteil/raeume.js";
import { EN as EN_RAEUME_10711 } from "@core/lib/i18nTeile/raeume-107-11.js";
import { EN as EN_ANSICHT_10712 } from "@core/lib/i18nTeile/ansicht-107-12.js"; // 107-12: lazy part like 107-11 (entry chunk budget)
import { EN as EN_UEB_55 } from "@core/lib/i18nTeile/ueberschreibung-55.js"; // 55-01: graphic rules editor / presets
import { EN as EN_GRUNDRISS } from "@core/lib/i18nTeile/grundriss-bedienung.js"; // lazy part like efh-108.js
import { EN as EN_EFH_108 } from "@core/lib/i18nTeile/efh-108.js"; // 108-01: lazy part of phase 108 (entry chunk budget)
import { EN as EN_TREPPE_11513 } from "@core/lib/i18nTeile/treppe-115-13.js"; // 108-07: stair type names of the stair tool
import { EN as EN_TREPPE_11513B } from "@core/lib/i18nTeile/treppe-115-13b.js"; // 108-07 / 115-13 part 2: stair tool, winder stair
import { createBuildingModel, footprintToMeters, flaecheImModellrahmen, modelBBox, aufbautenListe, compositeById, WINDOW_TYPES, windowTypeById, DOOR_TYPES, doorTypeById, openingTypeById, DEFAULT_FOOTPRINT } from "@core/lib/buildingModel";
import { Link } from "react-router-dom";
import { Sketch } from "@sketch/lib/sketchModel.js";
import { runSolve } from "@sketch/lib/solveCore.js";
import SketchGeometry from "@sketch/components/SketchGeometry.jsx";
import SketchEditOverlay from "./SketchEditOverlay.jsx";
import { autoEnvOpenings, regelfensterAn, entranceOpening, ENTRANCE_DEFAULT, ENTRANCE_START, eingangWirksam, eigeneEgTuer, kantenWahl, kanteSetzen } from "@designer/lib/autoOpenings"; // 108-01: entrance in effect (D-EFH-04); 108-04: edge switch
import { huellOeffnungenListe, pfostenListe } from "@core/lib/bauteil/huellOeffnungen.js"; // 108-04: all hull openings as one resolved list
import { loadBimModel, saveBimModel, bimModelNachschreiben, bimModelStandPruefen, aufFremdenStand, aufBimModelAenderung, feldSperren, feldFreigeben, feldGesperrt, felderZurueckgehalten, storeGehoertZu } from "@core/lib/useBimModelSync";
// 115-05a (D-115-50): stand protection — a clean tab reloads a foreign state, a tab with own changes merges with the full base,
// nothing is written before the own project is loaded, a pending change is flushed on a project switch
import { studioSauber, standEntscheiden } from "@core/lib/abgleich/standEntscheidung.js";
import { nachschreibenMitHinweis } from "@designer/lib/nachschreibenHinweis.js";
import { IDX_LISTEN } from "@core/lib/abgleich/idxListen.js";
import { studioWerteAusDatensatz, studioPatch } from "@designer/lib/studioLaden.js";
// 115-05c (D-115-12): the draft of the model and the studio's part in it - loaded lazily (size budget of this chunk)
const entwurfModul = () => import("@core/lib/entwurf/entwurfStand.js");
void import("@core/lib/i18nTeile/entwurf-115-05.js").then((m) => englischErgaenzen(m.EN)).catch(() => { /* German stays */ });
const studioEntwurfModul = () => import("@designer/lib/studioEntwurf.js");
// fetched as soon as the designer's chunk is there (not only when the studio loads a project): the load of a model waits for the draft
// module and the person - without the head start the model came on screen later than before 115-05c
if (typeof window !== "undefined") void Promise.all([entwurfModul().then((E) => E.benutzerBereit()), studioEntwurfModul()]).catch(() => { /* loaded again on use */ });
import { EN as EN_STANDSCHUTZ } from "@core/lib/i18nTeile/standschutz-115-05.js"; // lazy part (entry chunk budget)
import { toast } from "sonner";
// 106-09: changes of other devices (three-way per element, conflicts with both versions, note with origin)
import { abgleichStand, abgleichZeigen } from "@core/lib/abgleich/abgleichStand";
import { ELEMENT_FELDER, STUDIO_WERTE, feldName, fremdeElementeAbgleichen, konfliktZeilen, konfliktAufloesen, aenderungsZeilen, vorschlaegeNeuPruefen, neueKollisionenUmnummern, elementDiff } from "@core/lib/abgleich/modellAbgleich";
import { gleichWert } from "@core/lib/abgleich/dreiWege";
import BimPlan2D from "@designer/components/BimPlan2D";
import { usePlanHoehe } from "@designer/lib/usePlanHoehe";
import { exportIFC, WARNART_GESCHOSS, WARNART_DURCHBRUCH, WARNART_MASSING, WARNART_VERSCHNEIDUNG, WARNART_DACH, WARNART_SEO } from "@designer/lib/ifcExport";
import { useBuildingProgram, buildingProgram, fmtLen, programMetrics } from "@core/lib/useBuildingProgram";
import { werkstattBauteile } from "@core/lib/werkstattBauteile";
import { istGeneriert } from "@designer/lib/apartments";
import { istWerkstattZone } from "@designer/lib/tesselierung";
import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";

// 107-11: English texts of the room plan, merged once when this chunk loads (not on the start path)
englischErgaenzen(EN_RAEUME_10711);
englischErgaenzen(EN_ANSICHT_10712);
englischErgaenzen(EN_UEB_55);
englischErgaenzen(EN_DATEN_SYNC); // fix/projekt-daten-sync: hull counts in the status bar
englischErgaenzen(EN_EFH_108);
englischErgaenzen(EN_TREPPE_11513);
englischErgaenzen(EN_TREPPE_11513B);
englischErgaenzen(EN_GRUNDRISS); // Grundriss-Bedienung part 1: hints of the wall-end drag, snap names, selection
englischErgaenzen(EN_BEFUNDE_124); // 124-10: floor-to-ceiling window with fixed lower glazing
englischErgaenzen(EN_STANDSCHUTZ); // 115-05a: labels of the lists merged live, notes of the stand protection
englischErgaenzen(EN_SCHNITTLINIE_11508); // 115-08: section position (reset button)

// 107-01: effective wall thickness, reference-line offset and corner fillers come from @core
// (bauteil/referenz.js: wandDicke_m, wandGeometrie, eckfueller) — one derivation for 3D, plan, PDF and IFC.

// 107-11 (D-BK-13): the room detection of the zone tool (detectRoom, raySegT, polyAreaXZ) moved unchanged to
// @core/lib/bauteil/raeume.js (raumErkennen / raumBeiKlick) and gained the proposal of all rooms of a storey (raeumeAusWaenden).

// Projiziert Punkt p auf Segment a-b. Liefert {t (0..1), dist, len}.
function projectPointToSeg(p, a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / len;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + dx * len * t, pz = a.z + dz * len * t;
  return { t, len, dist: Math.hypot(p.x - px, p.z - pz) };
}

// Verglasung/Türblatt + Sprossen für einen Öffnungstyp, lokal in der Wandebene.
// Wand-Local-Frame: X=Länge, Y=Höhe, Z=Dicke. kind: "window" | "door".
function buildGlazing(type, u, glassMat, frameMat, kind, leafMat) {
  const g = new THREE.Group();
  const { w, h, sill, cols, rows } = type;
  const x0 = u - w / 2, y0 = sill;
  // Füllung: Türblatt (massiv) bei Türen ohne Glas, sonst Glas
  const fill = (kind === "door" && !type.glass) ? leafMat : glassMat;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), fill);
  panel.position.set(u, sill + h / 2, 0);
  g.add(panel);
  const bar = 0.05; // Sprossenbreite
  // Rahmen + vertikale Sprossen
  for (let c = 0; c <= cols; c++) {
    const x = x0 + (w / cols) * c;
    const m = new THREE.Mesh(new THREE.BoxGeometry(bar, h, 0.12), frameMat);
    m.position.set(x, sill + h / 2, 0); g.add(m);
  }
  // horizontale Sprossen
  for (let r = 0; r <= rows; r++) {
    const y = y0 + (h / rows) * r;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w + bar, bar, 0.12), frameMat);
    m.position.set(u, y, 0); g.add(m);
  }
  // 124-10: transom of the fixed lower glazing at the fall-protection height (type.riegel_m in m above the opening bottom, from
  // festverglasungUnten); a stronger profile than a glazing bar, so the elevation (orthographic 3D) shows it as the frame line
  if (Number.isFinite(type.riegel_m)) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w + bar, bar * 1.6, 0.14), frameMat);
    m.position.set(u, y0 + type.riegel_m, 0); m.userData.teil = "riegel"; g.add(m);
  }
  // Musterhaus 15.12.2026: casement posts of the record (type.pfosten_m, m from the opening start), as strong as the transom
  for (const p of Array.isArray(type.pfosten_m) ? type.pfosten_m : []) {
    // Musterhaus 23.12.2026: a post as wide as a wall piece (type.pfosten_breite_m) is masonry between two windows, not a frame bar
    const wand = Number(type.pfosten_breite_m) >= GAUBE_WANDPFOSTEN_AB_M;
    const m = new THREE.Mesh(new THREE.BoxGeometry(wand ? Number(type.pfosten_breite_m) : bar * 1.6, h, wand ? 0.3 : 0.14), wand && type.pfosten_mat ? type.pfosten_mat : frameMat);
    m.position.set(x0 + p, sill + h / 2, 0); m.userData.teil = "pfosten"; g.add(m);
  }
  return g;
}

/** German decimal with two places for a height or volume ("312,67"); "—" without a number. */
const koteZahl = (/** @type {number|null|undefined} */ v) => (Number.isFinite(v) ? Number(v).toFixed(2).replace(".", ",") : "—");

// Setzt die Sichtbarkeit aller getaggten Meshes anhand der Ebenen-Liste.
function applyLayerVisibility(t, layers) {
  if (!t) return;
  bauzustandZuruecknehmen(t);
  const vis = Object.fromEntries((layers || []).map((l) => [l.id, l.visible]));
  [t.terrainGroup, t.buildingGroup, t.contextGroup, t.customGroup].forEach((g) => {
    g?.children.forEach((m) => {
      const id = m.userData?.layer;
      if (id && id in vis) m.visible = vis[id];
    });
  });
  // 115-11: the furniture group lives beside the four groups (its own lazy rebuild); one switch for the whole group
  if (t.moebelGruppe && "moebel" in vis) t.moebelGruppe.visible = vis.moebel;
  kostenZuruecknehmen(t); // the cost lens comes off first: applyBrille3d restores materials and would dispose the lens's copies
  applyBrille3d(t); // the lens of the 3D view hides on top of the layers (and repaints), see there
  applyBauzustand3d(t); // Plan 2030 A4: the date hides on top of both
  // 23.12.2026: the cost lens paints what layers, lens, graphic rules AND the construction date left visible (t.kosten3d; absent =
  // off). After the date filter, so an element not built yet counts as hidden in the legend: the classes then sum what stands.
  kostenAnwenden(t);
}

/** Shows again what the construction-state filter hid (glazing groups carry no layer of their own, so the layer pass would not). */
function bauzustandZuruecknehmen(/** @type {any} */ t) {
  for (const g of [t.buildingGroup, t.customGroup]) g?.children.forEach((/** @type {any} */ m) => { if (m.userData.bauzustandAus) { m.visible = true; delete m.userData.bauzustandAus; } });
  if (t.moebelGruppe?.userData.bauzustandAus) { t.moebelGruppe.visible = true; delete t.moebelGruppe.userData.bauzustandAus; }
}

/**
 * Plan 2030 A4: hides every element that is not under construction or finished at the chosen date, plus rooms and furniture.
 * In: t.bauzustand = {sichtbar: Set<string>, guidVon} or null (no filter). Out: nothing; changes `visible`.
 */
function applyBauzustand3d(/** @type {any} */ t) {
  const b = t.bauzustand;
  if (!b) return;
  for (const g of [t.buildingGroup, t.customGroup]) g?.children.forEach((/** @type {any} */ m) => {
    if (!m.visible) return;
    let ud = m.userData?.kind ? m.userData : null;
    if (!ud) m.traverse((/** @type {any} */ c) => { if (!ud && c.userData?.kind) ud = c.userData; });
    const k = schluesselAusMesh(ud, b.guidVon);
    if (!k || !b.sichtbar.has(k)) { m.visible = false; m.userData.bauzustandAus = true; }
  });
  if (t.moebelGruppe?.visible) { t.moebelGruppe.visible = false; t.moebelGruppe.userData.bauzustandAus = true; }
}

/**
 * Dispose rule-outline helpers previously attached for graphic rules (55-01).
 * @param {THREE.Object3D} m
 */
function regelKonturEntfernen(m) {
  const alt = m.userData?.regelKontur;
  if (!alt) return;
  m.remove(alt);
  alt.geometry?.dispose?.();
  alt.material?.dispose?.();
  delete m.userData.regelKontur;
}

/**
 * 261110-vf2 + 55-01: the lens ("Brille") and graphic rules in 3D — same register as plan/section
 * (`dreiDElementDarstellung` = dreiDDarstellung + rules, ONE engine). Per top-level element of the hull and of the drawn
 * elements: hidden, faded, emphasised, rule-painted or untouched. An element without a decided status is never hidden by
 * the lens (D-BW-03); rules may still paint it when "Grafische Regeln" is on. The hull has ONE status (`hull-wall`);
 * drawn elements carry `userData.status` / `userData.regelWerte`.
 * Runs at the end of applyLayerVisibility: a layer that is off stays off; the lens only hides more.
 * A repainted mesh gets a CLONE of its material (materials are shared and cached); the original is kept on the mesh and
 * put back when the lens/rules change. Clones are disposed when replaced. Form (FARB-01): a matching rule with kontur/strich
 * gets a solid EdgesGeometry helper in the kontur colour [ASSUMED solid in 3D; dash pattern in 55-03].
 * In:  t.brille3d = {brille, huelleStatus, regeln?} (set by the lens effect; absent = no lens). Out: nothing; changes meshes.
 */
function applyBrille3d(t) {
  const b = t?.brille3d;
  if (!b) return;
  for (const g of [t.buildingGroup, t.customGroup]) {
    g?.children.forEach((m) => {
      const status = m.userData?.status ?? (g === t.buildingGroup ? b.huelleStatus : null);
      const werte = m.userData?.regelWerte
        ? { ...m.userData.regelWerte, status: m.userData.regelWerte.status ?? status }
        : { status, tragend: m.userData?.tragend, feuerwiderstand: m.userData?.feuerwiderstand ?? null, bauteil_typ: m.userData?.bauteil_typ ?? null, material: m.userData?.material ?? null };
      const d = dreiDElementDarstellung(b.brille, werte, b.regeln);
      if (!d.sichtbar) m.visible = false;
      m.userData.brilleSicht = d.sicht; // read by the test hook
      m.userData.brilleRegel = d.regel; // index of the matching graphic rule, or undefined
      regelKonturEntfernen(m);
      const brauchtFarbe = !!(d.farbe || (d.deckkraft < 1));
      m.traverse((x) => {
        if (!x.isMesh) return;
        if (x.userData.brilleOriginal) {
          x.material.dispose?.();
          x.material = x.userData.brilleOriginal;
          delete x.userData.brilleOriginal;
        }
        if (!d.sichtbar || !brauchtFarbe) return;
        if (Array.isArray(x.material) || typeof x.material?.clone !== "function") return;
        const klon = x.material.clone();
        if (d.farbe && klon.color) { klon.color.set(d.farbe); if ("map" in klon) klon.map = null; }
        if (d.deckkraft < 1) { klon.transparent = true; klon.opacity = d.deckkraft; klon.depthWrite = false; }
        x.userData.brilleOriginal = x.material;
        x.material = klon;
      });
      // FARB-01 form in 3D: outline helper when the rule names a kontur or strich [ASSUMED solid EdgesGeometry; dash in 55-03]
      if (d.sichtbar && (d.kontur || d.strich)) {
        let geoMesh = m.isMesh && m.geometry ? m : null;
        if (!geoMesh) m.traverse((x) => { if (!geoMesh && x.isMesh && x.geometry) geoMesh = x; });
        if (geoMesh?.geometry) {
          try {
            const edges = new THREE.EdgesGeometry(geoMesh.geometry);
            const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: d.kontur || "#542508", depthTest: true }));
            line.userData.zeigeHilfe = true;
            line.userData.regelKontur = true;
            geoMesh.add(line);
            m.userData.regelKontur = line;
          } catch { /* geometry without edges — skip form helper */ }
        }
      }
    });
  }
}

// Sichtbare Markierungs-Aura für die 3D-Auswahl: emissive Färbung nur dort, wo ein
// Mesh ein eigenes Material hat, plus pulsierende Kontur (EdgesGeometry) für ALLE
// Treffer — auch Hüllwand/Geschossdecke/Verglasung, die sich ein Material teilen
// und deshalb nicht gefärbt werden dürfen. Mehrfachauswahl (Marquee) wird mitgeführt.
// 106-01: the selection is drawn in the 'auswahl' look of the state table (blue, solid outline), so
// it differs from the hover state 'fokus' (teal, dotted outline) in hue AND form. (Before: both teal.)
// The 2D plan (BimPlan2D) still draws its selection teal [open: unify with the 3D view].
const AURA_COLOR = parseInt(ZEIGE_ZUSTAENDE.auswahl.hex.slice(1), 16);
// Emissive fill of a selected mesh: the selection blue at 72 % [ASSUMED]: strong enough to read, weak enough to keep shading.
const AUSWAHL_EMISSIV = new THREE.Color(ZEIGE_ZUSTAENDE.auswahl.hex).multiplyScalar(0.72).getHex();

/** Pointer travel (px) below which hover does not pick again [ASSUMED]: sub-pixel jitter picks the same element. */
const HOVER_MIN_PX = 2;
/** Pause (ms) after the last wheel tick before hover looks again [ASSUMED]. */
const WHEEL_PAUSE_MS = 180;

// Kinds mit eigenem Material je Mesh — nur dort ist emissive gefahrlos.
// W-1118-28: editor of the exposé layer, loaded when it is opened; the empty layer (a stable object for useFachlayer)
const ExposePanel = React.lazy(() => import("@designer/components/ExposePanel.jsx"));
const EXPOSE_LEER = Object.freeze({});
/** W-1118-23: empty terrain point layer (`gelaende_layer`, a stable object for useFachlayer). */
const GELAENDE_LEER = Object.freeze({ punkte: [] });
const EMISSIVE_KINDS = new Set(["wall", "column", "zone", "cslab", "croof", "stair", "gaube", "vordach"]);

/** Layer a selection type lives on (a locked layer refuses the selection, by mouse and by command). */
const EBENE_VON_TYP = { wall: "walls", zone: "zones", slab: "shell", roof: "attika", hullwall: "shell", autowin: "openings", opening: "openings", column: "columns" };

// Trifft die Auswahl (Objekt aus setSelected bzw. ein multiSel-Eintrag) dieses Mesh?
function auraMatches(m, sel) {
  if (!sel) return false;
  const u = m.userData || {};
  switch (sel.type) {
    case "wall": return u.kind === "wall" && u.id === sel.index;
    case "column": return u.kind === "column" && u.id === sel.index;
    case "opening": return (u.kind === "window" || u.kind === "door") && u.scope !== "auto" && u.id === sel.index;
    case "zone": return u.kind === "zone" && u.id === sel.index;
    case "slab": return u.kind === "cslab" && u.id === sel.index;
    case "roof": return u.kind === "croof" && u.id === sel.index;
    case "stair": return u.kind === "stair" && u.id === sel.index; // 108-06
    case "gaube": return u.kind === "gaube" && u.id === sel.index; // 108-13
    case "vordach": return u.kind === "vordach" && u.id === sel.index; // W-1118-29
    case "hullwall": return u.kind === "wallShell" && (u.level ?? 0) === sel.level && (u.edge ?? 0) === sel.edge;
    case "autowin": return u.kind === sel.kind && u.scope === "auto" && (u.level ?? 0) === sel.level && (u.edge ?? 0) === sel.edge;
    default: return false;
  }
}

function applyPickHighlight(t, selected, multi) {
  if (!t?.customGroup) return;
  // 106-01: the hover tint lives on private material clones; give the originals back first,
  // otherwise the emissive written below would land on the clone and vanish with the hover.
  t.hoverLoeschen?.();
  // Alte Konturen restlos entfernen (Gruppen-Rebuilds leeren sie ohnehin mit).
  (t.auraList || []).forEach((line) => {
    line.parent?.remove(line);
    line.geometry?.dispose();
    line.material?.dispose();
  });
  t.auraList = [];
  const sels = multi && multi.length ? multi : selected ? [selected] : [];
  [t.customGroup, t.buildingGroup].forEach((g) => {
    g?.traverse((m) => {
      if (!m.isMesh) return;
      const isSel = sels.some((s) => auraMatches(m, s));
      if (m.material?.emissive && EMISSIVE_KINDS.has(m.userData?.kind)) {
        m.material.emissive.setHex(isSel ? AUSWAHL_EMISSIV : 0x000000);
      }
      if (isSel) {
        const line = new THREE.LineSegments(
          new THREE.EdgesGeometry(m.geometry),
          new THREE.LineBasicMaterial({ color: AURA_COLOR, transparent: true, opacity: 1, depthTest: false }),
        );
        line.renderOrder = 999;
        line.userData.zeigeHilfe = true; // 106-01: helper geometry, never a pick target
        line.userData.zeigeZustand = "auswahl";
        m.add(line); // erbt Position/Rotation des Meshes
        t.auraList.push(line);
      }
    });
  });
}

/**
 * 107-10: mesh of a pitched roof from the roof library (@core/lib/bauteil/dachGeometrie.js) — the faces the IFC export and the
 * solid relations read as well (until 107-10 three builders here drew the gable, hip and shed over the bounding box; the library
 * reproduces their faces, test seo-10710).
 * @param {import("@core/lib/bauteil/dachGeometrie.js").DachErgebnis} dach result of dachBerechnen (m)
 * @param {THREE.Material} material
 * @returns {THREE.Mesh}
 */
/** Lift / inset against z-fighting of coplanar faces in the 3D view, m. [ASSUMED] 1 mm: invisible at building scale, enough for the depth buffer. */
const Z_FIGHT_M = 0.001;

/**
 * Polygon moved inwards by `d` m (each vertex along the bisector of its two edge normals, miter). For the slab outline of the hull: the
 * slab is drawn shorter than the wall faces so slab and wall never share a plane. Degenerate input is returned as is.
 * @param {Array<{x: number, z: number}>} pts outline in m
 * @param {number} d inset in m
 * @returns {Array<{x: number, z: number}>}
 */
function polygonEinruecken(pts, d) {
  if (!Array.isArray(pts) || pts.length < 3 || !(d > 0)) return pts;
  const n = pts.length;
  let a2 = 0;
  for (let i = 0; i < n; i += 1) { const p = pts[i], q = pts[(i + 1) % n]; a2 += p.x * q.z - q.x * p.z; }
  const sgn = a2 >= 0 ? 1 : -1; // inward normal of edge (dx, dz) is sgn · (−dz, dx) for this winding
  return pts.map((p, i) => {
    const pr = pts[(i + n - 1) % n], nx = pts[(i + 1) % n];
    const e1 = { x: p.x - pr.x, z: p.z - pr.z }, e2 = { x: nx.x - p.x, z: nx.z - p.z };
    const l1 = Math.hypot(e1.x, e1.z) || 1, l2 = Math.hypot(e2.x, e2.z) || 1;
    const n1 = { x: (-e1.z / l1) * sgn, z: (e1.x / l1) * sgn }, n2 = { x: (-e2.z / l2) * sgn, z: (e2.x / l2) * sgn };
    const bx = n1.x + n2.x, bz = n1.z + n2.z, bl = Math.hypot(bx, bz);
    if (bl < 1e-9) return { x: p.x + n1.x * d, z: p.z + n1.z * d };
    const cos = (bx * n1.x + bz * n1.z) / bl; // miter length = d / cos(half angle)
    const k = d / Math.max(0.2, cos);
    return { x: p.x + (bx / bl) * k, z: p.z + (bz / bl) * k };
  });
}

function dachMesh(dach, material, giebelMaterial = null, ohneGiebel = false) {
  // 108-03 (user 08.11.2026: "die Giebelseiten sind nicht rot, sie sind Hauswand"): the vertical gable triangles are wall, not roof —
  // with `giebelMaterial` they become their own mesh in the facade material; `ohneGiebel` leaves them out entirely (the hull walls carry
  // the gable as a profile wall, mitGiebelProfilen); without either the old single mesh (drawn roofs, massing)
  const teile = giebelMaterial || ohneGiebel ? dach.flaechen.filter((f) => f.art !== "giebel") : dach.flaechen;
  if (ohneGiebel) giebelMaterial = null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(dachDreiecke(teile), 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  if (!giebelMaterial) return mesh;
  const giebel = dach.flaechen.filter((f) => f.art === "giebel");
  if (!giebel.length) return mesh;
  const grp = new THREE.Group();
  grp.add(mesh);
  const gg = new THREE.BufferGeometry();
  gg.setAttribute("position", new THREE.Float32BufferAttribute(dachDreiecke(giebel), 3));
  gg.computeVertexNormals();
  const gm = new THREE.Mesh(gg, giebelMaterial); gm.castShadow = true; gm.receiveShadow = true;
  gm.userData.teil = "giebel";
  grp.add(gm);
  return grp;
}

// Footprint-Polygon [{x,z}] zu extrudiertem Mesh (Höhe in m).
function extrudeFootprint(points, height, material) {
  const shape = new THREE.Shape();
  points.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2); // in XZ-Ebene legen, Höhe nach +Y
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/**
 * 107-03 (user decision 25.10.2026, naming of the reference line): the choices of a reference-line select, labelled by where the
 * LINE lies. The stored values stay (center / outside / inside / coreOutside / coreInside / coreCenter, old projects unchanged).
 * Drawn wall: "outside" = the body lies on the outer side of the line, so the line is on the INNER face of the whole layer stack;
 * "inside" = the other way round (107-01 summary, finding 1). Hull (`huelle_bezug`): "outside" = the footprint line is the
 * OUTER face of the hull wall, "inside" = the INNER face. The core values name the face of the core layer (the layer with the function
 * "kern", e.g. the concrete wall behind the insulation). The label texts go through `tz` (German source = key, EN in bauteilkern-107.js).
 * @param {(s: string) => string} tz translate function of the studio
 * @param {boolean} [huelle] true for the hull select (no core values; "outside"/"inside" mean the hull wall against the footprint line)
 * @returns {Array<[string, string, string]>} [stored value, label, tooltip]
 */
function bezugWahl(tz, huelle = false) {
  const linieInnen = [tz("Linie innen · Körper außen"), tz("Referenzlinie auf der Innenfläche des Schichtaufbaus, die Wand liegt auf der Außenseite der Linie")];
  const linieAussen = [tz("Linie außen · Körper innen"), tz("Referenzlinie auf der Außenfläche des Schichtaufbaus, die Wand liegt auf der Innenseite der Linie")];
  /** @type {Array<[string, string, string]>} */
  const wahl = [
    ["center", tz("Linie Mitte"), tz("Referenzlinie in der Mitte der Wand")],
    /** @type {[string, string, string]} */ (["outside", ...(huelle ? linieAussen : linieInnen)]),
    /** @type {[string, string, string]} */ (["inside", ...(huelle ? linieInnen : linieAussen)]),
  ];
  if (!huelle) wahl.push(
    ["coreOutside", tz("Kern außen"), tz("Referenzlinie auf der Außenfläche der Kernschicht")],
    ["coreInside", tz("Kern innen"), tz("Referenzlinie auf der Innenfläche der Kernschicht")],
    ["coreCenter", tz("Kern Mitte"), tz("Referenzlinie in der Mitte der Kernschicht")],
  );
  return wahl;
}

// Wand als Profil (Länge × Höhe) mit echten Öffnungen -> ExtrudeGeometry.
// Das ist die boolesche Subtraktion: die Löcher (openings:[{u,sill,width,height}])
// werden aus der Wand ausgeschnitten. thicknessOverride für Composite-Gesamtdicke.
function buildWallMeshWithHoles(w, material, openings, thicknessOverride, normalOffset) {
  const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
  const th = thicknessOverride || w.thickness || 0.3, H = w.height;
  // 107-01: normal and body offset from the one derivation (normalOffset = offset of one build-up layer)
  const g = wandGeometrie(w, { dicke_m: th });
  const nx = g.normale.x, nz = g.normale.z;
  const off = normalOffset != null ? normalOffset : g.versatz_m;
  const shape = new THREE.Shape();
  // 108-03: a hull wall under the roof (w.profil, bauteil/giebel.js) is its profile polygon in the wall plane; else the rectangle
  const prof = w.profil && Array.isArray(w.profil.punkte) && w.profil.punkte.length >= 3 ? w.profil : null;
  const Hp = prof ? prof.hoehe_max_m : H;
  // Musterhaus 06.12.2026: an opening that runs over the storey line (`bisOben` in the wall below, `abUnten` in the wall above) is a notch in
  // the outline instead of a hole — a hole keeps 2 cm to the edge (a Shape hole must not touch it), which left a 4 cm wall strip
  // across a stair window whose head lies above the next floor. Notches: [x0, x1, y] with y = the inner end of the cut.
  /** @type {Array<[number, number, number]>} */ const kerbenUnten = [];
  /** @type {Array<[number, number, number]>} */ const kerbenOben = [];
  (openings || []).forEach(({ u, sill, width, height, bisOben, abUnten }) => {
    if (!bisOben && !abUnten) return;
    const loch = lochImWand({ w: width, h: height, sill }, u, len, Hp, prof ? { profil: prof } : undefined);
    if (!loch) return;
    if (abUnten) kerbenUnten.push([loch.x0, loch.x1, loch.y1]); else kerbenOben.push([loch.x0, loch.x1, loch.y0]);
  });
  /** outline point list with the notches put into its horizontal bottom (y 0) and, for the plain rectangle, top (y H) edges */
  const mitKerben = (/** @type {Array<{x: number, y: number}>} */ pts) => {
    if (!kerbenUnten.length && !kerbenOben.length) return pts;
    /** @type {Array<{x: number, y: number}>} */ const aus = [];
    pts.forEach((a, i) => {
      aus.push(a);
      const b = pts[(i + 1) % pts.length];
      if (Math.abs(a.y - b.y) > 1e-6) return;
      const unten = Math.abs(a.y) < 1e-6, oben = !prof && Math.abs(a.y - H) < 1e-6;
      const k = unten ? kerbenUnten : oben ? kerbenOben : null;
      if (!k || !k.length) return;
      const vor = b.x > a.x;
      [...k].filter(([x0, x1]) => x0 > Math.min(a.x, b.x) + 1e-6 && x1 < Math.max(a.x, b.x) - 1e-6)
        .sort((m, n) => (vor ? m[0] - n[0] : n[0] - m[0]))
        .forEach(([x0, x1, y]) => {
          const [xa, xb] = vor ? [x0, x1] : [x1, x0];
          aus.push({ x: xa, y: a.y }, { x: xa, y }, { x: xb, y }, { x: xb, y: a.y });
        });
    });
    return aus;
  };
  const umriss = mitKerben(prof ? prof.punkte.map((p) => ({ x: p.x, y: p.y })) : [{ x: 0, y: 0 }, { x: len, y: 0 }, { x: len, y: H }, { x: 0, y: H }]);
  umriss.forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y))); shape.closePath();
  // 107-04: the hole of an opening has ONE rule (lochImWand: position kept in the wall like the IFC export, edge clearance at the sides and
  // 2 cm at bottom and top). An opening that does not fit is reported by the studio (oeffnungsProblemText), no longer clamped in silence.
  (openings || []).forEach(({ u, sill, width, height, rund, bisOben, abUnten }) => {
    if (bisOben || abUnten) return; // a notch of the outline, see above
    const loch = lochImWand({ w: width, h: height, sill }, u, len, Hp, prof ? { profil: prof } : undefined);
    if (!loch) return;
    const p = new THREE.Path();
    // a round penetration (core drilling) is a circle in the wall plane, everything else a rectangle
    if (rund) p.absarc((loch.x0 + loch.x1) / 2, (loch.y0 + loch.y1) / 2, Math.min(loch.x1 - loch.x0, loch.y1 - loch.y0) / 2, 0, Math.PI * 2, false);
    else { p.moveTo(loch.x0, loch.y0); p.lineTo(loch.x1, loch.y0); p.lineTo(loch.x1, loch.y1); p.lineTo(loch.x0, loch.y1); p.closePath(); }
    shape.holes.push(p);
  });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false });
  geo.translate(0, 0, -th / 2);
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true; m.receiveShadow = true;
  m.position.set(w.a.x + nx * off, w.elevation, w.a.z + nz * off);
  m.rotation.y = -Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x);
  return m;
}

/**
 * 107-04: a wall as its build-up layers — one body per layer, the holes of the openings cut through ALL layers (spec I.4 Cut-Opening-Bridge).
 * One function for the drawn wall and, new, the hull wall (before, the hull was ONE body coloured by layer 1 only). The layers run from layer 1
 * along −n starting at the +n side of the body, the same convention as the plan (BimPlan2D wallSkinBands). [ASSUMED] "+n side = layer 1 = outer
 * face": true for a drawn wall by convention, but for the hull of the standard footprint n points INTO the building (buildingModel.js), so layer 1
 * lies on the inside there — plan and 3D agree, the order for the hull is open (107-04 review, noted in the SUMMARY, not changed here).
 * @param {any} w wall: a, b, height (m), elevation (m, lower edge), thickness/composite/refLine or the stored fields of a drawn wall
 * @param {{skins: Array<{thickness: number, color: string}>}} comp build-up (thickness in mm)
 * @param {Array<{u: number, sill: number, width: number, height: number}>} ops holes in m
 * @param {THREE.Material|null} [aussen] assigned surface for layer 0; other layers keep the build-up colour
 * @returns {THREE.Mesh[]} one mesh per layer (userData is set by the caller)
 */
function buildSchichtWand(w, comp, ops, aussen = null) {
  const g = wandGeometrie(w);
  let cur = g.versatz_m + g.dicke_m / 2;
  return comp.skins.map((sk, i) => {
    const tk = sk.thickness / 1000; const mid = cur - tk / 2; cur -= tk;
    const mat = (i === 0 && aussen) || new THREE.MeshStandardMaterial({ color: new THREE.Color(sk.color), roughness: 0.9 });
    const m = buildWallMeshWithHoles(w, mat, ops, Math.max(0.01, tk), mid);
    // review 107-12: layer index and own material, so the structure display can hide this layer without "Wände verschneiden"
    m.userData.schicht = i; m.userData.eigenesMaterial = true;
    return m;
  });
}

/**
 * 107-09: mesh of an intersected solid (solidAbleitung.js): a clone of its local geometry (the result object keeps the original for the
 * plan cut), one material per layer group in the colours of the build-up, placed by translation (the solids are computed around the middle
 * of their bands, no rotation).
 * @param {{geometrie: THREE.BufferGeometry, platzierung: {ursprung: {x: number, y: number, z: number}, drehung_y?: number}}} vs solid entry (107-10: rotation about +y)
 * @param {{skins: Array<{color: string}>}|null} comp build-up
 * @param {THREE.Material|null} [einMaterial] one material for all layer groups (render mode), null = colours of the build-up
 * @param {THREE.Material|null} [aussen] assigned surface for group 0 only; ignored when einMaterial is set
 * @returns {THREE.Mesh}
 */
function solidMesh(vs, comp, einMaterial = null, aussen = null) {
  // one material (render mode: the facade preset) draws every layer group with it; else one material per layer (skin colour).
  // An assigned surface replaces only group 0 (the outer band, same index as buildSchichtWand).
  const mats = einMaterial || (comp?.skins || [{ color: "#94a3b8" }]).map((sk, i) => (i === 0 && aussen) || new THREE.MeshStandardMaterial({ color: new THREE.Color(sk.color), roughness: 0.9 }));
  const m = new THREE.Mesh(vs.geometrie.clone(), mats);
  if (!einMaterial && comp) m.userData.mitSchichtMaterial = true; // 107-12: one material per layer group (structure display can hide groups)
  m.castShadow = true; m.receiveShadow = true;
  m.position.set(vs.platzierung.ursprung.x, vs.platzierung.ursprung.y, vs.platzierung.ursprung.z);
  m.rotation.y = vs.platzierung.drehung_y || 0; // 107-10: wall solids of seo.js carry the wall direction (107-09 solids: 0)
  m.userData.verschnitten = true;
  return m;
}

/**
 * 107-12: structure display in 3D (the same rule as plan and PDF, schichtSichtbar) — review 107-12: on the material groups of an
 * intersected wall solid AND on the layer boxes / plain walls built without "Wände verschneiden" (userData.schicht, own material);
 * shared materials (render mode, hull walls without build-up) stay whole. Logic in @core (strukturAufMeshAnwenden, unit-tested).
 * @param {THREE.Object3D} m mesh with userData.schichtFunktionen / userData.tragend
 * @param {string} sd structure display
 */
function strukturAufMesh(m, sd) {
  strukturAufMeshAnwenden(/** @type {any} */ (m), sd);
}

/**
 * 107-12 review: prepares a wall mesh for the structure display (layer functions of the wall, load-bearing) and applies the current one.
 * @param {THREE.Object3D} m wall mesh (solid, layer box or plain body)
 * @param {any} w wall record
 * @param {boolean} tragend the wall is load-bearing
 * @param {string} sd current structure display
 */
function strukturVorbereiten(m, w, tragend, sd) {
  const u = /** @type {any} */ (m).userData;
  if (!u.mitSchichtMaterial && !u.eigenesMaterial) return;
  u.schichtFunktionen = wandFunktionen(w); u.tragend = tragend;
  strukturAufMesh(m, sd);
}

// Öffnungstyp (für buildGlazing) aus einer Regel-Öffnung mit expliziten Maßen.
/** Copy of an opening record without its host GUID: a copy that moves to a duplicated wall must not keep the GUID of the ORIGINAL wall (107-04 review). */
const ohneWirtGuid = (/** @type {any} */ o) => { const { wirt_guid: _weg, ...rest } = o; return rest; };
/**
 * 107-08: what a duplicate never takes along — the stored GUID (every copy gets its own GlobalId from its new _idx; spec IV "*5 → new
 * GUIDs") and the takeover note quelle_koerper (a copy is not part of the takeover, "Übernahme zurücknehmen" must not remove it).
 * @param {any} o element record
 * @returns {any} a shallow copy without guid / quelle_koerper
 */
const alsKopie = (/** @type {any} */ o) => { const { guid: _g, quelle_koerper: _q, ...rest } = o; return rest; };

// ---- 106-09 review: conflicts of the studio outlive one mount of it ----
// Radix tabs unmount the studio on a tab switch inside the designer, while the sync module (and the conflict card) stays.
// The resolvers therefore act on the studio that is mounted NOW (studioHalter), never on the closures of an unmounted
// one. When the studio unmounts with open conflicts, its own version of each conflicting field is kept here
// (studioMeinStand, conflict id → value); the next mount shows that version again (the card says "here: ...") and a
// decision made while no studio is mounted writes it directly.
/** @type {{current: {projectId: string, lokalWert: (k: string) => any, anwenden: (w: Record<string, any>) => void}|null}} */
const studioHalter = { current: null };
/** @type {Map<string, any>} */
const studioMeinStand = new Map();
/** Sources of the conflict cards the studio shows in its view (the page-wide card shows the others). */
const STUDIO_QUELLEN = Object.freeze(["bim", "programm", "modell"]);
/** Fields the studio's autosave writes (a held-back one turns "saved" into "waiting for a decision"). */
// 115-05c: + the attribute layer (a draft field like the envelope values; merged three ways, a conflict gets its card)
const STUDIO_SPEICHER_FELDER = Object.freeze([...Object.keys(ELEMENT_FELDER), ...Object.keys(STUDIO_WERTE), "bauteil_attribute_layer"]);
/** Layers the studio only shows (written elsewhere): they follow another device live, the field is not claimed. */
const STUDIO_LESE_LAYER = Object.freeze(["netz_layer", "statik_layer", "massing_layer", "sketch_layer", "bauaufnahme_layer"]);
/** 107-10 review: German names (i18n keys) of the roof forms of the roof library, for the IFC notes. */
const DACHFORM_NAME = Object.freeze(/** @type {Record<string, string>} */ ({ flach: "Flachdach", sattel: "Satteldach", walm: "Walmdach", pult: "Pultdach" }));

function autoOpeningType(o) {
  return o.kind === "door"
    ? { w: o.width, h: o.height, sill: 0, cols: 1, rows: 2, glass: false }
    : { w: o.width, h: o.height, sill: o.sill, cols: 2, rows: 2 };
}

/** 108-01: the old fixed height of plan, 3D view and side panels in px — the drawing area never gets smaller than this. */
const PLAN_MIN_HOEHE_PX = 520;

/**
 * 108-01 (9a): free height in px below the top of `el` inside its nearest scrolling ancestor (the work-area tab of the designer), else
 * inside the window; independent of the current scroll position. 8 px stay free at the bottom.
 * @param {HTMLElement} el
 * @returns {number} px (may be ≤ 0)
 */
function freieHoeheUnter(el) {
  let p = el.parentElement;
  while (p && p !== document.body && p !== document.documentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.clientHeight > 0) break;
    p = p.parentElement;
  }
  const oben = el.getBoundingClientRect().top;
  if (!p || p === document.body || p === document.documentElement) return Math.floor(window.innerHeight - (oben + window.scrollY) - 8);
  const r = p.getBoundingClientRect();
  return Math.floor(p.clientHeight - (oben - r.top + p.scrollTop) - 8);
}

/**
 * BIT-BIM-Studio (Welle B1): EIN 3D-Fenster, das Gelände + Entwurfsgebäude
 * gemeinsam und maßstäblich (1 Einheit = 1 m) aus einem gemeinsamen Modell zeigt.
 */
export default function BitBimStudio({ complexData, startAnsicht = null, planWunsch = null, onPlanWunschErledigt = null }) {
  const { project } = useProject();
  const { t: tz } = useI18n(); // 73-07: inspector rows for condition / Erfassungsgrad
  const { grid, offline: gelaendeOffline } = useElevationGrid(project?.location, 10, 0.2); // 200 m-Patch (≤100 Punkte = Open-Meteo-Limit)
  const osm = useOsmBuildings(project?.location, 350);
  const env = useOsmEnvironment(project?.location, 300);
  const [showContext, setShowContext] = useState(true);
  // ---- Render-Modus: anschauliche Echtzeit-Darstellung (Himmel, Sonne, Fassade, belebte Stadt) ----
  const [renderMode, setRenderMode] = useState(false);
  const [facadePreset, setFacadePreset] = useState("putz"); // Fassaden-Preset der Hüllwände
  const [sunHour, setSunHour] = useState(14); // Sonnenstand (Uhrzeit 0-24)
  const animRef = useRef([]); // bewegte Stadt-Objekte für den tick()-Loop: [{mesh,pts,cum,total,d,speed}]
  const mountRef = useRef(null);
  // 106-01 hover: refs only — no React render per frame, the overlay DOM is written directly.
  const hoverRef = useRef(/** @type {Record<string, any>|null} */ (null)); // identity under the pointer
  const hoverBoxRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const hoverTextRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const hoverZustandRef = useRef(/** @type {HTMLSpanElement|null} */ (null)); // overlay state line (words)
  const hoverSymbolRef = useRef(/** @type {HTMLSpanElement|null} */ (null)); // overlay swatch (colour AND outline form)
  // The 2D plan for the raster section export (was found by scraping divs for height 520 px).
  const planWrapRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  // Mutable three.js handle bag (scene, camera, groups, callbacks) — filled in the
  // mount effect, never a render dependency. Keys are open on purpose (87-09).
  const three = useRef(/** @type {Record<string, any>} */ ({}));
  const orbit = useRef(/** @type {Record<string, any>} */ ({ on: false, x: 0, y: 0, theta: 0.7, phi: 1.0, radius: 70 }));
  // 106-07: kind of the last pointer on the canvas and the two-finger steps seen (for the test hook)
  const zeigerArtRef = useRef(/** @type {"mouse"|"pen"|"touch"|null} */ (null));
  const gestenSummeRef = useRef({ schritte: 0, drehungRad: 0, faktor: 1 });
  // 106-07: tablet layout (finger or pen in use) and the right to change the model (rechte.js, module "modell")
  const { grob } = useZeigerArt();
  const zugriff = useZugriff();
  const darfAendern = zugriff.darf("modell", "voll");
  // 106-10: the name of the person who confirms a step goes into the change log (review workplace "Modellfreigabe")
  const { user } = useAuth();
  const autorRef = useRef(/** @type {string|null} */ (null));
  // review 106-10: the active office person (Nutzer & Rechte), not the local sign-in stand-in
  autorRef.current = personName(zugriff, user) || null;

  // Gemeinsame Quelle (Massing-Studio ↔ Gebäudemodell ↔ Kennzahlen): Footprint/Geschosse/Höhe/Einheit
  const bp = useBuildingProgram();
  const storeys = bp.storeys, setStoreysDirekt = (v) => bp.set({ storeys: v });
  // 107-13 (D-BK-20): basements on the levels −1 … −U (programme field `untergeschosse`, 0 … 3 [ASSUMED] in bauteil/ebenen.js); `storeys`
  // stays the count above ground. Every level choice below reads ebenenListe/ebeneKlemmen(model, …) instead of 0 … storeys − 1.
  const untergeschosse = untergeschosseAnzahl(bp.untergeschosse);
  const setUntergeschosseDirekt = (v) => bp.set({ untergeschosse: untergeschosseAnzahl(v) });
  const storeyHeight = bp.storeyHeight;
  // 107-02 (D-BK-05): optional storey table [{level, name, hoehe_m}] (programme field `geschosse`, null = one height for all storeys) and the
  // storey source `gs` that every elevation and wall height below is read through. The single height input sets ALL storeys.
  const geschosse = bp.geschosse || null;
  const gs = useMemo(() => geschosseAus({ geschosse, storeyHeight }), [geschosse, storeyHeight]);
  // 108-01 (9a): height of plan, 3D view and side panels = the free height below the studio header inside the scrolling work area of
  // the designer (measured, so the drawing ends at the visible edge), capped by usePlanHoehe (window height − 300 px) and never below
  // the old fixed 520 px — small windows (and the 1280 × 720 test default) keep today's size. Measuring instead of the window rule
  // alone: in the designer the chrome above and below the studio is about 550 px, the window rule would let the drawing (and points
  // clicked in it) run below the visible edge of the work area.
  const zeichenZeileRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const fensterHoehe = usePlanHoehe({ min: PLAN_MIN_HOEHE_PX });
  const [freieHoehe, setFreieHoehe] = useState(0);
  useEffect(() => {
    const zeile = zeichenZeileRef.current;
    if (!zeile) return undefined;
    const messen = () => setFreieHoehe(freieHoeheUnter(zeile));
    messen();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(messen);
    const kopf = zeile.previousElementSibling;
    if (ro && kopf) ro.observe(kopf); // the header wraps into more rows → the drawing starts lower
    window.addEventListener("resize", messen);
    return () => { ro?.disconnect(); window.removeEventListener("resize", messen); };
  }, []);
  // A 460 px drawing plus a compact toolbar fits before the full 520 px panel does.
  const kompakterPlan = freieHoehe >= 492 && freieHoehe < PLAN_MIN_HOEHE_PX + 28;
  const planHoehe = kompakterPlan ? freieHoehe : Math.max(PLAN_MIN_HOEHE_PX, Math.min(fensterHoehe, freieHoehe || PLAN_MIN_HOEHE_PX));
  useEffect(() => { three.current.groesseAnpassen?.(); }, [planHoehe]);
  // One writer for both studios (107-02 review fix): the number and the table rows can never disagree, and a storey that is not a table row yet
  // (the user raised the storey count after the table was made) gets a row instead of snapping back (see hoehen.js patchGeschosshoehe).
  const setStoreyHeightDirekt = (v) => bp.setAlleGeschosshoehen(v);
  /** Sets the height of ONE storey (m); the first call creates the table from storeys × storeyHeight. */
  const setGeschossHoeheDirekt = (level, v) => bp.setGeschosshoehe(level, v);
  const unit = bp.unit || "m", setUnit = (u) => bp.set({ unit: u });
  const [view, setView] = useState("3d"); // 3d | grundriss | schnitt
  // 97-03: lens per view (plan, section), remembered per viewer in the browser — a view setting,
  // never part of the model. Storage may be blocked (private window): then the input lens.
  const [brillen, setBrillen] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem("bit.brillen") || "{}") || {}; } catch { return {}; }
  });
  const brilleId = brillen[view] || STANDARD_BRILLE;
  const swPlan = !!brillen.sw; // 97-04b: S/W variant of the permit lens (same storage entry)
  const setSwPlan = (v) => setBrillen((alt) => {
    const neu = { ...alt, sw: v };
    try { window.localStorage.setItem("bit.brillen", JSON.stringify(neu)); } catch { /* storage blocked: keep in memory */ }
    return neu;
  });
  const setBrille = (id) => setBrillen((alt) => {
    const neu = { ...alt, [view]: id };
    try { window.localStorage.setItem("bit.brillen", JSON.stringify(neu)); } catch { /* storage blocked: keep in memory */ }
    return neu;
  });
  const [planLevel, setPlanLevel] = useState(0);
  const [wallRef, setWallRef] = useState("center"); // Referenzlinie: center | outside | inside
  const [parapet, setParapet] = useState({ enabled: true, height: 1.0 }); // Attika
  const [dachform, setDachform] = useState("flach"); // flach | sattel | walm | pult
  const [dachneigung, setDachneigung] = useState(30); // Grad (für geneigte Dächer)
  // 108-01: chosen section axis "x" (A-A) / "z" (B-B); null = automatic (across the ridge with a pitched roof, else A-A). UI state only,
  // not saved [ASSUMED: a per-session choice; a saved view (107-12) could carry it later].
  const [schnittAchseWahl, setSchnittAchseWahl] = useState(/** @type {"x"|"z"|null} */ (null));
  // 107-10 review: the global roof form goes into the IFC (inclined IfcRoof plates) only when switched on — new optional studio field
  // `dachform_ifc`, written only once used (old projects export byte-identical, like `verschneidung`). Default off until the user decides.
  const [dachIfc, setDachIfc] = useState(false);
  const hatteDachIfcRef = useRef(false);
  const footprintEdit = bp.footprintM; // editierbarer Grundriss-Umriss (Meter) aus gemeinsamer Quelle
  const setFootprintEditDirekt = (fp) => bp.set({ footprintM: typeof fp === "function" ? fp(bp.footprintM) : fp });
  // Eingangstür: Vorgabe 1,20 x 2,10 m mittig auf der ersten EG-Kante, per UI
  // änderbar (Breite/Höhe/Lage/Kante) und mit dem Modell gespeichert (KD-19).
  // 108-01 (D-EFH-04): the start value has no `enabled` — "not set" is decided by eingangWirksam (off with an own ground-floor door)
  const [entranceCfg, setEntranceCfg] = useState(/** @type {{width: number, height: number, uRel: number, edge: number|null, enabled?: boolean}} */ (ENTRANCE_START));
  // 108-04 (part): switch of the rule windows ({aus, kanten}); null = never set, the rule of before applies
  const [autoFenster, setAutoFenster] = useState(/** @type {{aus?: boolean, kanten?: Record<string, boolean>}|null} */ (null));
  // 124-11: project default of the glazing ({ug, uw, g}; null = never set, the triple-glazing default of bauteil/verglasung.js applies)
  const [verglasung, setVerglasung] = useState(/** @type {{ug?: number, uw?: number, g?: number}|null} */ (null));
  // 115-08 (W-1115-08): position / view direction of the sections A-A and B-B (bauteil/schnittRahmen.js); null = never set (through the origin)
  const [schnittLinien, setSchnittLinien] = useState(/** @type {import("@core/lib/bauteil/schnittRahmen.js").SchnittLinienFeld|null} */ (null));
  const [envComposite, setEnvComposite] = useState(null); // Hüllwand-Aufbau (Composite) oder null=einschichtig
  // Optional envelope surface from the appearance catalogue (baustoff key). Absent = today's preset / first skin.
  const [huelleErscheinung, setHuelleErscheinungRoh] = useState(/** @type {string|null} */ (null));
  const [envThickness, setEnvThickness] = useState(0.3); // Hüllwand-Dicke (einschichtig)
  // 107-02 review: thickness (m) and reference side of the HULL slabs (fields `huelle_decke_dicke_m` / `huelle_decke_bezug`; defaults 0.25 m "unten" = as before)
  const [huelleDeckeDicke, setHuelleDeckeDicke] = useState(/** @type {number} */ (DECKEN_STANDARD.huelle.dicke_m));
  const [huelleDeckeBezug, setHuelleDeckeBezug] = useState(/** @type {"oben"|"unten"} */ (DECKEN_STANDARD.huelle.bezug));
  const [huelleBezug, setHuelleBezug] = useState("center"); // 107-01 (D-BK-02): Referenzlinie der Hüllwände center | outside | inside, Feld `huelle_bezug`
  // 107-09 (D-BK-07): switch "Wände verschneiden", element field `verschneidung` (absent = off); written only when on or when the record had it
  const [verschneidung, setVerschneidung] = useState(false);
  const hatteVerschneidungRef = useRef(false);
  // ---- Navigator / Mappen (ArchiCAD-Stil) ----
  const [scale, setScale] = useState(100); // Maßstab-Nenner (1:scale)
  const [cutHeight, setCutHeight] = useState(1.1); // Schnitthöhe (Grundriss-Schnittebene)
  // 107-12: views ("Ausschnitte") are stored in the fachlayer ansicht_layer (below, `views`); the three new view parameters of the state:
  const [strukturdarstellung, setStrukturdarstellung] = useState("gesamt"); // gesamt | ohne-bekleidung | nur-kern | nur-kern-tragend
  const [ansichtOptionen, setAnsichtOptionen] = useState(/** @type {Partial<Record<string, boolean>>|null} */ (null)); // null = from the level of detail
  const [ansichtRegeln, setAnsichtRegeln] = useState(/** @type {any[]|null} */ (null)); // null = no graphic rules
  const strukturRef = useRef("gesamt");
  strukturRef.current = strukturdarstellung;
  const [aktiverAusschnittId, setAktiverAusschnittId] = useState(/** @type {string|null} */ (null));
  const [ausschnittName, setAusschnittName] = useState("");
  const [ausgabeLaeuft, setAusgabeLaeuft] = useState(false); // PDF/DXF export waits for the derivation: buttons locked
  const [plansatzMassstab, setPlansatzMassstab] = useState(50); // W-1118-21: the plan set has its own scale (working drawings 1:50)
  // "PDF" at a saved view: applied first, exported once the studio shows exactly it; `runden` = renders waited (review 107-12: dropped
  // with a message when the view does not become active, never left pending)
  const [ausgabeWunsch, setAusgabeWunsch] = useState(/** @type {{id: string, art: "pdf"|"dxf", runden?: number}|null} */ (null));
  // review 107-12: ids of views saved or deleted by a local step of this session — only these follow an undo / redo snapshot
  const eigeneAusschnittIdsRef = useRef(/** @type {Set<string>} */ (new Set()));
  const [showMappe, setShowMappe] = useState(false);
  // 115-09 (D-115-02): the fold-out field "Haus" below the head row; closed at start, not saved
  const [hausOffen, setHausOffen] = useState(false);

  // ---- Editor-Zustand (ArchiCAD-Stil) ----
  const [treppenWerkzeugArt, setTreppenWerkzeugArt] = useState("gerade"); // 108-07: type of the next stair drawn with the stair tool
  const [tool, setTool] = useState("arrow"); // arrow | wall | column | window
  // 261110-vf3: section of the 3D view (kind, position in % of the model box, side) and whether its small panel is open.
  // A view setting of this session: not stored in the model and not yet in a saved view.
  const [schnitt3d, setSchnitt3d] = useState(/** @type {import("@core/lib/zeigen/schnittEbene.js").SchnittZustand} */ ({ ...SCHNITT_AUS }));
  const [schnittOffen, setSchnittOffen] = useState(false);
  const [bauzustandOffen, setBauzustandOffen] = useState(false); // Plan 2030 A4: construction state at a date
  // Step F (261111-vf4): kind of the 3D camera — "perspektive" (vanishing point) or "parallel" (axonometry). A view setting of
  // this session like the section; the ref is what the scene effect reads when it (re)builds the cameras.
  const [projektion, setProjektion] = useState(/** @type {"perspektive"|"parallel"} */ ("perspektive"));
  const projektionRef = useRef(projektion);
  // 261110-mzj step A: walk mode as the hint shows it (speed in m/s); written by kameraSteuerung through onLauf
  const [lauf, setLauf] = useState(/** @type {import("@core/lib/zeigen/kameraSteuerung.js").LaufZustand} */ (
    { aktiv: false, stufe: LAUF_STUFE_VORGABE, tempo: LAUF_STUFEN[LAUF_STUFE_VORGABE], gefangen: false }));
  const [customWalls, setCustomWallsRoh] = useState([]); // [{a,b,level,thickness,height,_idx}]
  const [customColumns, setCustomColumnsRoh] = useState([]); // [{x,z,level,size,_idx}]
  const [customWindows, setCustomWindowsRoh] = useState([]); // Öffnungen: [{wallIdx,u,typeId,kind,_idx}]
  const [envOpenings, setEnvOpeningsRoh] = useState([]); // Hüllwand-Öffnungen: [{level,edge,u,typeId,kind,_idx}]
  const [customZones, setCustomZonesRoh] = useState([]); // Räume: [{points:[{x,z}],level,name,_idx}]
  const [netzLayer, setNetzLayer] = useState(null); // Phase 41: TGA-Netz (netz_layer) read-only für den IFC-Export
  const [statikLayer, setStatikLayer] = useState(null); // 97-02a: beams (statik_layer) read-only for the IFC export
  const [attributLayer, setAttributLayer] = useState(null); // 97-02: decisions on hull/workshop elements (bauteil_attribute_layer)
  // 108-10: level of the ground floor above sea level from the building survey (bauaufnahme_layer.georeferenz.okff_eg_nhn, m) — read only
  const [okffNHN, setOkffNHN] = useState(/** @type {number|null} */ (null));
  const [drehungGeo, setDrehungGeo] = useState(/** @type {number|null} */ (null)); // rotation of the georeference, degrees: the elevation model lies north-up
  const bauaufnahmeRef = useRef(/** @type {any} */ (null)); // Plan 2030 D1: georeference and control points for AR on site, read only
  const okffAus = (/** @type {any} */ l) => { bauaufnahmeRef.current = l ?? null; const v = l?.georeferenz?.okff_eg_nhn; setOkffNHN(v != null && Number.isFinite(Number(v)) ? Number(v) : null); setDrehungGeo(l?.georeferenz?.drehung_grad ?? null); };
  const [massingLayer, setMassingLayer] = useState(null); // 98-05: bodies of the Massing Studio, read only for the IFC export
  const [durchbrueche, setDurchbrueche] = useState(/** @type {any[]} */ ([])); // 97-06: openings planning, read only for the checks
  const [customSlabs, setCustomSlabsRoh] = useState([]); // Decken: [{points,level,_idx}]
  const [customRoofs, setCustomRoofsRoh] = useState([]); // Dächer: [{points,level,pitch,_idx}]
  const [customStairs, setCustomStairsRoh] = useState(/** @type {any[]} */ ([])); // 108-06 Treppen: [{start,richtung_grad,breite_m,level,_idx}] (bauteil/treppe.js)
  const [gauben, setGaubenRoh] = useState(/** @type {any[]} */ ([])); // 108-13 Gauben auf dem Gebäudedach: [{edge,u_von_m,u_bis_m,…,_idx}] (bauteil/gauben.js)
  // additive fields: a record that never had them is not given them (pattern verschneidung/dachform_ifc) — set once a list was loaded or filled
  const hatteTreppenRef = useRef(false);
  const hatteGaubenRef = useRef(false);
  // W-1118-29: canopies on a hull wall [{edge,u_von_m,u_bis_m,level,tiefe_m,unterkante_m,…,_idx}] (bauteil/vordach.js), additive like the dormers
  const [vordaecher, setVordaecherRoh] = useState(/** @type {any[]} */ ([]));
  const hatteVordaecherRef = useRef(false);
  // 261111-zs1: text notes of the plan [{x, z, level, text, _idx, guid}] (additive list like gauben) and the numbered pointing points (not stored)
  const [planNotizen, setPlanNotizenRoh] = useState(/** @type {any[]} */ ([]));
  const hatteNotizenRef = useRef(false);
  const [zeigePunkte, setZeigePunkte] = useState(/** @type {Array<{x: number, z: number, level: number}>} */ ([]));
  const zeigePunkteRef = useRef(/** @type {Array<{x: number, z: number, level: number}>} */ ([]));
  zeigePunkteRef.current = zeigePunkte;
  const [sketchJson, setSketchJson] = useState(null); // PW-05: Sketch aus dem BIT Sketcher (read-only Overlay)
  const [winType, setWinType] = useState("double"); // aktueller Fenstertyp
  const [doorType, setDoorType] = useState("single"); // aktueller Türtyp
  const [draft, setDraft] = useState([]); // aktuelle Wand-Kette (Meter-Punkte)
  const [hover, setHover] = useState(null);
  const [selected, setSelectedState] = useState(null); // {type,index}
  const [multiSel, setMultiSelState] = useState([]); // Mehrfachauswahl aus Markierungsrahmen: [{type,index,...}]
  // 106-02: synchronous mirror of the selection. React state lands one render later, so two commands in the same
  // tick ("auswahl-guid", then "ansicht-auf-auswahl") would otherwise read the old selection; every write goes
  // through these two setters (stable like state setters), the commands read the ref.
  const auswahlRef = useRef(/** @type {{selected: any, multiSel: any[]}} */ ({ selected: null, multiSel: [] }));
  const setSelected = useCallback((/** @type {any} */ v) => {
    auswahlRef.current.selected = typeof v === "function" ? v(auswahlRef.current.selected) : v;
    setSelectedState(v);
  }, []);
  const setMultiSel = useCallback((/** @type {any} */ v) => {
    auswahlRef.current.multiSel = typeof v === "function" ? v(auswahlRef.current.multiSel) : v;
    setMultiSelState(v);
  }, []);
  const [hint, setHint] = useState("");
  // 261110-mzj step A: the walk mode belongs to the 3D view and to the arrow tool — leaving either ends it
  useEffect(() => { if (view !== "3d" || tool !== "arrow") three.current.navigation?.laufBeenden(); }, [view, tool]);
  const [ctxMenu, setCtxMenu] = useState(null); // {x,y,hit:{kind,id}}
  const [wallComp, setWallComp] = useState("single24"); // Standard-Aufbau für neue Wände
  const idRef = useRef(1);
  // Age of the current selection. A double-click that selects a hull wall and then
  // hits the grip that appears under the second click must not change the footprint.
  const selSeitRef = useRef(0);
  const studioRootRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const zeichenRef = useRef(/** @type {Record<string, any>} */ ({}));
  const tasteRef = useRef(/** @type {Record<string, any>} */ ({}));
  const viewRef = useRef(/** @type {string} */ ("3d"));
  viewRef.current = view;
  const planHoverRef = useRef(/** @type {{x: number, z: number}|null} */ (null));
  // 107-11 (D-BK-13): room proposals of the current storey (raeume.js raeumeAusWaenden) — shown, never stored until the user takes one
  // over. Only the open/closed state is kept; the list itself is derived from the CURRENT walls and storey (review: never stale).
  const [vorschlaegeOffen, setVorschlaegeOffen] = useState(false);
  const [din277Offen, setDin277Offen] = useState(false); // 107-11 review: DIN 277 table of the storeys (session only)
  const [vorschlagRegel, setVorschlagRegel] = useState("innenkante"); // measuring rule of a taken-over proposal
  const [raumGrenzenIfc, setRaumGrenzenIfc] = useState(false); // 107-11: IFC option IfcRelSpaceBoundary + Qto (session only)
  // 107-04: first corner of a rectangle drawn on a wall face or slab in 3D (tool "oeffnung"): { schluessel, p: {u, v} | {x, z}, art }
  const ecke3dRef = useRef(/** @type {any} */ (null));
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const multiSelRef = useRef(multiSel); multiSelRef.current = multiSel;
  const [showShortcuts, setShowShortcuts] = useState(false); // Hilfe-Popover „Tastaturkürzel" (BIM-D)
  const [attrHidden, setAttrHidden] = useState(false); // Attribute-Panel per ✕ ausgeblendet (bis zur nächsten Auswahl)
  useEffect(() => { setAttrHidden(false); }, [selected, multiSel]);
  const [focus2d, setFocus2d] = useState(null); // Zoom-auf-Auswahl im 2D (BIM-C): {bbox,nonce} | {reset,nonce}
  // ---- Favoriten (BIM-F): Werkzeug+Aufbau/Typ-Kombis, lokal in localStorage (max 6, FIFO) ----
  const [favs, setFavs] = useState(() => { try { return JSON.parse(localStorage.getItem("nc-bim-favs") || "[]"); } catch { return []; } });
  useEffect(() => { try { localStorage.setItem("nc-bim-favs", JSON.stringify(favs)); } catch { /* localStorage gesperrt/voll */ } }, [favs]);

  // ---- BIM 2.0: Modell-Persistenz je Projekt (Entität BimModel) ----
  // Laden beim Projektwechsel; Auto-Save (debounced) bei jeder Modelländerung.
  // Datensatz-Autorität ist useBimModelSync (KD-17): loadBimModel teilt EINEN
  // Request mit dem Hook, saveBimModel ist der einzige Schreibpfad. Dieser
  // Effekt schreibt ausschließlich die Elementfelder — die Programmfelder
  // (footprintM/storeys/storeyHeight/unit) schreibt allein der Hook.
  const [saveState, setSaveStateRoh] = useState("idle"); // idle | loading | saving | saved | error
  // 115-05a: the save status as the holder of foreign changes reads it synchronously (studioSauber: "error" = not clean)
  const saveStateRef = useRef("idle");
  const setSaveState = useCallback((/** @type {string} */ z) => { saveStateRef.current = z; setSaveStateRoh(z); }, []);
  // 115-05a (A-2): the stored state in the studio's representation (studioWerteAusDatensatz) — after the load, after an own save
  // (the values the patch was built from) and after every foreign state taken over. Equal to the studio's values = nothing to write
  // (no echo) and, with nothing pending, a "clean" tab (K1). null = not loaded. abbildFolgeRef counts the takeovers: a save that
  // was on its way meanwhile does not put its older values over the newer image.
  const abbildRef = useRef(/** @type {Record<string, any>|null} */ (null));
  const abbildFolgeRef = useRef(0);
  // 115-05c: the studio's holder of foreign changes (a draft on an older base goes through it after the load) and its save
  const halterFnRef = useRef(/** @type {((pid: string, f: any) => any)|null} */ (null));
  const speichernRef = useRef(async () => /** @type {"ok"|"teilweise"|"konflikt"|"leer"} */ ("ok"));
  // 115-05a (A-3): the autosave planned and not yet sent { pid, patch } (flushed on a project switch / unmount), a save on its way,
  // and the project whose model was loaded successfully — nothing is written before that (the twin of useBimModelSync's geladenRef)
  const ausstehendRef = useRef(/** @type {{pid: string, patch: Record<string, any>}|null} */ (null));
  const speichertRef = useRef(false);
  const geladenFuerRef = useRef(/** @type {string|null} */ (null));
  // 115-05c: the stored model is on screen before the draft store answered (geladenFuerRef is set only then). A foreign state that
  // arrives in between moved the base already; it is kept here and brought in right after the load (else nothing would bring it in
  // later — the gap of 115-05a A-3, a few ms in the built app, seconds on a cold dev server).
  const modellDaFuerRef = useRef(/** @type {string|null} */ (null));
  const verpasstRef = useRef(/** @type {any[]} */ ([]));
  const [nichtGeladen, setNichtGeladen] = useState(false);
  // 115-05a: counts the ends of the 50-ms load guard (loadingRef) — the autosave checks once more then, so an edit made inside that
  // window (an agent through window.bitApi right after the load) is not left unsaved until the next edit
  const [ladeEnde, setLadeEnde] = useState(0);
  // 115-05c: the project whose load is over INCLUDING the 50 ms guard after it (loadingRef) - before that an edit makes no undo step
  // (still) - exposed as data-bereit on the save chip, so a test (or a script) edits only once an edit is a normal step
  const [bereitFuer, setBereitFuer] = useState(/** @type {string|null} */ (null));
  // review 115-05a (K01): counts the successful autosaves — the autosave checks once more against the new image after each
  const [speicherEnde, setSpeicherEnde] = useState(0);
  // Testlauf 26.08. (Referenzprojekt): Projekte OHNE gespeichertes Modell zeigten das
  // prozedurale Default-Klötzchen in Realitäts-Optik. Der Banner unten sagt
  // ehrlich, dass es Editor-Defaults sind, bis der Nutzer speichert.
  const [hatGespeichertesModell, setHatGespeichertesModell] = useState(true);
  const loadingRef = useRef(false);
  // Drawing undo (walls, openings, storeys, footprint). One step per completed
  // change; a grip drag is one step. Load and the change-step writer stay out of it.
  const historieRef = useRef(leereHistorie());
  const modellStandRef = useRef(/** @type {any} */ (null));
  const historieStillRef = useRef(false);
  const historieApiRef = useRef(/** @type {{ zurueck: () => void, vor: () => void }} */ ({ zurueck: () => {}, vor: () => {} }));
  const [historieTick, setHistorieTick] = useState(0);
  // 107-12 (D-BK-21): saved views and layer properties of the project (fachlayer ansicht_layer, Version 1; this studio is the one writer)
  const [ansichtLayer, setAnsichtLayer] = useFachlayer(project?.id || null, "ansicht_layer", ANSICHT_LEER);
  const ansichtDaten = useMemo(() => ansichtLayerNormalisieren(ansichtLayer), [ansichtLayer]);
  const views = ansichtDaten.ausschnitte;
  // 115-04 (D-115-13): the floor plan turned in 90° steps on the screen (`plan_drehung`) and the own sheet orientation of the PDF /
  // DXF output (`blatt_drehung`, null = as on the screen) — view properties of the project in ansicht_layer (additive fields, an
  // old blob reads 0 / null). Display only: never part of the model, the saved views or the drawing undo.
  const planDrehungen = useMemo(() => ansichtDrehung(ansichtLayer), [ansichtLayer]);
  const planDrehen = (/** @type {"links"|"rechts"} */ richtung) => setAnsichtLayer((alt) => ({ ...(alt || {}), plan_drehung: drehungWeiter(ansichtDrehung(alt).plan, richtung) }));
  const blattDrehungSetzen = (/** @type {number|null} */ grad) => setAnsichtLayer((alt) => ({ ...(alt || {}), blatt_drehung: grad }));
  modellStandRef.current = {
    customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs, customStairs, gauben, planNotizen, vordaecher,
    storeys, untergeschosse, footprintM: footprintEdit, footprintQuelle: bp.footprintQuelle,
    storeyHeight, geschosse,
    ausschnitte: views, // 107-12: saving / deleting a view is a step of the drawing undo
    entranceCfg, // 108-01 review: the automatic entrance (on/off, size, position) is a stored model field → one undo step per change
    autoFenster, // 108-04 (part): the switch of the rule windows, one undo step per change
    verglasung, // 124-11: project default of the glazing, one undo step per change
    schnittLinien, // 115-08: one undo step per drag / turn of a section line (BimPlan2D calls onGriffStart)
    huelle_erscheinung: huelleErscheinung, // appearance key of the envelope; absent on older snapshots
  };
  const setHuelleErscheinung = (/** @type {string|null} */ v) => { merken(); setHuelleErscheinungRoh(v || null); };
  const merken = useCallback(() => {
    const next = vorAenderung(historieRef.current, modellStandRef.current, {
      still: loadingRef.current || historieStillRef.current,
    });
    if (next !== historieRef.current) {
      historieRef.current = next;
      setHistorieTick((n) => n + 1);
    }
  }, []);
  const setCustomWalls = useCallback((/** @type {any} */ v) => { merken(); setCustomWallsRoh(v); }, [merken]);
  const setCustomColumns = useCallback((/** @type {any} */ v) => { merken(); setCustomColumnsRoh(v); }, [merken]);
  const setCustomWindows = useCallback((/** @type {any} */ v) => { merken(); setCustomWindowsRoh(v); }, [merken]);
  const setEnvOpenings = useCallback((/** @type {any} */ v) => { merken(); setEnvOpeningsRoh(v); }, [merken]);
  const setCustomZones = useCallback((/** @type {any} */ v) => { merken(); setCustomZonesRoh(v); }, [merken]);
  const setCustomSlabs = useCallback((/** @type {any} */ v) => { merken(); setCustomSlabsRoh(v); }, [merken]);
  const setCustomRoofs = useCallback((/** @type {any} */ v) => { merken(); setCustomRoofsRoh(v); }, [merken]);
  const setCustomStairs = useCallback((/** @type {any} */ v) => { merken(); hatteTreppenRef.current = true; setCustomStairsRoh(v); }, [merken]); // 108-06
  const setGauben = useCallback((/** @type {any} */ v) => { merken(); hatteGaubenRef.current = true; setGaubenRoh(v); }, [merken]); // 108-13
  const setPlanNotizen = useCallback((/** @type {any} */ v) => { merken(); hatteNotizenRef.current = true; setPlanNotizenRoh(v); }, [merken]); // 261111-zs1
  const setVordaecher = useCallback((/** @type {any} */ v) => { merken(); hatteVordaecherRef.current = true; setVordaecherRoh(v); }, [merken]); // W-1118-29
  const setStoreys = useCallback((/** @type {number} */ v) => { merken(); setStoreysDirekt(v); }, [merken]);
  const setUntergeschosse = useCallback((/** @type {number} */ v) => { merken(); setUntergeschosseDirekt(v); }, [merken]);
  const setStoreyHeight = useCallback((/** @type {number} */ v) => { merken(); setStoreyHeightDirekt(v); }, [merken]);
  const setGeschossHoehe = useCallback((/** @type {number} */ level, /** @type {number} */ v) => { merken(); setGeschossHoeheDirekt(level, v); }, [merken]);
  const setFootprintEdit = useCallback((/** @type {any} */ fp) => { merken(); setFootprintEditDirekt(fp); }, [merken]);
  /** 108-02: knee wall of the top storey (m, null = remove) — one undo step like a storey height (`geschosse` is in the snapshot). */
  const setKniestock = (/** @type {number|null} */ v) => { merken(); bp.set(patchKniestock(bp, v)); };
  // 108-01 review: edits of the entrance in the panel (checkbox, hint button, size, position) go through the drawing undo; load and the
  // change stream of other devices keep the plain setter (they record nothing, like the other fields)
  const setEntranceCfgSchritt = useCallback((/** @type {any} */ v) => { merken(); setEntranceCfg(v); }, [merken]);
  const setAutoFensterSchritt = useCallback((/** @type {any} */ v) => { merken(); setAutoFenster(v); }, [merken]); // 108-04 (part)
  const setVerglasungSchritt = useCallback((/** @type {any} */ v) => { merken(); setVerglasung(v); }, [merken]); // 124-11
  // Grundriss-Bedienung part 1: the walls and openings at the start of a grip drag — a wall-end drag computes from THIS state on every
  // move, so pulling an end over an opening and back puts the opening where it was (no creeping from move to move)
  const griffStandRef = useRef(/** @type {{customWalls: any[], customWindows: any[]}|null} */ (null));
  const griffStart = useCallback(() => {
    historieRef.current = zieheStart(historieRef.current);
    griffStandRef.current = { customWalls: modellStandRef.current.customWalls, customWindows: modellStandRef.current.customWindows };
  }, []);
  const griffEnde = useCallback(() => { historieRef.current = zieheEnde(historieRef.current); griffStandRef.current = null; }, []);
  const projectId = project?.id || null;
  // 115-05d (C-2): the designer unmounts the tab that is not shown - the drawing undo is put away then and taken back after the next
  // load of the same project, when the model is still the one it belongs to (bimHistorie.js historieAblegen / historieHolen)
  const historiePidRef = useRef(projectId);
  historiePidRef.current = projectId;
  useEffect(() => () => {
    const pid = historiePidRef.current;
    if (pid && geladenFuerRef.current === pid) historieAblegen(pid, historieRef.current, modellStandRef.current);
  }, []);
  useEffect(() => {
    if (!projectId || bereitFuer !== projectId) return;
    const h = historieHolen(projectId, modellStandRef.current);
    const leer = !historieRef.current.stack.past.length && !historieRef.current.stack.future.length;
    if (h && leer) { historieRef.current = h; setHistorieTick((n) => n + 1); }
  }, [bereitFuer, projectId]);
  // 108-01 review: the entrance checkbox was used in this session → the hint "abschalten?" is not shown again (a deliberate "on" cannot
  // be told from an old stored default otherwise); UI state, not saved, cleared on a project switch
  const [eingangSchalterBenutzt, setEingangSchalterBenutzt] = useState(false);
  useEffect(() => { setEingangSchalterBenutzt(false); }, [projectId]);
  // 107-03 (D-BK-22): build-ups of the project (fachlayer aufbauten_layer, Version 1). compositeById/aufbauVon ask this registry first, so it is
  // handed over on every render (idempotent, module-level state outside React); `aufbautenKey` lets the memos and 3D effects that depend on layer
  // thicknesses rebuild when a project build-up is edited.
  const [aufbautenLayer, setAufbautenLayer] = useFachlayer(projectId, "aufbauten_layer", AUFBAUTEN_LEER);
  // W-1118-28: what the exposé picture needs beyond the building elements (lib/exposeSzene.js) — ONE writer: the panel below
  const [exposeLayer, setExposeLayer] = useFachlayer(projectId, "expose_layer", EXPOSE_LEER);
  // 115-06 (W-1115-06): material assignment of roof, plinth, window frames and dormers (bauteil/materialZuweisung.js) — ONE source for
  // 3D, elevation, IFC, quantities and the exposé picture; the facade stays huelle_erscheinung. A draft field (saved with "Speichern").
  const [materialLayer, setMaterialLayer] = useFachlayer(projectId, "material_layer", MATERIAL_LEER, { entwurf: true });
  /** @param {string} feld @param {string|null} v */
  const setzeMaterial = (feld, v) => setMaterialLayer((/** @type {any} */ alt) => { const n = { ...(alt || {}) }; if (v) n[feld] = v; else delete n[feld]; return n; });
  const [exposeOffen, setExposeOffen] = useState(false);
  // W-1118-23: terrain heights typed per building corner (gelaendeEcken.js) — ONE writer: the card "Gelände je Gebäudeecke" of the layer panel
  const [gelaendeLayer, setGelaendeLayer] = useFachlayer(projectId, "gelaende_layer", GELAENDE_LEER);
  const [gelaendeEckFehler, setGelaendeEckFehler] = useState("");
  const [ansichtRichtung, setAnsichtRichtung] = useState(/** @type {import("@core/lib/massing/gelaendeSockel.js").Richtung} */ ("sued")); // W-1118-23: shown elevation, not saved
  // set while rendering (before the children read it), once per layer value; released again on unmount so the ids "p-1" … of this project
  // never resolve in the next one (the effect also re-sets it: React StrictMode runs effect cleanups once on mount)
  useMemo(() => setzeProjektAufbauten(aufbautenLayer), [aufbautenLayer]);
  useEffect(() => { setzeProjektAufbauten(aufbautenLayer); return () => gibProjektAufbautenFrei(aufbautenLayer); }, [aufbautenLayer]);
  const aufbautenKey = useMemo(() => JSON.stringify(aufbautenLayer?.aufbauten || {}), [aufbautenLayer]);
  // 97-06: openings of the project for the checks (read only; written in Werkplanung › Durchbrüche).
  useEffect(() => {
    let aktiv = true;
    if (!projectId) { setDurchbrueche([]); return undefined; }
    bitApi.entities.Durchbruch.filter({ project_id: projectId })
      .then((rows) => { if (aktiv) setDurchbrueche(Array.isArray(rows) ? rows : []); })
      .catch((err) => { if (aktiv) { setDurchbrueche([]); setHint(`Durchbrüche für die Prüfregeln nicht geladen: ${err?.message || err}`); } });
    return () => { aktiv = false; };
  }, [projectId]);
  /**
   * 115-05a (A-2): puts a stored record into the studio — the ONE path of the load and of taking a foreign state over as a whole
   * (a clean tab reloads instead of merging). The values come from studioWerteAusDatensatz, the same function the stored image
   * (abbildRef) is built with, so a tab nobody touched equals its image. Raw setters (a load records no undo step); the synchronous
   * mirrors (modellRef, studioWerteRef) follow at once, so the holder of foreign changes sees the new state in the same turn.
   * @param {Record<string, any>|null} m stored record; null = empty editor (new project without a model, or the load failed)
   * @param {{nurStudioFelder?: boolean}} [opt] nurStudioFelder = only the ten element lists and the STUDIO_WERTE (a foreign state
   *   taken over): no read-only layers (the holder sets them itself), no pointing points, the counter only moves up
   * @returns {Record<string, any>} the studio values now in the state
   */
  const modellLaden = (m, { nurStudioFelder = false } = {}) => {
    const bisher = { ...(studioWerteRef.current || {}) };
    if (!m) {
      // new project without a model / failed load: an empty editor, nothing of the previous project carries over
      setCustomWallsRoh([]); setCustomColumnsRoh([]); setCustomWindowsRoh([]); setEnvOpeningsRoh([]);
      setCustomZonesRoh([]); setCustomSlabsRoh([]); setCustomRoofsRoh([]);
      setCustomStairsRoh([]); setGaubenRoh([]); hatteTreppenRef.current = false; hatteGaubenRef.current = false; // 108-06 / 108-13
      setPlanNotizenRoh([]); hatteNotizenRef.current = false; setZeigePunkte([]); // 261111-zs1
      setVordaecherRoh([]); hatteVordaecherRef.current = false; // W-1118-29
      setNetzLayer(null); setStatikLayer(null); setAttributLayer(null); setMassingLayer(null); setOkffNHN(null);
      setHuelleBezug("center");
      setVerschneidung(false); hatteVerschneidungRef.current = false; // 107-09
      setDachIfc(false); hatteDachIfcRef.current = false; // 107-10 review
      setHuelleDeckeDicke(DECKEN_STANDARD.huelle.dicke_m); setHuelleDeckeBezug(DECKEN_STANDARD.huelle.bezug);
      setHuelleErscheinungRoh(null); // 115-05a: the previous project's envelope appearance is no value of this one
      setSketchJson(null);
      const leer = studioWerteAusDatensatz({}, bisher);
      modellRef.current = { ...(modellRef.current || {}), ...Object.fromEntries(IDX_LISTEN.map((k) => [k, leer[k]])) };
      studioWerteRef.current = { ...(studioWerteRef.current || {}), ...Object.fromEntries([...Object.keys(STUDIO_WERTE), "bauteil_attribute_layer"].map((k) => [k, leer[k]])) };
      return leer;
    }
    const w = studioWerteAusDatensatz(m, bisher);
    setCustomWallsRoh(w.customWalls); setCustomColumnsRoh(w.customColumns); setCustomWindowsRoh(w.customWindows); setEnvOpeningsRoh(w.envOpenings);
    setCustomZonesRoh(w.customZones); setCustomSlabsRoh(w.customSlabs);
    setCustomRoofsRoh(w.customRoofs); // 107-02: old roofs (only `pitch`, metres) get firsthoehe_m (studioWerteAusDatensatz)
    // 108-06 / 108-13 / 261111-zs1: additive lists — a record without them stays without them until one is inserted; a list that
    // arrives from another device makes the record carry it (a later local deletion must be written)
    setCustomStairsRoh(w.customStairs); setGaubenRoh(w.gauben); setPlanNotizenRoh(w.planNotizen); setVordaecherRoh(w.vordaecher);
    const hat = (/** @type {string} */ k) => m[k] !== undefined;
    if (nurStudioFelder) {
      hatteTreppenRef.current ||= hat("customStairs"); hatteGaubenRef.current ||= hat("gauben"); hatteNotizenRef.current ||= hat("planNotizen");
      hatteVerschneidungRef.current ||= hat("verschneidung"); hatteDachIfcRef.current ||= hat("dachform_ifc");
      hatteVordaecherRef.current ||= hat("vordaecher"); // W-1118-29
    } else {
      hatteTreppenRef.current = hat("customStairs"); hatteGaubenRef.current = hat("gauben"); hatteNotizenRef.current = hat("planNotizen");
      hatteVerschneidungRef.current = hat("verschneidung"); hatteDachIfcRef.current = hat("dachform_ifc"); // 107-09, 107-10 review
      hatteVordaecherRef.current = hat("vordaecher"); // W-1118-29
    }
    setEnvComposite(w.envComposite); setHuelleErscheinungRoh(w.huelle_erscheinung); setEnvThickness(w.envThickness);
    setHuelleBezug(w.huelle_bezug); setVerschneidung(w.verschneidung);
    setHuelleDeckeDicke(w.huelle_decke_dicke_m); setHuelleDeckeBezug(w.huelle_decke_bezug);
    setParapet(w.parapet); setDachform(w.dachform); setDachneigung(w.dachneigung); setDachIfc(w.dachform_ifc);
    setEntranceCfg(w.entranceCfg); // 108-01: a stored `enabled` stays, none is added
    setAutoFenster(w.autoFenster ?? null); // 108-04 (part)
    setVerglasung(w.verglasung ?? null); // 124-11
    setSchnittLinien(w.schnittLinien ?? null); // 115-08
    setAttributLayer(w.bauteil_attribute_layer); attributRef.current = w.bauteil_attribute_layer; // 115-05c: a studio value (draft)
    if (!nurStudioFelder) {
      setZeigePunkte([]);
      // PW-05: Sketch des Projekts (BIT Sketcher, Feld sketch_layer) — read-only Anzeige im Grundriss; geschrieben wird NUR im Sketcher.
      setSketchJson(m.sketch_layer || null);
      // Phase 41: TGA-Netz für den IFC-Export (IfcPipe-/Duct-/CableSegment) — geschrieben wird es nur im Haustechnik-Reiter.
      setNetzLayer(m.netz_layer || null);
      setStatikLayer(m.statik_layer || null);
      setMassingLayer(m.massing_layer || null); okffAus(m.bauaufnahme_layer);
      // Programmfelder (footprintM/storeys/storeyHeight/unit) setzt der Hook useBimModelSync in die gemeinsame Quelle — hier NICHT doppelt.
    }
    modellRef.current = { ...(modellRef.current || {}), ...Object.fromEntries(IDX_LISTEN.map((k) => [k, w[k]])) };
    studioWerteRef.current = { ...(studioWerteRef.current || {}), ...Object.fromEntries([...Object.keys(STUDIO_WERTE), "bauteil_attribute_layer"].map((k) => [k, w[k]])) };
    // _idx counter behind the elements of all ten lists (no collisions); a takeover only moves it up (a local new element keeps its number)
    idRef.current = nurStudioFelder ? Math.max(idRef.current, naechsteFreieIdx(w)) : naechsteFreieIdx(w);
    return w;
  };

  useEffect(() => {
    // A project switch must not undo into the previous model's elements.
    historieRef.current = leereHistorie();
    setHistorieTick((n) => n + 1);
    // 115-05a (A-3): what the autosave still had pending for the previous project is written now (flush) — on THAT project's base,
    // without moving the cache back to it (bimModelNachschreiben); before, the debounce timer simply died with the switch
    // 115-05c (D-115-12): unsaved changes of the previous project are a draft - kept locally (written to the browser now), never
    // flushed to the stored model without "Speichern" (before: bimModelNachschreiben of the pending autosave)
    const pend = ausstehendRef.current;
    if (pend && pend.pid !== projectId) {
      ausstehendRef.current = null;
      void entwurfModul().then((E) => E.sichernJetzt(pend.pid));
    }
    geladenFuerRef.current = null; // nothing is written until THIS project's model is loaded
    modellDaFuerRef.current = null;
    verpasstRef.current = [];
    setBereitFuer(null);
    abbildRef.current = null;
    setNichtGeladen(false);
    if (!projectId) return;
    let cancelled = false;
    loadingRef.current = true;
    setSaveState("loading");
    (async () => {
      try {
        // 115-05c: the draft of this project (this page, or the browser after a reload) is read beside the record; the stored model goes
        // on screen as soon as it is there (as before), the draft right after - until then nothing is reported or saved (geladenFuerRef)
        const entwurfStart = Promise.all([entwurfModul(), studioEntwurfModul()]).then(async ([E, SE]) => ({ E, SE, start: await E.starten(projectId) }));
        entwurfStart.catch(() => { /* reported by the await below */ });
        const geladen = await loadBimModel(projectId);
        if (cancelled) return;
        // 106-09 review: a field with an open conflict shows this studio's own version again (kept when it unmounted);
        // versions of conflicts that are gone meanwhile (decided, dropped with another project) are forgotten
        for (const id of [...studioMeinStand.keys()]) if (!abgleichStand.konflikt(id)) studioMeinStand.delete(id);
        const eigene = Object.fromEntries(abgleichStand.stand().konflikte
          .filter((k) => k.quelle === "bim" && k.projektId === projectId && studioMeinStand.has(k.id))
          .map((k) => [k.feld, studioMeinStand.get(k.id)]));
        const m = geladen ? { ...geladen, ...eigene } : geladen;
        setHatGespeichertesModell(!!m);
        const bisher = { ...(studioWerteRef.current || {}) };
        const w = modellLaden(m);
        // the image is the STORED state (an own version of an open conflict is a change of this tab, not part of it)
        abbildRef.current = geladen && Object.keys(eigene).length ? studioWerteAusDatensatz(geladen, bisher) : w;
        abbildFolgeRef.current += 1;
        modellDaFuerRef.current = projectId;
        const { E, SE, start } = await entwurfStart;
        if (cancelled) return;
        geladenFuerRef.current = projectId;
        setSaveState("idle");
        // 115-05c: an unsaved draft goes on top - on its own base, a newer stored state through the holder (studioEntwurf.js)
        if (start.entwurf) {
          SE.studioEinspielen({ E, pid: projectId, entwurf: start.entwurf, gespeichert: geladen, modellLaden,
            abbildSetzen: (w) => { abbildRef.current = w; }, bild: (r) => studioWerteAusDatensatz(r, studioWerteRef.current), halter: halterFnRef.current });
        }
        // foreign states of the gap, in their order, as if they had arrived now (after the draft is in place)
        const verpasst = verpasstRef.current;
        verpasstRef.current = [];
        for (const f of verpasst) halterFnRef.current?.(projectId, f);
      } catch {
        if (!cancelled) {
          // 115-05a (A-3): an empty editor instead of the previous project's elements, and no autosave until a reload — before, the
          // next save read the record afresh and wrote the elements of the previous project (or one new wall) over the stored model
          modellLaden(null);
          setSaveState("error");
          setNichtGeladen(true);
        }
      } finally {
        // erst nach dem Render-Zyklus wieder speichern erlauben
        setTimeout(() => { loadingRef.current = false; if (!cancelled) { setLadeEnde((n) => n + 1); setBereitFuer(projectId || null); } }, 50);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    // 115-05a (A-3): never before THIS project's model was loaded (a failed load writes nothing until the page is reloaded)
    if (!projectId || loadingRef.current || geladenFuerRef.current !== projectId) return undefined;
    /** the studio values of this render, in the representation of the stored image (studioWerteAusDatensatz) */
    const werte = {
      customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs, customStairs, gauben, planNotizen, vordaecher,
      envComposite, envThickness, huelle_bezug: huelleBezug, huelle_erscheinung: huelleErscheinung, huelle_decke_dicke_m: huelleDeckeDicke,
      huelle_decke_bezug: huelleDeckeBezug, parapet, dachform, dachneigung, entranceCfg, autoFenster, verglasung, verschneidung, dachform_ifc: dachIfc,
      bauteil_attribute_layer: attributLayer, schnittLinien, // 115-08
    };
    // 115-05c (D-115-12): the values are a DRAFT until "Speichern" - reported to the draft (local copy after 800 ms), never written
    // here. Equal to the stored image (just loaded, just saved, a foreign state taken over): nothing is unsaved.
    const pid = projectId;
    const sauber = gleichWert(werte, abbildRef.current);
    ausstehendRef.current = sauber ? null : { pid, patch: werte }; // "own unsaved change" for studioSauber (K1)
    if (!speichertRef.current && saveStateRef.current !== "error") {
      if (!sauber) setSaveState("entwurf");
      else if (saveStateRef.current === "entwurf") setSaveState("saved");
    }
    const bild = abbildRef.current;
    void Promise.all([entwurfModul(), studioEntwurfModul(), loadBimModel(pid).catch(() => null)])
      .then(([E, SE, rec]) => { if (geladenFuerRef.current === pid) SE.studioMelden(E, pid, werte, bild, rec); });
    return undefined;
  }, [projectId, ladeEnde, speicherEnde, envComposite, envThickness, huelleBezug, huelleErscheinung, huelleDeckeDicke, huelleDeckeBezug, parapet, dachform, dachneigung, entranceCfg, autoFenster, verglasung, customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs, customStairs, gauben, planNotizen, vordaecher, verschneidung, dachIfc, attributLayer, schnittLinien]);

  /**
   * 115-05a (A-3): writes a pending autosave of a project the studio left (switch) or of itself unmounting (tab switch, route
   * change) — bimModelNachschreiben never moves the one-project cache. A flush refused on an outdated or held-back base is said
   * in a toast: nothing is mixed, the change of the last autosave window is not saved. The undo of the pinned room GUIDs of the
   * normal save does not apply (the studio shows another project or is gone).
   * @type {React.MutableRefObject<(pend: {pid: string, patch: Record<string, any>}) => void>}
   */
  const nachschreibenMitHinweisRef = useRef((/** @type {{pid: string, patch: Record<string, any>}} */ pend) => { void pend; });
  nachschreibenMitHinweisRef.current = (pend) => {
    const text = tz("Letzte Änderung am Modell nicht gespeichert — es wurde inzwischen an anderer Stelle geändert.");
    // 115-05b part 2 (E-5): the one shared way of telling a refused / failed flush (unit test nachschreibenHinweis-11505b)
    void nachschreibenMitHinweis(bimModelNachschreiben, pend.pid, pend.patch, () => toast.warning(text));
  };
  // 115-05c: unmount (tab switch inside the designer, leaving the page) keeps the draft - in memory for this page and written to the
  // browser now; nothing goes to the stored model without "Speichern" (before: the pending autosave was flushed)
  useEffect(() => () => {
    const pend = ausstehendRef.current;
    if (pend) void entwurfModul().then((E) => E.sichernJetzt(pend.pid));
  }, []);
  /**
   * 115-05c (§6.4): "Speichern" of the studio's part. Per round: the stored record is read and taken in through the holders first
   * (K3, bimModelStandPruefen - never bimModelNeuLesen, which drops every holder's `vorbehalt`); then the studio's values that differ
   * from the stored image go out on the strict base (saveBimModel: 409 → the holder merges three ways, conflicts → cards and locked
   * fields). A round that met another writer leaves the merged values unsaved - the next round writes them (at most three, K2).
   * A field held back by an open card stays different from the image (it remains in the draft).
   * @returns {Promise<"ok"|"teilweise"|"konflikt"|"leer">} leer = nothing of the studio had to be written
   */
  speichernRef.current = async () => {
    let geschrieben = false;
    const pid = projectId;
    if (!pid || geladenFuerRef.current !== pid) throw new Error(tz("Modell nicht geladen — bitte die Seite neu laden. Bis dahin wird nichts gespeichert."));
    for (let runde = 1; runde <= 3; runde += 1) {
      if ((await bimModelStandPruefen(pid)) === "ersetzt") throw new Error(tz("Modell wurde ersetzt — neu laden"));
      if (geladenFuerRef.current !== pid) throw new Error(tz("Modell nicht geladen — bitte die Seite neu laden. Bis dahin wird nichts gespeichert."));
      const werte = { ...Object.fromEntries(IDX_LISTEN.map((k) => [k, modellRef.current?.[k] ?? []])), ...studioWerteRef.current };
      const offen = felderZurueckgehalten(pid, STUDIO_SPEICHER_FELDER);
      // nothing left to write but the fields an open card holds back (they stay in the draft until the person decides)
      if (Object.keys(werte).every((k) => offen.includes(k) || gleichWert(werte[k], abbildRef.current?.[k]))) {
        // the draft learns the stored state before the save reports its result (the effect's report comes a render later)
        const [E, SE, rec] = await Promise.all([entwurfModul(), studioEntwurfModul(), loadBimModel(pid).catch(() => null)]);
        SE.studioMelden(E, pid, werte, abbildRef.current, rec);
        return offen.length ? "konflikt" : geschrieben ? "ok" : "leer";
      }
      const { patch, zonenAngeheftet } = studioPatch(werte, pid, { verschneidung: hatteVerschneidungRef.current, dachIfc: hatteDachIfcRef.current,
        treppen: hatteTreppenRef.current, gauben: hatteGaubenRef.current, notizen: hatteNotizenRef.current, vordaecher: hatteVordaecherRef.current });
      const folge = abbildFolgeRef.current;
      const alt = abbildRef.current || {};
      speichertRef.current = true;
      setSaveState("saving");
      let gespeichert;
      try { gespeichert = await saveBimModel(pid, patch); } catch (err) {
        // review 115-05b (R-1): the studio left `pid` while this save was on its way - the refusal is told in a toast (the draft of
        // `pid` stays in the browser); the save state of the project shown now stays untouched
        if (geladenFuerRef.current !== pid) toast.warning(tz("Letzte Änderung am Modell nicht gespeichert — es wurde inzwischen an anderer Stelle geändert."));
        throw err;
      } finally { speichertRef.current = false; }
      geschrieben = true;
      if (geladenFuerRef.current !== pid) {
        // the person opened another project meanwhile: what is stored now leaves the draft of `pid`; nothing touches this studio
        void entwurfModul().then((E) => E.gespeichertMelden(pid, "bim", gespeichert));
        return "ok";
      }
      // the image = what this round wrote, except fields held back by an open card (they stay unsaved) - unless a foreign state
      // was taken over meanwhile (then the holder set the image)
      if (geladenFuerRef.current === pid && abbildFolgeRef.current === folge) {
        const zurueck = felderZurueckgehalten(pid, STUDIO_SPEICHER_FELDER);
        abbildRef.current = { ...werte, ...Object.fromEntries(zurueck.map((k) => [k, alt[k]])) };
      }
      // W-1118-02 review (R-W111802-1): the room GUIDs pinned by this save go back into the state (no undo step)
      const zonen = werte.customZones;
      if (zonenAngeheftet !== zonen && geladenFuerRef.current === pid) {
        const gesichert = new Set((Array.isArray(gespeichert?.customZones) ? gespeichert.customZones : []).map((/** @type {any} */ z) => z?.guid));
        const uebernommen = zonenAngeheftet.map((z, i) => (gesichert.has(/** @type {any} */ (z)?.guid) ? z : zonen[i]));
        const mitGuid = guidsUebernehmen(zonen, zonen, uebernommen);
        modellRef.current = { ...modellRef.current, customZones: mitGuid };
        if (abbildRef.current && !felderZurueckgehalten(pid, ["customZones"]).length) abbildRef.current = { ...abbildRef.current, customZones: mitGuid };
        setCustomZonesRoh(mitGuid);
      }
      setSaveState("saved");
      setSpeicherEnde((n) => n + 1);
    }
    return "teilweise";
  };
  // 115-05c: the studio registers its save, its "Verwerfen" and the writer of waiting proposal steps with the draft of its project
  useEffect(() => {
    const pid = projectId;
    if (!pid) return undefined;
    /** @type {Array<() => void>} */ let ab = [];
    let weg = false;
    void entwurfModul().then((E) => {
      if (weg) return;
      ab = [
        E.speichererSetzen(pid, "studio", () => speichernRef.current()),
        E.zuruecksetzerSetzen(pid, "studio", async () => {
          const rec = await loadBimModel(pid);
          if (geladenFuerRef.current !== pid) return;
          historieStillRef.current = true;
          try { abbildRef.current = modellLaden(rec, { nurStudioFelder: true }); } finally { historieStillRef.current = false; }
          abbildFolgeRef.current += 1;
          ausstehendRef.current = null;
          historieRef.current = leereHistorie();
          historieVergessen(pid); // 115-05d: a discard also drops a history put away for this project
          setHistorieTick((n) => n + 1);
          // D-115-51: the confirmed steps of this session that only waited in the draft are marked discarded (additive field)
          for (const s of E.entwurfVon(pid)?.schritte || []) vorschlaege.verlaufMarkieren?.(s.vorschlag_id, { verworfen: new Date().toISOString() });
        }),
        E.schrittSchreiberSetzen(pid, (s) => protokoll.schrittBestaetigt({ pruefung: s.pruefung ?? null }, s.eintrag).then((r) => { kiStandLaden(); return r; })),
      ];
    });
    return () => { weg = true; ab.forEach((f) => f()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs and stable module state are read at call time
  }, [projectId]);

  // ---- Ebenen (Layers) ----
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [combo, setCombo] = useState("Alle zeigen");
  const [showLayers, setShowLayers] = useState(true);
  const [attributZiel, setAttributZiel] = useState(/** @type {HTMLDivElement|null} */ (null));
  const layersRef = useRef(layers); layersRef.current = layers;
  const layerVis = useMemo(() => Object.fromEntries(layers.map((l) => [l.id, l.visible])), [layers]);
  const layerLocked = useMemo(() => Object.fromEntries(layers.map((l) => [l.id, l.locked])), [layers]);
  /** 107-12: writes the layer switches into ansicht_layer.ebenen (they survive a reload; existing names visible / locked). */
  const ebenenSpeichern = (/** @type {typeof DEFAULT_LAYERS} */ ls) => setAnsichtLayer((alt) => ({ ...(alt || {}), ebenen: ls.map((l) => ({ id: l.id, visible: l.visible, locked: l.locked })) }));
  const toggleLayer = (id, key) => {
    const neu = layersRef.current.map((l) => l.id === id ? { ...l, [key]: !l[key] } : l);
    setLayers(neu); setCombo("Eigene"); ebenenSpeichern(neu);
  };
  const applyCombo = (name, speichern = true) => {
    setCombo(name);
    const on = new Set(LAYER_COMBOS[name] || []);
    const neu = layersRef.current.map((l) => ({ ...l, visible: on.has(l.id) }));
    setLayers(neu);
    if (speichern) ebenenSpeichern(neu);
  };
  // 107-12: stored layer properties of the project (loaded / changed by another device) — the combination is the one whose set matches
  const ebenenSchluessel = JSON.stringify(ansichtDaten.ebenen);
  // review 107-12: the studio stays mounted on a project switch — the view parameters of the previous project must not carry over
  // (else a view "a1" of the new project with equal parameters would count as applied)
  useEffect(() => {
    setStrukturdarstellung("gesamt"); setAnsichtOptionen(null); setAnsichtRegeln(null);
    setAktiverAusschnittId(null); setAusgabeWunsch(null);
    eigeneAusschnittIdsRef.current = new Set();
  }, [projectId]);
  useEffect(() => {
    // a project without stored layer properties starts from the defaults (review 107-12: before, the previous project's switches stayed)
    const neu = ansichtDaten.ebenen.length ? ebenenAnwenden(DEFAULT_LAYERS, ansichtDaten.ebenen) : DEFAULT_LAYERS;
    if (JSON.stringify(neu) === JSON.stringify(layersRef.current)) return;
    setLayers(neu);
    const an = neu.filter((l) => l.visible).map((l) => l.id).sort().join(",");
    setCombo(Object.keys(LAYER_COMBOS).find((k) => [...LAYER_COMBOS[k]].sort().join(",") === an) || "Eigene");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ebenenSchluessel, projectId]);

  // Footprint: gezeichnetes Polygon (designated_areas) → Meter, sonst Default.
  // 108-01 (D-EFH-05): only an area of type "footprint" (older areas without a type count as one) — before, the first area of ANY type
  // was taken, so a building envelope ("baufeld") could become the outline.
  const drawn = (complexData?.designated_areas || []).find((a) => Array.isArray(a?.points) && a.points.length >= 3 && (a.type ?? "footprint") === "footprint");
  const footprintM = drawn ? footprintToMeters(drawn.points, complexData?.site_parcel) : null;
  // 108-01: the building envelope of the site planning in model metres (same frame as the footprint area), dashed in the floor plan.
  // 108-01 review: without a footprint area the envelope is drawn in its own frame (centred on its vertex mean, like footprintToMeters)
  // and labelled as such — before it vanished; the same label when the outline is a measured one (another frame than the areas).
  const baufeldUmriss = useMemo(() => {
    const bf = (complexData?.designated_areas || []).find((a) => Array.isArray(a?.points) && a.points.length >= 3 && a.type === "baufeld");
    return bf ? flaecheImModellrahmen(bf.points, drawn ? drawn.points : bf.points, complexData?.site_parcel) : null;
  }, [complexData, drawn]);
  const baufeldMittig = !!baufeldUmriss && (!drawn || bp.footprintQuelle?.art === "gemessen");

  // Effektiver Grundriss: editiert > gezeichnet > Default.
  const footprint = footprintEdit || footprintM;
  // Gemeinsames Modell — Single Source of Truth für 3D UND 2D (Grundriss/Schnitt).
  const model = useMemo(
    // 108-02 (D-EFH-01): roof form and slope go in for the knee wall (eaves, top-storey walls, collar-beam floor); without a knee wall unused
    () => createBuildingModel({ footprintM: footprint, storeys, storeyHeight, parapet, wallThickness: envThickness, wallComposite: envComposite, huelleBezug, geschosse, deckenDicke: huelleDeckeDicke, deckenBezug: huelleDeckeBezug, untergeschosse, dachform, dachneigung }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [footprint, storeys, storeyHeight, parapet, envThickness, envComposite, huelleBezug, geschosse, huelleDeckeDicke, huelleDeckeBezug, aufbautenKey, untergeschosse, dachform, dachneigung],
  );

  // 108-10: the two terrain layers in model metres — existing ground (kept in the Massing sandbox, else the elevation patch with its
  // highest point under the footprint on ±0,00) and new ground (the terrain modelled in the Massing sandbox); their difference = earthworks
  // The sandbox raster is in site metres: `massing_layer.bezug` maps it into the model, and where the layer never stored one (no bodies)
  // the position of the body on the site does (stored programme field, else footprint area / block / parcel centre — lage.js)
  const gelaendeLageSite = useMemo(() => {
    const l = startLageSite({ footprintLageM: bp.footprintLageM || null, footprintFlaechePx: drawn ? drawn.points : null, buildings: complexData?.buildings || null, parcel: complexData?.site_parcel || null });
    return { x: l.x, y: l.y };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bp.footprintLageM, drawn, complexData?.buildings, complexData?.site_parcel]);
  // W-1118-23: plus the heights typed per building corner (gelaende_layer) where the sandbox has no raster of that layer
  const gelaende = useMemo(() => gelaendeEbenen({ massing: massingLayer, demGrid: grid, patch_m: 200, umriss: model.footprint, lageSite: gelaendeLageSite, okffNHN_m: okffNHN, punkte: gelaendeLayer, drehung_grad: drehungGeo }), [massingLayer, grid, model.footprint, gelaendeLageSite, okffNHN, gelaendeLayer, drehungGeo]);
  // the offline stand-in of the elevation model is invented terrain: shown in 3D as a backdrop, never used for numbers, sections or IFC
  const gelaendeDemo = gelaende.quelleBestand === "hoehenmodell" && gelaendeOffline;
  // Plan 2030 D3: terrain layers with the building edge as LandXML; the writer loads on click
  const gelaendeLandXml = async () => {
    try {
      const [{ landXml }, { gelaendeFlaechen }] = await Promise.all([import("@core/lib/plan/landXml.js"), import("@core/lib/plan/gelaendeLandXml.js")]);
      const geo = bauaufnahmeRef.current?.georeferenz ?? null;
      const flaechen = gelaendeFlaechen({ ebenen: gelaende, geo, demo: gelaendeDemo, umriss: model.footprint });
      const url = URL.createObjectURL(new Blob([landXml({ projekt: project?.name || "", crs: geo?.nullpunkt_e != null ? geo.crs || "" : "", flaechen })], { type: "application/xml" })), a = document.createElement("a");
      a.href = url; a.download = "gelaende.xml"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (drehungFehlt(geo)) toast.warning(tz("Die Drehung fehlt in der Bauaufnahme: Die LandXML nimmt die Planachsen als Gitternord an."));
    } catch (e) { toast.error(`${tz("LandXML konnte nicht geschrieben werden")}: ${/** @type {any} */ (e)?.message || e}`); }
  };
  const erdmassen = useMemo(() => (gelaendeDemo ? null : erdmassenZwischen(gelaende.bestand, gelaende.neu)), [gelaende, gelaendeDemo]);
  // 108-10: the governing ground for the checks (openings below ground, 1,40-m rule): the new ground where one is modelled, else the existing
  // one; never the invented offline heights. Model metres, m relative to ±0,00.
  const gelaendeFn = useMemo(() => {
    const r = gelaende.neu || (gelaendeDemo ? null : gelaende.bestand);
    return r ? (/** @type {{x: number, z: number}} */ p) => hoeheBei(r, p) : null;
  }, [gelaende, gelaendeDemo]);

  // PW-05: Sketch des Projekts (BIT Sketcher) als read-only Grundriss-Overlay.
  // Kein Solver nötig — nur Anzeige der gespeicherten Geometrie.
  const sketchObj = useMemo(() => {
    if (!sketchJson) return null;
    try {
      const s = Sketch.deserialize(sketchJson);
      return s.points.size || s.circles.size ? s : null;
    } catch {
      return null; // korrupter Stand → Overlay weglassen statt crashen
    }
  }, [sketchJson]);
  // Sketch-Punkte in Plan-Koordinaten (Y-Flip) für die BBox-Erweiterung.
  const sketchBounds = useMemo(
    () => (sketchObj ? [...sketchObj.points.values()].map((p) => ({ x: p.x, z: -p.y })) : undefined),
    [sketchObj]
  );

  // ---- Sketch-Editing direkt im Grundriss (Phase 34-05, PW-05 Ausbau) ----
  // Mutable Sketch-Instanz + Solver nur im Edit-Modus; geschrieben wird über
  // saveBimModel ins Feld sketch_layer — derselbe Pfad wie der BIT Sketcher
  // (nie gleichzeitig gemountet: eigene Route vs. dieser Tab). runSolve ist
  // synchron, daher keine Solver-Reentranz; solver.js NUR lazy (LGPL-Chunk).
  const [sketchEdit, setSketchEdit] = useState(false);
  const [sketchTool, setSketchTool] = useState("line"); // line | select
  const [sketchDraft, setSketchDraft] = useState(null); // Linienzug-Draft (Sketch-Koord.)
  const [sketchVersion, setSketchVersion] = useState(0);
  const [sketchSolve, setSketchSolve] = useState(null);
  const [sketchSolverStatus, setSketchSolverStatus] = useState("aus");
  const sketchEditRef = useRef(null);
  const sketchSolverRef = useRef(null);
  // Review-Fixes 34-05: die Instanz gehört zu GENAU EINEM Projekt, und
  // geschrieben wird nur, was sich gegenüber dem geladenen Stand geändert hat.
  const sketchProjektRef = useRef(null); // projectId, zu dem sketchEditRef gehört
  const lastSavedSketchRef = useRef(null); // JSON-String des zuletzt geladenen/gespeicherten Stands

  const resolveSketch = (extra = []) => {
    if (sketchSolverRef.current && sketchEditRef.current) {
      setSketchSolve(runSolve(sketchSolverRef.current, sketchEditRef.current, { extraConstraints: extra }));
    }
    setSketchVersion((v) => v + 1);
  };

  // Ungespeicherte Sketch-Änderungen JETZT schreiben (Modus-Ende, Tab-Wechsel,
  // Projektwechsel) — nur bei echter Änderung gegenüber lastSaved (Review-Fix:
  // das bloße Betreten des Modus darf keinen Write auslösen).
  const flushSketch = (pid) => {
    if (!pid || !sketchEditRef.current || sketchProjektRef.current !== pid) return;
    const json = sketchEditRef.current.serialize();
    const sig = JSON.stringify(json);
    if (sig === lastSavedSketchRef.current) return;
    lastSavedSketchRef.current = sig;
    // 115-05a (A-3): bimModelNachschreiben — for the open project the same as saveBimModel; on a project switch it writes on the
    // left project's own base and no longer moves the one-project cache back to it (the new project's stream stayed deaf before)
    // 115-05b (E-5): a refused flush ({geschrieben: false}) or a failed one is said, with the same note as the studio's own flush
    nachschreibenMitHinweisRef.current({ pid, patch: { sketch_layer: json } });
    if (pid === projectId) setSketchJson(json);
  };
  const flushSketchRef = useRef(null);
  flushSketchRef.current = flushSketch;

  const startSketchEdit = async () => {
    // Review-Fix (Race): Instanz IMMER aus dem GELADENEN Stand des aktuellen
    // Projekts aufbauen (loadBimModel ist gecacht und save-kohärent) — nie aus
    // einem evtl. noch nicht geladenen sketchJson oder einer Fremd-Instanz.
    if (!sketchEditRef.current || sketchProjektRef.current !== projectId) {
      let quelle = null;
      try {
        const m = projectId ? await loadBimModel(projectId) : null;
        quelle = m?.sketch_layer || null;
      } catch {
        quelle = sketchJson; // offline: bester bekannter Stand
      }
      try {
        sketchEditRef.current = quelle ? Sketch.deserialize(quelle) : new Sketch();
      } catch {
        sketchEditRef.current = new Sketch();
      }
      sketchProjektRef.current = projectId;
      lastSavedSketchRef.current = JSON.stringify(sketchEditRef.current.serialize());
    }
    setSketchEdit(true);
    setView("grundriss");
    setSketchDraft(null);
    if (!sketchSolverRef.current) {
      setSketchSolverStatus("lädt…");
      try {
        const m = await import("@sketch/lib/solver.js"); // lazy — LGPL-Chunk-Trennung!
        sketchSolverRef.current = await m.getSolver();
        setSketchSolverStatus("bereit");
      } catch (e) {
        setSketchSolverStatus(`Fehler: ${e.message}`);
      }
    }
    resolveSketch();
  };
  const stopSketchEdit = () => {
    flushSketch(projectId); // Review-Fix: letzter Stand darf nicht im Debounce sterben
    setSketchEdit(false);
    setSketchDraft(null);
  };

  // Projektwechsel/Unmount: erst den ALTEN Stand flushen (Closure hält die
  // alte projectId), dann die Instanz verwerfen — sonst schriebe der Debounce
  // den Sketch von Projekt A nach Projekt B (Review-Befund, critical).
  useEffect(() => {
    return () => {
      flushSketchRef.current?.(projectId);
      sketchEditRef.current = null;
      sketchProjektRef.current = null;
      lastSavedSketchRef.current = null;
      setSketchEdit(false);
      setSketchVersion(0);
      setSketchSolve(null);
      setSketchDraft(null);
    };
  }, [projectId]);

  // Mutationen (Muster SketchStudio): Linienzug + Solver-Drag.
  const sketchEndpunkt = (spec) =>
    spec.pointId ? spec.pointId : sketchEditRef.current.addPoint(spec.x, spec.y).id;
  const sketchAddSegment = (startSpec, endSpec, autoConstraint) => {
    const sk = sketchEditRef.current;
    const p1 = sketchEndpunkt(startSpec);
    if (endSpec.pointId === p1) return p1;
    const start = sk.points.get(p1);
    if (endSpec.pointId == null && start && endSpec.x === start.x && endSpec.y === start.y) return p1;
    const p2 = sketchEndpunkt(endSpec);
    if (autoConstraint === "horizontal") sk.points.get(p2).y = sk.points.get(p1).y;
    if (autoConstraint === "vertical") sk.points.get(p2).x = sk.points.get(p1).x;
    const { id } = sk.addLine(p1, p2);
    if (autoConstraint) sk.addConstraint({ type: autoConstraint, line: id });
    resolveSketch();
    return p2;
  };
  const sketchDragPoint = (pointId, x, y) => {
    if (!sketchSolverRef.current) {
      const p = sketchEditRef.current.points.get(pointId);
      if (p) {
        p.x = x;
        p.y = y;
      }
      setSketchVersion((v) => v + 1);
      return;
    }
    resolveSketch([{ type: "drag", point: pointId, x, y }]);
  };

  // Persistenz: debounced über saveBimModel (Feld sketch_layer) + lokalen
  // sketchJson-Stand nachziehen, damit die read-only Anzeige aktuell bleibt.
  // Guards (Review-Fixes): nur für die Projekt-eigene Instanz, nur bei echter
  // Änderung gegenüber lastSaved (Modus-Eintritt allein schreibt nichts).
  useEffect(() => {
    if (!sketchEdit || sketchVersion === 0 || !projectId) return undefined;
    if (!sketchEditRef.current || sketchProjektRef.current !== projectId) return undefined;
    const t = setTimeout(async () => {
      try {
        const json = sketchEditRef.current.serialize();
        const sig = JSON.stringify(json);
        if (sig === lastSavedSketchRef.current) return;
        await saveBimModel(projectId, { sketch_layer: json });
        lastSavedSketchRef.current = sig;
        setSketchJson(json);
      } catch {
        /* offline: nächste Änderung versucht es erneut */
      }
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sketchVersion, sketchEdit, projectId]);

  // Edit-Modus: Bounds live aus der editierten Instanz.
  const sketchEditBounds = useMemo(() => {
    if (!sketchEdit || !sketchEditRef.current) return undefined;
    return [...sketchEditRef.current.points.values()].map((p) => ({ x: p.x, z: -p.y }));
  }, [sketchEdit, sketchVersion]);

  // Regel-Öffnungen der Hülle (Auto-Fenster je ~3,5 m + Eingangstür) — EINE
  // Quelle für 3D und IFC-Export, damit Modell und Export nicht auseinandergehen
  // (KD-16). Benutzerplatzierte Öffnungen verdrängen das Auto-Fenster an
  // derselben Stelle (keine überlappenden Löcher/Voids).
  // 108-01: the global roof form once (globalesDach) — section, 3D and solid relations read the same roof; the section axis across the ridge
  const globalDach = useMemo(() => globalesDach(model, dachform, dachneigung, gs), [model, dachform, dachneigung, gs]);
  // W-1118-07: the ONE chimney of the model (record expose_layer.kamin, edited in the exposé panel) as a building element — plan, section, 3D and IFC
  const kaminEl = useMemo(() => kaminElement(exposeLayer && typeof exposeLayer === "object" ? /** @type {any} */ (exposeLayer).kamin : null, { model, geschosse: gs, dach: globalDach }), [exposeLayer, model, gs, globalDach]);
  // Musterhaus 16.12.2026: the dormers as DRAWN — with the automatic casement post where an inner wall of the top storey meets the window
  // (gauben.gaubenAutoTeilung). Plan, sheet, section, iso, 3D, exposé and IFC read this list; editing and saving keep the raw `gauben`.
  const gaubenGezeichnet = useMemo(() => gaubenAutoTeilung(gauben, model, globalDach, gs, customWalls), [gauben, model, globalDach, gs, customWalls]);
  // 2.3 (108-13b): the hull openings of the model = the placed ones + the knee-wall part of every flush dormer's window (derived from
  // `gauben`, never stored). 3D, plan, sheet, solids and IFC read this list; editing and the exposé keep reading `envOpenings`.
  const envOeffnungenModell = useMemo(() => {
    const abgeleitet = gaubenHuellOeffnungen(gaubenGezeichnet, model, globalDach, gs);
    return abgeleitet.length ? [...envOpenings, ...abgeleitet] : envOpenings;
  }, [envOpenings, gaubenGezeichnet, model, globalDach, gs]);
  const placedEnv = useMemo(
    () => envOeffnungenModell.map((o) => ({ level: o.level, edge: o.edge, u: o.u, width: oeffnungsMasse(o).w })), // 107-04: own width of the opening first
    [envOeffnungenModell],
  );
  // 108-01 (D-EFH-04): the entrance in effect — a stored choice wins, "not set" is off with an own hull door on the ground floor
  const eingangAn = eingangWirksam(entranceCfg, envOpenings);
  const entranceWirksam = useMemo(() => ({ ...entranceCfg, enabled: eingangAn }), [entranceCfg, eingangAn]);
  const autoOpenings = useMemo(
    // 108-04: + the governing terrain, so a released basement edge keeps only windows above the ground (108-10 rest)
    () => autoEnvOpenings(model.walls, { entrance: entranceWirksam, autoFenster, gelaendeFn, umriss: model.footprint }, placedEnv),
    [model, entranceWirksam, placedEnv, autoFenster, gelaendeFn],
  );
  // W-1118-26: window-area proof per room (BayBO Art. 45 Abs. 2, 1/8 of the net area) from the windows the model really has — hull
  // (placed + rule windows) and drawn walls; read by the room stamp in the plan and the room inspector
  const raumNachweise = useMemo(() => {
    const fenster = fensterFuerNachweis({ huellWaende: model.walls, huellOeffnungen: [...envOeffnungenModell, ...autoOpenings], waende: customWalls, oeffnungen: customWindows });
    const waende = [...model.walls, ...customWalls];
    return new Map(customZones.map((z) => [z._idx, { fenster: fensterflaechenNachweis(z, { netto_m2: nettoFlaeche_m2(z, { stuetzen: customColumns, zonen: customZones, waende }), fenster, alleZonen: customZones }) }]));
  }, [model, envOeffnungenModell, autoOpenings, customWalls, customWindows, customZones, customColumns]);
  /** 108-01: the effective entrance opening for plan and PDF (null = off: no door symbol, no dimension cut). */
  const eingangOeffnung = useMemo(() => entranceOpening(model.walls, entranceWirksam), [model, entranceWirksam]);
  /**
   * 124-10 × 108-10b: fall height in front of an opening for the default fall-protection height of a fixed lower glazing — floor level
   * minus the lowest governing ground outside the wall (gelaendePruefung.fallhoeheVorOeffnung). Without terrain, or for an inner wall,
   * the wall bottom above ±0,00 as before (124-10 assumption: terrain at ±0,00).
   * @param {{a: {x: number, z: number}, b: {x: number, z: number}}} w host wall (m) @param {number} u middle along the wall (m)
   * @param {number} breite_m opening width (m) @param {number} boden_m floor level = wall bottom, m relative to ±0,00
   * @returns {number} m
   */
  const fallhoeheAn = useCallback((w, u, breite_m, boden_m) => {
    const r = fallhoeheVorOeffnung({ a: w.a, b: w.b, u, breite_m, boden_m, umriss: model.footprint, hoeheFn: gelaendeFn });
    return r ? r.fallhoehe_m : boden_m;
  }, [model, gelaendeFn]);
  /** The same for the screen plan (BimPlan2D fallhoeheFn): hull walls carry `elevation`, drawn walls their bottom from the storey table. */
  const fallhoeheFuerPlan = useCallback((/** @type {any} */ o, /** @type {any} */ w, /** @type {number} */ breite_m, /** @type {number} */ u) =>
    fallhoeheAn(w, u, breite_m, w.edge != null && w._idx == null ? Number(w.elevation) || 0 : unterkante(w, gs)), [fallhoeheAn, gs]);
  // 108-03: the hull walls of the top storey with their profile under that roof (gable walls up to the ridge); same model object without a pitched roof
  const giebel = useMemo(() => mitGiebelProfilen(model, globalDach), [model, globalDach]);
  // 108-03 follow-up (user 08.11.2026 "die selektierte Wand durchdringt das Dach"): drawn walls of the attic are cut at the global roof in 3D and
  // IFC without the switch "Wände verschneiden" — same profile helper as the gable walls; walls the roof does not touch stay the same objects
  const customWallsAmDach = useMemo(() => mitWandProfilen(customWalls, globalDach, Math.max(0, storeys - 1), (w) => ({ hoehe_m: wandHoehe(w, gs), elevation_m: unterkante(w, gs), dicke_m: wandGeometrie(w).dicke_m })), [customWalls, globalDach, storeys, gs]);
  // 108-02 (D-EFH-01): full-storey rule of the attic storey (the top storey with a knee wall) from the same roof: floor = top of the
  // structural slab under it (eaves − knee wall) [ASSUMED: no floor build-up], area = the footprint. A hint, never a block (vollgeschoss.js).
  const vollgeschossDg = useMemo(() => {
    if (model.kniestock_m == null || !globalDach || !globalDach.ok) return null;
    const boden = Number(model.traufhoehe_m) - Number(model.kniestock_m);
    // 108-10: the 1,40-m rule of the attic. Its ceiling is the roof; when already its FLOOR lies on average more than 1,40 m above the ground,
    // the ceiling does too (sufficient condition) — only then the rule counts as met, else it stays unchecked (no false "kein Vollgeschoss")
    const boden_ueber = gelaendeFn ? umrissUeberGelaende(model.footprint, boden, gelaendeFn) : null;
    const ueberGelaende_m = boden_ueber && boden_ueber.mittel_m > VOLLGESCHOSS_UEBER_GELAENDE_M ? boden_ueber.mittel_m : null;
    return vollgeschossAusDach({ grundriss: model.footprint, dachEbenen: dachEbenen(globalDach), boden_m: boden, ueberGelaende_m });
  }, [model, globalDach, gelaendeFn]);
  // W-1118-27: clear height per storey (finished floor to the underside of the ceiling slab) for the storey table; entering it sets the storey height
  const lichteHoehen = useMemo(() => new Map(lichteHoehenJeGeschoss({ model, geschosse: gs, gezeichnet: customSlabs }).map((z) => [z.level, z])), [model, gs, customSlabs]);
  // 124-12 (W-1118-06): the attic (same floor and roof as vollgeschossDg) with its dormers — clear height of the rooms after WoFlV § 4
  const dgHoehen = useMemo(() => dachgeschossHoehen({ model, dach: globalDach, gauben, geschosse: gs }), [model, globalDach, gauben, gs]);
  /** @type {"x"|"z"} */
  const schnittAchse = schnittAchseWahl ?? schnittAchseQuerZumFirst(globalDach) ?? "x";
  // 115-08 (W-1115-08): the ONE frame of the shown section — axis plus the stored position / view direction of its line
  const schnittR = useMemo(() => schnittRahmenAus(schnittAchse, schnittLinien), [schnittAchse, schnittLinien]);
  // 108-10: terrain profiles along the section line, 3 m beyond the building on both sides (the reach of the ground line). The existing
  // ground of the elevation model goes into the drawing as an assumption; the invented offline heights never do.
  const gelaendeSchnitt = useMemo(() => {
    const fp = Array.isArray(model.footprint) ? model.footprint : [];
    if (fp.length < 3) return null;
    const werte = fp.map((/** @type {{x: number, z: number}} */ q) => schnittR.s(q)); // 115-08: s of the section frame
    const von = Math.min(...werte) - 3, bis = Math.max(...werte) + 3;
    const bestand = gelaendeDemo ? [] : gelaendeProfil(gelaende.bestand, schnittR, von, bis);
    const neu = gelaendeProfil(gelaende.neu, schnittR, von, bis);
    return bestand.length || neu.length ? { bestand, neu, annahme: gelaende.quelleBestand === "hoehenmodell" } : null;
  }, [gelaende, gelaendeDemo, model.footprint, schnittR]);

  // ---- 107-04: opening chain (host, sizes, height anchor, new opening) ----
  // The walls an opening can sit in (drawn + hull walls), for wirtVon() — the ONE host resolver (also used by the IFC export).
  const wirtModell = useMemo(() => ({ customWalls, huelle: giebel.model.walls, werkstatt: null, projektId: projectId || null, geschosse: gs }), [customWalls, giebel, projectId, gs]); // 108-03: hull walls with their roof profile
  /** Stores a record made by neueOeffnung() in its array (the plan click and the 3D click both end here). */
  const oeffnungSetzen = ({ scope, satz }) => (scope === "env" ? setEnvOpenings : setCustomWindows)((os) => [...os, satz]);
  /**
   * Sizes of an opening on its wall (own width/height/sill first, then the type), the sill converted to the wall bottom when the opening names
   * another height anchor (bruestung_bezug okrd/okff: the floor slab of the storey below is looked up). 3D, plan and checks read this.
   * @param {any} o opening record
   * @param {{a: {x: number, z: number}, b: {x: number, z: number}, level?: number}} w its wall
   * @param {number} unterkante_m bottom edge of the wall in m
   */
  const masseAmWand = (o, w, unterkante_m) => {
    if (o.bruestung_bezug !== "okrd" && o.bruestung_bezug !== "okff") return oeffnungsMasse(o);
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1, u = o.u ?? len / 2;
    const punkt = { x: w.a.x + ((w.b.x - w.a.x) / len) * u, z: w.a.z + ((w.b.z - w.a.z) / len) * u };
    return oeffnungsMasse(o, ankerFuerWand({ level: w.level || 0, unterkante_m }, gs, { huelle: model.slabs, gezeichnet: customSlabs }, punkt));
  };
  /**
   * Musterhaus 06.12.2026: the part of the hull openings of the storey BELOW that reaches above that storey's wall into this hull wall (same
   * edge) — e.g. a stair window over the landing whose head lies above the next floor. Only the hole is cut here (3D, solids); the
   * opening stays one record of its own storey (plan, IFC, exposé frame read that). Before, the upper wall closed the window's head.
   * @param {any} w hull wall of the built model (level, edge, elevation in m)
   * @param {any[]} walls all hull walls (to find the wall below on the same edge)
   * @returns {Array<{u: number, sill: number, width: number, height: number, abUnten: true}>} cuts in m, sill above this wall's bottom (0)
   */
  const ueberstandVonUnten = (w, walls) => {
    const unten = walls.find((x) => x.level === w.level - 1 && x.edge === w.edge && !x.unterirdisch);
    if (!unten || !Number.isFinite(Number(unten.elevation)) || !Number.isFinite(Number(w.elevation))) return [];
    /** @type {Array<{u: number, sill: number, width: number, height: number, abUnten: true}>} */
    const aus = [];
    for (const e of envOeffnungenModell) {
      if (e.level !== unten.level || e.edge !== w.edge) continue;
      const ty = masseAmWand(e, unten, unten.elevation);
      const oben = Number(unten.elevation) + ty.sill + ty.h - Number(w.elevation); // m above this wall's bottom
      if (oben > 0.01) aus.push({ u: e.u, sill: 0, width: ty.w, height: oben, abUnten: true });
    }
    return aus;
  };
  // 108-10: openings of the outer walls below the ground in front of them, and the 1,40-m rule per basement storey. Hull openings only (drawn
  // walls may be inner walls — the ground inside the house is no measure); a warning in the layer panel, never a block.
  const gelaendePruefung = useMemo(() => {
    if (!gelaendeFn) return null;
    /** @type {Array<{kind: string, level: number, edge: number, unter_m: number, ganz: boolean, schacht?: boolean}>} */
    const unter = [];
    const pruefe = (/** @type {any} */ o) => {
      const wirt = wirtVon(o, wirtModell);
      if (!wirt || wirt.familie !== "huelle") return;
      const m = masseAmWand(o, wirt.wand, wirt.wand.unterkante_m);
      const sill = wirt.wand.unterkante_m + m.sill;
      const r = oeffnungGegenGelaende({ a: wirt.wand.a, b: wirt.wand.b, u: wirt.u ?? o.u, breite_m: m.w, bruestung_m: sill, oben_m: sill + m.h, umriss: model.footprint, hoeheFn: gelaendeFn });
      // W-1118-24: an opening with a light well stays in the list, marked — the panel shows it as covered, not as a warning
      if (r && r.unter_m > UNTER_GELAENDE_TOL_M) unter.push({ kind: o.kind || "window", level: o.level, edge: o.edge, unter_m: r.unter_m, ganz: r.ganz, schacht: !!lichtschachtVon(o) });
    };
    envOpenings.forEach(pruefe);
    autoOpenings.forEach(pruefe);
    const geschosse = geschosseGegenGelaende(model.storeys, model.footprint, gelaendeFn).filter((g) => g.level < 0);
    return { unter, geschosse };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gelaendeFn, envOpenings, autoOpenings, wirtModell, model, customSlabs, gs]);
  // ---- W-1118-23: terrain per building corner — plinth per side, outside stair, elevations ----
  // the two layers as height functions for the elevations (existing ground never from the invented offline heights)
  const gelaendeFnBestand = useMemo(() => {
    const r = gelaendeDemo ? null : gelaende.bestand;
    return r ? (/** @type {{x: number, z: number}} */ p) => hoeheBei(r, p) : null;
  }, [gelaende, gelaendeDemo]);
  const gelaendeFnNeu = useMemo(() => {
    const r = gelaende.neu;
    return r ? (/** @type {{x: number, z: number}} */ p) => hoeheBei(r, p) : null;
  }, [gelaende]);
  // visible plinth per side against the ground floor level (±0,00 = level 0 of the storey table)
  const gelaendeSockel = useMemo(() => sockelJeSeite(model.footprint, gelaendeFn, { okff_m: elevationOf(0, gs) }), [model.footprint, gelaendeFn, gs]);
  // 108-04: ALL hull openings as one resolved list (placed incl. the knee-wall part of flush dormer windows, rule windows, entrance) with
  // the sizes 3D cuts (masseAmWand), the 124-10 transom and the fall height in front (108-10b). Section (screen and sheet), elevations
  // and the exposé read it — the same openings as 3D and IFC.
  const huellOeffnungen = useMemo(() => huellOeffnungenListe({
    walls: model.walls, placed: envOeffnungenModell, regel: autoOpenings,
    masse: (o, w) => masseAmWand(o, w, w.elevation),
    fallhoehe: (o, w, m, u) => fallhoeheAn(w, u, m.w, Number(w.elevation) || 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [model, envOeffnungenModell, autoOpenings, fallhoeheAn, customSlabs, gs]);
  // W-1118-24: the light wells of the placed hull openings (record field `lichtschacht`), built from the same resolved sizes as 3D and
  // the section, their top on the governing terrain (gelaendeFn — heights per building corner, 108-10b). Plan, section, elevation, 3D
  // and IFC read this one list. Rule openings carry no record of their own and get no well [ASSUMED: a basement window is placed].
  const lichtschaechte = useMemo(() => {
    /** @type {Array<import("@core/lib/bauteil/lichtschacht.js").LichtschachtKoerper>} */
    const out = [];
    for (const o of huellOeffnungen) {
      if (o.quelle !== "eigen") continue;
      const schacht = lichtschachtVon(o.satz);
      const wirt = schacht ? wirtVon(o.satz, wirtModell) : null;
      if (!wirt) continue;
      const k = lichtschachtKoerper({ wand: wirt.wand, u: o.u, breite_m: o.width, bruestung_m: o.unten_m, oben_m: o.unten_m + o.height, umriss: model.footprint, hoeheFn: gelaendeFn, schacht });
      if (k) out.push({ ...k, schluessel: `env:${o.level}:${o.edge}:${o.satz?._idx ?? ""}` });
    }
    return out;
  }, [huellOeffnungen, wirtModell, model, gelaendeFn]);
  // hull openings with their sizes for the elevations — from the one list (before: placed and rule openings resolved here once more)
  const ansichtOeffnungen = useMemo(() => {
    /** @type {import("@designer/lib/ansichtGrafik").AnsichtOeffnung[]} */
    const out = [];
    for (const o of huellOeffnungen) {
      const w = model.walls.find((/** @type {any} */ x) => x.level === o.level && x.edge === o.edge);
      if (!w) continue;
      out.push({ a: w.a, b: w.b, u: o.u, breite_m: o.width, unten_m: o.unten_m, oben_m: o.unten_m + o.height, art: o.kind, riegel_m: o.riegel_m != null ? o.unten_m + o.riegel_m : null, pfosten_m: o.pfosten_m });
    }
    return out;
  }, [huellOeffnungen, model]);
  // outside stair in front of the entrance: the automatic entrance in effect, else the first own door of the ground floor [ASSUMED: the
  // entrance of a house with its own doors is the first door placed on level 0]; it follows the governing ground (aussentreppeBedarf)
  const aussentreppe = useMemo(() => {
    if (!gelaendeFn) return null;
    const tuer = eingangOeffnung || envOpenings.find((/** @type {any} */ o) => o?.kind === "door" && (Number(o.level) || 0) === 0);
    const wirt = tuer ? wirtVon(tuer, wirtModell) : null;
    if (!tuer || !wirt) return null;
    const m = masseAmWand(tuer, wirt.wand, wirt.wand.unterkante_m);
    const r = aussentreppeBedarf({ a: wirt.wand.a, b: wirt.wand.b, u: wirt.u ?? tuer.u, breite_m: m.w, schwelle_m: wirt.wand.unterkante_m + m.sill, umriss: model.footprint, hoeheFn: gelaendeFn });
    return r ? { ...r, wand: { a: wirt.wand.a, b: wirt.wand.b } } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gelaendeFn, eingangOeffnung, envOpenings, wirtModell, model, customSlabs, gs]);
  // corner rows of the card: stored value and the height the drawings use, per layer
  const gelaendeEckZeilen = useMemo(() => eckZeilen(model.footprint, gelaendeLayer, { bestand: gelaendeFnBestand, neu: gelaendeFnNeu }), [model.footprint, gelaendeLayer, gelaendeFnBestand, gelaendeFnNeu]);
  /** Stores one corner height (or clears it); a value outside ±50 m (a typed sea level) is refused with the reason. */
  const gelaendeEckeSetzen = (/** @type {{x: number, z: number}} */ p, /** @type {"bestand"|"neu"} */ art, /** @type {number|null} */ wert) => {
    try { setGelaendeLayer(punktSetzen(gelaendeLayer, p, art, wert)); setGelaendeEckFehler(""); } catch (e) { setGelaendeEckFehler(String(/** @type {any} */ (e)?.message || e)); }
  };
  /**
   * One elevation as a sheet graphic (screen, single PDF and plan set build it here, so they cannot differ).
   * @param {import("@core/lib/massing/gelaendeSockel.js").Richtung} richtung @param {number} massstab denominator @param {boolean} sw black and white
   * @param {Record<string, boolean>|null} vis layer visibility
   */
  const ansichtGrafikFuer = (richtung, massstab, sw, vis) => ansichtGrafik({
    model, dach: globalDach, richtung, massstab, sw, layerVis: vis, t: tz,
    gelaende: { bestand: gelaendeFnBestand, neu: gelaendeFnNeu, annahme: gelaende.quelleBestand === "hoehenmodell" },
    oeffnungen: ansichtOeffnungen, treppe: aussentreppe, treppeWand: aussentreppe?.wand || null,
    lichtschaechte, // W-1118-24: grating line and the hidden well
    materialien: { fassade: huelleErscheinung, dach: huellMaterial(materialLayer, "dach"), sockel: huellMaterial(materialLayer, "sockel") }, // 115-06
  });
  /** The type object of an opening with its own sizes laid over it (columns, rows, glass from the type) — what buildGlazing needs. */
  const typAmWand = (o, w, unterkante_m) => ({ ...openingTypeById(o.kind, o.typeId), ...masseAmWand(o, w, unterkante_m) });
  // Executed penetrations of the openings planning that lie IN their host wall (drawn or hull): a hole through all layers, like an opening without a filling.
  // The host is found by its GUID (bauteil_guid); u = x/y projected on the wall axis, the sill from z (middle) minus half the height.
  const durchbruchLoecher = useMemo(() => durchbrueche.flatMap((d) => {
    if (d?.status !== "ausgefuehrt") return [];
    const wirt = wirtVon(d, wirtModell);
    if (!wirt || (wirt.familie !== "gezeichnet" && wirt.familie !== "huelle")) return [];
    if (!durchbruchImWirt(d, wirt).innen) return []; // like the IFC export: one that misses its host stays a provision (marker) and is named by check 12
    if (durchbruchTiefe(d, wirt)) return []; // a slot (t < wall thickness) is a recess, not a hole through every layer: shown as a marker (durchbruchVormerkungen)
    const rund = d.form === "rund", b = Number(rund ? d.d : d.b), h = Number(rund ? d.d : d.h);
    if (!(b > 0) || !(h > 0) || wirt.u == null || !Number.isFinite(Number(d.z))) return [];
    return [{ schluessel: wirt.schluessel, u: wirt.u, sill: Number(d.z) - h / 2 - wirt.wand.unterkante_m, width: b, height: h, rund }];
  }), [durchbrueche, wirtModell]);
  // Planned penetrations (and executed ones that miss their host): translucent boxes at their place, so they can be seen against the wall (no hole).
  const durchbruchVormerkungen = useMemo(() => durchbrueche.flatMap((d) => {
    if (!d || d.status === "abgelehnt") return [];
    const rund = d.form === "rund", b = Number(rund ? d.d : d.b), h = Number(rund ? d.d : d.h);
    if (!(b > 0) || !(h > 0) || ![d.x, d.y, d.z].every((v) => v != null && Number.isFinite(Number(v)))) return [];
    const wirt = wirtVon(d, wirtModell);
    if (d.status === "ausgefuehrt" && wirt && (wirt.familie === "gezeichnet" || wirt.familie === "huelle") && durchbruchImWirt(d, wirt).innen && !durchbruchTiefe(d, wirt)) return []; // that one is a hole (durchbruchLoecher)
    const tiefe = Number(d.t) > 0 ? Number(d.t) : wirt ? wirt.wand.dicke_m + 0.04 : DURCHBRUCH_TIEFE_OHNE_WIRT_M;
    const ang = wirt ? Math.atan2(wirt.wand.b.z - wirt.wand.a.z, wirt.wand.b.x - wirt.wand.a.x) : 0;
    return [{ nr: d.nr || d.id, x: Number(d.x), y: Number(d.z), z: Number(d.y), b, h, tiefe, ang, rund }];
  }), [durchbrueche, wirtModell]);
  // ---- 107-10: stored solid relations (Fachlayer solidrelationen_layer, version 1) — "Wand abschrägen gegen Dach" ----
  const [seoLayer, setSeoLayer] = useFachlayer(projectId, "solidrelationen_layer", SOLIDRELATIONEN_LEER, { entwurf: true }); // 115-05c: a draft field
  const seoAktiv = useMemo(() => relationenVon(seoLayer).some((r) => r.aktiv), [seoLayer]);
  // 115-05c (K8 fallback): the live merge (holder, registered once per project) re-keys own relations of renumbered elements
  const seoRef = useRef({ layer: seoLayer, setzen: setSeoLayer });
  seoRef.current = { layer: seoLayer, setzen: setSeoLayer };
  // ---- 107-09: priority-based connections (switch "Wände verschneiden") ----
  // Lazy module (bands + solids + plan/section outlines); never loaded while the switch is off, so the csg chunk is not either.
  const csgCache = useCsgCache(projectId);
  const csgCacheRef = useRef(csgCache);
  csgCacheRef.current = csgCache;
  const [vModul, setVModul] = useState(/** @type {typeof import("@core/lib/bauteil/solidAbleitung.js")|null} */ (null));
  const [vFehler, setVFehler] = useState(/** @type {string|null} */ (null));
  useEffect(() => {
    if (!verschneidung || vModul) return undefined;
    let aktiv = true;
    import("@core/lib/bauteil/solidAbleitung.js").then((m) => { if (aktiv) { setVModul(m); setVFehler(null); } })
      .catch((e) => { if (aktiv) setVFehler(String(e?.message || e)); });
    return () => { aktiv = false; };
  }, [verschneidung, vModul]);
  // resolved opening sizes per wall key — the same holes as the 3D build-up (rule openings, placed ones, executed penetrations)
  const vOeffnungen = useMemo(() => {
    if (!verschneidung && !seoAktiv) return null; // 107-10: the wall-under-roof solids need the same holes
    /** @type {Map<string, Array<{u: number, width: number, height: number, sill: number}>>} */
    const m = new Map();
    for (const w of model.walls) {
      const k = `env:${w.level}:${w.edge}`;
      const ops = autoOpenings.filter((o) => o.level === w.level && o.edge === w.edge).map((o) => ({ u: o.u, sill: o.sill, width: o.width, height: o.height }));
      envOeffnungenModell.filter((e) => e.level === w.level && e.edge === w.edge).forEach((e) => { const ty = masseAmWand(e, w, w.elevation); ops.push({ u: e.u, sill: ty.sill, width: ty.w, height: ty.h }); }); // 2.3: incl. flush dormer windows
      ops.push(...ueberstandVonUnten(w, model.walls)); // Musterhaus 06.12.2026: head of an opening of the storey below
      m.set(k, ops);
    }
    for (const w of customWalls) {
      const elev = unterkante(w, gs);
      m.set(`cw:${w._idx}`, customWindows.filter((cw) => cw.wallIdx === w._idx).map((cw) => { const ty = masseAmWand(cw, w, elev); return { u: cw.u, sill: ty.sill, width: ty.w, height: ty.h }; }));
    }
    // [ASSUMED] a round penetration is cut as its bounding rectangle (rule of the CSG core 107-14, wandSolid)
    for (const l of durchbruchLoecher) m.get(l.schluessel)?.push({ u: l.u, sill: l.sill, width: l.width, height: l.height });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verschneidung, seoAktiv, model, customWalls, customWindows, envOeffnungenModell, autoOpenings, durchbruchLoecher, gs]);
  const vGuids = useMemo(() => {
    /** @type {Map<string, string>} */
    const m = new Map();
    for (const w of model.walls) m.set(`env:${w.level}:${w.edge}`, huellwandGuid(projectId || null, w.level, w.edge));
    for (const w of customWalls) m.set(`cw:${w._idx}`, bauteilGuid(projectId || null, "customWalls", w));
    return m;
  }, [model, customWalls, projectId]);
  // the cleaned bands of every storey (synchronous, cheap) — the analytic reference and the fallback of plan and section
  const vBaender = useMemo(() => (verschneidung && vModul && vOeffnungen
    ? vModul.modellBaender(vModul.verschneidungsWaende(model, customWalls, { geschosse: gs, oeffnungen: vOeffnungen, guids: vGuids }), { geschosse: gs })
    : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [verschneidung, vModul, vOeffnungen, vGuids, model, customWalls, gs, aufbautenKey]);
  // the bands the solids are built from: plus the drawn slabs of a higher priority the wall layers lose (review 107-09, mitDeckenAbzuegen)
  const vBaenderSolid = useMemo(() => (vBaender && vModul ? vModul.mitDeckenAbzuegen([...vBaender.jeSchluessel.values()].flat(), customSlabs, { geschosse: gs }) : null),
    [vBaender, vModul, customSlabs, gs]);
  const [vSolids, setVSolids] = useState(/** @type {{waende: Map<string, any>, decken: Map<string, any>}|null} */ (null));
  const [vRechnet, setVRechnet] = useState(false);
  /** promise of the running derivation (a PDF/DXF export waits for it, so the sheet never depends on the moment) */
  const vLaufRef = useRef(/** @type {Promise<{waende: Map<string, any>, decken: Map<string, any>}|null>|null} */ (null));
  useEffect(() => {
    if (!vBaenderSolid || !vModul) { setVSolids(null); setVRechnet(false); vLaufRef.current = null; return undefined; }
    let abgebrochen = false;
    setVRechnet(true);
    const lauf = (async () => {
      const alle = vBaenderSolid;
      const ctx = { cache: csgCacheRef.current, abbruch: () => abgebrochen, geschosse: gs };
      const waende = await vModul.wandSolids(alle, vGuids, ctx);
      const kerne = vModul.wandKerne(alle);
      const decken = new Map();
      for (const sl of customSlabs) {
        if (abgebrochen) break;
        const r = await vModul.deckenSolid(sl, kerne, { ...ctx, guid: bauteilGuid(projectId || null, "customSlabs", sl) });
        if (r) decken.set(r.schluessel, r);
      }
      if (abgebrochen) {
        for (const e of [...waende.values(), ...decken.values()]) e.geometrie?.dispose();
        return null;
      }
      // the cache keeps only today's components with today's hashes (D-BK-08a: stale meshes are discarded)
      // review 107-10: only the keys of this derivation — the solid relations below clean their own "|seo:" keys (shared layer)
      csgCacheRef.current.bereinigen(new Map([...waende.values(), ...decken.values()].map((e) => [e.cache.schluessel, e.cache.hash])), (k) => !istSeoCacheSchluessel(k));
      return { waende, decken };
    })();
    vLaufRef.current = lauf;
    lauf.then((r) => { if (r && !abgebrochen) { setVSolids(r); setVRechnet(false); } })
      .catch((e) => { if (!abgebrochen) { setVFehler(String(e?.message || e)); setVRechnet(false); } });
    return () => { abgebrochen = true; };
  }, [vBaenderSolid, vModul, vGuids, customSlabs, gs, projectId]);
  // Review 107-09: only the entries that still belong to TODAY's bands are drawn — while a new derivation runs (dragging a wall), the
  // last result belongs to the old geometry; plan, section, 3D and data sheet fall back to the bands for every changed component.
  const vSolidsAktuell = useMemo(() => (vBaenderSolid && vModul && vSolids
    ? { waende: vModul.aktuelleSolids(vBaenderSolid, vSolids.waende), decken: vModul.aktuelleDecken(customSlabs, vModul.wandKerne(vBaenderSolid), vSolids.decken, { geschosse: gs }) }
    : null), [vBaenderSolid, vModul, vSolids, customSlabs, gs]);
  // geometries of a replaced result are released (the meshes in the scene hold clones)
  useEffect(() => () => { for (const e of [...(vSolids?.waende.values() || []), ...(vSolids?.decken.values() || [])]) e.geometrie?.dispose(); }, [vSolids]);
  /** Colour, hatch and name of a layer of a wall key (skins of its build-up). @param {string} k @param {number} i */
  const vSchicht = (k, i) => {
    const w = k.startsWith("env:") ? model.walls.find((x) => `env:${x.level}:${x.edge}` === k) : customWalls.find((x) => `cw:${x._idx}` === k);
    const sk = compositeById(w?.composite)?.skins?.[i];
    return { color: sk?.color || "#94a3b8", hatch: sk?.hatch, name: sk?.name || "" };
  };
  /**
   * Plan outlines of one storey for BimPlan2D and the PDF/DXF plan (solid cut at the cut height, else the bands).
   * @param {number} lvl storey level @param {Map<string, any>|null} waende solids
   */
  const vPlanFlaechenFuer = (lvl, waende) => {
    const r = vBaender?.jeGeschoss.get(lvl);
    if (!r || !vModul) return null;
    const pf = vModul.planFlaechen(r.baender, waende, elevationOf(lvl, gs) + cutHeight);
    return new Map([...pf.entries()].map(([k, v]) => [k, { quelle: v.quelle, baender: v.schichten.map((x) => ({ schicht: x.schicht, ringe: x.ringe, ...vSchicht(k, x.schicht) })) }]));
  };
  const vPlanFlaechen = useMemo(() => vPlanFlaechenFuer(ebeneKlemmen(model, planLevel), vSolidsAktuell?.waende || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vBaender, vSolidsAktuell, vModul, planLevel, cutHeight, model, gs]);
  /** Section outlines (hull walls along z = 0, like the section of BimPlan2D and vektorPlan). @param {Map<string, any>|null} waende */
  const vSchnittFlaechenFuer = (waende) => {
    if (!vBaender || !vModul) return null;
    const fp = model.footprint || [];
    const x0 = Math.min(...fp.map((q) => q.x)) - 50, x1 = Math.max(...fp.map((q) => q.x)) + 50;
    const huelle = [...vBaender.jeSchluessel.entries()].filter(([k]) => k.startsWith("env:")).flatMap(([, b]) => b);
    // 115-08: the A-A line at its stored position (z = lage), x read as s of the frame (a turned-round view mirrors it)
    const rA = schnittRahmenAus("x", schnittLinien);
    const z = rA.lage_m;
    return schnittFlaechenImRahmen(vModul.schnittFlaechen(huelle, waende, { a: { x: x0, z }, b: { x: x1, z } }), rA).map((f) => ({ ...f, color: vSchicht(f.schluessel, f.schicht).color }));
  };
  const vSchnittFlaechen = useMemo(() => vSchnittFlaechenFuer(vSolidsAktuell?.waende || null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vBaender, vSolidsAktuell, vModul, model, schnittLinien]);
  /**
   * Data-sheet entry of an intersected component: quantity and source, warning of the volume comparison (null = none yet / not intersected).
   * @param {string} k component key ("env:…", "cw:…", "decke:<_idx>")
   */
  const vInfo = (k) => {
    const e = k.startsWith("decke:") ? vSolidsAktuell?.decken.get(k) : vSolidsAktuell?.waende.get(k);
    if (!verschneidung || !e) return null;
    // review 107-09 (plan task 5): the volume per layer goes along — from the solid when the comparison passed, else the hand rule
    const jeSchicht = k.startsWith("decke:") ? [] : e.volumen.jeSchicht.map((/** @type {any} */ x) => ({
      name: vSchicht(k, x.index).name || `${x.index + 1}`, material: x.material, menge_m3: e.quelle === "solid" && x.solid_m3 != null ? x.solid_m3 : x.analytisch_m3 }));
    return { quelle: e.quelle, menge_m3: e.menge_m3, warnung: e.warnung, jeSchicht };
  };
  /** Readable name of a wall key for the status messages ("env:0:2" → hull wall of the storey, edge 3; "cw:4" → wall 4). @param {string} k */
  const vWandName = (k) => {
    const m = /^env:(-?\d+):(\d+)$/.exec(String(k));
    if (m) return tz("Hüllwand {{geschoss}}, Kante {{n}}").replace("{{geschoss}}", ebeneName(model, Number(m[1]))).replace("{{n}}", String(Number(m[2]) + 1));
    const c = /^cw:(\d+)$/.exec(String(k));
    return c ? tz("Wand {{n}}").replace("{{n}}", c[1]) : String(k);
  };
  // messages of the intersection (groups that overlap without intersecting, acute joints) — named, never silent
  const vMeldungText = useMemo(() => (vBaender?.meldungen || []).map((m) => (m.code === "gruppen-ueberlappung"
    ? tz("Wände {{a}} und {{b}}: keine Verschneidung trotz Überlappung (Gruppen {{ga}} und {{gb}})").replace("{{a}}", vWandName(String(m.a))).replace("{{b}}", vWandName(String(m.b))).replace("{{ga}}", String(m.gruppen?.[0])).replace("{{gb}}", String(m.gruppen?.[1]))
    : tz("Spitzer Winkel ({{grad}}°) am Stoß von {{wand}}: verschnitten, bitte prüfen").replace("{{grad}}", String(m.winkel_grad)).replace("{{wand}}", vWandName(String(m.schluessel))))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [vBaender, model]);

  // ---- 107-10: solid relations resolved (bauteil/seo.js, lazily; the csg chunk loads only with an ACTIVE relation) ----
  // Operators: the drawn roofs and the global roof form, by their GUIDs (107-08); targets: hull and drawn walls. The target is never
  // changed (VI.3); the cut wall is a derived solid drawn instead of the wall body once its comparison passed (D-BK-08a/08b). Same
  // pattern as the intersection above (one effect, the cache is useCsgCache); while a new result is computed today's wall shows.
  const seoDaecher = useMemo(() => {
    /** @type {Map<string, {art: "dach", element: any, name: string, dach: any}>} */
    const m = new Map();
    for (const rf of customRoofs) {
      if (!Array.isArray(rf.points) || rf.points.length < 3) continue;
      const { dach, anstieg_m } = dachVonDachelement(rf);
      m.set(bauteilGuid(projectId || null, "customRoofs", rf), { art: "dach", element: rf, name: tz("Dach {{n}}").replace("{{n}}", String(rf._idx)),
        dach: dachBerechnen(rf.points, dach, { traufhoehe_m: deckenLage(rf, gs, "dach").unterkante_m, anstieg_m: dach.form === "flach" ? 0 : anstieg_m }) });
    }
    if (dachform && dachform !== "flach" && Array.isArray(model.footprint) && model.footprint.length >= 3) {
      // 108-01: eaves from the one function globaleTraufhoehe_m (via globalesDach), the same roof as 3D, IFC and section
      m.set(bauteilGuid(projectId || null, "dach-global", { id: "global" }), { art: "dach", element: {}, name: tz("Gebäudedach"),
        dach: globalesDach(model, dachform, dachneigung, gs) });
    }
    return m;
  }, [customRoofs, gs, projectId, dachform, dachneigung, model, tz]);
  /** wall key ("env:…" / "cw:…") ↔ GUID of every wall (cheap; also for the IFC option without the lazy module) */
  const seoWandGuids = useMemo(() => {
    /** @type {Map<string, string>} */ const zuGuid = new Map();
    /** @type {Map<string, string>} */ const zuSchluessel = new Map();
    for (const w of model.walls) { const g = huellwandGuid(projectId || null, w.level, w.edge), k = `env:${w.level}:${w.edge}`; zuGuid.set(k, g); zuSchluessel.set(g, k); }
    for (const w of customWalls) { const g = bauteilGuid(projectId || null, "customWalls", w), k = `cw:${w._idx}`; zuGuid.set(k, g); zuSchluessel.set(g, k); }
    return { zuGuid, zuSchluessel };
  }, [model, customWalls, projectId]);
  const seoBauteile = useMemo(() => {
    if (!seoAktiv || !vOeffnungen) return null;
    /** @type {Map<string, any>} */
    const m = new Map(seoDaecher);
    // the generated hull walls have no record: intersection group 1 (as in 107-09)
    for (const w of model.walls) { const k = `env:${w.level}:${w.edge}`; m.set(seoWandGuids.zuGuid.get(k), { art: "wand", element: { verschneidungsgruppe: 1 }, schluessel: k, wand: w, oeffnungen: vOeffnungen.get(k) || [] }); }
    for (const w of customWalls) { const k = `cw:${w._idx}`; m.set(seoWandGuids.zuGuid.get(k), { art: "wand", element: w, schluessel: k, wand: { ...w, level: Number(w.level) || 0 }, oeffnungen: vOeffnungen.get(k) || [] }); }
    return m;
  }, [seoAktiv, vOeffnungen, seoDaecher, seoWandGuids, model, customWalls]);
  const [seoModul, setSeoModul] = useState(/** @type {typeof import("@core/lib/bauteil/seo.js")|null} */ (null));
  const [seoFehler, setSeoFehler] = useState(/** @type {string|null} */ (null));
  useEffect(() => {
    if (!seoAktiv || seoModul) return undefined;
    let aktiv = true;
    import("@core/lib/bauteil/seo.js").then((m) => { if (aktiv) { setSeoModul(m); setSeoFehler(null); } })
      .catch((e) => { if (aktiv) setSeoFehler(String(e?.message || e)); });
    return () => { aktiv = false; };
  }, [seoAktiv, seoModul]);
  const [seoErgebnisse, setSeoErgebnisse] = useState(/** @type {Map<string, any>|null} */ (null));
  const [seoRechnet, setSeoRechnet] = useState(false);
  /** promise of the running resolution — a PDF/DXF export waits for it (review 107-10, the pattern of vLaufRef) */
  const seoLaufRef = useRef(/** @type {Promise<Map<string, any>|null>|null} */ (null));
  useEffect(() => {
    setSeoErgebnisse(null); // a stale result never stands at an old place: today's wall shows until the new one is there
    if (!seoModul || !seoBauteile) {
      setSeoRechnet(false); seoLaufRef.current = null;
      // review 107-10: every relation switched off in this session — the "|seo:" entries of the shared cache are stale now
      if (seoModul) csgCacheRef.current.bereinigen(new Map(), istSeoCacheSchluessel);
      return undefined;
    }
    let ab = false;
    setSeoRechnet(true);
    const lauf = seoModul.aufgeloesteGeometrie({ bauteile: seoBauteile }, seoLayer, { cache: csgCacheRef.current, geschosse: gs, abbruch: () => ab })
      .then((r) => {
        if (ab) { for (const e of r.values()) e.geometrie?.dispose(); return null; }
        // review 107-10: the relations clean their own keys of the shared cache (today's results with today's hashes); the keys of the
        // intersection of 107-09 stay untouched (and that derivation leaves these alone) — no write/delete cycle between the two
        csgCacheRef.current.bereinigen(new Map([...r.values()].filter((e) => e.cache).map((e) => [e.cache.schluessel, e.cache.hash])), istSeoCacheSchluessel);
        setSeoErgebnisse(r); setSeoRechnet(false);
        return r;
      })
      .catch((e) => { if (!ab) { setSeoFehler(String(e?.message || e)); setSeoRechnet(false); } return null; });
    seoLaufRef.current = lauf;
    return () => { ab = true; };
  }, [seoModul, seoBauteile, seoLayer, gs]);
  useEffect(() => () => { for (const e of seoErgebnisse?.values() || []) e.geometrie?.dispose(); }, [seoErgebnisse]);
  /** results by wall key ("env:…" / "cw:…"); only those whose comparison passed carry a drawn solid @param {Map<string, any>|null} ergebnisse */
  const seoNachSchluessel = (ergebnisse) => {
    /** @type {Map<string, any>} */
    const m = new Map();
    for (const [g, r] of ergebnisse || []) { const k = seoWandGuids.zuSchluessel.get(g); if (k) m.set(k, r); }
    return m;
  };
  const seoJeSchluessel = useMemo(() => seoNachSchluessel(seoErgebnisse),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seoErgebnisse, seoWandGuids]);
  /** @param {string} k wall key @returns {any|null} the cut solid of a wall, when it may be drawn */
  const seoSolid = (k) => { const r = seoJeSchluessel.get(k); return r?.ok && r.geometrie ? r : null; };
  /**
   * Review 107-10: the finished relation results for an export — waits for the running resolution (the sheet must not depend on the
   * moment); null without an active relation. With relations but the module not loaded yet (or failed) the export is refused with a
   * message instead of printing the walls without their bevel (the rule of vSolidsFertig).
   * @returns {Promise<Map<string, any>|null>} results by wall key
   * @throws {Error} with a German message when the bevel is not available yet
   */
  const seoFertig = async () => {
    if (!seoAktiv) return null;
    if (!seoModul || !seoBauteile) throw new Error(seoFehler ? tz("Abschrägung nicht verfügbar: {{text}}").replace("{{text}}", seoFehler) : tz("Abschrägung wird noch geladen — Export bitte gleich wiederholen."));
    /** @type {Map<string, any>|null} */
    let r = null;
    for (let lauf = seoLaufRef.current, n = 0; lauf && n < 10; lauf = seoLaufRef.current, n += 1) {
      r = await lauf.catch(() => null);
      if (lauf === seoLaufRef.current) break;
    }
    return seoNachSchluessel(r || seoErgebnisse);
  };
  /** storey level of a wall key (hull "env:<level>:<edge>", drawn "cw:<_idx>"), null when unknown @param {string} k */
  const wandEbeneVon = (k) => {
    const m = /^env:(-?\d+):/.exec(k);
    if (m) return Number(m[1]);
    const c = /^cw:(\d+)$/.exec(k);
    const w = c ? customWalls.find((x) => String(x._idx) === c[1]) : null;
    return w ? Number(w.level) || 0 : null;
  };
  /**
   * Review 107-10 (truth "Schnitt, Plan und Mengen aus diesem Solid"): plan outlines of the walls cut under a roof on one storey, from
   * the horizontal cut of their solid at the cut height (seo.js seoPlanFlaechen) — the format of vPlanFlaechenFuer, so BimPlan2D and
   * the PDF/DXF plan draw them like intersected walls. A wall the cut misses keeps today's drawing.
   * @param {number} lvl storey level @param {Map<string, any>|null} jeSchluessel results by wall key
   * @returns {Map<string, any>|null}
   */
  const seoPlanFuer = (lvl, jeSchluessel) => {
    if (!seoModul || !jeSchluessel?.size) return null;
    const auswahl = new Map([...jeSchluessel].filter(([k, r]) => r?.ok && wandEbeneVon(k) === lvl));
    if (!auswahl.size) return null;
    const pf = seoModul.seoPlanFlaechen(auswahl, elevationOf(lvl, gs) + cutHeight);
    return pf.size ? new Map([...pf].map(([k, v]) => [k, { quelle: v.quelle, baender: v.schichten.map((x) => ({ schicht: x.schicht, ringe: x.ringe, ...vSchicht(k, x.schicht) })) }])) : null;
  };
  /** the bevelled walls win over the intersected ones (as in the 3D view) @param {Map<string, any>|null} vMap @param {Map<string, any>|null} sMap */
  const planMitSeo = (vMap, sMap) => (sMap && sMap.size ? new Map([...(vMap || []), ...sMap]) : vMap);
  const seoPlan = useMemo(() => seoPlanFuer(ebeneKlemmen(model, planLevel), seoJeSchluessel),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seoModul, seoJeSchluessel, model, planLevel, cutHeight, gs, customWalls]);
  const planFlaechenMitSeo = useMemo(() => planMitSeo(vPlanFlaechen, seoPlan), [vPlanFlaechen, seoPlan]);
  /**
   * Section of the walls cut under a roof (same line as the intersection's section: z = 0). Review 107-10: hull AND drawn walls — a
   * drawn wall appears in the section once it is cut under a roof (other drawn walls stay out of the section, as before 107-10).
   * @param {Map<string, any>|null} jeSchluessel results by wall key @param {any[]|null} vSchnitt the intersection's section outlines
   */
  const seoSchnittFuer = (jeSchluessel, vSchnitt) => {
    if (!seoModul || !jeSchluessel?.size) return null;
    const fp = model.footprint || [];
    const linie = { a: { x: Math.min(...fp.map((q) => q.x)) - 50, z: 0 }, b: { x: Math.max(...fp.map((q) => q.x)) + 50, z: 0 } };
    const auswahl = new Map([...jeSchluessel].filter(([, r]) => r?.ok));
    /** @type {Array<{schluessel: string, schicht: number, quelle: "solid"|"rechteck", ringe: Array<Array<{x: number, h: number}>>, color: string}>} */
    const geschnitten = seoModul.seoSchnittFlaechen(auswahl, linie).map((f) => ({ ...f, color: vSchicht(f.schluessel, f.schicht).color }));
    if (!geschnitten.length) return null;
    // a hull entry replaces a whole side (schnittErsetzt): every other above-ground hull wall the line crosses goes along as its plain
    // rectangle (body polygon ∩ z = 0, lower to upper edge), so the storeys below the cut wall stay drawn. Drawn walls replace nothing.
    if (!geschnitten.some((f) => f.schluessel.startsWith("env:"))) return geschnitten;
    const fertig = new Set([...geschnitten.map((f) => f.schluessel), ...(vSchnitt || []).map((/** @type {any} */ f) => f.schluessel)]);
    for (const w of model.walls) {
      const k = `env:${w.level}:${w.edge}`;
      if (w.level < 0 || fertig.has(k)) continue;
      const poly = wandGeometrie(w).polygon;
      /** @type {number[]} */
      const xs = [];
      poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; if ((p.z <= 0 && q.z >= 0) || (p.z >= 0 && q.z <= 0)) { if (p.z === q.z) xs.push(p.x, q.x); else xs.push(p.x + ((0 - p.z) / (q.z - p.z)) * (q.x - p.x)); } });
      if (xs.length < 2 || Math.max(...xs) - Math.min(...xs) < 1e-9) continue;
      const x0 = Math.min(...xs), x1 = Math.max(...xs), h0 = w.elevation, h1 = w.elevation + w.height;
      geschnitten.push({ schluessel: k, schicht: 0, quelle: "rechteck", ringe: [[{ x: x0, h: h0 }, { x: x1, h: h0 }, { x: x1, h: h1 }, { x: x0, h: h1 }]], color: vSchicht(k, 0).color });
    }
    return geschnitten;
  };
  /** @param {any[]|null} seoS @param {any[]|null} vS */
  const schnittMitSeoFuer = (seoS, vS) => (seoS && seoS.length ? [...(vS || []).filter((f) => !seoS.some((x) => x.schluessel === f.schluessel)), ...seoS] : vS);
  const schnittMitSeo = useMemo(() => schnittMitSeoFuer(seoSchnittFuer(seoJeSchluessel, vSchnittFlaechen), vSchnittFlaechen),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seoModul, seoJeSchluessel, model, vSchnittFlaechen]);
  /**
   * Review 107-10 (truth "Mengen aus dem Solid"): data-sheet entry of a wall cut under a roof — the volume from its solid (or the hand
   * rule / open), per layer; null without an acting relation. The quantity source of the component like vInfo of 107-09.
   * @param {string} k wall key
   */
  const seoInfo = (k) => {
    const r = seoJeSchluessel.get(k);
    if (!r || !r.relationen?.length || r.status === "gruppe-0") return null;
    const jeSchicht = (r.volumen?.jeSchicht || []).map((/** @type {any} */ x) => ({ name: vSchicht(k, x.index).name || `${x.index + 1}`,
      menge_m3: r.quelle === "solid" && x.solid_m3 != null ? x.solid_m3 : x.analytisch_m3 }));
    return { quelle: r.quelle, menge_m3: r.menge_m3, warnung: r.warnung, jeSchicht };
  };
  /** IFC option: active "wall under roof" relations of acting pairs (group 0 never), by wall key — pure, no lazy module needed */
  const seoExportWaende = () => {
    /** @type {Map<string, any[]>} */
    const m = new Map();
    for (const r of relationenVon(seoLayer)) {
      if (!r.aktiv || r.operation !== "abzug_nach_oben") continue;
      const d = seoDaecher.get(r.operator_guid), k = seoWandGuids.zuSchluessel.get(r.ziel_guid);
      if (!d?.dach?.ok || !k) continue;
      const ziel = k.startsWith("cw:") ? customWalls.find((x) => `cw:${x._idx}` === k) : { verschneidungsgruppe: 1 };
      if (!relationWirkt(ziel, d.element).wirkt) continue;
      m.set(k, [...(m.get(k) || []), d.dach]);
    }
    return m;
  };
  /**
   * Inspector rows "Wand abschrägen gegen Dach" of one wall: choose a roof (creates or re-activates the relation), the acting relations
   * with "Entfernen" (sets aktiv: false — the relation stays stored, the wall is shown unchanged again) and the state of the solid.
   * @param {string} k wall key
   * @param {(label: string, child: any) => any} field row helper of the panel
   * @param {string} selCls
   */
  const seoFelder = (k, field, selCls) => {
    const guid = seoWandGuids.zuGuid.get(k);
    if (!guid) return [];
    const rels = aktiveRelationenFuer(seoLayer, guid);
    const r = seoJeSchluessel.get(k);
    const zeilen = [];
    zeilen.push(field(tz("Wand abschrägen gegen Dach"), <select className={selCls} value="" data-testid="seo-dach-wahl" aria-label={tz("Wand abschrägen gegen Dach")}
      onChange={(e) => { if (e.target.value) setSeoLayer(relationAnlegen(seoLayer, { ziel_guid: guid, operator_guid: e.target.value, operation: "abzug_nach_oben" }).layer); }}>
      <option value="">{seoDaecher.size ? tz("Dach wählen …") : tz("Kein Dach im Modell")}</option>
      {[...seoDaecher].filter(([g]) => !rels.some((x) => x.operator_guid === g)).map(([g, d]) => <option key={g} value={g}>{d.name}</option>)}
    </select>));
    // row labels are the React keys of the panel: unique per relation, never a label the panel already uses ("Hinweis")
    rels.forEach((rel, i) => {
      zeilen.push(field(rels.length > 1 ? `${tz("Abgeschrägt gegen")} ${i + 1}` : tz("Abgeschrägt gegen"), <span className="flex items-center gap-2" data-testid="seo-relation" data-relation={rel.id}>
        <span>{seoDaecher.get(rel.operator_guid)?.name || tz("Dach fehlt")}</span>
        <button type="button" className="text-[10px] underline text-muted-foreground" data-testid="seo-entfernen" onClick={() => setSeoLayer(relationAktivSetzen(seoLayer, rel.id, false))}>{tz("Entfernen")}</button>
      </span>));
    });
    if (rels.length) {
      const text = seoFehler ? tz("Abschrägung nicht verfügbar: {{text}}").replace("{{text}}", seoFehler)
        : !r ? tz("Abschrägung wird berechnet …")
          : r.hinweise?.includes("gruppe-0") && !r.relationen?.length ? tz("Bauteil verschneidet nie (Gruppe 0)")
            : r.warnung ? csgWarnungText(r.warnung, tz) : "";
      if (text || seoRechnet) zeilen.push(field(tz("Stand der Abschrägung"), <span className="text-[10px] leading-snug text-warnung" role="status" data-testid="seo-status" data-rechnet={seoRechnet ? "1" : undefined}>{text}</span>));
    }
    return zeilen;
  };

  // Openings that do not fit their wall (the IFC export leaves them out, with this very text): the 3D hole is clamped to the wall and the user is told —
  // no silent clamp any more (107-04). The hint is cleared again only when it is still ours.
  const oeffnungsProblemText = useMemo(() => {
    /** @type {string[]} */
    const out = [];
    const f2 = (/** @type {number} */ v) => v.toFixed(2);
    const pruefe = (/** @type {any} */ o, /** @type {any} */ wirt, /** @type {string} */ ort) => {
      if (!wirt) return;
      // 108-03: against the roof profile of a hull wall (lowest height over the opening's span)
      const r = oeffnungPasst(masseAmWand(o, wirt.wand, wirt.wand.unterkante_m), wirt.wand.laenge_m, wirt.wand.hoehe_m, { profil: wirt.wand.profil || null, u: o.u ?? null });
      if (r.ok) return;
      const wo = tz(o.kind === "door" ? "Tür auf {{ort}}" : o.kind === "oeffnung" ? "Öffnung auf {{ort}}" : "Fenster auf {{ort}}").replace("{{ort}}", ort);
      const satz = r.daten.hoehe_an_stelle != null && r.daten.sill + r.daten.h > r.daten.hoehe_an_stelle + 1e-6
        ? tz("{{wo}}: {{b}}×{{h}} m (Brüstung {{sill}} m) ragt über die Dachkontur: an dieser Stelle nur {{hw}} m Wandhöhe")
        : tz("{{wo}}: {{b}}×{{h}} m (Brüstung {{sill}} m) passt nicht in die Wand ({{l}}×{{hw}} m)");
      out.push(satz.replace("{{wo}}", wo)
        .replace("{{b}}", f2(r.daten.w)).replace("{{h}}", f2(r.daten.h)).replace("{{sill}}", f2(r.daten.sill)).replace("{{l}}", f2(r.daten.laenge)).replace("{{hw}}", f2(r.daten.hoehe)));
    };
    customWindows.forEach((o) => pruefe(o, wirtVon(o, wirtModell), tz("Wand {{wand}}").replace("{{wand}}", String(o.wallIdx))));
    envOpenings.forEach((o) => pruefe(o, wirtVon(o, wirtModell), tz("Hüllwand {{ebene}}/{{kante}}").replace("{{ebene}}", String(o.level)).replace("{{kante}}", String(o.edge))));
    return out.length ? `${out[0]}${out.length > 1 ? ` (+${out.length - 1})` : ""} — ${tz("im 3D auf die Wand begrenzt, im IFC nicht enthalten")}` : "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customWindows, envOpenings, wirtModell, model, customSlabs, gs, tz]);
  // The text is the memo result (a string), so the effect fires only when the TEXT changes — not on every recompute of the model. The old value
  // is read into a local before the ref is overwritten: the state updater may run later (render phase, StrictMode) and must compare with it.
  const problemHinweisRef = useRef("");
  useEffect(() => {
    const vorher = problemHinweisRef.current;
    problemHinweisRef.current = oeffnungsProblemText;
    setHint((h) => (oeffnungsProblemText ? oeffnungsProblemText : h && h === vorher ? "" : h));
  }, [oeffnungsProblemText]);

  // ---- Werkzeug wählen ----
  const FUNCTIONAL = ["arrow", "wall", "column", "window", "door", "oeffnung", "zone", "slab", "roof", "section", "punkte", "treppe"]; // bereits aktiv (108-07: treppe)
  const selectTool = (id) => {
    // 261111-zs1: the points tool keeps the selection ("selected wall + one point" for a door)
    if (id !== "punkte") { setSelected(null); setMultiSel([]); } setDraft([]); setHover(null); planHoverRef.current = null; setHint(""); fangZeigen(null);
    setMassEingabe(""); setMassFehler(false); // part 3: a typed length belongs to the chain of the tool
    ecke3dRef.current = null; // 107-04: a half-drawn 3D rectangle is dropped with the tool
    if (id === "section") { setView("schnitt"); setTool("arrow"); return; }
    if (id === "elevation") { setView("ansicht"); setTool("arrow"); return; } // W-1118-23: the elevations
    if (!FUNCTIONAL.includes(id)) { setHint(`Werkzeug „${id}" kommt in einer späteren Welle.`); return; }
    setTool(id);
    // Zeichnen passiert im Grundriss — except windows, doors and wall openings: they also go onto a wall face in 3D (107-04, Glue-To)
    if (id !== "arrow" && view === "3d" && id !== "window" && id !== "door" && id !== "oeffnung") setView("grundriss");
  };

  // Werkzeugpalette (ArchiCAD-Stil)
  // 115-09 (D-115-05): the four groups of the Archicad tool box (studioLeiste.js WERKZEUG_GRUPPEN), labels translated at render
  const PALETTE = [
    { group: "auswahl", items: [{ id: "arrow", label: "Pfeil", icon: MousePointer2 }] },
    { group: "planung", items: [
      { id: "wall", label: "Wand", icon: RectangleHorizontal },
      { id: "column", label: "Stütze", icon: Columns3 },
      { id: "slab", label: "Decke", icon: Square },
      { id: "roof", label: "Dach", icon: Triangle },
      { id: "door", label: "Tür", icon: DoorOpen },
      { id: "window", label: "Fenster", icon: AppWindow },
      { id: "oeffnung", label: "Öffnung", icon: SquareDashed },
      { id: "zone", label: "Zone", icon: Frame },
      { id: "treppe", label: "Treppe", icon: Footprints }, // 108-07: stair tool (antritt, direction)
      { id: "punkte", label: "Punkte", icon: Crosshair }, // 261111-zs1: numbered pointing points for „Zeigen und Sagen“
    ] },
    { group: "sichten", items: [
      { id: "section", label: "Schnitt", icon: Scissors },
      { id: "elevation", label: "Ansicht", icon: Eye },
    ] },
    { group: "dokumentation", items: [
      { id: "dimension", label: "Bemaßung", icon: Ruler },
      { id: "text", label: "Text", icon: Type },
      { id: "line", label: "Linie", icon: PenLine },
    ] },
  ];

  // ---- 107-07: object snap before a plan click (shared core objektfang.js, settings of the shared store) ----
  // Snap geometry of the current storey in plan metres (x, y = z of the studio): drawn walls, hull walls, rooms, slabs, roofs,
  // column middles (Grundriss-Bedienung part 1) and the origin; one index per model change. Sources: `w<_idx>` drawn wall,
  // `c<_idx>` column, `p<_idx>` polygon, "huelle" — a grip drag leaves its own element out by that id.
  const fangEinstBim = useFangEinstellungen();
  const bimFangIdx = useMemo(() => {
    const lvl = ebeneKlemmen(model, planLevel);
    const xy = (/** @type {any} */ q) => ({ x: q.x, y: q.z });
    /** @type {any[]} */
    const ringe = [{ punkte: [{ x: 0, y: 0 }], quelle: QUELLE_URSPRUNG }];
    for (const w of customWalls) if (w.level === lvl) ringe.push({ punkte: [xy(w.a), xy(w.b)], quelle: `w${w._idx}`, geschlossen: false });
    for (const w of model.walls || []) if (w.level === lvl) ringe.push({ punkte: [xy(w.a), xy(w.b)], quelle: "huelle", geschlossen: false });
    for (const liste of [customZones, customSlabs, customRoofs]) for (const z of liste) if (z.level === lvl && Array.isArray(z.points)) ringe.push({ punkte: z.points.map(xy), quelle: `p${z._idx}` });
    for (const c of customColumns) if (c.level === lvl) ringe.push({ punkte: [{ x: c.x, y: c.z }], quelle: `c${c._idx}` }); // a single point snaps as an endpoint
    return fangIndex(segmenteAusRingen(ringe));
  }, [customWalls, customColumns, customZones, customSlabs, customRoofs, model.walls, planLevel, storeys]);
  /** Fallback snap capture distance of the BIM plan, m, when the plan reports no screen scale (the 107-07 value). */
  const BIM_FANG_M = 0.3;
  /**
   * Snap capture radius in SCREEN pixels (Grundriss-Bedienung part 1): converted with the plan's current scale, so the catch feels the
   * same at every zoom. [ASSUMED] 10 px — the common CAD default (a little over a grip's 9 px), no norm value.
   */
  const BIM_FANG_PX = 10;
  // snap marker of the plan (FangGlyphe + name): {x, z, art, strahl: {von: {x, z}, winkel_grad}|null} in plan metres, null = none
  const [fangZeichen, setFangZeichen] = useState(/** @type {any} */ (null));
  const fangZeichenRef = useRef(/** @type {any} */ (null));
  const fangZeigen = (/** @type {any} */ f) => {
    const alt = fangZeichenRef.current;
    if (alt === f || (alt && f && alt.x === f.x && alt.z === f.z && alt.art === f.art && alt.strahl?.winkel_grad === f.strahl?.winkel_grad)) return;
    fangZeichenRef.current = f; setFangZeichen(f);
  };
  /**
   * The raw pointer through the shared snap core (object snaps, polar from `basis`, grid), Alt = free. Shift with a base point locks
   * the direction to the nearest multiple of 45° (0°/45°/90° …) — the object snaps step back then, so the lock really holds.
   * @param {{x: number, z: number}} roh raw pointer point, plan metres
   * @param {{basis?: {x: number, z: number}|null, ausser?: string[]|null, e?: any, pxJeM?: number, modi?: any}} opt
   *   basis: other wall end / last draft point; ausser: snap sources to leave out (the dragged element); pxJeM: screen CSS px per m
   * @returns {{x: number, z: number, art: string, strahl: {von: {x: number, z: number}, winkel_grad: number}|null}|null} mm-rounded
   */
  const fangRoh = (roh, { basis = null, ausser = null, e = null, pxJeM = 0, modi = fangEinstBim } = {}) => {
    const sperre = e?.shiftKey && basis && Math.hypot(roh.x - basis.x, roh.z - basis.z) > 1e-6
      ? { winkel_grad: (Math.round(zeichenWinkel(roh.x - basis.x, roh.z - basis.z) / 45) * 45) % 360 } : null;
    const r = fangPunkt({ x: roh.x, y: roh.z }, bimFangIdx, {
      toleranz_m: pxJeM > 0 ? BIM_FANG_PX / pxJeM : BIM_FANG_M,
      modi: sperre ? { ...modi, objektfang: false } : modi,
      basis: basis ? { x: basis.x, y: basis.z } : null, ausser, aus: !!e?.altKey, sperre,
    });
    if (!r) return null;
    const rnd = (/** @type {number} */ v) => Math.round(v * 1000) / 1000; // mm, no float noise in the stored walls
    return { x: rnd(r.punkt.x), z: rnd(r.punkt.y), art: r.art, strahl: r.strahl ? { von: { x: r.strahl.von.x, z: r.strahl.von.y }, winkel_grad: r.strahl.winkel_grad } : null };
  };
  /**
   * The point a plan click / hover stands for: the raw pointer through the shared snap core (grid, polar from the last draft
   * point, object snaps), Alt = free, Shift = 45° lock from the last draft point. Review 107-07: openings (window, door, opening) snap
   * too — the snapped point is then projected onto the nearest wall as before, so a wall midpoint centres the opening; endpoints are
   * left out for them (an opening at the very wall end never fits). The zone tool keeps the plan's own point: it is a click INTO a
   * room (room detection), no point of a geometry, so a snap would add nothing there.
   * @param {{x: number, z: number}|null} p point of the plan (0.25 m grid of BimPlan2D)
   * @param {{x: number, z: number}|null|undefined} roh raw pointer point, m
   * @param {{altKey?: boolean, shiftKey?: boolean}|null|undefined} e pointer event (hover passes it too, so the preview honours Alt like the click)
   * @param {number} [pxJeM] screen CSS px per metre of the plan (capture radius in px), 0 = the metre fallback
   * @param {boolean} [zeigen] true = also set the snap marker (hover)
   * @returns {{x: number, z: number}|null}
   */
  const planFang = (p, roh, e, pxJeM = 0, zeigen = false) => {
    const oeffnung = tool === "window" || tool === "door" || tool === "oeffnung";
    if (!p || !roh || !(oeffnung || ["wall", "column", "slab", "roof"].includes(tool))) { if (zeigen) fangZeigen(null); return p; }
    const letzter = !oeffnung && draft.length ? draft[draft.length - 1] : null;
    const r = fangRoh(roh, { basis: letzter, e, pxJeM, modi: oeffnung ? { ...fangEinstBim, endpunkt: false } : fangEinstBim });
    if (zeigen) fangZeigen(r && r.art !== "raster" && r.art !== "frei" ? r : null);
    return r ? { x: r.x, z: r.z } : p;
  };

  // ---- 107-11 (D-BK-13): room proposals from the drawn and hull walls of the current storey ----
  // wall entries {schluessel, wand} of all storeys (hull `env:<level>:<edge>`, drawn `cw:<_idx>`), shared by proposals and DIN 277
  const raumWandEintraege = useMemo(() => [
    ...model.walls.map((/** @type {any} */ w) => ({ schluessel: `env:${w.level}:${w.edge}`, wand: w })),
    ...customWalls.map((w) => ({ schluessel: `cw:${w._idx}`, wand: { ...w, level: Number(w.level) || 0 } })),
  ], [model.walls, customWalls]);
  // derived while the panel is open: walls, deletions and a storey change are followed at once, a stale polygon cannot be taken over
  const raumVorschlaege = useMemo(() => {
    if (!vorschlaegeOffen) return null;
    const lvl = ebeneKlemmen(model, planLevel);
    return { level: lvl, ...raeumeAusWaenden(raumWandEintraege, lvl) };
  }, [vorschlaegeOffen, model, planLevel, raumWandEintraege]);
  const raeumeVorschlagen = () => setVorschlaegeOffen(true);
  /** @param {import("@core/lib/bauteil/raeume.js").RaumVorschlag[]} liste proposals the user takes over as customZones */
  const raeumeUebernehmen = (liste) => {
    if (!liste.length) return;
    // ids and names are given BEFORE the state update: an updater runs twice under StrictMode and must not count idRef up twice
    const basis = customZones.length;
    const neu = liste.map((v, i) => ({ ...zoneAusVorschlag(v, { messregel: vorschlagRegel }), name: `Raum ${basis + i + 1}`, _idx: idRef.current++ }));
    setCustomZones((zs) => [...zs, ...neu]);
  };
  // 107-11 review (BK-54, D-BK-20): DIN 277 per level of ebenenListe(model) incl. basements, from the hull and drawn walls, the drawn
  // columns and the drawn zones of this studio (workshop zones are not included: their shell is counted in the massing NUF). Bands of
  // 107-09 are not used here (that module stays lazy): walls as body rectangles plus corner fillers.
  const din277 = useMemo(() => {
    if (!din277Offen) return null;
    return din277Flaechen({ zonen: customZones, waende: raumWandEintraege, stuetzen: customColumns, footprint: model.footprint || [], ebenen: ebenenListe(model) });
  }, [din277Offen, customZones, raumWandEintraege, customColumns, model]);
  // 124-12 (W-1118-06): living area after WoFlV per storey beside the DIN 277 rows — the same net areas as the table, attic by clear height
  const woflv = useMemo(() => {
    if (!din277Offen) return null;
    return woflvSummen(customZones, (z) => nettoFlaeche_m2(z, { stuetzen: customColumns, zonen: customZones, waende: raumWandEintraege }), dgHoehen);
  }, [din277Offen, customZones, raumWandEintraege, customColumns, dgHoehen]);

  // ---- Zeichen-Interaktion aus dem Grundriss ----
  const onPoint = (p0, e = null, roh = null, pxJeM = 0) => {
    const p = planFang(p0, roh, e, pxJeM);
    if (!p) return;
    letztesDuplikat.current = null; // 107-07: drawing ends the typed row of the last duplicate
    // 261111-zs1: a pointing point (numbered, at most 4, the oldest drops out) - it draws nothing, a sentence or a quick button uses it
    if (tool === "punkte") { setZeigePunkte((l) => punkteHinzu(l, { x: p.x, z: p.z, level: ebeneKlemmen(model, planLevel) })); return; }
    if (tool === "wall" && layerLocked.walls) { setHint("Ebene Wände ist gesperrt."); return; }
    if (tool === "column" && layerLocked.columns) { setHint("Ebene Stützen ist gesperrt."); return; }
    if (tool === "wall") {
      setDraft((d) => {
        if (d.length === 0) return [p];
        const a = d[d.length - 1];
        if (Math.hypot(p.x - a.x, p.z - a.z) < 0.05) return d; // Doppelklick-Schutz
        setCustomWalls((ws) => [...ws, { a, b: p, level: ebeneKlemmen(model, planLevel), thickness: 0.3, height: storeyHeight, oberkante_bezug: "geschoss", oberkante_geschosse: 1, oberkante_versatz_m: 0, refLine: wallRef, composite: wallComp, _idx: idRef.current++ }]);
        return [...d, p];
      });
    } else if (tool === "column") {
      setCustomColumns((cs) => [...cs, { x: p.x, z: p.z, level: ebeneKlemmen(model, planLevel), size: 0.4, _idx: idRef.current++ }]);
    } else if (tool === "zone") {
      // Raum automatisch aus den umgebenden Wänden erkennen (ein Klick hinein)
      const lvl = ebeneKlemmen(model, planLevel);
      const segs = [];
      model.walls.filter((w) => w.level === lvl).forEach((w) => segs.push([w.a, w.b]));
      // 107-11: the one detection in @core (raeume.js); walls marked "nicht raumbegrenzend" do not bound a room here either
      customWalls.filter((w) => w.level === lvl && w.raumbegrenzend !== false).forEach((w) => segs.push([w.a, w.b]));
      const { punkte: poly, meldung } = raumBeiKlick(p, segs);
      if (poly) {
        setCustomZones((zs) => [...zs, { points: poly, level: lvl, name: `Raum ${zs.length + 1}`, _idx: idRef.current++ }]);
      } else {
        setHint(tz(meldung || ""));
      }
    } else if (tool === "treppe") {
      // 108-07 (Task 4): the stair tool — first click = antritt (middle of the first riser), second click = the direction of ascent; the
      // stair gets the type chosen beside the hint (gerade / zweiläufig / viertelgewendelt) and the standard width, then it is selected so
      // the inspector shows it (width, risers, railing there). Direction snapped to 15° unless Alt is held ([ASSUMED] the plan's 15° snap).
      // The "Treppe einfügen" button stays as the quick way (108-06).
      if (!draft.length) { setDraft([p]); return; }
      const a = draft[0];
      const dx = p.x - a.x, dz = p.z - a.z;
      if (Math.hypot(dx, dz) < 0.2) { setHint(tz("Treppe: die Laufrichtung weiter vom Antritt entfernt klicken")); return; }
      let grad = (Math.atan2(dz, dx) * 180) / Math.PI;
      if (!e?.altKey) grad = Math.round(grad / 15) * 15;
      grad = Math.round((((grad % 360) + 360) % 360) * 10) / 10;
      const idx = idRef.current++;
      const neu = { level: ebeneKlemmen(model, planLevel), art: treppenWerkzeugArt, start: { x: a.x, z: a.z }, richtung_grad: grad, breite_m: STANDARD_BREITE_M, _idx: idx };
      setCustomStairs((ts) => [...ts, neu]);
      setDraft([]); setHover(null); planHoverRef.current = null;
      setTool("arrow"); setSelected({ type: "stair", index: idx });
    } else if (tool === "slab" || tool === "roof") {
      // Polygon: Punkte sammeln (Abschluss per Doppelklick → onFinish)
      setDraft((d) => (d.length && Math.hypot(p.x - d[d.length - 1].x, p.z - d[d.length - 1].z) < 0.05 ? d : [...d, p]));
    } else if (tool === "window" || tool === "door" || tool === "oeffnung") {
      // Fenster/Tür/Öffnung auf das nächstgelegene Wandsegment setzen (107-04: the record comes from neueOeffnung, like the click on a wall face in 3D)
      const kind = tool;
      const typeId = kind === "door" ? doorType : kind === "window" ? winType : "oeffnung";
      const lvl = ebeneKlemmen(model, planLevel);
      let best = /** @type {{scope: string, w: any, u: number, len: number}|null} */ (null), bestD = 1e9;
      // gezeichnete Wände
      customWalls.forEach((w) => {
        const pr = projectPointToSeg(p, w.a, w.b);
        if (pr.dist < bestD) { bestD = pr.dist; best = { scope: "custom", w, u: pr.t * pr.len, len: pr.len }; }
      });
      // Hüllwände des aktuellen Geschosses
      model.walls.filter((w) => w.level === lvl).forEach((w) => {
        const pr = projectPointToSeg(p, w.a, w.b);
        if (pr.dist < bestD) { bestD = pr.dist; best = { scope: "env", w, u: pr.t * pr.len, len: pr.len }; }
      });
      if (best && bestD < 1.2) {
        const wirt = wirtVon(best.scope === "custom" ? { wallIdx: best.w._idx } : { level: best.w.level, edge: best.w.edge }, wirtModell);
        if (wirt) {
          const neu = neueOeffnung({ wirt, u: best.u, kind, typeId, idx: idRef.current++ });
          // Grundriss-Bedienung part 1: the door swings to the side of the wall that was clicked (raw pointer, before the snap onto the
          // wall); "innen" is the default and stays absent from the record, "aussen" is written like the inspector does
          if (kind === "door") {
            const seite = aufschlagZurKlickseite(best.w, roh || p, best.scope === "env" ? innenSeiteVon(best.w, model.footprint) : 1);
            if (seite === "aussen") neu.satz = { ...neu.satz, aufschlag: "aussen" };
          }
          oeffnungSetzen(neu);
        }
      } else { setHint("Kein Wandsegment in der Nähe."); }
    }
  };
  const onFinish = () => {
    const lvl = ebeneKlemmen(model, planLevel);
    if (draft.length >= 3) {
      const pts = draft.map((p) => ({ x: p.x, z: p.z }));
      if (tool === "zone") setCustomZones((zs) => [...zs, { points: pts, level: lvl, name: `Raum ${zs.length + 1}`, _idx: idRef.current++ }]);
      else if (tool === "slab") setCustomSlabs((ss) => [...ss, { points: pts, level: lvl, _idx: idRef.current++ }]);
      // review 107-10: a new roof carries its form (the gable the 3D view draws) — so the IFC writes it as inclined plates, not as the flat
      // plate of an old roof without `form` (old roofs stay as they are, golden byte-identical)
      else if (tool === "roof") setCustomRoofs((rs) => [...rs, { points: pts, level: lvl, pitch: 2.5, firsthoehe_m: 2.5, form: "sattel", _idx: idRef.current++ }]);
    }
    setDraft([]); setHover(null); planHoverRef.current = null;
  };
  // Elementtypen der Custom-Arrays (mehrfachauswahl-, dupliziert- und nudgefähig)
  const CUSTOM_TYPES = ["wall", "column", "opening", "zone", "slab", "roof"];
  // Aktuelle Auswahl als Liste (Marquee/Shift-Mehrfachauswahl ODER Einzelauswahl)
  const currentSelection = () =>
    multiSel.length ? multiSel : (selected && CUSTOM_TYPES.includes(selected.type) ? [selected] : []);
  // Auswahl anwenden: Einzel-Klick ersetzt, Shift+Klick (additive) toggelt in der Mehrfachauswahl (BIM-B)
  const selGleich = (a, b) => !!a && !!b && a.type === b.type && a.index === b.index && a.level === b.level && a.edge === b.edge && a.scope === b.scope;
  const applySelection = (sel, additive) => {
    // A new selection starts the grip wait: the click that reveals a footprint grip
    // is not allowed to delete that corner in the same double-click.
    if (!selGleich(selected, sel)) selSeitRef.current = performance.now();
    if (additive && sel && CUSTOM_TYPES.includes(sel.type)) {
      const cur = [...currentSelection()];
      const i = cur.findIndex((m) => m.type === sel.type && m.index === sel.index);
      if (i >= 0) cur.splice(i, 1); else cur.push({ type: sel.type, index: sel.index, scope: sel.scope });
      if (cur.length === 1) { setSelected(cur[0]); setMultiSel([]); }
      else { setSelected(null); setMultiSel(cur); }
      setHint(cur.length > 1 ? `${cur.length} ausgewählt — Shift+Klick erweitert/reduziert` : "");
      return;
    }
    setMultiSel([]); setSelected(sel);
  };
  const onPick = (sel, additive) => {
    const layerId = EBENE_VON_TYP[sel.type] || "walls";
    if (layerLocked[layerId]) { setHint(`Ebene gesperrt — Auswahl nicht möglich.`); return; }
    applySelection(sel, additive);
  };
  // Markierungsrahmen-Auswahl (mehrere Custom-Elemente)
  // Grundriss-Bedienung part 1: Shift + frame adds the frame's elements to the current selection instead of replacing it
  const onMarquee = (list, opt) => {
    const neu = opt?.additiv ? auswahlErgaenzen(currentSelection(), list) : list;
    mehrfachSetzen(neu, list.length ? `${neu.length} Objekt(e) ausgewählt — Entf löscht` : (opt?.additiv ? "" : "Nichts im Rahmen"));
  };
  /** One element alone is the single selection (attributes, grips), several the multiple selection. */
  const mehrfachSetzen = (/** @type {any[]} */ neu, /** @type {string} */ text) => {
    if (neu.length === 1) { setSelected(neu[0]); setMultiSel([]); } else { setSelected(null); setMultiSel(neu); }
    setHint(text);
  };
  /** ⌘A / Ctrl+A: all drawn elements of the active storey on a visible, unlocked layer (alleImGeschoss). */
  const alleWaehlen = () => {
    const lvl = ebeneKlemmen(model, planLevel);
    const neu = alleImGeschoss({ customWalls, customColumns, customWindows, customZones, customSlabs, customRoofs }, lvl, (id) => layerVis[id] !== false && !layerLocked[id]);
    mehrfachSetzen(neu, neu.length ? `${neu.length} Objekt(e) ausgewählt — Entf löscht` : tz("Keine Bauteile in diesem Geschoss"));
  };
  const onClear = () => { setSelected(null); setMultiSel([]); setHint(""); };
  const deleteMany = (list) => {
    const ids = (t) => new Set(list.filter((m) => m.type === t).map((m) => m.index));
    const w = ids("wall"); if (w.size) setCustomWalls((a) => a.filter((x) => !w.has(x._idx)));
    const c = ids("column"); if (c.size) setCustomColumns((a) => a.filter((x) => !c.has(x._idx)));
    const o = new Set(list.filter((m) => m.type === "opening").map((m) => m.index));
    // a deleted wall takes its doors and windows with it (oeffnungenOhneWaende, the rule of the drawing agent); all setters of one
    // handler record ONE undo step (merken compares the unchanged snapshot), so one Rückgängig brings wall and openings back
    if (o.size || w.size) setCustomWindows((a) => oeffnungenOhneWaende(o.size ? a.filter((x) => !o.has(x._idx)) : a, w));
    if (o.size) setEnvOpenings((a) => a.filter((x) => !o.has(x._idx)));
    const z = ids("zone"); if (z.size) setCustomZones((a) => a.filter((x) => !z.has(x._idx)));
    const s = ids("slab"); if (s.size) setCustomSlabs((a) => a.filter((x) => !s.has(x._idx)));
    const r = ids("roof"); if (r.size) setCustomRoofs((a) => a.filter((x) => !r.has(x._idx)));
    const st = ids("stair"); if (st.size) setCustomStairs((a) => a.filter((x) => !st.has(x._idx))); // 108-06
    const ga = ids("gaube"); if (ga.size) setGauben((a) => a.filter((x) => !ga.has(x._idx))); // 108-13
    const vd = ids("vordach"); if (vd.size) setVordaecher((a) => a.filter((x) => !vd.has(x._idx))); // W-1118-29
    setMultiSel([]);
  };
  // Polygon-Eckpunkt verschieben (Zone/Decke/Dach) — „alles hat Griffe"
  const onMovePolyVert = (which, idx, vi, p) => {
    const sn = { x: snap(p.x), z: snap(p.z) };
    const upd = (arr) => arr.map((o) => o._idx === idx ? { ...o, points: o.points.map((pt, i) => (i === vi ? sn : pt)) } : o);
    if (which === "zone") setCustomZones(upd);
    else if (which === "slab") setCustomSlabs(upd);
    else if (which === "roof") setCustomRoofs(upd);
  };
  // Hüllwand-Griffe: Footprint-Eckpunkt verschieben bzw. ganze Kante (alle Geschosse).
  const onMoveFootVert = (vi, p) => {
    const base = footprintEdit || model.footprint;
    setFootprintEdit(base.map((q, i) => (i === vi ? { x: snap(p.x), z: snap(p.z) } : { x: q.x, z: q.z })));
  };
  const onMoveFootEdge = (edge, dpt) => {
    const base = footprintEdit || model.footprint; const n = base.length;
    const i1 = edge, i2 = (edge + 1) % n;
    setFootprintEdit(base.map((q, i) => (i === i1 || i === i2) ? { x: snap(q.x + dpt.x), z: snap(q.z + dpt.z) } : { x: q.x, z: q.z }));
  };
  // Footprint-Eckpunkt einfügen (Doppelklick Kantengriff) bzw. löschen (Doppelklick Eckgriff).
  const griffZuFrisch = () => !griffLoeschenErlaubt(performance.now() - selSeitRef.current);
  const onInsertFootVert = (edge) => {
    if (griffZuFrisch()) {
      setHint(tz("Ecke bleibt: Doppelklick direkt nach dem Wählen ändert den Grundriss nicht. Wand wählen, kurz warten, Griff erneut doppelklicken — oder Rückgängig."));
      return;
    }
    const base = footprintEdit || model.footprint; const n = base.length;
    const a = base[edge], b = base[(edge + 1) % n];
    const next = base.map((q) => ({ x: q.x, z: q.z }));
    next.splice(edge + 1, 0, { x: snap((a.x + b.x) / 2), z: snap((a.z + b.z) / 2) });
    setFootprintEdit(next);
    setHint("Eckpunkt eingefügt — Griffe ziehen für freie Form");
  };
  const onDeleteFootVert = (vi) => {
    const base = footprintEdit || model.footprint;
    const next = fussabdruckNachDoppelklick(base, vi, performance.now() - selSeitRef.current);
    if (next.length === base.length) {
      if (base.length <= 3) setHint("Mindestens 3 Eckpunkte nötig");
      else setHint(tz("Ecke bleibt: Doppelklick direkt nach dem Wählen ändert den Grundriss nicht. Wand wählen, kurz warten, Griff erneut doppelklicken — oder Rückgängig."));
      return;
    }
    setFootprintEdit(next);
    setHint("Eckpunkt gelöscht");
  };
  // ---- Griffe: Elemente per Ziehen verschieben ----
  const snap = (v) => Math.round(v / 0.25) * 0.25;
  /**
   * Grundriss-Bedienung part 1: a wall end goes to `ziel` (plan metres); the openings of the wall keep their place in space and are
   * clamped into it, a wall under 5 cm is refused with a hint (@core grundrissBearbeiten.js). Grip drag: from the state at the press.
   * @param {number} idx wall `_idx` @param {"a"|"b"} end @param {{x: number, z: number}} ziel
   */
  const wandEndeSetzen = (idx, end, ziel) => {
    const stand = griffStandRef.current || { customWalls, customWindows };
    const w = stand.customWalls.find((x) => x._idx === idx); if (!w) return;
    const r = wandEndeVerschieben(w, end, ziel, stand.customWindows);
    if ("grund" in r) { setHint(tz(r.grund)); return; }
    wandMitOeffnungenSchreiben(r);
  };
  /** Writes a wall and its carried openings (result of grundrissBearbeiten.js) — one undo step, both setters in one turn. */
  const wandMitOeffnungenSchreiben = (/** @type {{wand: any, oeffnungen: any[]}} */ r) => {
    const neu = new Map(r.oeffnungen.map((o) => [o._idx, o]));
    setCustomWalls((ws) => ws.map((x) => (x._idx === r.wand._idx ? r.wand : x)));
    if (neu.size) setCustomWindows((os) => os.map((o) => neu.get(o._idx) || o));
  };
  /**
   * Grip of a wall end. Grundriss-Bedienung part 1: through the object snap (other walls, hull, rooms, columns; the dragged wall itself
   * is left out), polar tracking and Shift = 45° lock from the other end; without snap info (old callers) the 0.25 m grid as before.
   * @param {number} idx @param {"a"|"b"} end @param {{x: number, z: number}} p grid point of the plan
   * @param {{roh: {x: number, z: number}|null, e: any, pxJeM: number}} [fang] raw pointer, event and screen px per m
   */
  const onMoveWallPt = (idx, end, p, fang) => {
    const w = (griffStandRef.current?.customWalls || customWalls).find((x) => x._idx === idx); if (!w) return;
    const r = fang?.roh ? fangRoh(fang.roh, { basis: end === "a" ? w.b : w.a, ausser: [`w${idx}`], e: fang.e, pxJeM: fang.pxJeM }) : null;
    if (fang) fangZeigen(r && r.art !== "raster" && r.art !== "frei" ? r : null);
    wandEndeSetzen(idx, end, r ? { x: r.x, z: r.z } : { x: snap(p.x), z: snap(p.z) });
  };
  /**
   * Middle grip: the whole wall moves so that its middle lies on the snapped point (own wall left out); openings keep their `u`.
   * @param {number} idx @param {{x: number, z: number}} dpt grid step of the plan (used without snap info)
   * @param {{roh: {x: number, z: number}|null, e: any, pxJeM: number}} [fang]
   */
  const onMoveWall = (idx, dpt, fang) => {
    const r = fang?.roh ? fangRoh(fang.roh, { ausser: [`w${idx}`], e: fang.e, pxJeM: fang.pxJeM }) : null;
    if (fang) fangZeigen(r && r.art !== "raster" && r.art !== "frei" ? r : null);
    const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
    setCustomWalls((ws) => ws.map((w) => {
      if (w._idx !== idx) return w;
      if (!r) return { ...w, a: { x: snap(w.a.x + dpt.x), z: snap(w.a.z + dpt.z) }, b: { x: snap(w.b.x + dpt.x), z: snap(w.b.z + dpt.z) } };
      const dx = r.x - (w.a.x + w.b.x) / 2, dz = r.z - (w.a.z + w.b.z) / 2;
      if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return w;
      return { ...w, a: { x: mm(w.a.x + dx), z: mm(w.a.z + dz) }, b: { x: mm(w.b.x + dx), z: mm(w.b.z + dz) } };
    }));
  };
  /**
   * Column grip: the middle goes to the snapped point (its own middle left out), else the grid.
   * @param {number} idx @param {{x: number, z: number}} p @param {{roh: {x: number, z: number}|null, e: any, pxJeM: number}} [fang]
   */
  const onMoveColumn = (idx, p, fang) => {
    const r = fang?.roh ? fangRoh(fang.roh, { ausser: [`c${idx}`], e: fang.e, pxJeM: fang.pxJeM }) : null;
    if (fang) fangZeigen(r && r.art !== "raster" && r.art !== "frei" ? r : null);
    const ziel = r ? { x: r.x, z: r.z } : { x: snap(p.x), z: snap(p.z) };
    setCustomColumns((cs) => cs.map((c) => (c._idx === idx && (c.x !== ziel.x || c.z !== ziel.z) ? { ...c, ...ziel } : c)));
  };
  /** Typed wall length in m (property field): the start stays, the end moves along the wall, same opening rule. */
  const wandLaengeEintragen = (/** @type {number} */ idx, /** @type {number} */ laenge_m) => {
    const w = customWalls.find((x) => x._idx === idx); if (!w) return;
    const r = wandLaengeSetzen(w, laenge_m, customWindows);
    if ("grund" in r) { setHint(tz(r.grund)); return; }
    wandMitOeffnungenSchreiben(r);
  };
  // ---- Grundriss-Bedienung part 2: drag the selection (arrow tool), Alt at the release = copies ----
  // BimPlan2D asks zugTreffer on a press: a hit on an element of the selection starts a drag instead of a frame (grips keep their
  // own drag). Past the plan's 4-px threshold every move computes from the state at the press (auswahlVerschieben, @core), writes
  // through the normal setters inside one grip gesture (= ONE undo step) and shows the snap marker; Esc writes the press state back
  // and takes the step off again (zieheAbbrechen). The drag snaps the grabbed point — the nearest point of the selection within the
  // capture radius, else the pressed point — through the shared snap core; the dragged elements are left out as targets, Shift locks
  // 0°/45°/90° from the start. Alt does NOT switch the snap off here (as it does for a click): during this drag Alt means "copy".
  /** Pick tolerance of a selection drag in SCREEN px — the plan's hit band (BimPlan2D TREFFER_PX). [ASSUMED] 6 px, see there. */
  const ZUG_TREFFER_PX = 6;
  /** The drawn arrays a selection drag moves, keyed like the snapshot of the history (modellStandRef). */
  const ZUG_FELDER = /** @type {const} */ (["customWalls", "customColumns", "customWindows", "envOpenings", "customZones", "customSlabs", "customRoofs"]);
  const zugSetter = () => ({ customWalls: setCustomWalls, customColumns: setCustomColumns, customWindows: setCustomWindows, envOpenings: setEnvOpenings, customZones: setCustomZones, customSlabs: setCustomSlabs, customRoofs: setCustomRoofs });
  const zugSetterRoh = () => ({ customWalls: setCustomWallsRoh, customColumns: setCustomColumnsRoh, customWindows: setCustomWindowsRoh, envOpenings: setEnvOpeningsRoh, customZones: setCustomZonesRoh, customSlabs: setCustomSlabsRoh, customRoofs: setCustomRoofsRoh });
  /**
   * The open selection drag: selection, drawn arrays and full history snapshot at the press, grabbed point (raw) and the point carried
   * through the snap (bezug), snap sources to leave out, current offset (m) and whether Alt is held.
   * @type {{current: {auswahl: any[], stand: Record<string, any[]>, vorher: any, griff: {x: number, z: number}, bezug: {x: number, z: number}, ausser: string[], delta: {dx: number, dz: number}, kopie: boolean}|null}}
   */
  const zugRef = useRef(null);
  // pointer hint of the drag ({x, z} plan metres of the carried point, kopie = Alt held), null = no drag
  const [zugHinweis, setZugHinweis] = useState(/** @type {{x: number, z: number, kopie: boolean}|null} */ (null));
  /** Does a press at `roh` hit an element of the current selection? @param {{x: number, z: number}} roh @param {number} pxJeM */
  const zugTreffer = (roh, pxJeM) => {
    const list = currentSelection();
    if (tool !== "arrow" || !list.length || !roh) return false;
    return auswahlGetroffen(modellStandRef.current, list, roh, pxJeM > 0 ? ZUG_TREFFER_PX / pxJeM : 0.15, model.walls || []);
  };
  /** The pointer passed the threshold: remember the press state and open one undo gesture. */
  const auswahlZugStart = (/** @type {{x: number, z: number}} */ roh, /** @type {number} */ pxJeM) => {
    const list = currentSelection(); if (!list.length || !roh) return;
    const vorher = modellStandRef.current;
    const stand = Object.fromEntries(ZUG_FELDER.map((k) => [k, vorher[k] || []]));
    griffStart();
    zugRef.current = {
      auswahl: list, stand, vorher, griff: roh, ausser: fangQuellenDerAuswahl(list), delta: { dx: 0, dz: 0 }, kopie: false,
      bezug: zugBezugspunkt(stand, list, roh, pxJeM > 0 ? BIM_FANG_PX / pxJeM : BIM_FANG_M, model.walls || []),
    };
  };
  /** Writes the arrays of `neu` (missing = the press state) where they differ from the current ones. @param {Record<string, any[]>} neu */
  const zugSchreiben = (neu, roh = false) => {
    const z = zugRef.current, jetzt = modellStandRef.current; if (!z) return;
    const set = /** @type {Record<string, (v: any) => void>} */ (roh ? zugSetterRoh() : zugSetter());
    for (const k of ZUG_FELDER) { const v = neu[k] || z.stand[k]; if (v !== jetzt[k]) set[k](v); }
  };
  /** A move of the drag. @param {{x: number, z: number}|null} roh @param {any} e @param {number} pxJeM */
  const auswahlZug = (roh, e, pxJeM) => {
    const z = zugRef.current; if (!z || !roh) return;
    const ziel = { x: z.bezug.x + roh.x - z.griff.x, z: z.bezug.z + roh.z - z.griff.z };
    const r = fangRoh(ziel, { basis: z.bezug, ausser: z.ausser, e: { shiftKey: !!e?.shiftKey, altKey: false }, pxJeM });
    fangZeigen(r && r.art !== "raster" && r.art !== "frei" ? r : null);
    const p = r ? { x: r.x, z: r.z } : ziel;
    z.delta = { dx: Math.round((p.x - z.bezug.x) * 1000) / 1000, dz: Math.round((p.z - z.bezug.z) * 1000) / 1000 };
    z.kopie = !!e?.altKey;
    zugSchreiben(/** @type {any} */ (auswahlVerschieben(z.stand, z.auswahl, z.delta, model.walls || [])));
    setZugHinweis({ x: p.x, z: p.z, kopie: z.kopie });
  };
  /** Alt pressed / released during the drag (keyboard, no move): only the pointer hint follows. @param {boolean} kopie */
  const zugKopieZeigen = (kopie) => {
    const z = zugRef.current; if (!z) return;
    z.kopie = kopie;
    setZugHinweis((h) => (h ? { ...h, kopie } : h));
  };
  /** Esc during the drag: the press state comes back, the gesture records no step. */
  const auswahlZugAbbrechen = () => {
    const z = zugRef.current; if (!z) return false;
    zugSchreiben({}, true);
    historieRef.current = zieheAbbrechen(historieRef.current, z.vorher);
    griffStandRef.current = null;
    zugRef.current = null; setZugHinweis(null); fangZeigen(null);
    setHint(tz("Verschieben abgebrochen"));
    return true;
  };
  /**
   * Release: without Alt the moved state stays; with Alt (state AT the release) the originals go back and copies appear at the
   * target through the one copy function of the studio (duplicateItems, from the press state, new ids, openings of copied walls
   * as copies on the copy) and are selected — all inside the same gesture, one undo step. A drag back to the start changes nothing.
   * @param {any} e mouseup / mouseleave event
   */
  const auswahlZugEnde = (e) => {
    const z = zugRef.current; if (!z) return;
    const kopie = e && "altKey" in e ? !!e.altKey : z.kopie;
    const { dx, dz } = z.delta, n = z.auswahl.length;
    if (dx === 0 && dz === 0) { zugSchreiben({}); }
    else if (kopie) {
      // along the wall: the offset the first selected opening that slid (its wall not dragged) really got, clamped; else 0.
      // duplicateItems takes ONE step along the wall for all lone openings — selected openings on different walls share it.
      const bewegt = /** @type {any} */ (auswahlVerschieben(z.stand, z.auswahl, z.delta, model.walls || []));
      let du = 0;
      for (const m of z.auswahl) {
        if (m.type !== "opening") continue;
        const liste = m.scope === "env" ? "envOpenings" : "customWindows";
        const alt = z.stand[liste].find((o) => o._idx === m.index), neuO = (bewegt[liste] || z.stand[liste]).find((/** @type {any} */ o) => o._idx === m.index);
        if (alt && neuO && neuO.u !== alt.u) { du = Math.round(((neuO.u ?? 0) - (alt.u ?? 0)) * 1000) / 1000; break; }
      }
      zugSchreiben({});
      /** @type {Array<{orig: any, kopie: any}>} */
      const paare = [];
      const neu = duplicateItems(z.auswahl, { schritt: { dx, dz, du }, quelle: z.stand, paare });
      // like Strg+D: "*3" / "/3" typed right after makes a row in this offset
      letztesDuplikat.current = neu.length ? { list: z.auswahl, neu, paare, faktor0: 1 } : null;
    } else {
      setHint(`${n} ${tz("Objekt(e) verschoben")}`);
    }
    griffEnde();
    zugRef.current = null; setZugHinweis(null); fangZeigen(null);
  };
  // Referenzlinie ändern (für Auswahl bzw. neue Wände)
  const setWallRefLine = (rl) => {
    setWallRef(rl);
    if (selected?.type === "wall") setCustomWalls((ws) => ws.map((w) => w._idx === selected.index ? { ...w, refLine: rl } : w));
  };
  // Wand-Aufbau (Composite) ändern (für Auswahl bzw. neue Wände)
  const setWallComposite = (cid, idx) => {
    if (idx == null) setWallComp(cid);
    const target = idx != null ? idx : (selected?.type === "wall" ? selected.index : null);
    if (target != null) setCustomWalls((ws) => ws.map((w) => w._idx === target ? { ...w, composite: cid } : w));
  };
  // Aktion aus dem 3D-Kontextmenü
  const ctxDelete = () => {
    const h = ctxMenu?.hit; if (!h) return;
    if (h.kind === "wall") { setCustomWalls((ws) => ws.filter((w) => w._idx !== h.id)); setCustomWindows((os) => oeffnungenOhneWaende(os, [h.id])); }
    if (h.kind === "column") setCustomColumns((cs) => cs.filter((c) => c._idx !== h.id));
    if ((h.kind === "window" || h.kind === "door") && h.id != null) {
      if (h.scope === "env") setEnvOpenings((os) => os.filter((o) => o._idx !== h.id));
      else setCustomWindows((os) => os.filter((o) => o._idx !== h.id));
    }
    if (h.kind === "zone" && h.id != null) setCustomZones((zs) => zs.filter((z) => z._idx !== h.id));
    if (h.kind === "cslab" && h.id != null) setCustomSlabs((ss) => ss.filter((s) => s._idx !== h.id));
    if (h.kind === "croof" && h.id != null) setCustomRoofs((rs) => rs.filter((r) => r._idx !== h.id));
    if (h.kind === "stair" && h.id != null) setCustomStairs((ts) => ts.filter((t) => t._idx !== h.id)); // 108-06
    if (h.kind === "gaube" && h.id != null) setGauben((gs2) => gs2.filter((g) => g._idx !== h.id)); // 108-13
    if (h.kind === "vordach" && h.id != null) setVordaecher((vs) => vs.filter((v) => v._idx !== h.id)); // W-1118-29
    setSelected(null); setCtxMenu(null);
  };
  const deleteSelected = () => {
    if (!selected) return;
    if (selected.type === "wall") { setCustomWalls((ws) => ws.filter((w) => w._idx !== selected.index)); setCustomWindows((os) => oeffnungenOhneWaende(os, [selected.index])); }
    if (selected.type === "column") setCustomColumns((cs) => cs.filter((c) => c._idx !== selected.index));
    if (selected.type === "opening") {
      if (selected.scope === "env") setEnvOpenings((os) => os.filter((o) => o._idx !== selected.index));
      else setCustomWindows((os) => os.filter((o) => o._idx !== selected.index));
    }
    if (selected.type === "zone") setCustomZones((zs) => zs.filter((z) => z._idx !== selected.index));
    if (selected.type === "slab") setCustomSlabs((ss) => ss.filter((s) => s._idx !== selected.index));
    if (selected.type === "roof") setCustomRoofs((rs) => rs.filter((r) => r._idx !== selected.index));
    if (selected.type === "stair") setCustomStairs((ts) => ts.filter((t) => t._idx !== selected.index)); // 108-06
    if (selected.type === "gaube") setGauben((gs2) => gs2.filter((g) => g._idx !== selected.index)); // 108-13
    if (selected.type === "vordach") setVordaecher((vs) => vs.filter((v) => v._idx !== selected.index)); // W-1118-29
    setSelected(null);
  };
  // 108-06 / 108-13: field patches of a stair / dormer (one undo step each, through the wrapped setters)
  const patchStair = (/** @type {number} */ idx, /** @type {Record<string, any>} */ p) => setCustomStairs((ts) => ts.map((t) => (t._idx === idx ? { ...t, ...p } : t)));
  const patchGaube = (/** @type {number} */ idx, /** @type {Record<string, any>} */ p) => setGauben((gs2) => gs2.map((g) => (g._idx === idx ? { ...g, ...p } : g)));
  const patchVordach = (/** @type {number} */ idx, /** @type {Record<string, any>} */ p) => setVordaecher((vs) => vs.map((v) => (v._idx === idx ? { ...v, ...p } : v))); // W-1118-29
  // ---- Properties: Felder des ausgewählten Objekts ändern ----
  const patchWall = (idx, p) => setCustomWalls((ws) => ws.map((w) => w._idx === idx ? { ...w, ...p } : w));
  const patchColumn = (idx, p) => setCustomColumns((cs) => cs.map((c) => c._idx === idx ? { ...c, ...p } : c));
  const patchZone = (idx, p) => setCustomZones((zs) => zs.map((z) => z._idx === idx ? { ...z, ...p } : z));
  const patchSlab = (idx, p) => setCustomSlabs((ss) => ss.map((s) => s._idx === idx ? { ...s, ...p } : s));
  const patchRoof = (idx, p) => setCustomRoofs((rs) => rs.map((r) => r._idx === idx ? { ...r, ...p } : r));
  const patchOpening = (idx, scope, p) => {
    const set = scope === "env" ? setEnvOpenings : setCustomWindows;
    set((os) => os.map((o) => o._idx === idx ? { ...o, ...p } : o));
  };

  // Öffnung entlang ihrer Wand verschieben (u aktualisieren)
  const onMoveOpening = (idx, p) => setCustomWindows((os) => os.map((o) => {
    if (o._idx !== idx) return o;
    const w = customWalls.find((x) => x._idx === o.wallIdx); if (!w) return o;
    const pr = projectPointToSeg(p, w.a, w.b);
    const half = oeffnungsMasse(o).w / 2; // 107-04: own width first
    const u = Math.max(half + 0.1, Math.min(pr.t * pr.len, pr.len - half - 0.1));
    return { ...o, u };
  }));
  const clearCustom = () => { setCustomWalls([]); setCustomColumns([]); setCustomWindows([]); setEnvOpenings([]); setCustomZones([]); setCustomSlabs([]); setCustomRoofs([]); setDraft([]); setSelected(null); setMultiSel([]); };

  // ---- BIM-A: Duplizieren (+1 m Versatz) — neue _idx via idRef, Auto-Save greift über die Setter ----
  // 107-07: `anzahl` / `modus` = typed "*n" (n copies, each one step further) or "/n" (n copies dividing the step) through the shared
  // array core reihenFaktoren(); every copy gets a new _idx (its GUID derives from it, so the copies stay unique).
  // Review 107-07: the step is a parameter (`schritt`, default 1 m in x and z and 1 m along the wall for an opening) — a row repeats
  // where the user put the first copy (arrow nudges included). An opening copy stays on its wall: past the wall end it is clamped,
  // and a copy that would then overlap another opening of that wall is left out (counted in the hint) — never stacked.
  /** Default step of a duplicate in m (x, z and along the wall). */
  const DUP_SCHRITT_M = 1;
  /**
   * @param {Array<{type: string, index: number, scope?: string}>} list elements to copy
   * @param {{anzahl?: number, modus?: 'mal'|'teilen', schritt?: {dx: number, dz: number, du: number}|null,
   *   paare?: Array<{orig: any, kopie: any}>|null, ohne?: {custom: Set<number>, env: Set<number>}|null, quelle?: any}} [opt]
   *   schritt = step in m per factor (x, z, along the wall); paare = filled with original → copy of the FIRST factor;
   *   ohne = opening _idx (custom / env) that do not count for the overlap test (the copies a row is about to replace);
   *   quelle = the drawn arrays to copy from (default: the current ones)
   * @returns {Array<{type: string, index: number, scope?: string}>} the new elements
   */
  const duplicateItems = (list, { anzahl = 1, modus = "mal", schritt = null, paare = null, ohne = null, quelle = null } = {}) => {
    if (!list.length) return [];
    // Grundriss-Bedienung part 2: the Alt copy of a selection drag copies from the state at the press (`quelle`), not from the moved
    // state of the last render; every other caller reads the current arrays as before
    const Q = quelle || { customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs };
    const S = schritt || { dx: DUP_SCHRITT_M, dz: DUP_SCHRITT_M, du: DUP_SCHRITT_M };
    const newSel = [];
    const newWalls = [], newCols = [], newZones = [], newSlabs = [], newRoofs = [], newWins = [], newEnvs = [];
    let ausgelassen = 0;
    // openings already on a wall (key "c:<wallIdx>" / "e:<level>:<edge>"): middle and half width in m, for the overlap test
    /** @type {Map<string, Array<{u: number, half: number}>>} */
    const belegt = new Map();
    const belegen = (/** @type {string} */ k, /** @type {number} */ u, /** @type {number} */ half) => { if (!belegt.has(k)) belegt.set(k, []); belegt.get(k)?.push({ u, half }); };
    Q.customWindows.forEach((o) => { if (!ohne?.custom.has(o._idx)) belegen(`c:${o.wallIdx}`, o.u ?? 0, (oeffnungsMasse(o).w || 1) / 2); });
    Q.envOpenings.forEach((o) => { if (!ohne?.env.has(o._idx)) belegen(`e:${o.level}:${o.edge}`, o.u ?? 0, (oeffnungsMasse(o).w || 1) / 2); });
    /** Opening middle on its wall: clamped into the wall, null when it would overlap another opening there (it is left out). */
    const platz = (/** @type {string} */ k, /** @type {number} */ u, /** @type {number} */ half, /** @type {number} */ len) => {
      const uk = Math.max(half + 0.1, Math.min(u, Math.max(half + 0.1, len - half - 0.1)));
      if ((belegt.get(k) || []).some((b) => Math.abs(b.u - uk) < b.half + half - 1e-6)) return null;
      belegen(k, uk, half);
      return uk;
    };
    const faktoren = reihenFaktoren(anzahl, modus);
    for (const faktor of faktoren) {
    const DX = S.dx * faktor, DZ = S.dz * faktor, DU = S.du * faktor;
    const erste = faktor === faktoren[0];
    const merk = (/** @type {any} */ m, /** @type {any} */ sel) => { newSel.push(sel); if (erste && paare) paare.push({ orig: m, kopie: sel }); };
    const wallMap = new Map(); // alte Wand-_idx -> neue _idx (Öffnungen wandern mit)
    const shiftPts = (pts) => pts.map((p) => ({ x: p.x + DX, z: p.z + DZ }));
    list.forEach((m) => {
      if (m.type === "wall") {
        const w = Q.customWalls.find((x) => x._idx === m.index); if (!w) return;
        const nIdx = idRef.current++; wallMap.set(w._idx, nIdx);
        newWalls.push({ ...alsKopie(w), a: { x: w.a.x + DX, z: w.a.z + DZ }, b: { x: w.b.x + DX, z: w.b.z + DZ }, _idx: nIdx });
        merk(m, { type: "wall", index: nIdx });
      } else if (m.type === "column") {
        const c = Q.customColumns.find((x) => x._idx === m.index); if (!c) return;
        const nIdx = idRef.current++;
        newCols.push({ ...alsKopie(c), x: c.x + DX, z: c.z + DZ, _idx: nIdx });
        merk(m, { type: "column", index: nIdx });
      } else if (m.type === "zone" || m.type === "slab" || m.type === "roof") {
        const arr = m.type === "zone" ? Q.customZones : m.type === "slab" ? Q.customSlabs : Q.customRoofs;
        const o = arr.find((x) => x._idx === m.index); if (!o?.points) return;
        const nIdx = idRef.current++;
        const copy = { ...alsKopie(o), points: shiftPts(o.points), _idx: nIdx };
        if (Array.isArray(o.oeffnungen)) copy.oeffnungen = o.oeffnungen.map((l) => ({ ...l, points: shiftPts(l.points || []) })); // 107-04: the holes of a slab move with its copy
        if (m.type === "zone") { copy.name = `${o.name || "Raum"} (Kopie)`; newZones.push(copy); }
        else if (m.type === "slab") newSlabs.push(copy);
        else newRoofs.push(copy);
        merk(m, { type: m.type, index: nIdx });
      }
    });
    // Öffnungen: einzeln ausgewählte kopieren (u + Schritt auf derselben Wand, geklemmt; überlappend = ausgelassen)
    list.filter((m) => m.type === "opening").forEach((m) => {
      const scope = m.scope || "custom";
      if (scope === "env") {
        const o = Q.envOpenings.find((x) => x._idx === m.index); if (!o) return;
        // review 107-07: a hull-wall opening is clamped to its hull wall like a drawn one (it used to run past the wall end)
        const hw = (model.walls || []).find((x) => x.level === o.level && x.edge === o.edge);
        const len = hw ? Math.hypot(hw.b.x - hw.a.x, hw.b.z - hw.a.z) : (o.u ?? 0) + DU + 1;
        const u = platz(`e:${o.level}:${o.edge}`, (o.u ?? 0) + DU, (oeffnungsMasse(o).w || 1) / 2, len);
        if (u == null) { ausgelassen++; return; }
        const nIdx = idRef.current++;
        newEnvs.push({ ...alsKopie(o), u, _idx: nIdx });
        merk(m, { type: "opening", index: nIdx, scope: "env" });
      } else {
        const o = Q.customWindows.find((x) => x._idx === m.index); if (!o) return;
        const onCopiedWall = wallMap.has(o.wallIdx);
        let u = o.u;
        if (!onCopiedWall) {
          const w = Q.customWalls.find((x) => x._idx === o.wallIdx);
          const len = w ? Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) : 0;
          const p = platz(`c:${o.wallIdx}`, (o.u ?? 0) + DU, (oeffnungsMasse(o).w || 1) / 2, len);
          if (p == null) { ausgelassen++; return; }
          u = p;
        }
        const nIdx = idRef.current++;
        newWins.push({ ...alsKopie(onCopiedWall ? ohneWirtGuid(o) : o), wallIdx: onCopiedWall ? wallMap.get(o.wallIdx) : o.wallIdx, u, _idx: nIdx });
        merk(m, { type: "opening", index: nIdx, scope: "custom" });
      }
    });
    // Öffnungen auf duplizierten Wänden mitkopieren (auch wenn nicht einzeln ausgewählt)
    if (wallMap.size) Q.customWindows.forEach((o) => {
      if (wallMap.has(o.wallIdx) && !list.some((m) => m.type === "opening" && (m.scope || "custom") === "custom" && m.index === o._idx)) {
        newWins.push({ ...alsKopie(ohneWirtGuid(o)), wallIdx: wallMap.get(o.wallIdx), _idx: idRef.current++ });
      }
    });
    }
    if (newWalls.length) setCustomWalls((a) => [...a, ...newWalls]);
    if (newCols.length) setCustomColumns((a) => [...a, ...newCols]);
    if (newZones.length) setCustomZones((a) => [...a, ...newZones]);
    if (newSlabs.length) setCustomSlabs((a) => [...a, ...newSlabs]);
    if (newRoofs.length) setCustomRoofs((a) => [...a, ...newRoofs]);
    if (newWins.length) setCustomWindows((a) => [...a, ...newWins]);
    if (newEnvs.length) setEnvOpenings((a) => [...a, ...newEnvs]);
    if (newSel.length === 1) { setSelected(newSel[0]); setMultiSel([]); }
    else if (newSel.length) { setSelected(null); setMultiSel(newSel); }
    const rest = ausgelassen ? ` · ${ausgelassen} ${tz("Öffnung(en) ausgelassen — Reihe passt nicht auf die Wand")}` : "";
    if (newSel.length) setHint((anzahl > 1 || modus === "teilen"
      ? `${newSel.length} ${tz("Objekt(e) als Reihe dupliziert")} (${modus === "teilen" ? "/" : "*"}${anzahl})`
      : `${newSel.length} ${tz("Objekt(e) dupliziert")} — ${tz("Pfeiltasten verschieben · *3 oder /3 tippen = Reihe")}`) + rest);
    else if (ausgelassen) setHint(`${ausgelassen} ${tz("Öffnung(en) ausgelassen — Reihe passt nicht auf die Wand")}`);
    return newSel;
  };
  // 107-07: the last duplicate is remembered; typed "*n" / "/n" right after it replaces it by a row (one array core)
  // Review 107-07: with the original → copy pairs of its first factor and that factor, so the row reads the copy's real offset.
  const letztesDuplikat = useRef(/** @type {{list: any[], neu: any[], paare: Array<{orig: any, kopie: any}>, faktor0: number}|null} */ (null));
  const [dupEingabe, setDupEingabe] = useState("");
  // Grundriss-Bedienung part 3: typed length of the open wall chain (text as typed, metres) and its error state (refused at Enter)
  const [massEingabe, setMassEingabe] = useState("");
  const [massFehler, setMassFehler] = useState(false);
  /**
   * Enter in the measure field: the next chain point lies the typed length from the last one, in the direction of the snapped
   * pointer (hover point: object snap, polar and the Shift lock already applied). Refused (field stays, error state) when the text
   * is no length, is under 5 cm, or the pointer gives no direction; then nothing is set.
   */
  const massSetzen = () => {
    const r = massEingabeLesen(massEingabe);
    const letzter = draft[draft.length - 1];
    if ("grund" in r) { setMassFehler(true); setHint(tz(r.grund)); return; }
    const p = letzter ? punktInRichtung(letzter, planHoverRef.current, r.laenge_m) : null;
    if (!p) { setMassFehler(true); setHint(tz("Keine Richtung – den Zeiger vom letzten Punkt wegbewegen.")); return; }
    setMassEingabe(""); setMassFehler(false);
    onPoint(p); // no raw point: the computed point is taken as it is (planFang only snaps a raw pointer)
  };
  /**
   * Strg+D / command "duplizieren": one copy 1 m away, or with `reihe` ("*3", "/3") at once a row of that kind.
   * @param {string} [reihe] typed row for agents (the command's parameter)
   * @returns {boolean} false when the row text was not understood
   */
  const duplicateSelection = (reihe) => {
    // the synchronous selection mirror (106-02), not the rendered state: an agent's "auswahl-guid" right before "duplizieren"
    // has not been rendered yet, and the state would still hold the previous selection
    const { selected: sel, multiSel: ms } = auswahlRef.current;
    const list = ms.length ? ms : (sel && CUSTOM_TYPES.includes(sel.type) ? [sel] : []);
    let anzahl = 1, modus = /** @type {'mal'|'teilen'} */ ("mal");
    if (reihe) {
      const e = eingabeLesen(reihe);
      if (!e || (e.art !== "mal" && e.art !== "teilen")) { setHint(`${tz("Eingabe nicht verstanden")}: „${reihe}“ — *3 ${tz("oder")} /3`); return false; }
      anzahl = e.n; modus = e.art;
    }
    /** @type {Array<{orig: any, kopie: any}>} */
    const paare = [];
    const neu = duplicateItems(list, { anzahl, modus, paare });
    letztesDuplikat.current = neu.length ? { list, neu, paare, faktor0: reihenFaktoren(anzahl, modus)[0] } : null;
    setDupEingabe("");
    return true;
  };
  /** Current record of a selection entry (null = gone). @param {{type: string, index: number, scope?: string}} m */
  const elementVon = (m) => {
    if (m.type === "wall") return customWalls.find((x) => x._idx === m.index) || null;
    if (m.type === "column") return customColumns.find((x) => x._idx === m.index) || null;
    if (m.type === "zone") return customZones.find((x) => x._idx === m.index) || null;
    if (m.type === "slab") return customSlabs.find((x) => x._idx === m.index) || null;
    if (m.type === "roof") return customRoofs.find((x) => x._idx === m.index) || null;
    if (m.type === "opening") return ((m.scope || "custom") === "env" ? envOpenings : customWindows).find((x) => x._idx === m.index) || null;
    return null;
  };
  /**
   * Review 107-07: the step of a row = where the first copy stands now relative to its original, divided by its factor — an arrow
   * nudge of the copy (or of the original) counts. x/z from the first non-opening pair, along the wall from the first opening pair on
   * the same wall; what has no pair keeps the 1 m default.
   * @param {{paare: Array<{orig: any, kopie: any}>, faktor0: number}} ld
   * @returns {{dx: number, dz: number, du: number}} m per factor
   */
  const dupSchritt = (ld) => {
    const S = { dx: DUP_SCHRITT_M, dz: DUP_SCHRITT_M, du: DUP_SCHRITT_M };
    const f = ld.faktor0 > 0 ? ld.faktor0 : 1;
    const rnd = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6;
    const lage = ld.paare.find((p) => p.orig.type !== "opening");
    if (lage) {
      const o = elementVon(lage.orig), k = elementVon(lage.kopie);
      const pt = (/** @type {any} */ x) => (lage.orig.type === "wall" ? x.a : lage.orig.type === "column" ? { x: x.x, z: x.z } : x.points?.[0]);
      const po = o && pt(o), pk = k && pt(k);
      if (po && pk) { S.dx = rnd((pk.x - po.x) / f); S.dz = rnd((pk.z - po.z) / f); }
    }
    const oe = ld.paare.find((p) => p.orig.type === "opening");
    if (oe) {
      const o = elementVon(oe.orig), k = elementVon(oe.kopie);
      const gleicheWand = o && k && ((oe.orig.scope || "custom") === "env" ? o.level === k.level && o.edge === k.edge : o.wallIdx === k.wallIdx);
      if (gleicheWand) S.du = rnd(((k.u ?? 0) - (o.u ?? 0)) / f);
    }
    return S;
  };
  /**
   * Replace the last duplicate by a row: typed "*n" = n copies one step, two steps … apart, "/n" = n copies dividing the step.
   * Review 107-07: the step is the copy's real offset (dupSchritt); refused with a hint when an original or a copy is gone (deleted,
   * undone), and the old copies are only removed once the new row exists.
   * @param {string} text typed text
   * @returns {boolean} true when applied
   */
  const duplikatReihe = (text) => {
    const e = eingabeLesen(text);
    const ld = letztesDuplikat.current;
    if (!e || (e.art !== "mal" && e.art !== "teilen")) { setHint(`${tz("Eingabe nicht verstanden")}: „${text}“ — *3 ${tz("oder")} /3`); return false; }
    if (!ld) { setHint(tz("Erst duplizieren (Strg+D), dann *3 oder /3")); return false; }
    if (!ld.list.every((m) => elementVon(m)) || !ld.neu.every((m) => elementVon(m))) {
      letztesDuplikat.current = null;
      setHint(tz("Duplikat oder Original gibt es nicht mehr — erst neu duplizieren (Strg+D)"));
      return false;
    }
    const weg = (/** @type {string} */ typ) => new Set(ld.neu.filter((m) => m.type === typ).map((m) => m.index));
    const W = weg("wall"), C = weg("column"), Z = weg("zone"), S = weg("slab"), R = weg("roof");
    const O = new Set(ld.neu.filter((m) => m.type === "opening" && (m.scope || "custom") === "custom").map((m) => m.index));
    const E = new Set(ld.neu.filter((m) => m.type === "opening" && m.scope === "env").map((m) => m.index));
    // the openings that came along on the copied walls do not block the new row either
    const mitgekommen = new Set(customWindows.filter((x) => W.has(x.wallIdx)).map((x) => x._idx));
    /** @type {Array<{orig: any, kopie: any}>} */
    const paare = [];
    const neu = duplicateItems(ld.list, { anzahl: e.n, modus: e.art, schritt: dupSchritt(ld), paare, ohne: { custom: new Set([...O, ...mitgekommen]), env: E } });
    if (!neu.length) return false; // nothing fitted: the single copy stays, duplicateItems said why
    // the old copies go (with the openings that came along on their walls) — after the row exists, the functional setters run in order
    setCustomWalls((a) => a.filter((x) => !W.has(x._idx)));
    setCustomColumns((a) => a.filter((x) => !C.has(x._idx)));
    setCustomZones((a) => a.filter((x) => !Z.has(x._idx)));
    setCustomSlabs((a) => a.filter((x) => !S.has(x._idx)));
    setCustomRoofs((a) => a.filter((x) => !R.has(x._idx)));
    setCustomWindows((a) => a.filter((x) => !O.has(x._idx) && !W.has(x.wallIdx)));
    setEnvOpenings((a) => a.filter((x) => !E.has(x._idx)));
    letztesDuplikat.current = { list: ld.list, neu, paare, faktor0: reihenFaktoren(e.n, e.art)[0] };
    return true;
  };
  const dupRef = useRef(/** @type {{reihe: (t: string) => boolean, duplizieren: (reihe?: string) => boolean}} */ ({ reihe: () => false, duplizieren: () => false }));
  dupRef.current = { reihe: duplikatReihe, duplizieren: duplicateSelection };
  // Duplizieren aus dem 3D-Kontextmenü
  const ctxDuplicate = () => {
    const h = ctxMenu?.hit;
    const type = h ? { wall: "wall", column: "column", zone: "zone", cslab: "slab", croof: "roof", window: "opening", door: "opening" }[h.kind] : null;
    if (type && h.id != null) duplicateItems([{ type, index: h.id, scope: h.scope || "custom" }]);
    setCtxMenu(null);
  };

  // ---- BIM-A: Nudge — Auswahl per Pfeiltasten verschieben (0,1 m; Shift = 1 m) ----
  const nudgeSelection = (dx, dz) => {
    const list = currentSelection(); if (!list.length) return false;
    const rnd = (v) => Math.round(v * 1000) / 1000; // FP-Drift bei 0,1er-Schritten vermeiden
    const ids = (t) => new Set(list.filter((m) => m.type === t).map((m) => m.index));
    let moved = false;
    const w = ids("wall"); if (w.size) { moved = true; setCustomWalls((a) => a.map((x) => w.has(x._idx) ? { ...x, a: { x: rnd(x.a.x + dx), z: rnd(x.a.z + dz) }, b: { x: rnd(x.b.x + dx), z: rnd(x.b.z + dz) } } : x)); }
    const c = ids("column"); if (c.size) { moved = true; setCustomColumns((a) => a.map((x) => c.has(x._idx) ? { ...x, x: rnd(x.x + dx), z: rnd(x.z + dz) } : x)); }
    // 107-04: the holes of a slab (`oeffnungen`) move with it
    const movePts = (setter, set) => setter((a) => a.map((x) => set.has(x._idx) ? { ...x, points: x.points.map((p) => ({ x: rnd(p.x + dx), z: rnd(p.z + dz) })), ...(Array.isArray(x.oeffnungen) ? { oeffnungen: x.oeffnungen.map((l) => ({ ...l, points: (l.points || []).map((p) => ({ x: rnd(p.x + dx), z: rnd(p.z + dz) })) })) } : {}) } : x));
    const z = ids("zone"); if (z.size) { moved = true; movePts(setCustomZones, z); }
    const s = ids("slab"); if (s.size) { moved = true; movePts(setCustomSlabs, s); }
    const r = ids("roof"); if (r.size) { moved = true; movePts(setCustomRoofs, r); }
    return moved;
  };

  // ---- BIM-C: BBox der Auswahl (Meter, inkl. Höhen für das 3D-Target) ----
  const selectionBBox = (liste) => {
    const list = Array.isArray(liste) ? liste : currentSelection(); if (!list.length) return null; // onClick passes an event: only a real list counts
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
    const add = (x, z, y0 = 0, y1 = 0) => {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      minY = Math.min(minY, y0); maxY = Math.max(maxY, y1);
    };
    list.forEach((m) => {
      if (m.type === "wall") {
        const w = customWalls.find((x) => x._idx === m.index); if (!w) return;
        const y0 = unterkante(w, gs), h = wandHoehe(w, gs);
        add(w.a.x, w.a.z, y0, y0 + h); add(w.b.x, w.b.z, y0, y0 + h);
      } else if (m.type === "column") {
        const cc = customColumns.find((x) => x._idx === m.index); if (!cc) return;
        const y0 = unterkante(cc, gs), h = (cc.size || 0.4) / 2, hs = stuetzenHoehe(cc, gs);
        add(cc.x - h, cc.z - h, y0, y0 + hs); add(cc.x + h, cc.z + h, y0, y0 + hs);
      } else if (m.type === "hullwall") {
        // 106-02: a generated hull wall is addressable by GUID, so the view can frame it too
        const w = model.walls.find((x) => x.level === m.level && x.edge === m.edge); if (!w) return;
        const y0 = w.elevation ?? elevationOf(w.level || 0, gs);
        add(w.a.x, w.a.z, y0, y0 + (w.height || geschosshoehe(w.level || 0, gs))); add(w.b.x, w.b.z, y0, y0 + (w.height || geschosshoehe(w.level || 0, gs)));
      } else if (m.type === "opening") {
        const scope = m.scope || "custom";
        const o = (scope === "env" ? envOpenings : customWindows).find((x) => x._idx === m.index); if (!o) return;
        const w = scope === "env" ? model.walls.find((x) => x.level === o.level && x.edge === o.edge) : customWalls.find((x) => x._idx === o.wallIdx);
        if (!w) return;
        const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
        const y0 = elevationOf(w.level || 0, gs);
        add(w.a.x + ((w.b.x - w.a.x) / len) * o.u, w.a.z + ((w.b.z - w.a.z) / len) * o.u, y0, y0 + geschosshoehe(w.level || 0, gs));
      } else {
        const arr = m.type === "zone" ? customZones : m.type === "slab" ? customSlabs : customRoofs;
        const o = arr.find((x) => x._idx === m.index); if (!o?.points) return;
        const y0 = elevationOf(o.level || 0, gs);
        const y1 = m.type === "roof" ? elevationOf((o.level || 0) + 1, gs) + dachFirsthoehe_m(o) : y0 + geschosshoehe(o.level || 0, gs);
        o.points.forEach((p) => add(p.x, p.z, y0, y1));
      }
    });
    return isFinite(minX) ? { minX, maxX, minZ, maxZ, minY, maxY } : null;
  };
  // ---- BIM-C: Zoom auf Auswahl (F) — 2D via Fokus-Prop, 3D via Orbit-Target ----
  const zoomToSelection = (liste) => {
    const bbSel = selectionBBox(liste);
    if (!bbSel) { resetViewAll(); return; }
    if (view === "3d") {
      const t = three.current; if (!t.target) return;
      t.target.set((bbSel.minX + bbSel.maxX) / 2, (bbSel.minY + bbSel.maxY) / 2, (bbSel.minZ + bbSel.maxZ) / 2);
      const span = Math.max(bbSel.maxX - bbSel.minX, bbSel.maxZ - bbSel.minZ, bbSel.maxY - bbSel.minY, 4);
      orbit.current.radius = Math.max(20, Math.min(220, span * 2.5));
      orbit.current.touched = true;
    } else {
      setFocus2d({ bbox: { minX: bbSel.minX, maxX: bbSel.maxX, minZ: bbSel.minZ, maxZ: bbSel.maxZ }, nonce: Date.now() });
    }
  };
  // Ansicht zurücksetzen: 3D-Kamera aufs Gesamtmodell, 2D-Zoom/Pan auf 100 %
  const resetViewAll = () => {
    if (view === "3d") {
      const t = three.current; if (!t.target) return;
      const b = modelBBox(model);
      const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, b.height);
      t.target.set((b.minX + b.maxX) / 2, b.height / 2, (b.minZ + b.maxZ) / 2);
      orbit.current.radius = Math.max(35, span * 2.2);
    } else {
      setFocus2d({ reset: true, nonce: Date.now() });
    }
  };

  // Latest handlers for the capture-phase key listener (mounted once). A click on
  // the plan focuses <main>, outside this card; the listener still runs. The
  // storey and the view stay the ones the view state already stores (planLevel, view).
  tasteRef.current = {
    bereit: true,
    geschossSchritt: (/** @type {1|-1} */ richtung) => {
      const neu = geschossSchritt(ebenenListe(model), ebeneKlemmen(model, planLevel), richtung);
      if (neu == null) return false;
      setPlanLevel(neu);
      return true;
    },
    hatDuplikat: () => !!letztesDuplikat.current,
    duplizieren: () => duplicateSelection(),
    undo: () => historieApiRef.current.zurueck(),
    redo: () => historieApiRef.current.vor(),
    dupEingabe,
    dupTaste: (/** @type {string} */ key) => {
      const neu = dupEingabe + key;
      setDupEingabe(neu);
      setHint(`${tz("Reihe")}: ${neu} — Enter`);
    },
    dupEnter: () => { const text = dupEingabe; setDupEingabe(""); duplikatReihe(text); },
    dupRueck: () => setDupEingabe(dupEingabe.slice(0, -1)),
    dupEsc: () => { setDupEingabe(""); setHint(""); },
    // Grundriss-Bedienung part 2: the open selection drag (Esc cancels, Alt shows the copy hint)
    zugAktiv: () => !!zugRef.current,
    zugAbbrechen: () => auswahlZugAbbrechen(),
    zugKopie: (/** @type {boolean} */ k) => zugKopieZeigen(k),
    // Grundriss-Bedienung part 3: typed length while the wall tool has a chain open (pure digits; "*n" / "/n" stay the duplicate row)
    massOffen: () => tool === "wall" && draft.length > 0,
    massEingabe,
    massTaste: (/** @type {string} */ key) => {
      const neu = massEingabe + key;
      setMassEingabe(neu); setMassFehler(false);
      setHint(`${tz("Länge")}: ${neu} m — ${tz("Enter setzt den Punkt, Esc leert")}`);
    },
    massEnter: () => massSetzen(),
    massRueck: () => { setMassEingabe(massEingabe.slice(0, -1)); setMassFehler(false); },
    massEsc: () => { setMassEingabe(""); setMassFehler(false); setHint(""); },
    esc: () => {
      // First Esc drops only the wall being drawn. A second Esc leaves the tool. An open wall chain comes before the pointing
      // points: leftover points must not swallow the Esc that aborts the chain.
      if (tool === "wall" && draft.length > 0) {
        setDraft([]); setHover(null); planHoverRef.current = null; setMassEingabe(""); setMassFehler(false);
        setHint(tz("Wand abgebrochen — Esc noch einmal beendet das Werkzeug"));
        return;
      }
      // 261111-zs1: then Esc clears the pointing points (they are context, not a tool state)
      if (zeigePunkte.length) { setZeigePunkte([]); setHint(tz("Punkte gelöscht")); return; }
      letztesDuplikat.current = null; setDraft([]); setHover(null); planHoverRef.current = null; setSelected(null); setMultiSel([]); setTool("arrow"); setHint(""); ecke3dRef.current = null;
    },
    loeschen: () => {
      if (multiSel.length) { deleteMany(multiSel); return true; }
      if (selected) { deleteSelected(); return true; }
      return false;
    },
    werkzeug: (/** @type {string} */ id) => selectTool(id),
    alleWaehlen: () => alleWaehlen(),
    zoom: () => zoomToSelection(),
    // 115-04 (N-01): the arrow keys give a SCREEN offset (x right, y down, m); the floor plan turns it back into the model frame, so
    // the selection moves the way the pressed arrow points on a turned plan. At 0° and in 3D / section: model axes as before.
    schieben: (/** @type {number} */ dx, /** @type {number} */ dz) => {
      if (view !== "grundriss") return nudgeSelection(dx, dz);
      const m = drehePunktZurueck({ x: dx, z: dz }, planDrehungen.plan);
      return nudgeSelection(m.x, m.z);
    },
    laufAktiv: () => !!three.current.navigation?.laufAktiv?.(),
    // 261110-mzj: F3 starts / ends the walk-through (3D view, arrow tool). false = not handled here.
    f3: () => {
      if (view !== "3d") return false;
      laufUmschalten();
      return true;
    },
  };

  // ---- BIM-F: Exposé-Render (PNG 2×, Muster Phase 22 — synchron rendern → toDataURL → zurücksetzen) ----
  /** Step F: switches the 3D camera kind at once (the scene swaps its camera) and for the bar. A walk-through ends first: walking needs a vanishing point. */
  const projektionWechseln = (/** @type {"perspektive"|"parallel"} */ art) => {
    if (art === "parallel") three.current.navigation?.laufBeenden?.();
    projektionRef.current = art;
    three.current.projektionSetzen?.(art);
    setProjektion(art);
  };
  /** Starts or ends the walk-through (bar and F3). It starts with the arrow tool only and always in perspective. */
  const laufUmschalten = () => {
    const nav = three.current.navigation;
    if (nav?.laufAktiv()) { nav.laufBeenden(); return; }
    if (tool !== "arrow") { setHint(tz("Durchlaufen startet nicht, solange ein Werkzeug die Kamera hält")); return; }
    if (projektionRef.current === "parallel") projektionWechseln("perspektive");
    if (!nav?.laufStarten()) setHint(tz("Durchlaufen startet nicht, solange ein Werkzeug die Kamera hält"));
  };
  // W-1118-28: the exposé picture is the studio scene rendered once more with the presentation look (lib/exposeBild.js: sky, sun,
  // textures, glass, ambient occlusion) plus the parts of lib/exposeSzene.js — derived from this model (roof body, gutters, dormer
  // details, door leaves) or read from its field `expose_layer` (chimney, outside stairs, surroundings, named views). The same
  // model, no second house. The modules load on the first click. A failure is shown in plain words; no silent fallback.
  /**
   * @param {boolean} alleBlicke true: one picture per named view of expose_layer.blicke; false: the studio's current view
   * @param {Record<string, any>|null} [einBlick] one stored view (from the panel) instead
   */
  const exportExpose = async (alleBlicke = false, einBlick = null) => {
    setHint(tz("Exposé-Bild wird gerechnet …"));
    try {
      const { exposeBildRendern, EXPOSE_BILD } = await import("@designer/lib/exposeBild.js");
      const layer = exposeLayer && typeof exposeLayer === "object" ? exposeLayer : null;
      // 108-04: ALL hull openings of the one list (placed, rule windows, entrance; huellOeffnungen) with the sizes the 3D view cuts into
      // the wall, so the picture's frames and door leaves sit exactly in the holes — before, rule windows and the automatic entrance
      // stayed bare holes in the picture; `riegel_m` = 124-10 transom above the bottom
      // (the knee-wall part of a dormer window is left out: exposeSzene frames the dormer window as a whole)
      const oeffnungen = huellOeffnungen.filter((o) => o.satz?.abgeleitet !== "gaube").map((o) => ({ ...o.satz, level: o.level, edge: o.edge, kind: o.kind, u: o.u, width: o.width, height: o.height, sill: o.sill, y_unten_m: o.unten_m, riegel_m: o.riegel_m }));
      // furniture: the furnishing of the apartment planner with storey and type (exposeMoebel.js gives it bodies)
      // 115-11: every catalogue type (office, living, kitchen, bath, utility) — before, only the office groups resolved and living pieces were missing
      const [{ moebelAufloesen }, { alleKatalogTypen, raumGuid }] = await Promise.all([import("@designer/lib/exposeMoebel.js"), import("@designer/lib/moebel.js")]);
      const moebel = moebelAufloesen(complexData?.moeblierung || null, customZones.map((/** @type {any} */ z) => ({ ...z, guid: raumGuid(z) })),
        alleKatalogTypen(Array.isArray(complexData?.moebel_eigene) ? complexData.moebel_eigene : []));
      const daten = { model, dach: globalDach, gs, gauben: gaubenGezeichnet, envOpenings: oeffnungen, layer, moebel, customWalls, customStairs, customZones, materialien: materialLayer }; // 115-06: + model materials; Musterhaus 06.12.2026: + rooms (floor per room)
      const blicke = einBlick ? [einBlick] : alleBlicke && Array.isArray(layer?.blicke) ? layer.blicke.filter((/** @type {any} */ b) => Array.isArray(b?.pos) && Array.isArray(b?.ziel)) : [];
      if (alleBlicke && !blicke.length) { setHint(tz("Für dieses Projekt sind keine Blickpunkte gespeichert.")); return; }
      const d = new Date(), stempel = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const laden = (/** @type {Blob} */ blob, /** @type {string} */ name) => {
        const url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      };
      if (blicke.length) {
        for (const b of blicke) laden(await exposeBildRendern(three.current, { daten, blick: b }), `Expose_${String(b.name || "Blick").replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, "_")}_${stempel}.png`);
      } else laden(await exposeBildRendern(three.current, { daten }), `Expose_${stempel}.png`);
      setHint(tz("Exposé-Bild ({{b}} × {{h}}) heruntergeladen.").replace("{{b}}", String(EXPOSE_BILD.breite)).replace("{{h}}", String(EXPOSE_BILD.hoehe)));
    } catch (e) {
      console.error("Exposé-Bild fehlgeschlagen:", e);
      setHint(`${tz("Exposé-Bild fehlgeschlagen:")} ${String(/** @type {any} */ (e)?.message || e)}`);
    }
  };

  // ---- BIM-F: Favoriten — {tool, composite, typeId} in localStorage nc-bim-favs (max 6, FIFO) ----
  // Ohne Argument: aktuelles Werkzeug (+ Aufbau/Typ); mit spec: vom Attribute-Panel (Stern) abgeleitet.
  const addFavorite = (spec) => {
    const t = spec?.tool || tool;
    if (!TOOL_NAMES[t]) { setHint("Erst ein Zeichen-Werkzeug wählen (z. B. Wand), dann ★ Favorit speichern."); return; }
    const composite = t === "wall" ? (spec ? (spec.composite || null) : wallComp) : null;
    const typeId = (t === "window" || t === "door") ? (spec ? (spec.typeId || null) : (t === "window" ? winType : doorType)) : null;
    const detail = composite ? (compositeById(composite)?.name || "")
      : typeId ? (openingTypeById(t, typeId)?.name || "") : "";
    const label = detail ? `${TOOL_NAMES[t]} · ${detail}` : TOOL_NAMES[t];
    setFavs((fs) => {
      const next = fs.filter((f) => !(f.tool === t && f.composite === composite && f.typeId === typeId));
      next.push({ tool: t, composite, typeId, label });
      while (next.length > 6) next.shift(); // max 6, ältester fliegt (FIFO)
      return next;
    });
    setHint(`Favorit gespeichert: ${label}`);
  };
  const applyFavorite = (f) => {
    selectTool(f.tool);
    if (f.tool === "wall" && f.composite) setWallComp(f.composite);
    if (f.tool === "window" && f.typeId) setWinType(f.typeId);
    if (f.tool === "door" && f.typeId) setDoorType(f.typeId);
    setHint(`Favorit aktiv: ${f.label}`);
  };

  // ---- BIM-E: Ziel der Attribute-Anzeige (Einzelauswahl bzw. letztes Element der Mehrfachauswahl) ----
  const attrSel = selected && CUSTOM_TYPES.includes(selected.type) ? selected : (multiSel.length ? multiSel[multiSel.length - 1] : null);
  // ---- BIM-B: Auswahl-Zähler für das „N ausgewählt"-Badge in der Statuszeile ----
  const selCount = multiSel.length || (selected && CUSTOM_TYPES.includes(selected.type) ? 1 : 0);

  /**
   * 107-08: pins the GlobalIds of the element lists (guidsAnheften, the export source names) and stores the lists that changed.
   * @param {((type: string, el: any) => boolean)|null} [nur] only these elements (default: all; the IFC export pins all)
   * @returns {{customWalls: any[], customColumns: any[], customZones: any[], customSlabs: any[], customRoofs: any[], customStairs: any[], gauben: any[]}} the pinned lists
   */
  const alleGuidsAnheften = (nur = null) => {
    const pid = projectId || null;
    const f = (/** @type {string} */ typ) => (nur ? (/** @type {any} */ el) => nur(typ, el) : null);
    const r = {
      customWalls: guidsAnheften(customWalls, pid, "customWalls", f("wall")), customColumns: guidsAnheften(customColumns, pid, "customColumns", f("column")),
      customZones: guidsAnheften(customZones, pid, "customZones", f("zone")), customSlabs: guidsAnheften(customSlabs, pid, "customSlabs", f("slab")),
      customRoofs: guidsAnheften(customRoofs, pid, "customRoofs", f("roof")),
      customStairs: guidsAnheften(customStairs, pid, "customStairs", f("stair")), gauben: guidsAnheften(gauben, pid, "gauben", f("gaube")), // 108-06 / 108-13
    };
    if (r.customWalls !== customWalls) setCustomWalls(r.customWalls);
    if (r.customColumns !== customColumns) setCustomColumns(r.customColumns);
    if (r.customZones !== customZones) setCustomZones(r.customZones);
    if (r.customSlabs !== customSlabs) setCustomSlabs(r.customSlabs);
    if (r.customRoofs !== customRoofs) setCustomRoofs(r.customRoofs);
    if (r.customStairs !== customStairs) setCustomStairs(r.customStairs);
    if (r.gauben !== gauben) setGauben(r.gauben);
    return r;
  };
  // 107-08 review: selecting an element no longer pins its GUID (that turned a mere look into a save and a sync event on other
  // devices); the data sheet shows the derived GUID, the next real save (see the save effect) or the IFC export pins it.

  // IFC-Export: gemeinsames Modell + gezeichnete Elemente -> .ifc herunterladen.
  // autoOpenings (Auto-Fenster + Eingangstür) gehen mit — 3D, Grundriss und IFC
  // zeigen dieselben Öffnungen (KD-16).
  // 115-05c: the export of a saved model writes the GUIDs it pinned (above); this runs after the render that put them into the state
  // (the studio's save reads modellRef) - only if pinning changed a list, else the flag is dropped by the next export
  const exportPinsSpeichernRef = useRef(/** @type {string|null} */ (null));
  useEffect(() => {
    const pid = exportPinsSpeichernRef.current;
    exportPinsSpeichernRef.current = null;
    if (!pid || pid !== projectId) return;
    void entwurfModul().then((E) => { if (!E.istGesperrt(pid)) void E.speichern(pid); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the pinned lists reach the state
  }, [customWalls, customColumns, customZones, customSlabs, customRoofs, customStairs, gauben]);
  /**
   * Builds the IFC of the model (pins the GUIDs, see above) without downloading it — for the button and for the package "Alle Formate".
   * @returns {Promise<{text: string, name: string, hinweise: string[], kurz: string}>} hinweise = every note, kurz = the line of the
   *   status bar (first note of each kind); throws with a German message
   */
  const ifcErstellen = async () => {
    const meldungen = [];
    // 107-09: with the switch the walls with a build-up go out as their cleaned bands (extruded, D-BK-08b); the module is loaded if needed
    let vIfc = null;
    /** @type {Map<number, {kerne: boolean, waende: string[]}>|null} */
    let vDecken = null;
    if (verschneidung) {
      try {
        const vm = vModul || await import("@core/lib/bauteil/solidAbleitung.js");
        vIfc = vBaender || vm.modellBaender(vm.verschneidungsWaende(model, customWalls, { geschosse: gs }), { geschosse: gs });
        // review 107-09: the IFC note names only slabs that are really cut (wall cores) or that cut walls (lower priority)
        vDecken = vm.deckenKuerzungen(vm.mitDeckenAbzuegen([...vIfc.jeSchluessel.values()].flat(), customSlabs, { geschosse: gs }), customSlabs, { geschosse: gs });
      } catch (e) { throw new Error(tz("Verschneidung nicht verfügbar: {{text}}").replace("{{text}}", String(/** @type {any} */ (e)?.message || e))); }
    }
    // 107-08 (lazy GUID): the first export pins the GlobalIds of walls, columns, slabs, roofs and rooms onto the elements (the same
    // derived values, so this file is unchanged); from then on they survive a project copy. Openings keep the derived ones.
    // 115-05c: the pinning is identity bookkeeping, no edit of the person - an export of a model WITHOUT unsaved changes must not leave
    // it "Nicht gespeichert": the pins are written at once through the one "Speichern" (as before the draft mode, 107-08). With
    // unsaved changes they stay in the draft and go with the next "Speichern".
    const E = projectId ? await entwurfModul() : null;
    const warSauber = Boolean(E && projectId && E.istSauber(projectId));
    const gepinnt = /** @type {{customWalls: any[], customColumns: any[], customZones: any[], customSlabs: any[], customRoofs: any[], customStairs: any[], gauben: any[]}} */ (projectId ? alleGuidsAnheften() : { customWalls, customColumns, customZones, customSlabs, customRoofs, customStairs, gauben });
    const vorPins = /** @type {Record<string, any>} */ ({ customWalls, customColumns, customZones, customSlabs, customRoofs, customStairs, gauben });
    if (warSauber && Object.entries(gepinnt).some(([k, v]) => v !== vorPins[k])) exportPinsSpeichernRef.current = projectId || null;
    const ifc = exportIFC(model, {
      customWalls: gepinnt.customWalls, customColumns: gepinnt.customColumns, customWindows, envOpenings: envOeffnungenModell, autoOpenings, // (drawn attic walls get their roof profile inside exportIFC); 2.3: + knee-wall part of flush dormer windows
      customZones: gepinnt.customZones, customSlabs: gepinnt.customSlabs, customRoofs: gepinnt.customRoofs.map(dachMigrieren), storeyHeight, geschosse, // 107-02: a roof with only `pitch` is read as ridge rise in m, whatever path created it
      vordaecher, // W-1118-29: canopies (IfcRoof USERDEFINED "Vordach")
      kamin: kaminEl, // W-1118-07: chimney shaft (IfcChimney with its flues as voids of the profile)
      lichtschaechte, // W-1118-24: light wells (IfcBuildingElementProxy "Lichtschacht")
      verglasung, // 124-11: project default glazing → Pset_BIT_Verglasung of the windows (only once set)
      materialZuweisung: { layer: materialLayer, huelle_erscheinung: huelleErscheinung }, // 115-06: IfcMaterial of roof, dormers, window frames, facade/plinth
      customStairs: gepinnt.customStairs, gauben: gaubenAutoTeilung(gepinnt.gauben, model, globalDach, gs, gepinnt.customWalls), // 108-06: IfcStair + derived slab openings; 108-13: dormers on the global roof (need dachGlobal)
      netz: netzLayer, // Phase 41 (NETZ-05): Leitungen als Segment-Elemente
      // 97-02a: every element with its data sheet (stable GUID, Pset_BIT_Bauteil, material, DIN 276); beams from statik_layer.
      // 107-03: schichtdetails = layer Category/Priority, LayerSetUsage, material psets
      steckbrief: { projektId: projectId || null, schichtdetails: true }, tragwerk: statikLayer, bauteilAttribute: attributLayer,
      massing: massingLayer, // 98-05: Massing-Studio bodies (proxies) and groups (assemblies)
      // 108-10: existing and new ground with the earthworks between them; the invented offline heights never go into the file
      gelaende: { bestand: gelaendeDemo ? null : gelaende.bestand, neu: gelaende.neu, quelleBestand: gelaende.quelleBestand, erdmassen },
      durchbrueche, // 107-04: penetrations of the openings planning (provision proxies / voids in the host wall)
      // 89-03: workshop walls/doors/rooms with stable GUIDs and Pset_BIT_Bauteil (store zones).
      werkstatt: werkstattBauteile(buildingProgram.get().zones || [], { storeyHeight, geschosse }),
      projectName: project?.name || "BIT-Atelier",
      verschneidung: vIfc ? { jeSchluessel: vIfc.jeSchluessel, decken: vDecken } : null,
      // 107-10: the global roof form as inclined plates (until 107-10 missing from the file) and the walls cut under a roof (analytic profile)
      // review 107-10: only with the switch "Gebäudedach ins IFC" (field dachform_ifc) — an existing project with a pitched global form
      // exports byte-identical until the user switches it on (the hint below names the missing roof)
      dachGlobal: dachIfc && dachform && dachform !== "flach" ? { form: dachform, neigung_grad: dachneigung } : null,
      seo: seoAktiv ? { waende: seoExportWaende() } : null,
      raumGrenzen: raumGrenzenIfc, // 107-11: IfcRelSpaceBoundary + Qto_SpaceBaseQuantities only on request (else byte-identical)
      onWarn: (msg, art, daten) => meldungen.push({ msg, art, daten }),
    });
    // Nicht exportierbare Öffnungen offen benennen statt still zu schlucken.
    // 107-02: the export also warns about elements on a storey the model does not have; those are no missing openings, so they are
    // named separately. The kind comes from the structured `art` of onWarn (not from the wording) and the text is built here through tz().
    const geschossHinweise = meldungen.filter((m) => m.art === WARNART_GESCHOSS)
      .map((m) => tz("Element auf Geschoss {{level}}: das Modell hat dieses Geschoss nicht — im {{ziel}} abgelegt.").replace("{{level}}", String(m.daten?.level)).replace("{{ziel}}", String(m.daten?.ziel)));
    const durchbruchHinweise = meldungen.filter((m) => m.art === WARNART_DURCHBRUCH).map((m) => m.msg);
    // 107-05: a Massing body with an invalid profile is left out — named on its own, not counted as a missing opening
    // 107-06: an opening of a body that no longer fits is left out while the body itself is written (`daten.oeffnung` = its index)
    const massingHinweise = meldungen.filter((m) => m.art === WARNART_MASSING)
      // 107-08: a typed body whose class the export cannot write as such stays a proxy (it IS exported) — its own text
      .map((m) => (m.daten?.grund === "typ" ? tz("Massing-Körper {{name}}: Bauteiltyp „{{grund}}“ im IFC als Proxy exportiert") : m.daten?.oeffnung != null
        ? tz("Öffnung {{n}} in Massing-Körper {{name}} nicht exportiert: {{grund}}").replace("{{n}}", String(m.daten.oeffnung + 1))
        : tz("Massing-Körper {{name}} nicht exportiert: {{grund}}")).replace("{{name}}", String(m.daten?.name)).replace("{{grund}}", tz(String(m.daten?.text || ""))));
    // 107-09: a slab shortened by the wall cores, or walls shortened by a slab, only in 3D and in the quantities (bewusste Grenze D-BK-08b);
    // review 107-09: a wall whose bands keep no area is written as its rectangle, named as well
    const verschneidungHinweise = meldungen.filter((m) => m.art === WARNART_VERSCHNEIDUNG).map((m) => (m.daten?.leer
      ? tz("Wand {{wand}}: nach der Verschneidung ohne Fläche, im IFC als ganzer Wandkörper").replace("{{wand}}", vWandName(String(m.daten?.schluessel)))
      : (m.daten?.waende ? tz("Decke {{nr}}: kürzt Wände niedrigerer Priorität nur im 3D und in den Mengen, im IFC ungekürzt") : tz("Decke {{nr}}: Kürzung an den Wandkernen nur im 3D und in den Mengen, im IFC ungekürzt")).replace("{{nr}}", String(m.daten?.nr))));
    // 107-10: roof forms the library does not compute and what only the solid shows (wall bevel across the thickness, terrain subtraction)
    // review 107-10: the text is built here through tz() from the structured data (as for the intersection above), never the raw German
    // message of the export, and a wall is named by vWandName instead of its internal key
    const dachSeoHinweise = meldungen.filter((m) => m.art === WARNART_DACH || m.art === WARNART_SEO).map((m) => {
      const d = m.daten || {};
      if (m.art === WARNART_SEO) {
        if (d.art === "gelaende") return tz("Untergeschoss: der Geländeabzug (Baugrube, Gelände nach dem Aushub) steht nur im Massing-Studio (3D und Mengen), nicht im IFC");
        const wand = vWandName(String(d.schluessel));
        if (d.grund === "verschnitten") return tz("Wand {{wand}}: verschnitten und gegen ein Dach abgeschrägt — die Abschrägung steht nur im 3D und in den Mengen").replace("{{wand}}", wand);
        if (d.grund === "mehrere") return tz("Wand {{wand}}: gegen mehrere Dächer abgeschrägt — im IFC als ganzer Wandkörper, die Abschrägung steht nur im 3D").replace("{{wand}}", wand);
        return tz("Wand {{wand}}: der geneigte Abschluss quer zur Dicke steht nur im 3D und in den Mengen — im IFC bis zur niedrigsten Höhe").replace("{{wand}}", wand);
      }
      const form = tz(DACHFORM_NAME[String(d.form)] || String(d.form ?? ""));
      if (d.global) return tz("Gebäudedach: Dachform „{{form}}“ wird nicht berechnet (nur ebene Dachflächen) — nicht exportiert").replace("{{form}}", form);
      if (d.id != null) return tz("Massing-Körper {{name}}: Dachform „{{form}}“ wird nicht berechnet (nur ebene Dachflächen) — nicht exportiert").replace("{{name}}", String(d.name ?? d.id)).replace("{{form}}", form);
      return tz("Dach {{nr}}: Dachform „{{form}}“ wird nicht berechnet (nur ebene Dachflächen) — im IFC als flache Platte").replace("{{nr}}", String(d.nr ?? "")).replace("{{form}}", form);
    });
    // review 107-10: a pitched global roof form without the switch is named (it is not in the file)
    if (!dachIfc && dachform && dachform !== "flach") dachSeoHinweise.push(tz("Gebäudedach ({{form}}) nicht im IFC — dafür am Dach „ins IFC“ einschalten").replace("{{form}}", tz(DACHFORM_NAME[dachform] || dachform)));
    const oeffnungen = meldungen.filter((m) => m.art !== WARNART_GESCHOSS && m.art !== WARNART_DURCHBRUCH && m.art !== WARNART_MASSING && m.art !== WARNART_VERSCHNEIDUNG && m.art !== WARNART_DACH && m.art !== WARNART_SEO).map((m) => m.msg);
    const kurz = [
      oeffnungen.length ? `IFC exportiert — ${oeffnungen.length} Öffnung(en) NICHT enthalten: ${oeffnungen[0]}${oeffnungen.length > 1 ? " …" : ""}` : "",
      geschossHinweise.length ? `${geschossHinweise[0]}${geschossHinweise.length > 1 ? " …" : ""}` : "",
      durchbruchHinweise.length ? `${durchbruchHinweise[0]}${durchbruchHinweise.length > 1 ? " …" : ""}` : "",
      massingHinweise.length ? `${massingHinweise[0]}${massingHinweise.length > 1 ? " …" : ""}` : "",
      verschneidungHinweise.length ? `${verschneidungHinweise[0]}${verschneidungHinweise.length > 1 ? " …" : ""}` : "",
      dachSeoHinweise.length ? `${dachSeoHinweise[0]}${dachSeoHinweise.length > 1 ? " …" : ""}` : "",
    ].filter(Boolean).join(" · ");
    return { text: ifc, name: `${(project?.name || "modell").replace(/[^\w-]+/g, "_")}.ifc`, kurz,
      hinweise: [...oeffnungen.map((o) => `${tz("Öffnung nicht enthalten")}: ${o}`), ...geschossHinweise, ...durchbruchHinweise, ...massingHinweise, ...verschneidungHinweise, ...dachSeoHinweise] };
  };
  const downloadIFC = async () => {
    try {
      const r = await ifcErstellen();
      setHint(r.kurz);
      dateiAnbieten(r.text, r.name, "application/x-step");
    } catch (e) { setHint(`${tz("IFC-Export fehlgeschlagen")}: ${e?.message || e}`); }
  };
  // Called later than the render they belong to (package after the plan set, button of the message below): always the newest ones, so
  // the pinned lists are never written over an edit that came in between.
  const ifcRef = useRef({ erstellen: ifcErstellen, laden: downloadIFC });
  ifcRef.current = { erstellen: ifcErstellen, laden: downloadIFC };
  // page "Pläne", "Modell als IFC": the link only offers the export; the click is the user's (the export pins GUIDs into the model)
  const ifcAnbieten = () => toast(tz("Modell bereit für den IFC-Export"), { id: IFC_ANGEBOT_ID, duration: Infinity, closeButton: true,
    action: { label: tz("IFC herunterladen"), onClick: () => void ifcRef.current.laden() } });
  useEffect(() => () => { toast.dismiss(IFC_ANGEBOT_ID); }, [projectId]); // never an offer for another project

  // ---- Ausschnitt-Mappe (gespeicherte Ansichten) ----
  // 107-12: the view state of the studio right now (the six parameters, normalised like a stored view)
  // review 107-12: an own combination ("Eigene") carries its visible layers — a named one is a fixed set
  const ebenenSichtbarJetzt = combo === EIGENE_KOMBINATION ? layers.filter((l) => l.visible).map((l) => l.id).sort().join(",") : "";
  const zustandJetzt = useMemo(() => ausschnittNormalisieren({ type: view, level: planLevel, scale, combo,
    ebenen_sichtbar: ebenenSichtbarJetzt ? ebenenSichtbarJetzt.split(",") : combo === EIGENE_KOMBINATION ? [] : null, cutHeight, brille: brilleId, sw: swPlan,
    strukturdarstellung, optionen: ansichtOptionen, regeln: ansichtRegeln }),
  [view, planLevel, scale, combo, ebenenSichtbarJetzt, cutHeight, brilleId, swPlan, strukturdarstellung, ansichtOptionen, ansichtRegeln]);
  // the applied saved view while the state still equals it — PDF and DXF are then built from THIS stored object
  const aktiverAusschnitt = views.find((v) => v.id === aktiverAusschnittId && ausschnittGleich(v, zustandJetzt)) || null;
  /**
   * The view parameters a plan is drawn with: the saved view while it is applied, the state when it differs from the defaults, else null
   * (no saved view and nothing set = the plan, PDF and DXF exactly as before 107-12).
   * @param {any} aus normalised view @param {boolean} gespeichert it is a stored view
   */
  const ansichtVon = (aus, gespeichert) => (gespeichert || aus.strukturdarstellung !== "gesamt" || aus.optionen || aus.regeln
    ? { strukturdarstellung: aus.strukturdarstellung, optionen: aus.optionen, regeln: aus.regeln } : null);
  /**
   * Review 107-12: the special rule of truth 8 said out loud — without a saved view and with every view parameter on its default the
   * sheet stays byte-identical to before 107-12, i.e. without the opening symbols a saved view prints. Options equal to their
   * default are kept as null (optionenOhneStandard), so switching a box on and off again does not change that.
   */
  const ohneAusschnittHinweis = () => tz("Ohne gespeicherten Ausschnitt: Blatt wie bisher, ohne Öffnungssymbole.");
  const ansichtAktiv = ansichtVon(aktiverAusschnitt || zustandJetzt, !!aktiverAusschnitt);
  const applyView = (v) => {
    const a = ausschnittNormalisieren(v);
    // a section / 3D view does not move the plan storey (ausschnittGleich ignores its level, review 107-12)
    setView(a.type); if (a.type === "grundriss") setPlanLevel(a.level);
    setScale(a.scale);
    if (LAYER_COMBOS[a.combo]) applyCombo(a.combo, false);
    else if (a.combo === EIGENE_KOMBINATION && a.ebenen_sichtbar) {
      // review 107-12: an own combination brings back its stored layers (not written into ansicht_layer.ebenen, like a named one)
      const an = new Set(a.ebenen_sichtbar);
      setLayers(layersRef.current.map((l) => ({ ...l, visible: an.has(l.id) })));
      setCombo(EIGENE_KOMBINATION);
    }
    setCutHeight(a.cutHeight);
    setAusgabeWunsch(null); // a pending export of another view is replaced (the PDF button sets its own wish after this call)
    // the lens of the view; localStorage keeps it only as the last used value (97-03)
    setBrillen((alt) => {
      const neu = { ...alt, [a.type]: a.brille, sw: a.sw };
      try { window.localStorage.setItem("bit.brillen", JSON.stringify(neu)); } catch { /* storage blocked: keep in memory */ }
      return neu;
    });
    setStrukturdarstellung(a.strukturdarstellung); setAnsichtOptionen(a.optionen); setAnsichtRegeln(a.regeln);
    setAktiverAusschnittId(a.id || null);
    setSelected(null);
  };
  const saveView = () => {
    // review 107-12: the normaliser keeps at most MAX_AUSSCHNITTE — a further view would vanish without a word, so refuse it here
    if (views.length >= MAX_AUSSCHNITTE) { setHint(tz("Höchstens {{n}} Ausschnitte – bitte einen löschen.").replace("{{n}}", String(MAX_AUSSCHNITTE))); return; }
    const lvlName = ebeneName(model, ebeneKlemmen(model, planLevel)); // 107-13: by level, basements are appended to the list
    const typeName = view === "schnitt" ? "Schnitt" : view === "3d" ? "3D" : `Grundriss ${lvlName}`;
    const name = ausschnittName.trim() || `${typeName} · 1:${scale}`;
    // 106-11 (reused, no second helper): the note "enthält ungeprüfte KI-Änderungen" as it stands when the view is saved — a field without logic
    const v = ausschnittNormalisieren({ ...zustandJetzt, id: naechsteAusschnittId(views), name, ki_vermerk: kiStand ? vermerkNoetig(kiStand) : null });
    merken();
    eigeneAusschnittIdsRef.current.add(v.id); // undo / redo moves only views of local steps (ausschnitteWiederherstellen)
    setAnsichtLayer((alt) => ({ ...(alt || {}), ausschnitte: [...ansichtLayerNormalisieren(alt).ausschnitte, v] }));
    setAktiverAusschnittId(v.id);
    setAusschnittName("");
  };
  const deleteView = (id) => {
    merken();
    eigeneAusschnittIdsRef.current.add(id);
    setAnsichtLayer((alt) => ({ ...(alt || {}), ausschnitte: ansichtLayerNormalisieren(alt).ausschnitte.filter((v) => v.id !== id) }));
    if (aktiverAusschnittId === id) setAktiverAusschnittId(null);
  };

  // ---- 106-11: model state of the plans (unreleased AI changes stand on the sheet and in the plan view) ----
  // Read from the STORED model (shared loadBimModel cache) and the change log; reloaded on project switch, after every save,
  // after a confirmed / reversed step, and when the window gets the focus back (a release in the review workplace of another tab).
  const [kiStand, setKiStand] = useState(/** @type {import("@core/lib/zeigen/planStand.js").ModellStand|null} */ (null));
  const kiProjektRef = useRef(/** @type {string|null} */ (null));
  kiProjektRef.current = projectId || null;
  // review 106-11: loads run concurrently (save, focus, confirmed step) - only the newest answer of the current project is shown,
  // and the previous project's note goes away at once on a switch (null = loading: the note shows nothing until the answer)
  const kiAnfrageRef = useRef(0);
  useEffect(() => { setKiStand(null); }, [projectId]);
  const kiStandLaden = useCallback(async () => {
    const nr = ++kiAnfrageRef.current;
    if (!projectId) { setKiStand(null); return null; }
    const st = await aktuellenModellStandLaden(projectId, { modell: () => loadBimModel(projectId) });
    if (kiProjektRef.current === projectId && nr === kiAnfrageRef.current) setKiStand(st);
    return st;
  }, [projectId]);
  const gespeichert = saveState === "saved" || saveState === "idle";
  useEffect(() => { if (gespeichert) kiStandLaden(); }, [kiStandLaden, gespeichert]);
  useEffect(() => {
    const neu = () => { if (document.visibilityState !== "hidden") kiStandLaden(); };
    window.addEventListener("focus", neu);
    document.addEventListener("visibilitychange", neu);
    return () => { window.removeEventListener("focus", neu); document.removeEventListener("visibilitychange", neu); };
  }, [kiStandLaden]);
  /**
   * The state a sheet is printed with: fresh from storage. The sheet draws the studio's LIVE state, the state comes from the
   * STORED record - they must match, else the plan list would call the sheet "aktuell" for content that was never stored:
   *  - element save running -> refused with a sentence (print again in a moment),
   *  - element save failed, the program fields' save failed (syncFehler), the program store holds another project, a conflict
   *    holds back a drawn field (106-09), or a drawn program/layer field differs from the stored record (a debounced write of
   *    useBimModelSync / useFachlayer still pending or lost) -> "nicht ermittelt" with the reason: the sheet carries the note.
   * @returns {Promise<{st: import("@core/lib/zeigen/planStand.js").ModellStand}|null>}  null = refused (hint set).
   */
  const ausgabeStand = async () => {
    if (saveState === "saving" || saveState === "loading") { setHint(tz("Modell wird gerade gespeichert — Plan gleich noch einmal ausgeben.")); return null; }
    if (saveState === "error") return { st: modellStandUnbekannt("Modell nicht gespeichert") };
    // 115-05c (§6.8): an unsaved draft is printed as what it is - the sheet carries the note, its stand is never "aktuell"
    if (saveState === "entwurf") return { st: modellStandUnbekannt("Entwurf — nicht gespeichert") };
    if (!projectId) return { st: modellStandUnbekannt("kein Projekt") };
    const bp = buildingProgram.get();
    if (bp.syncFehler === "speichern") return { st: modellStandUnbekannt("Programmfelder nicht gespeichert") };
    if (!storeGehoertZu(projectId)) return { st: modellStandUnbekannt("Programmfelder nicht geladen") };
    if (abgleichStand.stand().konflikte.some((k) => k.projektId === projectId && KENNUNG_FELDER.includes(k.feld))) {
      return { st: modellStandUnbekannt("Konflikt offen — Modell nicht vollständig gespeichert") };
    }
    const st = (await kiStandLaden()) || modellStandUnbekannt("kein Projekt");
    if (!st.ermittelt) return { st };
    let gespeichert = null;
    try { gespeichert = await loadBimModel(projectId); } catch { return { st: modellStandUnbekannt("Modell nicht gespeichert") }; }
    // the fields the studio draws from but does not save itself (program fields of the hook, attribute and build-up layers)
    const offen = ungespeicherteFelder(gespeichert, {
      footprintM: bp.footprintM, achseM: bp.achseM, storeys: bp.storeys, storeyHeight: bp.storeyHeight, geschosse: bp.geschosse,
      untergeschosse: bp.untergeschosse, // 107-13 review: a basement count still in the debounce draws a section the record does not hold
      bauteil_attribute_layer: attributLayer, aufbauten_layer: aufbautenLayer,
    });
    if (offen.length) return { st: modellStandUnbekannt("Modell nicht vollständig gespeichert", offen.join(", ")) };
    return { st };
  };

  // ---- Plan-Output: aktuellen 2D-Plan als PDF ----
  // One source for the vector PDF (97-09) and the DXF (104-06): the plan primitives of the
  // current storey with the lens applied; 106-11: plus the marks of unreleased AI changes.
  // 107-12: built from a VIEW (the applied saved one or the state), not from loose state: lens, level, scale, S/W, layers and the
  // view parameters come from `aus`.
  const [blattMoebelStand, setBlattMoebelStand] = useState(0); // counts the fillings of the ref below, so an open preview is built again
  /** W-1118-11: resolved furniture for the sheet ({liste, stufe, blatt}), filled lazily by the effect beside the 3D furniture. */
  const blattMoebelRef = useRef(/** @type {{liste: any[], stufe: "standard"|"B"|"R", vorgabe: "wohnen"|"arbeit", blatt: (l: any[], level: number, s: "standard"|"B"|"R", v: "wohnen"|"arbeit") => {koerper: Array<Array<{x: number, z: number}>>, flaechen: Array<Array<{x: number, z: number}>>}}|null} */ (null));
  const aktuelleGrafik = (/** @type {any} */ aus, /** @type {import("@core/lib/zeigen/planStand.js").ModellStand|null} */ st = null, /** @type {Map<string, any>|null} */ schichtFlaechen = null, /** @type {Record<string, any>} */ zusatzRoh = {}) => {
    const brille = brilleVon(aus.brille);
    const lvl = ebeneKlemmen(model, aus.level);
    // 115-10: `ebenen` = the layer switches of the preview dialog for this output only (override on top of the view's set)
    const { ebenen: ebenenAusgabe, ...zusatz } = zusatzRoh;
    // named combination = its set, "Eigene" = the layers stored with the view (review 107-12); only a state without either reads the switches
    const visAnsicht = ebenenSichtbarkeit(aus, DEFAULT_LAYERS, LAYER_COMBOS) || layerVis;
    const vis = ebenenAusgabe ? { ...visAnsicht, ...ebenenAusgabe } : visAnsicht;
    const grafik = planGrafik({ model, level: lvl, customWalls: sichtbarUnter(brille, customWalls), customColumns: sichtbarUnter(brille, customColumns),
      customSlabs: sichtbarUnter(brille, customSlabs), customRoofs: sichtbarUnter(brille, customRoofs), customZones, brille,
      customStairs, gauben: gaubenGezeichnet, dach: globalDach, geschosse: gs, // 108-06 / 108-13: stair symbol and dormer outline on the sheet
      vordaecher, // W-1118-29: canopy outline (dashed, above the cut plane)
      schnittLinien: schnittLinien ?? {}, // 115-08: section lines A-A / B-B at their stored position (DIN 1356-1)
      kamin: kaminEl, schnittHoehe: cutHeight, // 2.8: chimney shaft (W-07), low walls as view lines (W-08)
      lichtschaechte, // W-1118-24: light wells of the basement windows
      // 106-11 review: openings only locate the mark of a changed opening on its drawn host wall (the sheet draws no openings)
      customWindows, envOpenings: envOeffnungenModell, // 2.3: + knee-wall part of flush dormer windows
      huelleStatus: zeigtStatus(brille, attributeVon(attributLayer, "hull-wall")?.status) ? attributeVon(attributLayer, "hull-wall")?.status ?? null : null, massstab: aus.scale, sw: aus.sw,
      // Print what the plan shows: the layer switches and the workshop walls (same inputs as BimPlan2D).
      layerVis: zeigtStatus(brille, attributeVon(attributLayer, "hull-wall")?.status) ? vis : { ...vis, shell: false },
      werkstattWaende: attributLayer?.attribute ? sichtbarUnter(brille, werkstattMitAttributen(werkstattBauteile(buildingProgram.get().zones || [], { storeyHeight, geschosse }), attributLayer).waende || []) : null,
      kiMarken: st?.guids?.length ? { guids: st.guids, projektId: projectId || null } : null, schichtFlaechen,
      ansicht: ansichtVon(aus, aus === aktiverAusschnitt),
      blattDrehung: blattDrehungWirksam(planDrehungen), // 115-04: sheet orientation of the floor plan (0 = the sheet as before)
      eingang: eingangOeffnung, // 108-01: no entrance symbol when the automatic entrance is off (D-EFH-04)
      autoFenster, // 108-04 (part): the switch of the rule windows
      autoOpenings, // 108-04: rule windows and entrance from the one list (position and width as in 3D)
      // W-1118-11: furniture bodies and movement areas of this storey (layers "moebel" / "bewegung"); null until resolved = none
      moebel: blattMoebelRef.current ? blattMoebelRef.current.blatt(blattMoebelRef.current.liste, lvl, blattMoebelRef.current.stufe, blattMoebelRef.current.vorgabe) : null,
      ...zusatz }); // W-1118-21: the plan set adds the dimension chains and always a view state (opening symbols)
    return { grafik, brille, lvl, vis };
  };
  /**
   * 107-09: the finished solids for an export — waits for the running derivation (the sheet must not depend on the moment of the
   * export, plan task 3); null when the switch is off. Review 107-09: with the switch on but the module not loaded yet (just switched
   * on, or the import failed) the export is refused with a message instead of silently printing the plan without intersection; a run
   * replaced meanwhile is waited for as well, and only solids of these very bands are used (aktuelleSolids).
   * @returns {Promise<Map<string, any>|null>}
   * @throws {Error} with a German message when the intersection is on but not available
   */
  const vSolidsFertig = async () => {
    if (!verschneidung) return null;
    if (!vBaender || !vBaenderSolid || !vModul) {
      throw new Error(vFehler ? tz("Verschneidung nicht verfügbar: {{text}}").replace("{{text}}", vFehler) : tz("Verschneidung wird noch geladen — Export bitte gleich wiederholen."));
    }
    /** @type {{waende: Map<string, any>, decken: Map<string, any>}|null} */
    let r = null;
    for (let lauf = vLaufRef.current, n = 0; lauf && n < 10; lauf = vLaufRef.current, n += 1) {
      r = await lauf.catch(() => null);
      if (lauf === vLaufRef.current) break;
    }
    return vModul.aktuelleSolids(vBaenderSolid, r?.waende || vSolids?.waende || null);
  };
  // 104-06: the current floor plan as DXF R12 (layers A_WAND, A_STUETZE, A_DECKE …, metres).
  /**
   * 115-10: the sheet options of the preview dialog (or none) applied to the view: scale override, layer override, plan type of
   * the plan (the stored one when the dialog did not hand one — e.g. "An Plan ablegen"). The view identity of `ansichtVon` is
   * taken from the unchanged view object, so a scale override never drops the applied saved view.
   * 23.12.2026: `wieSatz` (sheet asked for by the page "Pläne") draws a floor plan like its page of the plan set: opening symbols,
   * dimension chains, apartment colours and collision marks (satzAuflagen). The studio's own buttons never set it (107-12, truth 8).
   * @param {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any, freigabe?: Record<string,string>, wieSatz?: boolean}} o
   * @param {"grundriss"|"schnitt"|"ansicht"|"plansatz"} art
   */
  const ausgabeOptionen = (o, art) => {
    const basis = aktiverAusschnitt || zustandJetzt; // 107-12: the saved view while it is applied
    const aus = o.massstab ? { ...basis, scale: o.massstab } : basis;
    const schluessel = planSchluessel({ art, level: ebeneKlemmen(model, basis.level), achse: schnittAchse, richtung: ansichtRichtung });
    const eintrag = o.planart !== undefined ? o.planart : planartAusLayer(ansichtLayer, schluessel);
    return { basis, aus, zusatz: { ansicht: ansichtVon(basis, basis === aktiverAusschnitt) || (o.wieSatz && art === "grundriss" ? SATZ_ANSICHT : null), ...(o.wieSatz && art === "grundriss" ? { massketten: true } : {}), ...(o.ebenen ? { ebenen: o.ebenen } : {}) }, planart: eintrag ? { ...planartKopf(eintrag), freigabe: eintrag.planart === "eingabe" ? o.freigabe : undefined } : null, schluessel };
  };
  /** 10x V8: findings ticked off in the HVAC tab (kollision_layer) are drawn dashed with a tick — read fresh, the tab may have changed them. */
  const kollisionenErledigt = async () => erledigteSchluessel((await loadBimModel(projectId).catch(() => null))?.kollision_layer);
  /** What the plan set lays over a floor plan: 10x V2 the apartments coloured by size class with a legend below (only storeys with
   *  workshop apartments change), 10x V8 TGA lines against beams, columns and load-bearing walls — red boxes and a tick list below. */
  const satzAuflagen = (/** @type {any} */ roh, /** @type {number} */ l, /** @type {number} */ m, /** @type {any} */ erledigt) => kollisionenAuf(
    wohnungsFarbenAuf(roh, customZones, l, { massstab: m, t: tz }),
    kollisionenTragwerkTga({ netz: netzLayer, statik: statikLayer, stuetzen: customColumns, waende: customWalls, level: l, geschosse: gs }),
    { massstab: m, t: tz, erledigt });
  /** Dimension chains whose pieces do not add up. @param {any} g */
  const kettenFehlerVon = (g) => (g?.kettenPruefung || []).filter((/** @type {{ok: boolean}} */ p) => !p.ok).length;
  const kettenHinweis = (/** @type {number} */ n) => (n ? ` ${tz("Achtung: {{n}} Maßkette(n) gehen nicht auf das Gesamtmaß auf.").replace("{{n}}", String(n))}` : "");
  const exportPlanDXF = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any, wieSatz?: boolean}} */ o = {}) => {
    if (view !== "grundriss") { setHint(tz("DXF nur aus dem Grundriss — bitte Ansicht Grundriss wählen.")); return; }
    if (ausgabeLaeuft) return;
    setAusgabeLaeuft(true);
    try {
      const { aus, zusatz, planart } = ausgabeOptionen(o, "grundriss");
      const a = await ausgabeStand();
      if (!a) return;
      const lvlPlan = ebeneKlemmen(model, aus.level);
      // 107-12: waits for the solids (time limit), then the outlines; a fallback to the bands is written into the drawing
      const abl = await ableitungFuerAusgabe(() => vSolidsFertig(), (vw) => (vBaender ? vPlanFlaechenFuer(lvlPlan, vw) : null));
      const sw = await seoFertig(); // review 107-10: the walls cut under a roof, from their solid (as on the screen)
      const { grafik: roh, lvl } = aktuelleGrafik(aus, a.st, planMitSeo(abl.flaechen, seoPlanFuer(lvlPlan, sw)), zusatz);
      const grafik = o.wieSatz ? satzAuflagen(roh, lvl, aus.scale, await kollisionenErledigt()) : roh;
      const geschoss = ebeneName(model, lvl); // 107-13: "1. UG" → file name Grundriss_1_UG (dxfDateiname)
      // 106-11: the model state always goes along (the visible note follows from it, no switch to leave it out)
      const daten = grundrissDxfDaten(grafik, { massstab: aus.scale, geschoss, projekt: project?.name || "", modellstand: a.st, ableitungsVermerk: abl.rueckfall ? RUECKFALL_VERMERK : null, planart,
        ...(o.wieSatz ? { blattName: `Grundriss ${geschoss}`.trim(), nurBauteilFuellung: true } : {}) }); // as in the package (planPaket.js)
      if (daten.leer) { setHint(tz("Keine Zeichnung auf diesem Geschoss.")); return; }
      const { bytes, uebersprungen } = dxfDatei(daten);
      dateiAnbieten(bytes, dxfDateiname(project?.name || "", `Grundriss_${geschoss}`), DXF_MIME);
      setHint(tz("Grundriss als DXF erstellt (R12, Meter, Ebenen je Bauteil).") + (uebersprungen ? ` ${uebersprungen} ${tz("Objekt(e) ohne gültige Koordinaten ausgelassen.")}` : "")
        + (daten.vermerk ? ` ${tz("Mit Vermerk „enthält ungeprüfte KI-Änderungen“.")}` : "")
        + (abl.rueckfall ? ` ${tz("Mit Vermerk „Wände aus Bändern abgeleitet“.")}` : "")
        + kettenHinweis(kettenFehlerVon(grafik))
        + (!zusatz.ansicht ? ` ${ohneAusschnittHinweis()}` : ""));
    } catch (e) { setHint(`${tz("DXF-Export fehlgeschlagen")}: ${e?.message || e}`); } finally { setAusgabeLaeuft(false); }
  };
  // 97-09 floor plan / 100-01 section: VECTOR at true scale from the model data (lens applied, status
  // colours, ISO 128 line weights, title block with lens and legend; the section with level marks).
  // Before 100-01 the section was a stretched screen image stamped "nicht maßstäblich".
  // 110 follow-up: one builder for both the download and "An Plan ablegen" (null = the state check stopped it, hint already set).
  const planPdfErstellen = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any, wieSatz?: boolean}} */ o = {}) => {
    // 115-10: options of the preview dialog (scale, layers, plan type); without them the view as before plus the stored plan type
    const opt = ausgabeOptionen(o, view === "schnitt" ? "schnitt" : view === "ansicht" ? "ansicht" : "grundriss");
    const ansicht = opt.aus;
    const aus = await ausgabeStand();
    if (!aus) return null;
    const lvlPlan = ebeneKlemmen(model, ansicht.level);
    // 107-12: waits for the solids (time limit), then plan and section outlines from the same solids; a fallback is printed on the sheet
    const abl = await ableitungFuerAusgabe(() => vSolidsFertig(), (vw) => ({ plan: vBaender ? vPlanFlaechenFuer(lvlPlan, vw) : null, schnitt: vBaender ? vSchnittFlaechenFuer(vw) : null }),
      { flaechenVon: (f) => (view === "schnitt" ? f.schnitt : f.plan) });
    const sw = await seoFertig(); // review 107-10: the walls cut under a roof, from their solid (plan and section as on the screen)
    const { grafik: roh, brille, lvl, vis } = aktuelleGrafik(ansicht, aus.st, planMitSeo(abl.flaechen.plan, seoPlanFuer(lvlPlan, sw)), opt.zusatz);
    const grafik = o.wieSatz && view === "grundriss" ? satzAuflagen(roh, lvl, ansicht.scale, await kollisionenErledigt()) : roh;
    const huelleStatus = attributeVon(attributLayer, "hull-wall")?.status ?? null;
    const vSchnittExport = abl.flaechen.schnitt;
    const g = view === "schnitt"
      // same layer choice as the screen: a lens that hides the hull hides the shell (BimPlan2D planLayerVis)
      ? schnittGrafik({ waende: sichtbarUnter(brille, customWalls), fenster: customWindows, decken: customSlabs, model, storeyHeight, autoFenster, layerVis: zeigtStatus(brille, huelleStatus) ? vis : { ...vis, shell: false }, brille,
        huelleStatus: zeigtStatus(brille, huelleStatus) ? huelleStatus : null, sw: ansicht.sw, massstab: ansicht.scale,
        // 108-01: the cut layers exist for A-A only; B-B falls back to the wall rectangles (as on the screen)
        schnittFlaechen: schnittAchse === "x" ? schnittMitSeoFuer(seoSchnittFuer(sw, vSchnittExport), vSchnittExport) : null,
        ansicht: opt.zusatz.ansicht, dach: globalDach, achse: schnittAchse, gelaende: gelaendeSchnitt,
        schnittLinie: schnittLinieAus(schnittLinien, schnittAchse), // 115-08: cut at the stored position, in the stored view direction
        vordaecher, gauben: gaubenGezeichnet, geschosse: gs, treppen: customStairs, oeffnungen: huellOeffnungen, lichtschaechte }) // W-1118-29: canopy in the section; 2.3: dormers in the section; 115-13: stairs; 108-04: all openings
      : view === "ansicht" ? ansichtGrafikFuer(ansichtRichtung, ansicht.scale, !!ansicht.sw, vis) // W-1118-23: the elevation on screen
      : grafik;
    // 107-13: name by level; 108-01: the section names its axis ("Schnitt A-A" / "Schnitt B-B")
    const planinhalt = view === "schnitt" ? `Schnitt ${schnittAchse === "z" ? "B-B" : "A-A"}` : view === "ansicht" ? ANSICHT_NAMEN[ansichtRichtung] : `Grundriss ${ebeneName(model, lvl)}`.trim();
    const scale = ansicht.scale;
    // 106-11: model state in the title block and the keywords; the note follows from it (no switch to leave it out)
    const { bytes, format, vermerk } = await vektorPlanPdf(g, { massstab: scale, projekt: project?.name || "", planinhalt, brille, datum: new Date().toLocaleDateString("de-DE"), modellstand: aus.st,
      ableitungsVermerk: abl.rueckfall ? RUECKFALL_VERMERK : null, planart: opt.planart });
    // Rule 7 (concept §5): the lens has its own scale — say so when the sheet differs.
    const zusatz = (vermerk ? ` ${tz("Mit Vermerk „enthält ungeprüfte KI-Änderungen“.")}` : "")
      + (abl.rueckfall ? ` ${tz("Mit Vermerk „Wände aus Bändern abgeleitet“.")}` : "")
      + (view === "grundriss" ? kettenHinweis(kettenFehlerVon(grafik)) : "")
      + (view === "grundriss" && !opt.zusatz.ansicht ? ` ${ohneAusschnittHinweis()}` : "");
    const brilleHinweis = brille.massstab !== scale ? ` — Hinweis: die Brille „${brille.label}“ ist für 1:${brille.massstab} gedacht.` : "";
    return { bytes, format, planinhalt, scale, zusatz, brilleHinweis };
  };
  const exportPlanPDF = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any, wieSatz?: boolean}} */ o = {}) => {
    if (view === "3d") { setHint("PDF-Plan nur aus Grundriss/Schnitt — bitte 2D-Ansicht wählen."); return; }
    if (ausgabeLaeuft) return;
    setAusgabeLaeuft(true);
    try {
      const pdf = await planPdfErstellen(o);
      if (!pdf) return;
      const url = URL.createObjectURL(new Blob([/** @type {any} */ (pdf.bytes)], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url; a.download = planPdfDateiname(project?.name || "", pdf.planinhalt, pdf.scale);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setHint(`PDF 1:${pdf.scale} (${pdf.format}) erstellt${pdf.brilleHinweis || " — maßstäblich, Vektor."}${pdf.zusatz}`);
    } catch (e) { setHint("PDF-Export fehlgeschlagen: " + (e?.message || e)); } finally { setAusgabeLaeuft(false); }
  };
  // W-1118-21: the plan set — every storey as a floor plan with dimension chains plus both sections in ONE PDF. Each sheet comes
  // from the same graphic functions as the single sheet (aktuelleGrafik / schnittGrafik) and the same model state, so the set cannot
  // show another building than the plan on screen. The floor plans always carry the opening symbols (the chains measure them), so a
  // set does not depend on a saved view being applied. Scale: the set's own choice (1:50 by default), not the scale of the screen.
  // 115-10: builder (preview and download) and download split; options of the preview dialog: scale, layers, plan type of the set.
  /** @returns {Promise<{satz: {bytes: Uint8Array, blaetter: Array<{planinhalt: string, format: string, massstab: number}>, vermerk: boolean}, scale: number, kettenFehler: number, blaetter: Array<{schluessel?: string, grafik: any, planinhalt: string, massstab: number, ableitungsVermerk: string|null}>, modellstand: any, planart: any}|null>} */
  const plansatzErstellen = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any}} */ o = {}) => {
      const opt = ausgabeOptionen({ ...o, massstab: undefined }, "plansatz");
      const basis = opt.basis;
      const aus = await ausgabeStand();
      if (!aus) return null;
      const m = o.massstab ?? plansatzMassstab;
      const scale = m === 100 ? 100 : 50;
      const ebenen = [...new Set((model?.walls || []).map((/** @type {any} */ w) => Number(w.level)).filter(Number.isFinite))].sort((a, b) => a - b);
      const abl = await ableitungFuerAusgabe(() => vSolidsFertig(), (vw) => ({ plan: new Map(ebenen.map((l) => [l, vBaender ? vPlanFlaechenFuer(l, vw) : null])), schnitt: vBaender ? vSchnittFlaechenFuer(vw) : null }),
        { flaechenVon: (f) => f.schnitt });
      const sw = await seoFertig();
      const brille = brilleVon(basis.brille);
      const ansichtP = ansichtVon(basis, basis === aktiverAusschnitt);
      /** @type {Array<{schluessel?: string, grafik: any, planinhalt: string, massstab: number, ableitungsVermerk: string|null}>} schluessel: only the two sheets without an own view */
      const blaetter = [];
      let kettenFehler = 0;
      const kolErledigt = await kollisionenErledigt();
      for (const l of ebenen) {
        const fl = abl.flaechen.plan.get(l) || null;
        const { grafik: roh } = aktuelleGrafik({ ...basis, level: l, scale }, aus.st, planMitSeo(fl, seoPlanFuer(l, sw)),
          { massketten: true, ansicht: ansichtP || SATZ_ANSICHT, ...(o.ebenen ? { ebenen: o.ebenen } : {}) });
        const grafik = satzAuflagen(roh, l, scale, kolErledigt);
        kettenFehler += kettenFehlerVon(grafik);
        blaetter.push({ grafik, planinhalt: `Grundriss ${ebeneName(model, l)}`.trim(), massstab: scale, ableitungsVermerk: abl.zeitUeber || rueckfallAnzahl(fl) > 0 ? RUECKFALL_VERMERK : null });
      }
      const huelleStatus = attributeVon(attributLayer, "hull-wall")?.status ?? null;
      const vis = { ...(ebenenSichtbarkeit(basis, DEFAULT_LAYERS, LAYER_COMBOS) || layerVis), ...(o.ebenen || {}) };
      for (const achse of /** @type {Array<"x"|"z">} */ (["x", "z"])) {
        blaetter.push({ grafik: schnittGrafik({ waende: sichtbarUnter(brille, customWalls), fenster: customWindows, decken: customSlabs, model, storeyHeight, autoFenster, layerVis: zeigtStatus(brille, huelleStatus) ? vis : { ...vis, shell: false }, brille,
          huelleStatus: zeigtStatus(brille, huelleStatus) ? huelleStatus : null, sw: basis.sw, massstab: scale,
          // as in the single sheet: cut layers exist for A-A only, the terrain profile for the section axis shown on screen
          schnittFlaechen: achse === "x" ? schnittMitSeoFuer(seoSchnittFuer(sw, abl.flaechen.schnitt), abl.flaechen.schnitt) : null,
          ansicht: ansichtP, dach: globalDach, achse, gelaende: achse === schnittAchse ? gelaendeSchnitt : null,
          schnittLinie: schnittLinieAus(schnittLinien, achse), // 115-08: each section of the set at its stored position
          vordaecher, gauben: gaubenGezeichnet, geschosse: gs, treppen: customStairs, oeffnungen: huellOeffnungen, lichtschaechte }), // W-1118-29: canopy in the section; 2.3: dormers in the section; 115-13: stairs; 108-04: all openings
        planinhalt: `Schnitt ${achse === "z" ? "B-B" : "A-A"}`, massstab: scale, ableitungsVermerk: achse === "x" && abl.rueckfall ? RUECKFALL_VERMERK : null });
      }
      // W-1118-23: the four elevations with the terrain line, plinth and outside stair (ansichtGrafik — the same graphic as the screen)
      for (const r of ANSICHT_RICHTUNGEN) blaetter.push({ grafik: ansichtGrafikFuer(r, scale, !!basis.sw, vis), planinhalt: ANSICHT_NAMEN[r], massstab: scale, ableitungsVermerk: null });
      // 10x plan V2: the isometric sheet of hull and roof closes the set (same primitives, same writer)
      // roof use read fresh from its two owners (drainage planner: green roof; energy planner: PV) — a missing record means "nothing on the roof"
      const [bimRec, komplexe] = await Promise.all([
        loadBimModel(projectId).catch((e) => { console.warn("Plansatz: Entwässerung nicht geladen", e); return null; }),
        bitApi.entities.BuildingComplex.filter({ project_id: projectId }).catch((e) => { console.warn("Plansatz: Energieanlagen nicht geladen", e); return []; }),
      ]);
      const belegung = dachBelegungAus({ entwaesserung: bimRec?.entwaesserung_layer, energySystems: komplexe?.[0]?.energy_systems || [], dachFlaeche_m2: dachFlaecheM2(model, globalDach) });
      const iso = isoGrafik({ model, dach: globalDach, massstab: scale, t: tz, oeffnungen: ansichtOeffnungen, gauben: gaubenGezeichnet, geschosse: gs, belegung,
        // terrain: the governing height function the plinth and elevations use
        gelaende: gelaendeFn || null });
      if (iso.bbox) blaetter.push({ schluessel: "iso", grafik: iso, planinhalt: tz("Isometrie"), massstab: scale, ableitungsVermerk: null });
      // 10x stage 3: exposé sheet — the iso next to key figures and apartment mix, last sheet of the set
      const pm = programMetrics(buildingProgram.get());
      // the project's own cost figure (KostenStand records, else Project.estimated_cost) wins over the rough BGF value (Musterhaus check 14.12.)
      const kostenRecords = await bitApi.entities.KostenStand.filter({ project_id: projectId }).catch((e) => { console.warn("Plansatz: Kostenstände nicht geladen", e); return []; });
      const expose = exposeBlatt(iso, { projekt: project?.name || "", zonen: customZones, massstab: scale, t: tz, kennzahlen: {
        grundflaeche_m2: pm.footArea, bgf_m2: pm.bgf, geschosse: pm.storeys, untergeschosse: model?.untergeschosse || 0,
        grobkosten: grobkostenAusBgf({ bgf_m2: pm.bgf, projekt: project }), kostenstand: kostenstandFuerExpose(kostenRecords, project) } });
      if (expose) blaetter.push({ schluessel: "expose", grafik: expose, planinhalt: tz("Exposé"), massstab: scale, ableitungsVermerk: null });
      const satz = await plansatzPdf(blaetter, { projekt: project?.name || "", brille, datum: new Date().toLocaleDateString("de-DE"), modellstand: aus.st, planart: opt.planart });
      return { satz, scale, kettenFehler, blaetter, modellstand: aus.st, planart: opt.planart }; // the last three: package "Alle Formate"
  };
  const exportPlansatz = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any}} */ o = {}) => {
    if (ausgabeLaeuft) return;
    setAusgabeLaeuft(true);
    try {
      const r = await plansatzErstellen(o);
      if (!r) return;
      const { satz, scale, kettenFehler } = r;
      const url = URL.createObjectURL(new Blob([/** @type {any} */ (satz.bytes)], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url; a.download = planPdfDateiname(project?.name || "", "Plansatz", scale);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setHint(tz("Plansatz 1:{{m}} erstellt — {{n}} Blätter ({{liste}}), maßstäblich, Grundrisse mit Maßketten, Ansichten mit Gelände.")
        .replace("{{m}}", String(scale)).replace("{{n}}", String(satz.blaetter.length)).replace("{{liste}}", satz.blaetter.map((b) => `${b.planinhalt} ${b.format}`).join(", "))
        + kettenHinweis(kettenFehler)
        + (satz.vermerk ? ` ${tz("Mit Vermerk „enthält ungeprüfte KI-Änderungen“.")}` : ""));
    } catch (e) { setHint(`${tz("Plansatz fehlgeschlagen")}: ${e?.message || e}`); } finally { setAusgabeLaeuft(false); }
  };
  // 23.12.2026 package "Alle Formate" (planPaket.js): plan set PDF, DXF per floor plan and section, IFC in one ZIP. The IFC comes last
  // (it pins GUIDs into the model); when it fails the package still comes and names it as missing.
  const exportPaket = async (/** @type {{massstab?: number, ebenen?: Record<string, boolean>, planart?: any}} */ o = {}) => {
    if (ausgabeLaeuft) return;
    setAusgabeLaeuft(true);
    try {
      const r = await plansatzErstellen(o);
      if (!r) return;
      const ifc = await ifcRef.current.erstellen().catch((e) => ({ fehler: String(e?.message || e) }));
      const { planPaket } = await import("@designer/lib/planPaket.js");
      const p = planPaket({ projekt: project?.name || "", datum: new Date(), satz: r.satz, blaetter: r.blaetter, massstab: r.scale, modellstand: r.modellstand, planart: r.planart, kettenFehler: r.kettenFehler, ausschnitte: ausschnittBlaetter({ ansicht_layer: ansichtLayer }), ifc, t: tz });
      dateiAnbieten(p.bytes, p.name, "application/zip");
      setHint(p.meldung);
    } catch (e) { setHint(`${tz("Paket fehlgeschlagen")}: ${e?.message || e}`); } finally { setAusgabeLaeuft(false); }
  };
  // 110 follow-up "An Plan ablegen": the plans of the project for the picker; the sheet is filed exactly like the plan list's
  // "PDF ablegen" (dokumentAblegen with typ "Plan-PDF", then Plan.datei_ref + Plan.modellstand read back from the PDF keywords),
  // so the plan list, the model state column and the client release (BauherrPlan) see no difference.
  const [ablagePlaene, setAblagePlaene] = useState(/** @type {import("../lib/planAblage.js").PlanZeile[]} */ ([]));
  const [ablagePlanId, setAblagePlanId] = useState("");
  const ablagePlaeneLaden = useCallback(async () => {
    if (!projectId) { setAblagePlaene([]); return; }
    try {
      const liste = await bitApi.entities.Plan.filter({ project_id: projectId });
      setAblagePlaene((Array.isArray(liste) ? liste : []).slice().sort((a, b) => planWahlText(a).localeCompare(planWahlText(b), "de", { numeric: true })));
    } catch (e) { setAblagePlaene([]); setHint(`${tz("Pläne konnten nicht geladen werden")}: ${e?.message || e}`); }
  }, [projectId, tz]);
  useEffect(() => { setAblagePlanId(""); ablagePlaeneLaden(); }, [ablagePlaeneLaden]);
  // Default plan: the one whose title matches the current sheet ("Grundriss EG" ↔ "Grundriss Erdgeschoss"); a manual pick stays.
  const ablageVorschlag = useMemo(() => {
    if (view === "3d") return null;
    const inhalt = view === "schnitt" ? `Schnitt ${schnittAchse === "z" ? "B-B" : "A-A"}` : view === "ansicht" ? ANSICHT_NAMEN[ansichtRichtung] : `Grundriss ${ebeneName(model, ebeneKlemmen(model, (aktiverAusschnitt || zustandJetzt).level))}`;
    return passenderPlan(ablagePlaene, inhalt);
  }, [view, schnittAchse, ansichtRichtung, model, aktiverAusschnitt, zustandJetzt, ablagePlaene]);
  const ablageZiel = ablagePlaene.find((p) => p.id === (ablagePlanId || ablageVorschlag?.id)) || null;
  const planPdfAblegen = async () => {
    if (view === "3d") { setHint("PDF-Plan nur aus Grundriss/Schnitt — bitte 2D-Ansicht wählen."); return; }
    if (!ablageZiel) { setHint(tz("Bitte zuerst einen Plan aus der Planliste wählen.")); return; }
    // 115-05c (§6.8): a plan is filed only from a stored state
    if (saveState === "entwurf") { setHint(tz("Erst „Speichern“, dann am Plan ablegen.")); return; }
    if (ausgabeLaeuft) return;
    setAusgabeLaeuft(true);
    try {
      const pdf = await planPdfErstellen();
      if (!pdf) return;
      const modellstand = await modellstandAusPdf(pdf.bytes);
      const r = await dokumentAblegen({ projectId, name: planPdfDateiname(project?.name || "", pdf.planinhalt, pdf.scale), typ: "Plan-PDF",
        daten: pdfDataUrl(pdf.bytes), notiz: `Plan ${planWahlText(ablageZiel)}` });
      if (!r.ok) throw new Error(r.grund || "Ablage fehlgeschlagen");
      await bitApi.entities.Plan.update(ablageZiel.id, { datei_ref: r.dokument?.id || null, modellstand });
      await ablagePlaeneLaden();
      setHint(tz("PDF 1:{{massstab}} an Plan „{{plan}}“ abgelegt.").replace("{{massstab}}", String(pdf.scale)).replace("{{plan}}", planWahlText(ablageZiel)) + pdf.zusatz);
    } catch (e) { setHint(`${tz("Plandatei konnte nicht abgelegt werden")}: ${e?.message || e}`); } finally { setAusgabeLaeuft(false); }
  };
  // 115-10 (D-115-42): every plan output goes through the preview dialog (sheet as printed, scale, layers, plan type). The dialog
  // calls back into the same builders as the download; "Ausgeben" stores the plan type per plan in ansicht_layer.plan_arten.
  const [vorschauArt, setVorschauArt] = useState(/** @type {"pdf"|"dxf"|"plansatz"|"paket"|null} */ (null));
  const istSatz = vorschauArt === "plansatz" || vorschauArt === "paket"; // the package shows the plan set
  // page "Pläne": `wieSatz` = single sheets look like in the plan set (ausgabeOptionen); `blatt` = sheet the plan set preview starts on
  const [vorschauWunsch, setVorschauWunsch] = useState(/** @type {{wieSatz?: boolean, blatt?: "iso"|"expose"|null}} */ ({}));
  const vorschauOeffnen = (/** @type {"pdf"|"dxf"|"plansatz"|"paket"} */ art, /** @type {{wieSatz?: boolean, blatt?: "iso"|"expose"|null}} */ wunsch = {}) => {
    if (art === "dxf" && view !== "grundriss") { setHint(tz("DXF nur aus dem Grundriss — bitte Ansicht Grundriss wählen.")); return; }
    if (art === "pdf" && view === "3d") { setHint("PDF-Plan nur aus Grundriss/Schnitt — bitte 2D-Ansicht wählen."); return; }
    if (ausgabeLaeuft) return;
    setVorschauWunsch(wunsch);
    setVorschauArt(art);
  };
  // A preview opened by link can be ahead of data that loads after the model (furniture, terrain, solids). The output is built at the
  // click and would hold them, so a new source builds the preview again: what is shown is what is written.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the values only mark a change
  const vorschauQuelle = useMemo(() => ({}), [model, blattMoebelStand, gelaendeFn, vSolids]);
  const vorschauProps = vorschauArt ? (() => {
    const art = istSatz ? "plansatz" : view === "schnitt" ? "schnitt" : view === "ansicht" ? "ansicht" : "grundriss";
    const opt = ausgabeOptionen({}, art);
    const titel = vorschauArt === "paket" ? tz("Alle Formate (ZIP)") : art === "plansatz" ? tz("Plansatz") : art === "schnitt" ? `Schnitt ${schnittAchse === "z" ? "B-B" : "A-A"}` : art === "ansicht" ? ANSICHT_NAMEN[ansichtRichtung] : `Grundriss ${ebeneName(model, ebeneKlemmen(model, opt.basis.level))}`.trim();
    const vis = ebenenSichtbarkeit(opt.basis, DEFAULT_LAYERS, LAYER_COMBOS) || layerVis;
    const wieSatz = !!vorschauWunsch.wieSatz;
    const massstab = istSatz || wieSatz ? plansatzMassstab : Number(opt.basis.scale) || 100;
    /** @param {{massstab: number, ebenen: Record<string, boolean>, planart: any}} o */
    const vorschau = async (o) => {
      if (istSatz) {
        const r = await plansatzErstellen(o);
        if (!r) throw new Error(tz("Modell wird gerade gespeichert — Plan gleich noch einmal ausgeben."));
        // the wished sheet is looked up in the set just built (an open draft can have more storeys than the stored model)
        const nr = vorschauWunsch.blatt ? r.blaetter.findIndex((b) => b.schluessel === vorschauWunsch.blatt) + 1 : 1;
        if (!nr) throw new Error(tz("Dieses Blatt gibt es im Plansatz dieses Modells nicht."));
        return { startSeite: nr, bytes: r.satz.bytes, format: [...new Set(r.satz.blaetter.map((b) => b.format))].join("/"), seiten: r.satz.blaetter.length };
      }
      // the DXF is drawn from the same plan graphic: its preview is that graphic on the sheet
      const pdf = await planPdfErstellen({ ...o, wieSatz });
      if (!pdf) throw new Error(tz("Modell wird gerade gespeichert — Plan gleich noch einmal ausgeben."));
      return { bytes: pdf.bytes, format: pdf.format, seiten: 1 };
    };
    /** @param {{massstab: number, ebenen: Record<string, boolean>, planart: any}} o */
    const ausgeben = async (o) => {
      setAnsichtLayer((alt) => planartInLayer(alt, opt.schluessel, o.planart));
      if (istSatz) { if (o.massstab === 50 || o.massstab === 100) setPlansatzMassstab(o.massstab); await (vorschauArt === "paket" ? exportPaket(o) : exportPlansatz(o)); }
      else if (vorschauArt === "dxf") await exportPlanDXF({ ...o, wieSatz });
      else await exportPlanPDF({ ...o, wieSatz });
    };
    return { art: vorschauArt, titel, vorschau, ausgeben, quelle: vorschauQuelle,
      start: { massstab, ebenen: Object.fromEntries(PLAN_EBENEN.map((id) => [id, vis?.[id] !== false])), planart: planartAusLayer(ansichtLayer, opt.schluessel) || { planart: PLANART_VORGABE, fachrichtung: "architektur", felder: {} } },
      ebenenListe: DEFAULT_LAYERS.filter((l) => PLAN_EBENEN.includes(l.id)).map((l) => ({ id: l.id, name: l.name })),
      massstaebe: istSatz ? [50, 100] : [...new Set([50, 100, 200, massstab])].sort((a, b) => a - b) };
  })() : null;
  // 107-12: "PDF"/"DXF" at a saved view applies it first; the export starts once the studio shows exactly that view (deterministic:
  // the sheet is built from the stored object, never from a half-applied state). 115-10: "starts" = the preview dialog opens.
  useEffect(() => {
    if (!ausgabeWunsch) return;
    if (aktiverAusschnitt?.id === ausgabeWunsch.id) {
      setAusgabeWunsch(null);
      vorschauOeffnen(ausgabeWunsch.art === "dxf" ? "dxf" : "pdf");
      return;
    }
    // review 107-12: applying a view takes one render; when it is still not the active view two renders later (e.g. an own
    // combination saved without its layers) the wish is dropped with a message — never left pending to fire a download later
    const runden = ausgabeWunsch.runden ?? 0;
    if (runden >= 2) { setAusgabeWunsch(null); setHint(tz("Ausschnitt konnte nicht angewendet werden – keine Ausgabe erstellt.")); return; }
    setAusgabeWunsch({ ...ausgabeWunsch, runden: runden + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ausgabeWunsch, aktiverAusschnitt]);
  // 23.12.2026 page "Pläne": a wish from outside (planWunsch.js, { ...wish, n }) sets storey / axis / side first and then opens the same
  // preview as the buttons. It waits for the loaded model (not for a time) and never writes a file by itself.
  const planWunschFertigRef = useRef(0);
  useEffect(() => {
    if (!planWunsch || planWunschFertigRef.current === planWunsch.n) return;
    const fertig = () => { planWunschFertigRef.current = planWunsch.n; onPlanWunschErledigt?.(); };
    if (nichtGeladen) { fertig(); return; } // the studio shows its load error itself
    if (!projectId || bereitFuer !== projectId || ausgabeLaeuft) return;
    const z = planWunschZiel(planWunsch, { ebenen: ebenenListe(model).map((e) => e.level), ausschnitte: views });
    if ("fehler" in z) { fertig(); setHint(tz(z.fehler)); return; }
    if (z.ausschnitt) { fertig(); setShowMappe(true); applyView(z.ausschnitt); setAusgabeWunsch({ id: z.ausschnitt.id, art: z.vorschau === "dxf" ? "dxf" : "pdf" }); return; }
    // every setter leads exactly to the compared value, so the next render shows the wished sheet
    let wartet = false;
    if (z.view && view !== z.view) { setView(z.view); wartet = true; }
    if (z.level !== null && planLevel !== z.level) { setPlanLevel(z.level); wartet = true; }
    if (z.achse && schnittAchse !== z.achse) { setSchnittAchseWahl(z.achse); wartet = true; }
    if (z.richtung && ansichtRichtung !== z.richtung) { setAnsichtRichtung(z.richtung); wartet = true; }
    if (wartet) return;
    fertig();
    if (z.vorschau === "ifc") { ifcAnbieten(); return; }
    setShowMappe(true); // the preview dialog hangs in the folder panel
    vorschauOeffnen(z.vorschau, { wieSatz: true, blatt: z.blatt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planWunsch, nichtGeladen, projectId, bereitFuer, ausgabeLaeuft, model, views, view, planLevel, schnittAchse, ansichtRichtung]);
  // 107-12: structure display in 3D on the meshes already in the scene (new meshes read strukturRef when they are built)
  useEffect(() => {
    [three.current.customGroup, three.current.buildingGroup].forEach((g) => g?.traverse((/** @type {any} */ o) => strukturAufMesh(o, strukturdarstellung)));
  }, [strukturdarstellung]);

  // ---- BIM-D: keyboard shortcuts. Capture phase, one listener: a click on the
  // plan focuses <main tabindex="-1"> (outside this card). Handlers come from tasteRef.
  useEffect(() => {
    const onKey = (e) => {
      // Input-Guard: Kürzel feuern nicht, solange ein Eingabefeld fokussiert ist
      const ziel = e.target;
      if (ziel?.closest?.("input,textarea,select,[contenteditable]") || ziel?.isContentEditable) return;
      const haupt = document.getElementById("hauptinhalt");
      if (!fokusImEditor(studioRootRef.current, ziel, { body: document.body, html: document.documentElement, haupt })) return;
      const s = tasteRef.current;
      if (!s.bereit) return;
      // 261110-mzj: F3 = walk through, the Archicad key of "3D Rundgang" (3D view and arrow tool only).
      if (e.key === "F3") { if (s.f3()) e.preventDefault(); return; }
      // This listener is mounted once in the capture phase, before kameraSteuerung adds its own capture listener for the
      // walk mode — so while walking, plain keys (W, A, S, D, Esc ...) belong to the walk mode and are not editor shortcuts here.
      if (s.laufAktiv() && !(e.ctrlKey || e.metaKey)) return;
      // Grundriss-Bedienung part 2: during a selection drag Esc cancels it and Alt only switches the copy hint
      if (s.zugAktiv()) {
        if (e.key === "Escape") { e.preventDefault(); s.zugAbbrechen(); return; }
        if (e.key === "Alt") { s.zugKopie(true); return; }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "d" || e.key === "D")) { e.preventDefault(); s.duplizieren(); return; }
      if (alleWaehlenKuerzel(e)) { e.preventDefault(); s.alleWaehlen(); return; } // Grundriss-Bedienung part 1 (input fields excluded above)
      const kuerzel = editorKuerzel(e);
      if (kuerzel === "undo") { e.preventDefault(); s.undo(); return; }
      if (kuerzel === "redo") { e.preventDefault(); s.redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // 115-09 (D-115-03): Page Up / Page Down = one storey up / down (Archicad keys); at the top / bottom storey nothing happens
      if (e.key === "PageUp" || e.key === "PageDown") { if (s.geschossSchritt(e.key === "PageUp" ? 1 : -1)) e.preventDefault(); return; }
      // Grundriss-Bedienung part 3: digits, comma and point fill the measure field of the open wall chain — only while no duplicate
      // row is being typed (that one starts with "*" or "/", 107-07), so a plain number is the length and "*3" / "/3" stay the row
      if (s.massOffen() && !s.dupEingabe && /^[0-9.,]$/.test(e.key)) { e.preventDefault(); s.massTaste(e.key); return; }
      if (s.massEingabe && s.massOffen()) {
        if (e.key === "Enter") { e.preventDefault(); s.massEnter(); return; }
        if (e.key === "Backspace") { e.preventDefault(); s.massRueck(); return; }
        if (e.key === "Escape") { e.preventDefault(); s.massEsc(); return; } // first Esc only empties the field
      }
      if ((s.hatDuplikat() && (e.key === "*" || e.key === "/")) || (s.dupEingabe && /^[0-9]$/.test(e.key))) {
        e.preventDefault(); s.dupTaste(e.key); return;
      }
      if (s.dupEingabe && e.key === "Enter") { e.preventDefault(); s.dupEnter(); return; }
      if (s.dupEingabe && e.key === "Backspace") { e.preventDefault(); s.dupRueck(); return; }
      if (s.dupEingabe && e.key === "Escape") { e.preventDefault(); s.dupEsc(); return; }
      if (e.key === "Escape") { e.preventDefault(); s.esc(); return; }
      if (e.key === "Delete" || e.key === "Backspace") { if (s.loeschen()) e.preventDefault(); return; }
      if (e.key === "v" || e.key === "V") s.werkzeug("arrow");
      else if (e.key === "w" || e.key === "W") s.werkzeug("wall");
      else if (e.key === "s" || e.key === "S") s.werkzeug("column");
      else if (e.key === "d" || e.key === "D") s.werkzeug("slab");
      else if (e.key === "f" || e.key === "F") s.zoom();
      else if (e.key.startsWith("Arrow")) {
        const step = e.shiftKey ? 1 : 0.1; // m
        // screen direction (x right, y down); schieben turns it into the model frame of a turned floor plan (115-04, N-01)
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (d && s.schieben(d[0], d[1])) e.preventDefault();
      }
    };
    // Grundriss-Bedienung part 2: Alt released during a selection drag → the copy hint goes (the release itself reads the mouse event)
    const onKeyUp = (/** @type {KeyboardEvent} */ e) => { if (e.key === "Alt" && tasteRef.current.zugAktiv?.()) tasteRef.current.zugKopie(false); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("keyup", onKeyUp, true); };
  }, []);

  // 106-01: test and agent hook while the studio is mounted, under window.__bitZeigen.bim (the IFC
  // viewer uses .ifc, so two mounted viewers never overwrite each other): what is under the pointer,
  // the state table (colour AND form), and what is really drawn. Plain data only (no three.js objects).
  // Only the hover state 'fokus' and the selection are drawn here; warnung/fehler are not wired in
  // the studio yet (they are in the IFC viewer, see IfcViewer.jsx zustandSetzen).
  useEffect(() => {
    const w = /** @type {any} */ (window);
    /** Helper objects (hover outlines, selection aura) below the element meshes, as plain data. */
    const hilfsobjekte = () => {
      const out = [];
      [three.current.customGroup, three.current.buildingGroup].forEach((g) => g?.traverse((o) => {
        if (o.userData?.zeigeHilfe) out.push({ typ: o.type, material: o.material?.type ?? null, zustand: o.userData.zeigeZustand ?? null, farbe: o.material?.color?.getHex?.() ?? null });
      }));
      return out;
    };
    const api = {
      hover: () => (hoverRef.current ? { ...hoverRef.current, userData: undefined } : null),
      zustaende: () => ZEIGE_ZUSTAENDE,
      /** Active hover highlight layers (one per mesh of the element); `zustand` counts only that state. */
      markiert: (zustand) => (three.current.zeigen?.aktive() ?? []).filter((x) => !zustand || x.zustand === zustand).length,
      formen: () => (three.current.zeigen?.aktive() ?? []).map((x) => ({ zustand: x.zustand, umriss: x.umriss, symbol: x.symbol })),
      hilfsobjekte,
      /** The selection as drawn: aura lines (solid, selection blue) and the emissive tint of tinted meshes. */
      auswahl: () => ({
        aura: (three.current.auraList || []).map((l) => ({ material: l.material.type, farbe: l.material.color.getHex() })),
        emissiv: (() => {
          const out = [];
          [three.current.customGroup, three.current.buildingGroup].forEach((g) => g?.traverse((m) => {
            if (m.isMesh && m.material?.emissive && m.material.emissive.getHex() === AUSWAHL_EMISSIV) out.push(m.userData?.kind ?? null);
          }));
          return out;
        })(),
      }),
      /**
       * 106-07: the orbit camera - studio angles theta and polar phi (rad), distance radius (m); review fix: azimutRad = world azimuth of
       * the camera around the target, atan2(x, z) as in the IFC viewer's hook (common reference for the twist direction).
       */
      kamera: () => ({
        theta: orbit.current.theta, phi: orbit.current.phi, radius: orbit.current.radius,
        azimutRad: Math.atan2(Math.cos(orbit.current.theta), Math.sin(orbit.current.theta)),
        // 261110-mzj step A: where the camera stands and what it orbits, m (the navigation moves both)
        position: three.current.camera?.position.toArray() ?? null, ziel: three.current.target?.toArray() ?? null,
        // step F: camera kind, and for the parallel one the height of the shown box, m
        projektion: three.current.projektion ?? "perspektive",
        bildHoeheM: three.current.camera?.isOrthographicCamera ? three.current.camera.top - three.current.camera.bottom : null,
      }),
      /** 261110-vf3: the 3D section as applied — kind, position (%), side, and the plane (unit normal, constant in m) or nulls. */
      schnitt3d: () => (three.current.schnittStand ? { ...three.current.schnittStand, ebene: three.current.schnittPlane ? { normale: three.current.schnittPlane.normal.toArray(), konstante: three.current.schnittPlane.constant } : null } : null),
      /** 261110-vf2 / 55-01: the lens + graphic rules in 3D — id, and per top-level element kind/status/look/visible/opacity/regel. */
      brille3d: () => ({
        id: three.current.brille3d?.brille?.id ?? null,
        regeln: three.current.brille3d?.regeln?.length ?? 0,
        elemente: [three.current.buildingGroup, three.current.customGroup].flatMap((g) => (g?.children ?? []).map((m) => {
          let deckkraft = null, farbe = null;
          m.traverse((x) => { if (x.isMesh && deckkraft == null && !Array.isArray(x.material)) { deckkraft = x.material.opacity; farbe = x.material.color ? `#${x.material.color.getHexString()}` : null; } });
          return { art: m.userData?.kind ?? null, status: m.userData?.status ?? null, sicht: m.userData?.brilleSicht ?? null, sichtbar: m.visible, deckkraft, farbe, regel: m.userData?.brilleRegel };
        })),
      }),
      /** 23.12.2026: the cost lens as applied — on/off, and per top-level element its mesh key, amount (euros) and whether the pattern is on it. */
      kosten3d: () => kostenSzeneZustand(three.current),
      /** 261110-mzj step A: walk mode state (active, speed level, speed in m/s, mouse locked). */
      lauf: () => three.current.navigation?.zustand() ?? null,
      /** 106-07: kind of the last pointer on the canvas and the sum of two-finger steps seen (count, twist rad, pinch factor). */
      zeiger: () => ({ art: zeigerArtRef.current, geste: { ...gestenSummeRef.current } }),
    };
    w.__bitZeigen = { ...(w.__bitZeigen || {}), bim: api };
    return () => { if (w.__bitZeigen?.bim === api) delete w.__bitZeigen.bim; };
  }, []);

  // 106-02: ONE command register for this studio (same pattern as the Massing modeller, 104-03): the
  // selection as context for speech and agents. Built once; the commands read the latest state through
  // `aktuell` (re-assigned every render).
  const aktuell = useRef(/** @type {Record<string, any>} */ ({}));
  // 106-03: synchronous mirror of the drawn elements, like `auswahlRef` for the selection: a confirmed change writes the new
  // model here at once (and into the React state), so the next command in the same tick (auswahl-lesen, a second
  // proposal) already sees it. Every render re-assigns it from the state, which by then holds the same arrays.
  const modellRef = useRef(/** @type {any} */ (null));
  modellRef.current = { customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs, customStairs, gauben, planNotizen, vordaecher,
    bauteil_attribute_layer: attributLayer, netz_layer: netzLayer };
  /** Restore one drawing-undo snapshot. Raw setters: the wrapped ones would record the restore. */
  const historieAnwenden = (/** @type {any} */ s) => {
    historieStillRef.current = true;
    try {
      setCustomWallsRoh(s.customWalls);
      setCustomColumnsRoh(s.customColumns);
      setCustomWindowsRoh(s.customWindows);
      setEnvOpeningsRoh(s.envOpenings);
      setCustomZonesRoh(s.customZones);
      setCustomSlabsRoh(s.customSlabs);
      setCustomRoofsRoh(s.customRoofs);
      if (Array.isArray(s.customStairs)) setCustomStairsRoh(s.customStairs); // 108-06 (older snapshots have none: the stairs stay)
      if (Array.isArray(s.gauben)) setGaubenRoh(s.gauben); // 108-13
      if (Array.isArray(s.vordaecher)) setVordaecherRoh(s.vordaecher); // W-1118-29 (older snapshots have none: the canopies stay)
      if (Array.isArray(s.planNotizen)) setPlanNotizenRoh(s.planNotizen); // 261111-zs1 (older snapshots have none: the notes stay)
      if (s.entranceCfg) setEntranceCfg(s.entranceCfg); // 108-01 review (snapshots from before have none: the entrance stays)
      if ("autoFenster" in s) setAutoFenster(s.autoFenster ?? null); // 108-04 (part; snapshots from before have none: the switch stays)
      if ("verglasung" in s) setVerglasung(s.verglasung ?? null); // 124-11 (older snapshots have none: the glazing stays)
      if ("schnittLinien" in s) setSchnittLinien(s.schnittLinien ?? null); // 115-08
      if ("huelle_erscheinung" in s) setHuelleErscheinungRoh(s.huelle_erscheinung || null);
      bp.set({
        storeys: s.storeys, untergeschosse: s.untergeschosse, footprintM: s.footprintM,
        footprintQuelle: s.footprintQuelle, storeyHeight: s.storeyHeight, geschosse: s.geschosse,
      });
      // 107-12: the saved views of that step (snapshots from before 107-12 have none: the views stay as they are)
      // review 107-12: only views saved / deleted by a local step follow the snapshot; views from another device meanwhile stay
      if (Array.isArray(s.ausschnitte) && eigeneAusschnittIdsRef.current.size) {
        setAnsichtLayer((alt) => {
          const jetzt = ansichtLayerNormalisieren(alt).ausschnitte;
          const neu = ausschnitteWiederherstellen(jetzt, s.ausschnitte, eigeneAusschnittIdsRef.current);
          return JSON.stringify(neu) === JSON.stringify(jetzt) ? alt : { ...(alt || {}), ausschnitte: neu };
        });
      }
      modellStandRef.current = s;
      modellRef.current = {
        ...(modellRef.current || {}),
        customWalls: s.customWalls, customColumns: s.customColumns, customWindows: s.customWindows,
        envOpenings: s.envOpenings, customZones: s.customZones, customSlabs: s.customSlabs, customRoofs: s.customRoofs,
        ...(Array.isArray(s.customStairs) ? { customStairs: s.customStairs } : {}), ...(Array.isArray(s.gauben) ? { gauben: s.gauben } : {}),
        ...(Array.isArray(s.planNotizen) ? { planNotizen: s.planNotizen } : {}),
        ...(Array.isArray(s.vordaecher) ? { vordaecher: s.vordaecher } : {}),
      };
    } finally {
      historieStillRef.current = false;
    }
  };
  const historieZurueck = () => {
    const r = schrittZurueck(historieRef.current, modellStandRef.current);
    if (!r) return;
    historieRef.current = r.historie;
    historieAnwenden(r.snapshot);
    setHistorieTick((n) => n + 1);
  };
  const historieVor = () => {
    const r = schrittVor(historieRef.current, modellStandRef.current);
    if (!r) return;
    historieRef.current = r.historie;
    historieAnwenden(r.snapshot);
    setHistorieTick((n) => n + 1);
  };
  historieApiRef.current = { zurueck: historieZurueck, vor: historieVor };
  // 108-08 (finding 12): a programme value another device changed and this page took over (useBimModelSync merges three ways and
  // tells the readers afterwards) goes into every snapshot of the drawing history — undoing a local step must not write the old
  // storey count, basements or storey table back over the other device's change. A field with an open conflict stays as it is.
  useEffect(() => {
    if (!projectId) return undefined;
    return aufBimModelAenderung((pid, patch, meta) => {
      if (!meta?.fremd || pid !== projectId) return;
      const stand = /** @type {Record<string, any>} */ (buildingProgram.get());
      const werte = Object.fromEntries(HISTORIE_PROGRAMM_FELDER.filter((k) => k in patch && !feldGesperrt(pid, k)).map((k) => [k, stand[k] ?? null]));
      const next = historieUmbasieren(historieRef.current, werte);
      if (next !== historieRef.current) historieRef.current = next;
    });
  }, [projectId]);
  // 110-05 (one truth): while the model is released to the client, the client's 3D file is THIS scene. On opening the studio
  // (catches changes saved elsewhere) and after every saved model change, the file is rewritten when it is behind the model —
  // after a pause, so the scene (and the lazy CSG solids) are rebuilt first. Without a release nothing is written.
  useEffect(() => {
    if (!projectId) return undefined;
    let aus = false;
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    let uhr;
    const planen = () => {
      clearTimeout(uhr);
      uhr = setTimeout(async () => {
        if (aus) return;
        // 115-05c (§6.8): the client's 3D file follows the STORED model only - with an unsaved draft it waits for "Speichern"
        // (the save notifies aufBimModelAenderung) or "Verwerfen"
        if (ausstehendRef.current) return;
        const t3 = three.current;
        t3.hoverLoeschen?.(); // hover tints live on material clones — the client gets the originals
        try {
          const { bauherrModellNachziehen } = await import("@designer/lib/bauherrModellAbgleich");
          const r = await bauherrModellNachziehen({ projektId: projectId, gruppen: [t3.buildingGroup, t3.customGroup] });
          if (!aus && r === "erneuert") setHint(tz("3D-Ansicht für den Bauherrn aktualisiert."));
        } catch (err) {
          if (!aus) setHint(`${tz("3D-Ansicht für den Bauherrn nicht aktualisiert")}: ${/** @type {any} */ (err)?.message || err}`);
        }
      }, BAUHERR_NACHZIEHEN_MS);
    };
    planen();
    // 115-05c: a draft value is no stored change (the client's file follows "Speichern")
    const abmelden = aufBimModelAenderung((pid, _p, meta) => { if (pid === projectId && !meta?.entwurf) planen(); });
    return () => { aus = true; clearTimeout(uhr); abmelden(); };
  }, [projectId]);
  /** Everything the element resolvers need, as of this render. */
  const bimDaten = () => ({ ...modellRef.current,
    model, storeyHeight, geschosse, huelleAttribute: attributeVon(attributLayer, "hull-wall"),
    huelleDeckenAttribute: attributeVon(attributLayer, "hull-slab"), huelleBodenAttribute: attributeVon(attributLayer, "hull-floor") });
  /** Selection entries right now (read from the synchronous mirror): the multi selection, else the single one. Generated auto openings have no GUID and are counted as `ohneGuid`. */
  const auswahlEintraege = () => {
    const a = auswahlRef.current;
    return a.multiSel.length ? a.multiSel : a.selected ? [a.selected] : [];
  };
  const bimKontext = (eintraege) => {
    const t3 = three.current;
    const dom = t3.renderer?.domElement;
    return bimAuswahlKontext(eintraege, bimDaten(), { projektId: projectId || null,
      kamera: view === "3d" ? t3.camera : null, breite: dom?.clientWidth, hoehe: dom?.clientHeight }); // pixels only mean something in the 3D view
  };
  aktuell.current = {
    kontext: () => bimKontext(auswahlEintraege()),
    waehleGuid: (/** @type {string} */ guid) => {
      const treffer = bimPerGuid(guid, bimDaten(), { projektId: projectId || null });
      if (!treffer) return null;
      // what a mouse pick cannot select, a command does not select either: refused with the reason, not guessed
      if (!treffer.bauteil.waehlbar) throw new Error(`Bauteil nicht wählbar: ${guid} (${treffer.bauteil.klasse} ohne Auswahl im BIM-Studio, nur lesbar über „modell“)`);
      const ebene = EBENE_VON_TYP[treffer.sel.type] || "walls";
      if (layerLocked[ebene]) throw new Error("Ebene gesperrt — Auswahl nicht möglich.");
      if (layerVis[ebene] === false) throw new Error("Ebene ausgeblendet — Auswahl nicht möglich.");
      setCtxMenu(null);
      setMultiSel([]); setSelected(treffer.sel); // the same state a click sets
      return bimKontext([treffer.sel]); // from the element itself: the React state lands one render later
    },
    aufheben: () => { setSelected(null); setMultiSel([]); setHint(""); },
    ansichtAufAuswahl: () => zoomToSelection(auswahlEintraege().filter((e) => bimBauteil(e, bimDaten(), { projektId: projectId || null }))),
    modell: (/** @type {{klasse?: string}} */ opt) => bimModellUebersicht(bimDaten(), { projektId: projectId || null }, opt),
    // 106-04: one PNG of the 3D view (the canvas is hidden in plan and section: refused with the reason, not drawn blank)
    ansichtBild: (/** @type {{breite?: any}} */ opt) => {
      if (view !== "3d") throw new Error(`Ein Bild gibt es nur in der 3D-Ansicht — erst auf 3D wechseln (jetzt: ${view})`);
      return ansichtAlsPng(three.current, opt);
    },
    // 106-06: the open project for the image rules (an NDA project never sends an image; the id lets the MCP server check the consent)
    projekt: () => ({ id: project?.id ?? null, nda: project?.nda === true }),
  };
  // ---- 106-08: what a VR session needs from this studio (XrKnopf loads the session code only on demand) ----
  const sprechFernRef = useRef(/** @type {any} */ (null)); // the speech field's handle: grip = speech button, panel = its answers
  /** the selection in words, computed again only when the selection changed (the VR panel asks every frame) */
  const xrAuswahlCache = useRef(/** @type {{selected: any, multiSel: any, text: string|null}} */ ({ selected: undefined, multiSel: undefined, text: null }));
  const xrQuelle = () => {
    const t3 = three.current;
    if (!t3?.xrZeigen || view !== "3d") return null;
    // review 106-08: delegates that read the CURRENT pick handles at every call (the pick effect may run again during a session)
    const xz = () => three.current?.xrZeigen ?? null;
    return {
      renderer: t3.renderer, szene: t3.scene, kamera: t3.kameraPersp ?? t3.camera, // VR always uses the perspective camera (step F)
      kulisse: () => [t3.terrainGroup, t3.contextGroup, t3.stadtGruppe, t3.grid10, t3.axes], // off in AR: the real ground and neighbours are there
      quelle: {
        treffen: (/** @type {any} */ s) => xz()?.treffen(s) ?? null,
        rohTreffen: (/** @type {any} */ s) => xz()?.rohTreffen(s) ?? null,
        hover: (/** @type {any} */ x) => { xz()?.hover(x); },
        waehlen: (/** @type {any} */ x) => { xz()?.waehlen(x); },
        auswahlText: () => {
          const a = auswahlRef.current;
          const c = xrAuswahlCache.current;
          if (c.selected !== a.selected || c.multiSel !== a.multiSel) {
            const eintraege = auswahlEintraege();
            const k = eintraege.length ? bimKontext(eintraege) : null;
            const b = k?.bauteile?.[0];
            c.text = !k || !k.anzahl ? null : k.anzahl > 1 ? `${k.anzahl} ${tz("Bauteile")}` : b ? `${b.klasse ?? ""}${b.name ? ` · ${b.name}` : ""}` : null;
            c.selected = a.selected; c.multiSel = a.multiSel;
          }
          return c.text;
        },
        box: () => {
          const box = new THREE.Box3();
          [t3.buildingGroup, t3.customGroup].forEach((g) => g?.children.forEach((m) => { if (m.visible && m.isMesh) box.expandByObject(m); }));
          return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
        },
      },
      sprechen: () => sprechFernRef.current,
      befehle,
      darfAendern: () => aenderung.current.darfAendern(), // 106-07 rights: the same gate as the button on the screen
      passpunkte: () => passpunkteAus(bauaufnahmeRef.current),
      ...(project?.id ? { befund: (/** @type {any} */ b) => bitApi.entities.Issue.create(blickTicket(b, { projektId: project.id, titel: tz("Befund"), achsenBekannt: true, geo: modellZuGeo(bauaufnahmeRef.current?.georeferenz, b.punkt), lageHinweis: drehungFehlt(bauaufnahmeRef.current?.georeferenz) ? tz("Drehung des Plans nicht eingetragen") : "" })) } : {}),
    };
  };
  // ---- 106-03: change tools (proposal -> check -> preview -> confirmation -> origin) ----
  const vorschlaege = useMemo(() => vorschlagSpeicher(), []);
  /** Helper objects of the preview per proposal id (ghost group, outlines, cut marker), so exactly those are removed again. */
  const vorschauRef = useRef(/** @type {Map<string, any[]>} */ (new Map()));
  /** Group for ghosts in the scene root: the element group is rebuilt on every model change, the ghosts must survive that. */
  const geisterGruppe = () => {
    const t3 = three.current;
    if (!t3.scene) return null;
    if (!t3.geister) { t3.geister = new THREE.Group(); t3.geister.userData.zeigeHilfe = true; t3.scene.add(t3.geister); }
    return t3.geister;
  };
  /** The meshes of one drawn element in the scene (a composite wall has one per skin; its openings' glazing moves with it). */
  const meshesDesBauteils = (/** @type {any} */ fund) => {
    const kind = /** @type {Record<string, string>} */ ({ wand: "wall", stuetze: "column", decke: "cslab", dach: "croof", zone: "zone" })[fund.art];
    const idx = fund.element._idx;
    const oeff = new Set(fund.art === "wand" ? (modellRef.current.customWindows || []).filter((/** @type {any} */ o) => o.wallIdx === idx).map((/** @type {any} */ o) => o._idx) : []);
    /** @type {any[]} */
    const out = [];
    three.current.customGroup?.traverse((/** @type {any} */ m) => {
      const u = m.userData || {};
      if (!m.isMesh || u.zeigeHilfe) return;
      if ((u.kind === kind && u.id === idx) || (oeff.size && (u.kind === "window" || u.kind === "door") && oeff.has(u.id))) out.push(m);
    });
    return out;
  };
  const vorschauEntfernen = (/** @type {string} */ id) => {
    (vorschauRef.current.get(id) || []).forEach((o) => geisterEntsorgen(o));
    vorschauRef.current.delete(id);
  };
  /** Draws what a proposal would do: ghost (transformieren), cut marker (teilen), warning outline (eigenschaft). 3D view only. */
  const vorschauZeigen = (/** @type {any} */ v) => {
    vorschauEntfernen(v.id);
    const g = geisterGruppe();
    const fund = v.ziel.quelle === "ifc" ? null : bauteilImModell(modellRef.current, v.ziel.guid, { projektId: projectId || null });
    if (!g || !fund) return;
    /** @type {any[]} */
    const objs = [];
    try {
      const el = fund.element, sh = geschosshoehe(el.level || 0, gs), lvl = unterkante(el, gs);
      if (v.art === "transformieren") {
        const m = geisterMatrix({ zentrum: transformZentrum(el, v.params.zentrum), verschiebung_m: v.params.verschiebung_m, drehung_grad: v.params.drehung_grad, faktor: v.params.faktor });
        const klon = geisterKlon(meshesDesBauteils(fund), m, v.id);
        g.add(klon); objs.push(klon);
      } else if (v.art === "eigenschaft") {
        const zustand = v.pruefung?.stufe === "fehler" ? "fehler" : "warnung";
        for (const m of meshesDesBauteils(fund)) {
          const l = umrissLinie(new THREE.EdgesGeometry(m.geometry, 30), zustand);
          l.userData.geisterId = v.id; m.add(l); objs.push(l);
        }
      } else if (v.art === "teilen" && fund.art === "wand" && v.params.punkt_m) {
        const dx = el.b.x - el.a.x, dz = el.b.z - el.a.z, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((v.params.punkt_m.x - el.a.x) * dx + (v.params.punkt_m.z - el.a.z) * dz) / l2));
        const c = { x: el.a.x + dx * t, z: el.a.z + dz * t }, len = Math.sqrt(l2);
        const h = wandDicke_m(el) / 2 + 0.3, nx = (-dz / len) * h, nz = (dx / len) * h;
        const marke = schnittMarke({ x: c.x + nx, z: c.z + nz }, { x: c.x - nx, z: c.z - nz }, lvl, lvl + wandHoehe(el, gs), v.id);
        g.add(marke); objs.push(marke);
      } else if (v.art === "teilen" && v.params.linie) {
        const top = elevationOf((el.level || 0) + 1, gs);
        const marke = schnittMarke(v.params.linie.a, v.params.linie.b, top - deckenLage(el, gs, "decke").dicke_m, top + 0.6, v.id);
        g.add(marke); objs.push(marke);
      }
    } catch (err) { console.warn("[BIM] preview failed: " + (/** @type {any} */ (err)?.message || err)); }
    vorschauRef.current.set(v.id, objs);
  };
  /** After the element group was rebuilt: draw the previews of all open proposals again. */
  const vorschauAlleNeu = () => {
    [...vorschauRef.current.keys()].forEach(vorschauEntfernen);
    vorschlaege.offen().forEach(vorschauZeigen);
  };
  /** Writes a new model record into the React state of the seven element arrays (only the arrays that changed) and into the mirror.
   *  Change steps and remote sync use this path and must NOT enter the drawing undo (they have their own history).
   *  261111-zs1: a confirmed CREATION (wall, door, note) passes `still: false` - it is one step of the drawing undo as well (Strg+Z removes it
   *  like a drawn element), next to its own step in the change history. */
  const modellAnwenden = (/** @type {any} */ neu, { still = true } = {}) => {
    historieStillRef.current = still;
    try {
      const alt = modellRef.current;
      const setter = { customWalls: setCustomWalls, customColumns: setCustomColumns, customWindows: setCustomWindows, envOpenings: setEnvOpenings,
        customZones: setCustomZones, customSlabs: setCustomSlabs, customRoofs: setCustomRoofs, customStairs: setCustomStairs, gauben: setGauben, planNotizen: setPlanNotizen, vordaecher: setVordaecher };
      const stand = { ...alt };
      for (const [k, set] of Object.entries(setter)) if (neu[k] !== alt[k]) {
        // 107-02: roofs from an agent or an undo may only carry the old `pitch`; they get the split fields here like at load, so editor and export read one meaning
        const wert = k === "customRoofs" && Array.isArray(neu[k]) ? neu[k].map(dachMigrieren) : neu[k];
        set(wert); stand[k] = wert;
      }
      modellRef.current = stand;
      idRef.current = Math.max(idRef.current, naechsteFreieIdx(stand)); // a split took the counter's number
    } finally {
      historieStillRef.current = false;
    }
  };
  const aenderung = useRef(/** @type {Record<string, any>} */ ({}));
  // 106-10: confirmed and reversed steps go into the project's change log (entity AenderungsSchritt); a failed write is said in the hint line
  const projektIdRef = useRef(/** @type {string|null} */ (null));
  projektIdRef.current = projectId || null;
  const protokoll = useMemo(() => protokollAnbinden({ quelle: "bim", projektId: () => projektIdRef.current, autor: () => autorRef.current,
    onFehler: (was, detail) => setHint(`${tz(was)}: ${detail}`) }), []); // eslint-disable-line react-hooks/exhaustive-deps -- reads refs
  aenderung.current = {
    kontext: () => bimKontext(auswahlEintraege()),
    modell: () => modellRef.current,
    optionen: () => ({ projektId: projectId || null, bauart: bauartVon(project).bauart,
      werkstatt: werkstattBauteile(buildingProgram.get().zones || [], { storeyHeight, geschosse }), durchbrueche, huelle: model.walls, geschosshoehe_m: storeyHeight, geschosse,
      attributPruefung: pruefeAttributeVorUebernahme, naechsteIdx: idRef.current,
      // 261111-zs1: "anlegen" builds walls, doors and notes with the studio's own drawing functions (the same records as a click)
      zeichnen: ZEICHEN_FUNKTIONEN }),
    punkte: () => zeigePunkteRef.current, // 261111-zs1: the numbered pointing points of the plan
    // 106-05: view directions for "nach links" (3D: from the camera, plan: fixed, section: none) and the spot last pointed at on the SELECTED element ("teile hier")
    ansicht: () => (view === "3d" ? ansichtAusKamera(three.current.camera) : view === "grundriss" ? ANSICHT_GRUNDRISS : null),
    zeigepunkt: () => {
      // only in the view it was pointed in (the 3D view): a click in the plan sets no spot, an older 3D spot must not stand in for it
      const z = three.current.letzterZeigepunkt;
      return z && view === "3d" && bimKontext(auswahlEintraege()).bauteile.some((/** @type {any} */ b) => b.guid === z.guid) ? { x: z.x, z: z.z } : null;
    },
    speicher: vorschlaege,
    uebernehmen: (/** @type {any} */ v, /** @type {any} */ r) => modellAnwenden(r.modell, { still: v?.art !== "anlegen" }),
    zuruecknehmen: (/** @type {any} */ _e, /** @type {any} */ r) => modellAnwenden(r.modell),
    t: tz,
    vorschauZeigen, vorschauEntfernen,
    darfAendern: () => darfAendern, // 106-07: bestaetigen / rueckgaengig only for a role that may change the model
    // 106-10 change log; 106-11: the plan state follows each stored step
    // 115-05c (D-115-51): a confirmed step waits in the draft and goes to the log after "Speichern"; undo of a waiting step drops it
    schrittBestaetigt: (/** @type {any} */ v, /** @type {any} */ e) => entwurfModul().then((E) => {
      if (projectId) E.schrittVormerken(projectId, { vorschlag_id: String(e?.vorschlag_id), eintrag: e, pruefung: v?.pruefung ?? null });
      return null;
    }),
    schrittZurueckgenommen: (/** @type {any} */ e, /** @type {any} */ o) => entwurfModul().then((E) => (projectId && E.schrittEntfernen(projectId, String(e?.vorschlag_id))
      ? null : protokoll.schrittZurueckgenommen(e, o).then((r) => { kiStandLaden(); return r; }))),
  };
  // Agent and numeric inputs share this apply: the pure operation, then the same setters a click uses
  // (those record one bimHistorie step). modellRef is updated at once so a second call in the same turn sees it.
  const modellNehmen = () => ({
    customWalls: modellRef.current?.customWalls || [],
    customColumns: modellRef.current?.customColumns || [],
    customWindows: modellRef.current?.customWindows || [],
    envOpenings: modellRef.current?.envOpenings || [],
    customZones: modellRef.current?.customZones || [],
    customSlabs: modellRef.current?.customSlabs || [],
    customRoofs: modellRef.current?.customRoofs || [],
    naechsteIdx: idRef.current,
  });
  const zeichenAnwenden = (/** @type {(m: any) => any} */ fn) => {
    const r = fn({ ...modellNehmen(), storeyHeight_m: storeyHeight });
    if (!r?.ok) { setHint(r?.error || ""); return r; }
    idRef.current = r.modell.naechsteIdx;
    const alt = modellNehmen();
    const setzen = (/** @type {string} */ key, /** @type {(v: any) => void} */ set) => {
      if (r.modell[key] === alt[key]) return;
      set(r.modell[key]);
      modellRef.current = { ...(modellRef.current || {}), [key]: r.modell[key] };
    };
    setzen("customWalls", setCustomWalls);
    setzen("customColumns", setCustomColumns);
    setzen("customWindows", setCustomWindows);
    setzen("envOpenings", setEnvOpenings);
    setzen("customZones", setCustomZones);
    setzen("customSlabs", setCustomSlabs);
    setzen("customRoofs", setCustomRoofs);
    const el = r.element;
    if (el?.art === "wall") setSelected({ type: "wall", index: el.id });
    else if (el?.art === "opening") setSelected({ type: "opening", index: el.id, scope: el.scope || "custom" });
    else if (el?.art === "zone") setSelected({ type: "zone", index: el.id });
    else if (el?.art === "slab") setSelected({ type: "slab", index: el.id });
    if (el?.art === "storey") setHint(el.anzahl ? tz("Geschoss kopiert.") : tz("Keine Bauteile auf diesem Geschoss."));
    else setHint("");
    return r;
  };
  zeichenRef.current = {
    anwenden: zeichenAnwenden,
    lesen: modellNehmen,
    geschosseSetzen: (/** @type {number} */ n) => setStoreys(Math.max(1, Math.min(12, Math.round(Number(n)) || 1))),
    geschossHoehe: (/** @type {number} */ level, /** @type {number} */ m) => setGeschossHoehe(level, m),
    rueckgaengig: () => historieApiRef.current.zurueck(),
    wiederholen: () => historieApiRef.current.vor(),
    grundriss: () => (footprintEdit || model.footprint || []).map((/** @type {any} */ p) => ({ x: p.x, z: p.z })),
    // fix/projekt-daten-sync (issue 5): decken/daecher = drawn, decken_huelle/daecher_huelle = generated model + global roof
    zaehlen: (/** @type {number} */ level) => zaehleGeschoss(modellNehmen(), level, { slabs: model.slabs, dach: globalDach, oberstesGeschoss: storeys - 1 }),
    level: () => ebeneKlemmen(model, planLevel),
  };
  const befehle = useMemo(() => {
    const reg = befehlsRegister();
    auswahlBefehleRegistrieren(reg, () => /** @type {any} */ (aktuell.current));
    aenderungsBefehleRegistrieren(reg, () => /** @type {any} */ (aenderung.current));
    // 106-05: a sentence as a command, the caller's ctx goes on; review 106-10: the office library is loaded here, not only by the speech field
    eingabeBefehlRegistrieren(reg, () => /** @type {any} */ (aenderung.current), { bibliothekVorladen: () => bibliothekLaden() });
    // 107-07: duplicate the selection, optionally as a row ("*3", "/3") — the same path as Strg+D and the typed input
    reg.registrieren({ id: "duplizieren", label: "Duplizieren", menue: "Bearbeiten", taste: "Strg+D", parameter: { reihe: "text" },
      ausfuehren: (/** @type {any} */ p) => dupRef.current.duplizieren(p?.reihe ? String(p.reihe) : undefined) }); // review 107-07: a row at once (the state of a fresh copy is not rendered yet)
    // Drawing agent: the same pure operations as window.bitApi, applied through zeichenAnwenden (bimHistorie).
    const z = () => zeichenRef.current;
    const zeichnen = (/** @type {string} */ name, /** @type {(m: any, p: any) => any} */ op) => {
      reg.registrieren({ id: name, label: name, menue: "Zeichnen",
        ausfuehren: (/** @type {any} */ p) => {
          const r = z().anwenden((/** @type {any} */ m) => op(m, p || {}));
          if (!r?.ok) throw new Error(r?.error || name);
          return r.element;
        } });
    };
    zeichnen("wand-anlegen", wandAnlegen);
    zeichnen("wand-richtung", wandAusRichtung);
    zeichnen("oeffnung-anlegen", oeffnungAnlegen);
    zeichnen("decke-anlegen", deckeAnlegen);
    zeichnen("zone-anlegen", zoneAnlegen);
    zeichnen("geschoss-kopieren", geschossKopieren);
    reg.registrieren({ id: "element-aendern", label: "Element ändern", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => { const r = z().anwenden((/** @type {any} */ m) => elementAendern(m, p || {})); if (!r?.ok) throw new Error(r?.error || ""); return r.element; } });
    reg.registrieren({ id: "element-loeschen", label: "Element löschen", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => { const r = z().anwenden((/** @type {any} */ m) => elementLoeschen(m, p || {})); if (!r?.ok) throw new Error(r?.error || ""); return r.element; } });
    reg.registrieren({ id: "zeichnen-lesen", label: "Modell lesen", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => abfragen(z().lesen(), p || {}) });
    reg.registrieren({ id: "zeichnen-zaehlen", label: "Geschoss zählen", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => z().zaehlen(p?.level ?? z().level()) });
    reg.registrieren({ id: "geschosse-setzen", label: "Geschosse setzen", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => { z().geschosseSetzen(p?.anzahl); return p?.anzahl; } });
    reg.registrieren({ id: "geschoss-hoehe", label: "Geschosshöhe", menue: "Zeichnen",
      ausfuehren: (/** @type {any} */ p) => { z().geschossHoehe(p?.level, p?.hoehe_m); return p?.hoehe_m; } });
    reg.registrieren({ id: "zeichnen-rueckgaengig", label: "Rückgängig", menue: "Zeichnen", taste: "Strg+Z",
      ausfuehren: () => { z().rueckgaengig(); return true; } });
    reg.registrieren({ id: "zeichnen-wiederholen", label: "Wiederholen", menue: "Zeichnen", taste: "Strg+Y",
      ausfuehren: () => { z().wiederholen(); return true; } });
    return reg;
  }, []);
  // 105-14: publish the register while mounted, so the shortcut help "?" lists its keys (no hand-written list).
  useEffect(() => registerAnmelden(befehle, { bereich: "BIM-Studio" }), [befehle]);
  // 106-10: jump from the review workplace (?tab=bim&auswahl=<GUID>): select that element once it is in the loaded model, through the same
  // command a person or agent uses (106-02), then frame it. Tried again on every model change until it is found.
  const sprungRef = useRef(/** @type {string|null} */ (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("auswahl") : null));
  useEffect(() => {
    const guid = sprungRef.current;
    if (!guid) return;
    const r = befehle.ausfuehren("auswahl-guid", { guid });
    if (!r.ok) return;
    sprungRef.current = null;
    befehle.ausfuehren("ansicht-auf-auswahl", {});
  }, [befehle, customWalls, customColumns, customZones, customSlabs, customRoofs]);
  // 115-03: view asked for from outside (deep link ?tab=bim&ansicht=grundriss|schnitt|3d and the direct buttons of the designer header,
  // prop startAnsicht = { ansicht, n } with n counting the requests) — the same as a click on the view switcher, after the mount.
  useEffect(() => { if (startAnsicht?.ansicht) setView(startAnsicht.ansicht); }, [startAnsicht?.ansicht, startAnsicht?.n]);
  // ---- 106-09: changes another device saved (change stream, useBimModelSync) ----
  // Three ways per field against what this studio holds right now: taken over where only the other device changed
  // something, kept where only this one did, a conflict (both versions, held back from saving) where both changed the
  // same element. Open proposals are checked again - one on a changed element is now "Veraltet" and blocked. Nothing is
  // confirmed here: the change arrives as confirmed by the person on the other device, with its origin (D-IM-04).
  const studioWerteRef = useRef(/** @type {Record<string, any>} */ ({}));
  studioWerteRef.current = { envComposite, envThickness, huelle_bezug: huelleBezug, huelle_decke_dicke_m: huelleDeckeDicke, huelle_decke_bezug: huelleDeckeBezug,
    parapet, dachform, dachneigung, entranceCfg, autoFenster, verglasung, verschneidung, dachform_ifc: dachIfc, huelle_erscheinung: huelleErscheinung, // 115-05a: + appearance; 108-04 (part): + autoFenster; 124-11: + verglasung
    bauteil_attribute_layer: attributLayer, schnittLinien }; // 115-05c: + attribute layer; 115-08: + section lines
  // 106-09 review: the attribute layer and the sketch mode as they are now (read inside the holder callback)
  const attributRef = useRef(attributLayer);
  attributRef.current = attributLayer;
  const sketchEditAktivRef = useRef(false);
  sketchEditAktivRef.current = !!sketchEdit;
  useEffect(() => {
    if (!projectId) return undefined;
    /** @type {Record<string, (v: any) => void>} */
    const wertSetzer = { envComposite: setEnvComposite, envThickness: setEnvThickness, huelle_bezug: setHuelleBezug, huelle_decke_dicke_m: setHuelleDeckeDicke,
      huelle_decke_bezug: setHuelleDeckeBezug, parapet: setParapet, dachform: setDachform, dachneigung: setDachneigung, entranceCfg: setEntranceCfg,
      autoFenster: (/** @type {any} */ v) => setAutoFenster(v ?? null), // 108-04 (part)
      verglasung: (/** @type {any} */ v) => setVerglasung(v ?? null), // 124-11
      schnittLinien: (/** @type {any} */ v) => setSchnittLinien(v ?? null), // 115-08
      verschneidung: (/** @type {any} */ v) => { setVerschneidung(v === true); hatteVerschneidungRef.current = true; },
      dachform_ifc: (/** @type {any} */ v) => { setDachIfc(v === true); hatteDachIfcRef.current = true; }, // 107-10 review
      // 115-05a: the envelope appearance is claimed and merged like the other envelope values (before it stayed in the sync's vorbehalt)
      huelle_erscheinung: (/** @type {any} */ v) => setHuelleErscheinungRoh(typeof v === "string" && v ? v : null),
      // 115-05c: the attribute layer is merged three ways like the envelope values (before: taken over only while unchanged here)
      bauteil_attribute_layer: (/** @type {any} */ v) => { setAttributLayer(v ?? null); attributRef.current = v ?? null; } };
    /** @type {Record<string, (v: any) => void>} */
    const leseSetzer = { netz_layer: setNetzLayer, statik_layer: setStatikLayer, massing_layer: setMassingLayer, sketch_layer: setSketchJson, bauaufnahme_layer: okffAus };
    const felder = [...STUDIO_SPEICHER_FELDER];
    /** Writes new field values into the studio (lists through the synchronous mirror, single values through their setters). @param {Record<string, any>} werte */
    const anwenden = (werte) => {
      const listen = Object.fromEntries(Object.entries(werte).filter(([k]) => k in ELEMENT_FELDER));
      // 115-05a: an additive list that arrives from outside makes the record carry it — a later local deletion must be written
      if ("customStairs" in listen) hatteTreppenRef.current = true;
      if ("gauben" in listen) hatteGaubenRef.current = true;
      if ("planNotizen" in listen) hatteNotizenRef.current = true;
      if ("vordaecher" in listen) hatteVordaecherRef.current = true; // W-1118-29
      if (Object.keys(listen).length) modellAnwenden({ ...modellRef.current, ...listen });
      for (const [k, v] of Object.entries(werte)) if (wertSetzer[k]) { wertSetzer[k](v); studioWerteRef.current = { ...studioWerteRef.current, [k]: v }; }
    };
    const lokalWert = (/** @type {string} */ k) => (k in ELEMENT_FELDER ? modellRef.current[k] : studioWerteRef.current[k]);
    const halter = { projectId, lokalWert, anwenden };
    studioHalter.current = halter;
    /** The studio mounted now for this project, or null (resolvers act on it, never on an unmounted one). */
    const aktuell = () => (studioHalter.current?.projectId === projectId ? studioHalter.current : null);
    /** @param {string} pid @param {any} f */
    const halterFn = (pid, f) => {
      // 115-05a (A-3): not before this project's model is in the state (after a failed load the studio holds an empty editor, not the
      // model). Once it is, a foreign state is merged at once — before, the 50 ms after a load (loadingRef, a guard of the autosave)
      // dropped it: the base had moved on, the state had not, and nothing brought it in later.
      if (pid !== projectId) return [];
      if (geladenFuerRef.current !== projectId) {
        // model on screen, draft store not yet ready: kept and brought in by the load (see verpasstRef)
        if (modellDaFuerRef.current === projectId) verpasstRef.current.push(f);
        return [];
      }
      /** @type {string[]} */
      const genommen = [];
      // layers the studio only shows follow live (written by their editors, not claimed); the sketch not while it is edited here
      for (const k of STUDIO_LESE_LAYER) {
        if (k in f.patch && !(k === "sketch_layer" && sketchEditAktivRef.current)) leseSetzer[k](f.patch[k] ?? null);
      }
      const betroffen = felder.filter((k) => k in f.patch);
      if (!betroffen.length) return genommen;
      // 115-05a (A-2, K1): the stored state now; a CLEAN tab (its values are the stored state it knew, nothing pending, nothing held
      // back, no grip drag) takes it over as a whole — a merge would only meet differences of the load's normalisation (migrated
      // roofs) as fake own changes. A tab with own changes merges per element (A-1). Without the full base: always the merge.
      const server = f.basis ? { ...f.basis, ...f.patch, ...(f.stand?.updated_date ? { id: f.stand.id ?? f.basis.id, updated_date: f.stand.updated_date } : {}) } : null;
      const jetzt = { ...Object.fromEntries(IDX_LISTEN.map((k) => [k, modellRef.current?.[k]])), ...studioWerteRef.current };
      const sauber = studioSauber({ abbild: abbildRef.current, jetzt, ausstehend: ausstehendRef.current != null, imFlug: speichertRef.current,
        fehler: saveStateRef.current === "error", gesperrt: felderZurueckgehalten(projectId, STUDIO_SPEICHER_FELDER), ziehe: historieRef.current.ziehe });
      const historieFelder = [...IDX_LISTEN, "entranceCfg", "autoFenster", "verglasung", "schnittLinien", "huelle_erscheinung"];
      if (server && standEntscheiden({ basis: f.basis, server, sauber }) === "neu-laden") {
        historieStillRef.current = true;
        try { abbildRef.current = modellLaden(server, { nurStudioFelder: true }); } finally { historieStillRef.current = false; }
        abbildFolgeRef.current += 1;
        // A-6: the undo snapshots follow the taken-over state (no renumbering of the state in a clean tab; review K03: an own element
        // only a snapshot holds gets a free number when the other writer handed out the same one, the counter goes above them)
        historieRef.current = historieElementeUmbasieren(historieRef.current, { basis: f.basis, fremd: server, umbenanntJeListe: {}, felder: historieFelder, lokal: jetzt, naechsteIdx: idRef.current, projektId: projectId || null });
        idRef.current = Math.max(idRef.current, historieNaechsteIdx(historieRef.current));
        if (!f.entscheidung) {
          /** @type {import("@core/lib/abgleich/modellAbgleich").Geaendert[]} */ const geaendert = [];
          /** @type {string[]} */ const einzel = [];
          for (const k of betroffen) {
            if (Array.isArray(f.patch[k]) || Array.isArray(f.vorher[k])) geaendert.push(...elementDiff(k, f.vorher[k] || [], f.patch[k] || []));
            else einzel.push(k);
          }
          const veraltet = vorschlaegeNeuPruefen(befehle);
          abgleichStand.hinweisHinzu({ geraet: f.geraet, zeilen: aenderungsZeilen(geaendert, einzel, tz), veraltet });
        }
        return [...genommen, ...betroffen];
      }
      // two devices drew a new element with the same number: this studio's NEW one gets a free number first, so both stay
      // (115-05a: measured against the full base f.basis — an element of the stored base is never renumbered, D-115-50)
      const kollision = neueKollisionenUmnummern({ vorher: f.vorher, basis: f.basis, lokal: modellRef.current, patch: f.patch });
      // 115-05b (E-2): a renumbered own element drops a GUID derived from its old number (the foreign element keeps that number)
      kollision.lokal = altGuidsVerwerfen(kollision.lokal, kollision.umbenanntJeListe, projectId || null).lokal;
      if (kollision.umbenannt.length) {
        // 115-05c (K8 fallback): an own solid relation follows its renumbered element (never the foreign element keeping the number)
        const seo = seoRef.current;
        const seoNeu = relationenUmschluesseln(seo.layer, kollision.umbenanntJeListe, projectId || null, [f.basis?.solidrelationen_layer, server?.solidrelationen_layer]);
        if (seoNeu !== seo.layer) seo.setzen(seoNeu);
        modellAnwenden({ ...modellRef.current, ...Object.fromEntries(kollision.geaendert.map((k) => [k, kollision.lokal[k]])) });
      }
      const lokal = Object.fromEntries(betroffen.map((k) => [k, lokalWert(k)]));
      const r = fremdeElementeAbgleichen({ patch: f.patch, vorher: f.vorher, lokal, felder: betroffen });
      anwenden(r.setzen);
      if (server) {
        // the stored state moved on: the image follows it (what is left different from it is this tab's own change), and the undo
        // snapshots take the renumbering and the other device's elements over (A-6) — Strg+Z takes back only the own step
        abbildRef.current = studioWerteAusDatensatz(server, studioWerteRef.current);
        abbildFolgeRef.current += 1;
        historieRef.current = historieElementeUmbasieren(historieRef.current, { basis: f.basis, fremd: server, umbenanntJeListe: kollision.umbenanntJeListe,
          felder: historieFelder, lokal: kollision.lokal, naechsteIdx: idRef.current, projektId: projectId || null });
        idRef.current = Math.max(idRef.current, historieNaechsteIdx(historieRef.current));
      }
      for (const [feld, konflikte] of Object.entries(r.konflikte)) {
        const id = `bim:${feld}`;
        studioMeinStand.delete(id);
        feldSperren(projectId, feld);
        abgleichStand.konfliktMelden({
          quelle: "bim", projektId: projectId, feld, geraet: f.geraet,
          titel: tz(feldName(feld)),
          zeilen: konfliktZeilen(feld, konflikte, tz),
          loesen: {
            mein: async () => {
              const h = aktuell();
              const wert = h ? h.lokalWert(feld) : studioMeinStand.get(id);
              studioMeinStand.delete(id);
              feldFreigeben(projectId, feld);
              // 115-05c: with the studio mounted the decision goes into the draft (written with "Speichern"); without one the
              // own version kept at unmount is written as before (an explicit choice of the person on the page-wide card)
              if (!h) await saveBimModel(projectId, { [feld]: wert });
            },
            fremd: async () => {
              const h = aktuell();
              const neu = konfliktAufloesen(h ? h.lokalWert(feld) : studioMeinStand.get(id), konflikte, "fremd");
              studioMeinStand.delete(id);
              feldFreigeben(projectId, feld);
              if (h) h.anwenden({ [feld]: neu });
              else await saveBimModel(projectId, { [feld]: neu });
            },
          },
        });
      }
      if (!f.entscheidung) {
        const veraltet = vorschlaegeNeuPruefen(befehle);
        abgleichStand.hinweisHinzu({ geraet: f.geraet, zeilen: aenderungsZeilen(r.geaendert, r.einzel, tz), veraltet });
      }
      return [...genommen, ...betroffen];
    };
    halterFnRef.current = halterFn;
    const abmelden = aufFremdenStand(halterFn);
    return () => {
      abmelden();
      if (halterFnRef.current === halterFn) halterFnRef.current = null;
      // the own version of every open conflict stays for the next mount and for a decision made without a studio
      for (const k of abgleichStand.stand().konflikte) {
        if (k.quelle === "bim" && k.projektId === projectId) studioMeinStand.set(k.id, lokalWert(k.feld));
      }
      if (studioHalter.current === halter) studioHalter.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setters are stable; modellAnwenden/tz are read at call time through refs and closures of this mount
  }, [projectId]);
  const abgleich = useSyncExternalStore(abgleichStand.abonnieren, abgleichStand.stand);
  // 106-09 review: the studio shows the cards of its sources in its view; the page-wide card shows the rest
  useEffect(() => {
    const ab = STUDIO_QUELLEN.map((q) => abgleichStand.anzeigeMelden(q));
    return () => { ab.forEach((f) => f()); };
  }, []);
  // a field of the autosave held back by an open conflict: "waiting for a decision" instead of "saved"
  const speichernWartet = Boolean(projectId) && abgleich.konflikte.some((k) => k.projektId === projectId && STUDIO_SPEICHER_FELDER.includes(k.feld));
  // test and agent hook next to the 106-01 one (window.__bitZeigen.bim): the previews as drawn and the element arrays as they are.
  // Plain data only, so it serialises.
  useEffect(() => {
    const w = /** @type {any} */ (window);
    const api = {
      vorschau: () => [...vorschauRef.current.entries()].map(([id, objs]) => ({ id, objekte: objs.map((/** @type {any} */ o) => ({
        typ: o.type, geist: !!o.userData.geisterId && o.isGroup === true,
        // outline form of the preview (dashed 'warnung' / solid 'fehler'): on the object itself, or on the meshes of a ghost
        umriss: (o.isGroup ? o.children.flatMap((/** @type {any} */ c) => c.children) : [o]).filter((/** @type {any} */ x) => x.userData?.zeigeZustand)
          .map((/** @type {any} */ x) => ({ zustand: x.userData.zeigeZustand, material: x.material.type })),
      })) })),
      modell: () => JSON.parse(JSON.stringify(modellRef.current)),
      // 106-05: screen right / into the screen of the current view as plan unit vectors (what "nach links" is measured against)
      ansicht: () => aenderung.current.ansicht(),
      // 107-01: world box (m) of the drawn wall's 3D meshes (all layers of a build-up joined), per wall _idx — proves 3D = plan = IFC
      waende3d: () => {
        const g = three.current.customGroup;
        /** @type {Record<string, {min: number[], max: number[]}>} */
        const out = {};
        for (const m of g ? g.children : []) {
          if (m.userData?.kind !== "wall" || m.userData.id == null) continue;
          const b = new THREE.Box3().setFromObject(m);
          const alt = out[m.userData.id];
          out[m.userData.id] = alt ? { min: [Math.min(alt.min[0], b.min.x), Math.min(alt.min[1], b.min.y), Math.min(alt.min[2], b.min.z)], max: [Math.max(alt.max[0], b.max.x), Math.max(alt.max[1], b.max.y), Math.max(alt.max[2], b.max.z)] } : { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
        }
        return out;
      },
      // 107-02 review: world box (m) of the drawn roofs' 3D meshes, per roof _idx — proves a roof of slope 0° is a flat plate, not a 2.5 m gable
      daecher3d: () => {
        const g = three.current.customGroup;
        /** @type {Record<string, {min: number[], max: number[]}>} */
        const out = {};
        for (const m of g ? g.children : []) {
          if (m.userData?.kind !== "croof" || m.userData.id == null) continue;
          const b = new THREE.Box3().setFromObject(m);
          out[m.userData.id] = { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
        }
        return out;
      },
      // 107-01 review: the same for the HULL wall meshes (userData kind "wallShell"), keyed "<level>:<edge>" — proves hull plan = 3D = IFC
      // 107-04: a hull wall with a build-up is one mesh per layer, the boxes are joined like for the drawn walls
      huellwaende3d: () => {
        const g = three.current.buildingGroup;
        /** @type {Record<string, {min: number[], max: number[]}>} */
        const out = {};
        for (const m of g ? g.children : []) {
          if (m.userData?.kind !== "wallShell") continue;
          const b = new THREE.Box3().setFromObject(m);
          const k = `${m.userData.level}:${m.userData.edge}`, alt = out[k];
          out[k] = alt ? { min: [Math.min(alt.min[0], b.min.x), Math.min(alt.min[1], b.min.y), Math.min(alt.min[2], b.min.z)], max: [Math.max(alt.max[0], b.max.x), Math.max(alt.max[1], b.max.y), Math.max(alt.max[2], b.max.z)] } : { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
        }
        return out;
      },
      // 107-04: number of layer meshes of the hull wall "<level>:<edge>" (a hull wall with a build-up is shown layer by layer)
      huellwandSchichten3d: () => {
        const g = three.current.buildingGroup;
        /** @type {Record<string, number>} */
        const out = {};
        for (const m of g ? g.children : []) if (m.userData?.kind === "wallShell") { const k = `${m.userData.level}:${m.userData.edge}`; out[k] = (out[k] || 0) + 1; }
        return out;
      },
      // 107-04: number of holes (Shape.holes) per drawn wall (by _idx), hull wall ("<level>:<edge>") and drawn slab (by _idx), summed over the layers of a
      // wall — proves a hole is cut through every layer; plus the number of planned-penetration markers in the scene
      loecher3d: () => {
        const t3 = three.current;
        /** @type {{wand: Record<string, number[]>, huelle: Record<string, number[]>, decke: Record<string, number>, vormerkungen: number}} */
        const out = { wand: {}, huelle: {}, decke: {}, vormerkungen: 0 };
        const holes = (/** @type {any} */ m) => (m.geometry?.parameters?.shapes?.holes || []).length;
        for (const m of t3.customGroup ? t3.customGroup.children : []) {
          const u = m.userData || {};
          if (u.kind === "wall" && u.id != null) (out.wand[u.id] = out.wand[u.id] || []).push(holes(m));
          else if (u.kind === "cslab" && u.id != null) out.decke[u.id] = holes(m);
          else if (u.kind === "durchbruch") out.vormerkungen += 1;
        }
        for (const m of t3.buildingGroup ? t3.buildingGroup.children : []) {
          const u = m.userData || {};
          if (u.kind === "wallShell") { const k = `${u.level}:${u.edge}`; (out.huelle[k] = out.huelle[k] || []).push(holes(m)); }
        }
        return out;
      },
      // 107-04: test hook — select an opening (a 3D glazing group is not pickable; the plan symbol is, by mouse)
      oeffnungWaehlen: (/** @type {number} */ index, /** @type {string} */ scope = "custom") => setSelected({ type: "opening", index, scope }),
      // 2.8 (W-1118-12/-26): test hook — select a room (zone _idx) so its inspector shows
      raumWaehlen: (/** @type {number} */ index) => setSelected({ type: "zone", index }),
      // 107-04: test hook — put the camera (orbit angles in rad, radius in m, target point in m) and read the pixel of a world point, so a test can
      // click ON a wall face in 3D. The camera is set at once (the render loop would do it one frame later).
      kamera: (/** @type {{theta?: number, phi?: number, radius?: number, ziel?: {x: number, y: number, z: number}}} */ opt) => {
        const o = orbit.current, t3 = three.current;
        o.touched = true;
        if (opt.theta != null) o.theta = opt.theta;
        if (opt.phi != null) o.phi = opt.phi;
        if (opt.radius != null) o.radius = opt.radius;
        if (opt.ziel && t3.target) t3.target.set(opt.ziel.x, opt.ziel.y, opt.ziel.z);
        if (t3.camera && t3.target) {
          t3.camera.position.set(t3.target.x + o.radius * Math.sin(o.phi) * Math.cos(o.theta), t3.target.y + o.radius * Math.cos(o.phi), t3.target.z + o.radius * Math.sin(o.phi) * Math.sin(o.theta));
          t3.camera.lookAt(t3.target);
          t3.kameraStellen?.(); // step F: both cameras and the parallel frustum follow at once
          t3.camera.updateMatrixWorld();
        }
      },
      bildpunkt3d: (/** @type {{x: number, y: number, z: number}} */ pt) => {
        const t3 = three.current, dom = t3.renderer?.domElement;
        if (!dom || !t3.camera) return null;
        t3.camera.updateMatrixWorld();
        const v = new THREE.Vector3(pt.x, pt.y, pt.z).project(t3.camera), r = dom.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
    };
    w.__bitZeigen = { ...(w.__bitZeigen || {}), bimAenderung: api };
    return () => { if (w.__bitZeigen?.bimAenderung === api) delete w.__bitZeigen.bimAenderung; };
  }, []);
  // the buttons of the preview take the same road as the commands (one path, one check); a refusal is shown in words
  const aenderungBefehl = (/** @type {string} */ id, /** @type {any} */ p) => {
    const r = befehle.ausfuehren(id, p);
    setHint(r.ok ? "" : /** @type {{ok: false, error: string}} */ (r).error);
  };
  /**
   * 261111-zs1: the quick buttons that apply now. Each calls the register command a sentence ends in (one code path), from the trusted
   * input path of this window (origin "hand"): 2 points -> "Wand" (thickness of the wall tool), 1 point on a drawn wall -> "Tür 1,01",
   * a selected drawn wall or door -> "Abbrechen" (status Abbruch), points -> "Punkte löschen".
   * @returns {Array<{id: string, label: string, testid: string, onClick: () => void}>}
   */
  const schnellKnoepfe = () => {
    /** @type {Array<{id: string, label: string, testid: string, onClick: () => void}>} */
    const k = [];
    const ausfuehren = (/** @type {string} */ id, /** @type {any} */ p) => {
      const r = befehle.ausfuehren(id, p, { herkunft: "hand" });
      setHint(r.ok ? "" : /** @type {{ok: false, error: string}} */ (r).error);
    };
    const m = modellRef.current || {};
    const gewaehlt = !multiSel.length && selected && (selected.type === "wall" || (selected.type === "opening" && selected.scope !== "env")) ? selected : null;
    if (zeigePunkte.length === 2) {
      const dicke = wandDicke_m({ composite: wallComp, thickness: 0.3 });
      k.push({ id: "wand", label: `${tz("Wand")} ${String(Math.round(dicke * 1000) / 10).replace(".", ",")} cm`, testid: "zeigen-schnell-wand",
        onClick: () => ausfuehren("anlegen", { objekt: "wand", wandart: "wand", dicke_m: dicke }) });
    }
    if (zeigePunkte.length === 1) {
      const fang = wandAmPunkt(m, zeigePunkte[0], { wandIdx: gewaehlt?.type === "wall" ? gewaehlt.index : null });
      if (fang.ok && tuerLage(m, fang.wand, fang.u_m, SCHNELL_TUER_BREITE_M).ok) {
        k.push({ id: "tuer", label: `${tz("Tür")} 1,01 m`, testid: "zeigen-schnell-tuer", onClick: () => ausfuehren("anlegen", { objekt: "tuer", breite_m: SCHNELL_TUER_BREITE_M }) });
      }
    }
    if (gewaehlt && !zeigePunkte.length) {
      const el = gewaehlt.type === "wall" ? (m.customWalls || []).find((/** @type {any} */ w) => w._idx === gewaehlt.index) : (m.customWindows || []).find((/** @type {any} */ o) => o._idx === gewaehlt.index);
      if (el && el.status !== "abbruch") k.push({ id: "abbruch", label: tz("Abbruch"), testid: "zeigen-schnell-abbruch", onClick: () => ausfuehren("eigenschaft-setzen", { name: "status", wert: "abbruch" }) });
    }
    if (zeigePunkte.length) k.push({ id: "loeschen", label: tz("Punkte löschen"), testid: "zeigen-schnell-punkte-weg", onClick: () => setZeigePunkte([]) });
    return k;
  };
  // reachable for local agents / tests while the studio is open (window.__bitBefehle.zeileBearbeiten(...))
  // and through the local control channel (server/steuerungRouter.js); the global is deleted only if it is still ours.
  useEffect(() => {
    /** @type {any} */ (window).__bitBefehle = befehle;
    const stopp = starteSteuerungsBruecke(befehle);
    return () => {
      stopp();
      if (/** @type {any} */ (window).__bitBefehle === befehle) delete /** @type {any} */ (window).__bitBefehle;
    };
  }, [befehle]);
  // window.bitApi: the drawing agent. Writes return a Promise that resolves after
  // React has committed, with `{ok, element}` and no `modell`. flushSync is what
  // makes zaehlen() in the next line see the new counts: a plain setState would
  // still be the previous render, and the next render copies that into modellRef.
  useEffect(() => {
    const w = /** @type {any} */ (window);
    const z = () => zeichenRef.current;
    /** @param {(m: any) => any} op */
    const schreiben = (op) => {
      /** @type {any} */
      let r;
      flushSync(() => { r = z().anwenden(op); });
      return Promise.resolve(elementFuerApi(r || { ok: false, error: "Schreibfehler" }));
    };
    /** @param {() => void} fn */
    const nachSchreiben = (fn) => {
      flushSync(fn);
      return Promise.resolve({ ok: true });
    };
    const api = {
      /** @param {any} [f] */ abfragen: (f) => abfragen(z().lesen(), f || {}),
      /** @param {any} s */ wand: (s) => schreiben((/** @type {any} */ m) => wandAnlegen(m, s)),
      /** @param {any} s */ wandRichtung: (s) => schreiben((/** @type {any} */ m) => wandAusRichtung(m, s)),
      /** @param {any} s */ oeffnung: (s) => schreiben((/** @type {any} */ m) => oeffnungAnlegen(m, s)),
      /** @param {any} s */ decke: (s) => schreiben((/** @type {any} */ m) => deckeAnlegen(m, s)),
      /** @param {any} s */ zone: (s) => schreiben((/** @type {any} */ m) => zoneAnlegen(m, s)),
      /** @param {any} s */ aendern: (s) => schreiben((/** @type {any} */ m) => elementAendern(m, s)),
      /** @param {any} s */ loeschen: (s) => schreiben((/** @type {any} */ m) => elementLoeschen(m, s)),
      /** @param {{von: number, nach: number}} s */ geschossKopieren: (s) => schreiben((/** @type {any} */ m) => geschossKopieren(m, s)),
      /** @param {number} n count of storeys above ground */ geschosseSetzen: (n) => nachSchreiben(() => z().geschosseSetzen(n)),
      /** @param {number} level @param {number} m metres */ geschossHoehe: (level, m) => nachSchreiben(() => z().geschossHoehe(level, m)),
      /** @param {number} [level] */ zaehlen: (level) => z().zaehlen(level ?? z().level()),
      grundriss: () => z().grundriss(),
      rueckgaengig: () => nachSchreiben(() => z().rueckgaengig()),
      wiederholen: () => nachSchreiben(() => z().wiederholen()),
    };
    w.bitApi = api;
    return () => { if (w.bitApi === api) delete w.bitApi; };
  }, []);

  // ---- Scene init (once) ----
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const W = mount.clientWidth || 700, H = mount.clientHeight || 520;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    renderer.setClearColor(0xcfe1f0, 1); // heller Tageshimmel statt Dunkelblau
    // 261110-vf3: ONE global clipping plane for the 3D section. It always exists; "off" = a constant so large that nothing
    // is cut (as in the IFC viewer: the plane count stays stable, no shader is recompiled when the section is switched).
    // Global (renderer.clippingPlanes) instead of per material: the studio builds many materials in many places, and a
    // section must cut all of them — hull, drawn elements, terrain and surroundings alike.
    const schnittPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e7);
    renderer.clippingPlanes = [schnittPlane];
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcfe1f0);
    scene.fog = new THREE.Fog(0xcfe1f0, 600, 1800); // heller, weiter Dunst (kein dunkler Nebel)
    // Step F: two cameras on one camera state (orbit angles + target). `camera` is the one in use; the parallel camera's
    // frustum follows the orbit radius (parallelHoehe), so wheel, pinch and "fit" work the same in both kinds. Its near
    // plane lies behind the camera position: an axonometry never clips what is close.
    const kameraPersp = new THREE.PerspectiveCamera(50, W / H, 0.1, 5000);
    const kameraParallel = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
    let camera = projektionRef.current === "parallel" ? kameraParallel : kameraPersp;
    /** Puts both cameras on the orbit state and sizes the parallel frustum (half height and half width in m). */
    const kameraStellen = () => {
      const o = orbit.current, t = three.current.target;
      if (!t) return;
      for (const c of [kameraPersp, kameraParallel]) {
        c.position.set(
          t.x + o.radius * Math.sin(o.phi) * Math.cos(o.theta),
          t.y + o.radius * Math.cos(o.phi),
          t.z + o.radius * Math.sin(o.phi) * Math.sin(o.theta),
        );
        c.lookAt(t);
      }
      const halb = parallelHoehe(o.radius, kameraPersp.fov) / 2;
      kameraParallel.left = -halb * kameraPersp.aspect; kameraParallel.right = halb * kameraPersp.aspect;
      kameraParallel.top = halb; kameraParallel.bottom = -halb;
      kameraParallel.updateProjectionMatrix();
    };

    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambient);
    const baseHemi = new THREE.HemisphereLight(0xeaf4ff, 0x8a9a78, 0.7); // Himmel/Boden-Grundlicht
    scene.add(baseHemi);
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.1);
    sun.position.set(60, 120, 40); sun.castShadow = true;
    scene.add(sun);

    // Meter-Gitter (10 m Raster) + Achsen-Hinweis
    const grid10 = new THREE.GridHelper(200, 20, 0x1f6f63, 0x14302c);
    grid10.position.y = 0.02;
    scene.add(grid10);
    // XYZ-Achsen am Ursprung (X rot, Y grün=oben, Z blau), 8 m
    const axes = new THREE.AxesHelper(8);
    axes.position.y = 0.05;
    scene.add(axes);

    const terrainGroup = new THREE.Group();
    const buildingGroup = new THREE.Group();
    const contextGroup = new THREE.Group();
    const customGroup = new THREE.Group();
    scene.add(terrainGroup, buildingGroup, contextGroup, customGroup);

    Object.assign(three.current, { renderer, scene, camera, kameraPersp, kameraStellen, projektion: projektionRef.current,
      projektionSetzen: (/** @type {"perspektive"|"parallel"} */ art) => {
        camera = art === "parallel" ? kameraParallel : kameraPersp;
        three.current.camera = camera; three.current.projektion = art;
        kameraStellen();
      },
      schnittPlane, terrainGroup, buildingGroup, contextGroup, customGroup, ambient, sun, grid10, axes, target: new THREE.Vector3(0, 6, 0) });

    let raf;
    let lastT = performance.now(); // Delta-Zeit für die Stadt-Animation (Render-Modus)
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      // 106-08: while a VR session presents, the session renders (renderer.setAnimationLoop) and owns the camera
      if (renderer.xr.isPresenting) { raf = requestAnimationFrame(tick); return; }
      // The plan and the section hide this canvas. Drawing it anyway kept a full
      // frame on the main thread on every animation frame (the retest's lag).
      if (viewRef.current !== "3d") { raf = requestAnimationFrame(tick); return; }
      const o = orbit.current;
      if (!o.on && !o.touched) o.theta += 0.0012;
      kameraStellen();
      // Belebte Stadt (Autos/Fußgänger) entlang vorberechneter Polylinien bewegen
      if (animRef.current.length) updateCityLife(animRef.current, dt);
      // Auswahl-Aura pulsiert („atmet"), damit die Markierung ins Auge fällt
      if (three.current.auraList?.length) {
        const puls = 0.55 + 0.45 * Math.sin(now * 0.006);
        three.current.auraList.forEach((l) => { l.material.opacity = puls; });
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    const el = renderer.domElement;
    el.style.touchAction = "none"; el.style.cursor = "default";
    const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

    // Raycasting (106-01: strahlPick, the same core as the IFC viewer): the pickable object under
    // (clientX,clientY). Only the DIRECT children of the groups (glazing and door leaves are Groups
    // and stay out, as before); helper geometry (outline, aura) is never a direct child of a group.
    // 106-07: with the capture radius of the pointer kind (mouse exact as before, pen 8 px, finger 18 px): when the exact ray
    // finds no element of the studio (sky, ground, a context building), the rings around it are tried, nearest first.
    // Review fix 106-07: guidPflicht (hover) = the rings accept only elements that resolve to a GUID, the test the hover applies to the
    // result; a tap keeps accepting every element with a key (as the click always did).
    /** @type {(clientX: number, clientY: number, art?: import("@core/lib/zeigen/strahlPick.js").ZeigerArt, guidPflicht?: boolean) => any} */
    const treffenBei = (clientX, clientY, art = /** @type {import("@core/lib/zeigen/strahlPick.js").ZeigerArt} */ ("mouse"), guidPflicht = false) => {
      const objs = [];
      [three.current.buildingGroup, three.current.customGroup, three.current.contextGroup]
        .forEach((g) => g?.children.forEach((c) => { if (c.visible) objs.push(c); }));
      const annehmen = guidPflicht
        ? (/** @type {any} */ tr) => !!bauteilSchluessel(tr.objekt.userData) && !!identitaetAus(tr, (x) => three.current.cb?.bauteilInfo?.(x.objekt.userData), { guidPflicht: true })
        : (/** @type {any} */ tr) => !!bauteilSchluessel(tr.objekt.userData);
      // 261110-vf3: with a section, the pick takes the first hit in FRONT of the plane (three's raycaster ignores clipping)
      return zeigerPick(objs, camera, el, clientX, clientY, { art, kamera: camera, annehmen, schnittebenen: three.current.schnittAktiv ? [schnittPlane] : undefined });
    };
    const pickAt = (clientX, clientY) => treffenBei(clientX, clientY)?.objekt ?? null;

    // Hover highlight 'fokus' (106-01): outline + tint on private material clones.
    const zeigen = hervorhebung();
    const handles = three.current; // never reassigned (Object.assign), safe to use in the cleanup
    handles.zeigen = zeigen;
    const hoverLoeschen = () => {
      zeigen.alleLoeschen();
      hoverRef.current = null;
      if (hoverBoxRef.current) hoverBoxRef.current.style.display = "none";
    };
    handles.hoverLoeschen = hoverLoeschen;
    const gleichesBauteil = (a, b) => ["kind", "id", "scope", "level", "edge"].every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));
    // All meshes of one element (a composite wall has one mesh per skin, all with the same userData).
    const meshesVon = (ud) => {
      const out = [];
      [three.current.customGroup, three.current.buildingGroup].forEach((g) => g?.children.forEach((m) => {
        if (m.isMesh && m.visible && gleichesBauteil(m.userData, ud)) out.push(m);
      }));
      return out;
    };

    // 106-07: finger and pen. One contact: tap = select (tolerance per kind), drag = orbit (the mouse keeps its CAD buttons);
    // two fingers: pinch = closer/further, twist = turn around the vertical axis, shift of their middle = pan. The last finger
    // lifting after a two-finger gesture never selects.
    const geste = zweiFingerGeste();
    const gesteSchritt = (/** @type {import("@core/lib/zeigen/zweiFinger.js").FingerSchritt} */ sch) => {
      const o = orbit.current;
      o.radius = Math.max(20, Math.min(220, o.radius / sch.faktor)); // same limits as the wheel
      // fingers clockwise on screen = model clockwise seen from above [ASSUMED direction, as on map apps]. The camera sits at
      // (cos theta, sin theta) in x/z, so its world azimuth atan2(x, z) is PI/2 - theta: theta must DEcrease for the camera to go the
      // way the IFC viewer turns it (azimuth + drehungRad) - review fix 106-07, the sign was the other way round before.
      o.theta -= sch.drehungRad;
      _f.subVectors(three.current.target, camera.position).normalize();
      _r.crossVectors(_f, _up).normalize();
      _u.crossVectors(_r, _f).normalize();
      const k = o.radius * 0.0016; // same scale as the middle-button pan
      three.current.target.addScaledVector(_r, -sch.dx * k);
      three.current.target.addScaledVector(_u, sch.dy * k);
      gestenSummeRef.current = {
        schritte: gestenSummeRef.current.schritte + 1,
        drehungRad: gestenSummeRef.current.drehungRad + sch.drehungRad,
        faktor: gestenSummeRef.current.faktor * sch.faktor,
      };
    };

    // ArchiCAD-Maus: links = wählen, rechts = Kontextmenü, mittlere = Pan, Shift+mittlere = drehen
    const down = (e) => {
      const o = orbit.current; o.touched = true;
      const art = zeigerArt(e);
      zeigerArtRef.current = art;
      const anzahl = geste.runter(e.pointerId, e.clientX, e.clientY);
      if (anzahl >= 2) { o.on = true; o.mode = "geste"; hoverLoeschen(); return; }
      o.art = art; o.zeigerId = e.pointerId; o.startX = e.clientX; o.startY = e.clientY;
      // 261110-mzj step A: the middle button (pan, Shift = orbit) now belongs to kameraSteuerung below — the grabbed point stays
      // under the pointer and the orbit turns about it. Left stays "select / tool", right stays the context menu.
      if (e.button === 1) { o.on = false; o.mode = null; e.preventDefault(); }
      else if (e.button === 0) { o.on = true; o.mode = "select"; o.moved = false; }
      else { o.on = false; o.mode = null; }
      o.x = e.clientX; o.y = e.clientY;
    };
    // Mittelklick-Autoscroll des Browsers verhindern
    const mdown = (e) => { if (e.button === 1) e.preventDefault(); };
    const move = (e) => {
      const o = orbit.current; if (!o.on) return;
      if (o.mode === "geste") { const sch = geste.bewegt(e.pointerId, e.clientX, e.clientY); if (sch) gesteSchritt(sch); return; }
      geste.bewegt(e.pointerId, e.clientX, e.clientY);
      if (e.pointerId !== o.zeigerId && o.zeigerId != null) return;
      const dx = e.clientX - o.x, dy = e.clientY - o.y;
      if (o.mode === "select") {
        if (o.art !== "mouse") {
          // finger / pen: beyond the tap tolerance the contact orbits instead (there is no middle button on glass)
          if (Math.hypot(e.clientX - o.startX, e.clientY - o.startY) > TIPP_TOLERANZ_PX[o.art]) { o.moved = true; o.mode = "rotate"; }
          else return;
        } else { if (Math.abs(dx) + Math.abs(dy) > 3) o.moved = true; o.x = e.clientX; o.y = e.clientY; return; }
      }
      if (o.mode === "pan") {
        _f.subVectors(three.current.target, camera.position).normalize();
        _r.crossVectors(_f, _up).normalize();
        _u.crossVectors(_r, _f).normalize();
        const k = o.radius * 0.0016;
        three.current.target.addScaledVector(_r, -dx * k);
        three.current.target.addScaledVector(_u, dy * k);
      } else if (o.mode === "rotate") {
        o.theta -= dx * 0.008;
        o.phi = Math.max(0.25, Math.min(1.45, o.phi - dy * 0.005));
      }
      o.x = e.clientX; o.y = e.clientY;
    };
    const up = (e) => {
      const o = orbit.current;
      const warGeste = geste.warGeste();
      const rest = geste.hoch(e.pointerId);
      if (warGeste || o.mode === "geste") {
        // two-finger gesture: nothing is selected; when the last finger lifts the canvas is free again
        if (rest === 0) { o.on = false; o.mode = null; el.style.cursor = "default"; }
        return;
      }
      if (o.zeigerId != null && e.pointerId !== o.zeigerId) return;
      if (o.mode === "select" && !o.moved) {
        const treffer = treffenBei(e.clientX, e.clientY, o.art ?? "mouse");
        const obj = treffer?.objekt ?? null;
        // 106-05: remember the hit point (plan x/z, m) with the element's GUID - "teile hier" cuts there, and only while that element is selected
        const zeigeId = treffer ? identitaetAus(treffer, (tr) => three.current.cb?.bauteilInfo?.(tr.objekt.userData), { guidPflicht: true }) : null;
        three.current.letzterZeigepunkt = zeigeId ? { x: treffer.punkt[0], z: treffer.punkt[2], guid: zeigeId.guid } : null;
        // 107-04: with an opening tool the click places an opening on the face instead of selecting
        if (!three.current.cb?.platziere?.(treffer)) three.current.cb?.select?.(obj ? obj.userData : null);
      }
      o.on = false; o.mode = null; el.style.cursor = "default";
    };
    // Zooming moves the scene under a resting pointer: drop the hover, look again once the wheel settled.
    let radTimer = 0;
    // 261110-mzj step A: the zoom itself (towards the pointer) is done by kameraSteuerung; this only resets the hover.
    const wheel = (e) => {
      if (e.target !== el) return;
      hoverLoeschen();
      letzterPick = null;
      clearTimeout(radTimer);
      radTimer = window.setTimeout(() => { if (zeiger && !hoverRaf) hoverRaf = requestAnimationFrame(hoverTick); }, WHEEL_PAUSE_MS);
    };
    // Rechtsklick = Kontextmenü für getroffenes Objekt (Standardmenü unterdrückt)
    const ctx = (e) => {
      e.preventDefault();
      const obj = pickAt(e.clientX, e.clientY);
      const rect = el.getBoundingClientRect();
      three.current.cb?.context?.(obj ? obj.userData : null, e.clientX - rect.left, e.clientY - rect.top);
    };
    // Hover (106-01): the last pointer is remembered, ONE pick per animation frame, never faster than
    // the pick budget allows, and no new pick for sub-pixel jitter. A hit is shown in words and as
    // 'fokus' only if the studio knows the element and it has a GUID (unknown hit, e.g. context
    // buildings: nothing is shown, nothing is guessed).
    let zeiger = null;
    let letzterPick = null;
    let hoverRaf = 0;
    const drossel = pickDrossel();
    // Shows an identity (with GUID) as hovered: 'fokus' on all meshes of the element, or "Ausgewählt" when it is selected.
    // The mouse/pen hover and the VR controller ray (106-08) take this same road.
    const hoverAnzeigen = (/** @type {any} */ id) => {
      zeigen.alleLoeschen();
      const meshes = meshesVon(id.userData);
      const sels = multiSelRef.current?.length ? multiSelRef.current : selectedRef.current ? [selectedRef.current] : [];
      const gewaehlt = meshes.some((m) => sels.some((s) => auraMatches(m, s)));
      const name = gewaehlt ? "auswahl" : "fokus";
      if (!gewaehlt) { // a selected element keeps its aura, hover never paints over it
        try { meshes.forEach((m) => zeigen.setzen({ mesh: m }, "fokus")); }
        catch (err) { console.warn(`[BIM] hover highlight failed: ${err?.message || err}`); }
      }
      hoverRef.current = { quelle: "bim", guid: id.guid, kind: id.kind, id: id.bauteilId, schluessel: id.schluessel, typ: id.label, name: id.name, zustand: name };
      // 23.12.2026: under the cost lens the element under the pointer also says its amount (euros, as written on its surface)
      const kostenBetrag = three.current.kosten3d?.netze.get(netzSchluessel(id.userData) ?? "")?.betrag;
      if (hoverTextRef.current) hoverTextRef.current.textContent = `${id.name ? `${id.label} · ${id.name}` : id.label}${kostenBetrag !== undefined ? ` · ${kostenText(kostenBetrag)}` : ""}`;
      // the overlay says the state the picture shows: words, colour and outline form
      const look = ZEIGE_ZUSTAENDE[name];
      if (hoverZustandRef.current) hoverZustandRef.current.textContent = tz(look.label);
      if (hoverSymbolRef.current) {
        hoverSymbolRef.current.style.borderColor = look.hex;
        hoverSymbolRef.current.style.borderStyle = ZEIGE_CSS_RAND[look.umriss];
      }
    };
    // 106-08: the VR controller ray. The exact ray (no capture radius, like the mouse) against the same objects, the same resolver
    // (bauteilInfo -> GUID) as click and hover; the first hit counts. Select = the click's road (cb.select).
    handles.xrZeigen = {
      treffen: (/** @type {any} */ strahl) => {
        // hidden groups too: in AR the surroundings are off and must not block a ray
        const objs = sichtbareZiele([three.current.buildingGroup, three.current.customGroup, three.current.contextGroup]);
        const tr = strahlPick(objs, strahl, { kamera: camera });
        if (!tr || !bauteilSchluessel(tr.objekt.userData)) return null;
        const id = identitaetAus(tr, (x) => three.current.cb?.bauteilInfo?.(x.objekt.userData));
        if (!id) return null;
        return { guid: id.guid || null, text: id.name ? `${id.label} · ${id.name}` : id.label, punkt: id.punkt, abstand: id.abstand, normal: weltNormale(tr), id };
      },
      // review 106-08: the raw first hit of the same objects (context buildings included) - a teleport must not go through them
      rohTreffen: (/** @type {any} */ strahl) => {
        // hidden groups too: in AR the surroundings are off and must not block a ray
        const objs = sichtbareZiele([three.current.buildingGroup, three.current.customGroup, three.current.contextGroup]);
        const tr = strahlPick(objs, strahl, { kamera: camera });
        return tr ? { punkt: tr.punkt, abstand: tr.abstand, normal: weltNormale(tr) } : null;
      },
      hover: (/** @type {any} */ x) => {
        if (!x?.id || !x.guid) { hoverLoeschen(); return; }
        if (hoverRef.current?.schluessel !== x.id.schluessel) hoverAnzeigen(x.id);
      },
      waehlen: (/** @type {any} */ x) => {
        three.current.letzterZeigepunkt = x?.guid ? { x: x.punkt[0], z: x.punkt[2], guid: x.guid } : null;
        three.current.cb?.select?.(x?.id ? x.id.objekt.userData : null);
      },
    };
    const hoverTick = () => {
      hoverRaf = 0;
      if (!zeiger) return;
      if (orbit.current.on) { hoverLoeschen(); return; } // never while orbiting / panning
      const jetzt = performance.now();
      if (!drossel.darf(jetzt)) { hoverRaf = requestAnimationFrame(hoverTick); return; }
      const bewegt = !letzterPick || Math.hypot(zeiger.x - letzterPick.x, zeiger.y - letzterPick.y) >= HOVER_MIN_PX;
      if (bewegt || !hoverRef.current) {
        letzterPick = { x: zeiger.x, y: zeiger.y };
        const treffer = treffenBei(zeiger.x, zeiger.y, zeiger.art, true); // 106-07: a hovering pen gets its capture radius (GUID elements only)
        drossel.messen(performance.now() - jetzt, performance.now());
        el.style.cursor = treffer ? "pointer" : "default";
        // cheap key first: the GUID is derived only when the element under the pointer changed
        const schluessel = treffer ? bauteilSchluessel(treffer.objekt.userData) : "";
        if (!schluessel) { hoverLoeschen(); return; }
        if (hoverRef.current?.schluessel !== schluessel) {
          const id = identitaetAus(treffer, (tr) => three.current.cb?.bauteilInfo?.(tr.objekt.userData), { guidPflicht: true });
          if (!id) { hoverLoeschen(); return; }
          hoverAnzeigen(id);
        }
      }
      const box = hoverBoxRef.current;
      if (box) {
        box.style.display = ""; // visible first, otherwise offsetWidth is 0 and the clamp below is skipped
        const r = el.getBoundingClientRect();
        const x = Math.max(0, Math.min(zeiger.x - r.left + 14, r.width - box.offsetWidth - 4));
        const y = Math.max(0, Math.min(zeiger.y - r.top + 14, r.height - box.offsetHeight - 4));
        box.style.transform = `translate(${x}px, ${y}px)`;
      }
    };
    const hoverMove = (e) => {
      // 106-07: a finger has no hover (it only moves while on the glass); a pen above the glass hovers like the mouse
      const art = zeigerArt(e);
      if (art === "touch") return;
      if (art === "pen" && !e.buttons) zeigerArtRef.current = "pen";
      zeiger = { x: e.clientX, y: e.clientY, art };
      if (!hoverRaf) hoverRaf = requestAnimationFrame(hoverTick);
    };
    // a cancelled contact (the browser took over the gesture) must not leave a finger counted
    const abbruch = (e) => { if (geste.hoch(e.pointerId) === 0) { const o = orbit.current; o.on = false; o.mode = null; } };
    const hoverLeave = () => { zeiger = null; hoverLoeschen(); };
    el.addEventListener("pointermove", hoverMove, { passive: true });
    el.addEventListener("pointerleave", hoverLeave);
    el.addEventListener("pointerdown", down);
    el.addEventListener("mousedown", mdown);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", abbruch);
    // kameraSteuerung takes the wheel at the parent in the capture phase and stops it there; listen at the same place
    const radOrt = el.parentElement || el;
    radOrt.addEventListener("wheel", wheel, { passive: true, capture: true });
    el.addEventListener("contextmenu", ctx);

    // 261110-mzj step A: pointer-anchored navigation on the studio's own camera. The studio keeps its camera as orbit angles
    // (theta, phi in rad; radius in m) around three.current.target and rebuilds the camera from them every frame, so after
    // every move of kameraSteuerung the angles are taken back from camera position and target. `controls` is a stand-in (the
    // studio has no OrbitControls). Grip: middle = pan, Shift + middle = orbit; left and right are not navigation here.
    // The former limits (radius 20…220 m, phi 0.25…1.45 rad) no longer apply to mouse and wheel: the wheel goes up to 0.5 m
    // in front of an element and the orbit may look from below; fingers keep the old limits.
    const kameraZurueck = () => {
      const o = orbit.current, t = three.current.target;
      const dx = camera.position.x - t.x, dy = camera.position.y - t.y, dz = camera.position.z - t.z;
      const r = Math.hypot(dx, dy, dz);
      if (r < 1e-6) return;
      o.radius = r; o.phi = Math.acos(Math.max(-1, Math.min(1, dy / r))); o.theta = Math.atan2(dz, dx); o.touched = true;
    };
    const navigation = kameraSteuerung({
      // stand-in: the navigation always moves the camera in use (step F swaps it)
      kamera: { get position() { return camera.position; }, lookAt: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => camera.lookAt(x, y, z), fov: kameraPersp.fov },
      parallel: () => camera === kameraParallel,
      element: el,
      controls: { get target() { return three.current.target; }, enabled: true, mouseButtons: {}, update: () => {} },
      punktUnterZeiger: (x, y) => treffenBei(x, y, "mouse")?.punkt ?? null,
      gesperrt: () => renderer.xr.isPresenting,
      griff: (e) => (e.button === 1 ? (e.shiftKey ? "drehen" : "schieben") : null),
      nachBewegung: kameraZurueck,
      mittelDoppelklick: () => three.current.cb?.ganzesModell?.(),
      onLauf: setLauf,
    });
    three.current.navigation = navigation;

    const onResize = () => { const nw = mount.clientWidth, nh = mount.clientHeight; if (!nw || !nh) return; kameraPersp.aspect = nw / nh; kameraPersp.updateProjectionMatrix(); kameraStellen(); renderer.setSize(nw, nh); };
    window.addEventListener("resize", onResize);
    handles.groesseAnpassen = onResize; // 108-01: the panel height follows the window (usePlanHoehe) after React rendered it
    // 23.12.2026: the drawing area also gets narrower when a side rail opens (Mappe, Ebenen) while the window stays as it is. Without
    // this the canvas kept its old width and lay over the rail: in the 3D view the controls of the Mappe ("+ speichern") could not be
    // clicked (measured: container 548 px, canvas 748 px). A hidden mount (other view) has no size and onResize returns early.
    const groesseWache = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);
    groesseWache?.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", hoverMove);
      el.removeEventListener("pointerleave", hoverLeave);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      clearTimeout(radTimer);
      hoverLoeschen();
      zeigen.verwerfen(); // cached outline geometries
      handles.zeigen = null; handles.hoverLoeschen = null; handles.xrZeigen = null; handles.groesseAnpassen = null;
      el.removeEventListener("pointerdown", down); el.removeEventListener("mousedown", mdown);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up); radOrt.removeEventListener("wheel", wheel, { capture: true });
      navigation.verwerfen(); three.current.navigation = null;
      window.removeEventListener("pointercancel", abbruch);
      el.removeEventListener("contextmenu", ctx);
      window.removeEventListener("resize", onResize);
      groesseWache?.disconnect();
      renderer.dispose();
      if (el.parentNode) el.parentNode.removeChild(el);
      scene.traverse(objektFreigeben);
    };
  }, []);

  // ---- Terrain: existing ground (kept survey, else the 200-m elevation patch) and new ground (Massing sandbox) — 108-10 ----
  useEffect(() => {
    const t = three.current; if (!t.terrainGroup) return;
    while (t.terrainGroup.children.length) { const c = t.terrainGroup.children.pop(); objektFreigeben(c); }
    const beide = !!(gelaende.bestand && gelaende.neu);
    for (const [ebene, layerId, raster] of /** @type {Array<["bestand"|"neu", string, any]>} */ ([["bestand", "terrain", gelaende.bestand], ["neu", "terrainNeu", gelaende.neu]])) {
      if (!raster) continue;
      const mesh = new THREE.Mesh(rasterGeometrie(raster), gelaendeMaterial({ ebene, beide, render: renderMode }));
      // 5 cm below ±0,00: the ground floor slab and the terrain do not fight where they meet
      mesh.position.y = -0.05; mesh.receiveShadow = true; mesh.renderOrder = ebene === "bestand" && beide ? 1 : 0;
      mesh.userData.layer = layerId; mesh.userData.gelaende = ebene;
      // W-1118-28 follow-up: the offline stand-in of the elevation model is invented terrain (gelaendeDemo) — marked, so the exposé
      // picture leaves it out by this mark instead of guessing it from its height (it lay 250 m below a real house, 22.11.2026)
      if (ebene === "bestand" && gelaendeDemo) mesh.userData.demo = true;
      mesh.visible = layersRef.current.find((l) => l.id === layerId)?.visible ?? true;
      t.terrainGroup.add(mesh);
    }
  }, [gelaende, gelaendeDemo, renderMode]);

  // ---- Building from shared model ----
  useEffect(() => {
    const t = three.current; if (!t.buildingGroup) return;
    t.hoverLoeschen?.(); // 106-01: material clones of the hover must not outlive their meshes
    while (t.buildingGroup.children.length) { const c = t.buildingGroup.children.pop(); objektFreigeben(c); }

    const envComp = compositeById(envComposite);
    // An assigned envelope surface wins over the render preset. The preset stays
    // the view for an envelope that has no catalogue surface (today's behaviour).
    const huelleZugewiesen = materialFuerSchluessel(huelleErscheinung, 8);
    const wallMat = huelleZugewiesen
      || (renderMode
        ? facadeMaterial(facadePreset)
        : new THREE.MeshStandardMaterial({ color: envComp ? new THREE.Color(envComp.skins[0].color) : 0xeef2f6, roughness: 0.9, metalness: 0.0 }));
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x7fb6d6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });
    const satinMat = new THREE.MeshStandardMaterial({ color: 0xeef1f0, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.85 }); // frosted pane (glas_art "satiniert")
    // 115-06: model default of the window frames (an opening's own `rahmen` still wins below)
    const frameMat = materialFuerSchluessel(huellMaterial(materialLayer, "fenster_rahmen"), 1) || new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.6 });
    // 115-06: plinth material of the basement hull walls (render mode without it: concrete as before)
    const sockelMat = materialFuerSchluessel(huellMaterial(materialLayer, "sockel"), 8);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.7 });

    // Regel-Öffnungen (Auto-Fenster + Eingangstür) kommen aus autoOpenings —
    // derselben Liste, die auch der IFC-Export bekommt (KD-16).
    giebel.model.walls.forEach((w) => { // 108-03: top-storey hull walls carry `profil` (gable up to the roof)
      const autos = autoOpenings.filter((o) => o.level === w.level && o.edge === w.edge);
      const ops = /** @type {Array<{u: number, sill: number, width: number, height: number, rund?: boolean, bisOben?: boolean, abUnten?: boolean}>} */ (autos.map((o) => ({ u: o.u, sill: o.sill, width: o.width, height: o.height })));
      // benutzerplatzierte Öffnungen auf dieser Hüllwand
      const myEnv = envOeffnungenModell.filter((e) => e.level === w.level && e.edge === w.edge); // 2.3: incl. the knee-wall part of flush dormer windows
      // Musterhaus 06.12.2026: an opening running over the wall top into the hull wall above is cut up to the top (notch, `bisOben`)
      const drueber = giebel.model.walls.some((x) => x.level === w.level + 1 && x.edge === w.edge);
      myEnv.forEach((e) => { const ty = masseAmWand(e, w, w.elevation); ops.push({ u: e.u, sill: ty.sill, width: ty.w, height: ty.h, ...(drueber && ty.sill + ty.h > Number(w.height) + 0.01 ? { bisOben: true } : {}) }); });
      ops.push(...ueberstandVonUnten(w, giebel.model.walls)); // Musterhaus 06.12.2026: head of an opening of the storey below (stair window)
      // 107-04: executed penetrations of the openings planning in this wall are holes like openings without a filling
      durchbruchLoecher.filter((l) => l.schluessel === `env:${w.level}:${w.edge}`).forEach((l) => ops.push({ u: l.u, sill: l.sill, width: l.width, height: l.height, rund: l.rund }));
      // 107-04: with a build-up (not in render mode: the facade preset replaces the material) the hull wall is shown layer by layer, the holes cut
      // through ALL layers — before it was one body coloured by layer 1 only
      const hComp = !renderMode && w.composite ? compositeById(w.composite) : null;
      // 107-09: the intersected solid (layers as material groups) once its volume comparison passed; until then and as the fallback the layers below.
      // Review 107-09: in render mode too (one facade material over all layer groups), so 3D and plan show the same joint
      // 108-03: a profile wall (gable) is drawn from its profile polygon — the intersected solids know the stored knee-wall height only
      const vs = w.profil ? null : seoSolid(`env:${w.level}:${w.edge}`) || (w.composite ? vSolidsAktuell?.waende.get(`env:${w.level}:${w.edge}`) : null); // 107-10: a wall cut under a roof first
      // 107-13 review: in render mode a basement wall gets concrete (slabMat), not the facade preset - clinker below ground is wrong (A2)
      const weg = huellMeshWeg({ hatSolid: !!vs?.geometrie, hatAufbau: !!hComp, kellerImRender: renderMode && w.level < 0 });
      const sockel = w.level < 0 && sockelMat ? sockelMat : null; // 115-06
      const ganz = sockel || (weg.beton ? slabMat : wallMat);
      const aussenMat = sockel || huelleZugewiesen;
      const huellMeshes = weg.weg === "solid"
        ? [solidMesh(vs, weg.aussen ? hComp : null, weg.einMaterial ? ganz : null, weg.aussen ? aussenMat : null)]
        : weg.weg === "schichten"
          ? buildSchichtWand(w, hComp, ops, aussenMat)
          : [buildWallMeshWithHoles(w, ganz, ops)];
      huellMeshes.forEach((m) => {
        m.userData.layer = "shell"; m.userData.kind = "wallShell"; m.userData.level = w.level; m.userData.edge = w.edge;
        strukturVorbereiten(m, w, true, strukturRef.current); // 107-12 (review: layer boxes without intersection too; hull = load-bearing)
        t.buildingGroup.add(m);
      });
      const rotY = -Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x);
      // 107-01: glazing sits in the wall BODY — shifted by the hull reference line (0 for "center")
      const hg = wandGeometrie(w), hx = w.a.x + hg.normale.x * hg.versatz_m, hz = w.a.z + hg.normale.z * hg.versatz_m;
      // Verglasung/Türblatt der Regel-Öffnungen (gleiche Quelle wie die Löcher)
      autos.forEach((o) => {
        const g = buildGlazing(autoOpeningType(o), o.u, glassMat, frameMat, o.kind, leafMat);
        g.position.set(hx, w.elevation, hz); g.rotation.y = rotY;
        g.traverse((c) => { if (c.isMesh) { c.userData.layer = "openings"; c.userData.kind = o.kind; c.userData.scope = "auto"; c.userData.level = w.level; c.userData.edge = w.edge; } });
        t.buildingGroup.add(g);
      });
      // Verglasung/Türblatt für platzierte Hüllwand-Öffnungen
      myEnv.forEach((e) => {
        if (istOeffnungOhneFuellung(e)) return; // 107-04: an opening without a filling is only the hole
        const ty0 = typAmWand(e, w, w.elevation);
        const ty = { ...ty0, riegel_m: festverglasungUnten(e, ty0, fallhoeheAn(w, oeffnungMitte_m(e.u, ty0.w, Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1), ty0.w, w.elevation))?.riegel_m ?? null, pfosten_m: pfostenListe(e.pfosten_m, ty0.w), pfosten_breite_m: e.pfosten_breite_m ?? null, pfosten_mat: wallMat }; // 124-10 × 108-10b: fall height from the terrain in front; Musterhaus 15.12.2026: posts
        const hlen = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
        // Musterhaus 06.12.2026: optional opening field glas_art "satiniert" = frosted pane (milky, no view); the exposé reads userData.glasArt
        const satin = e.glas_art === "satiniert";
        const g = buildGlazing(ty, oeffnungMitte_m(e.u, ty.w, hlen), (satin ? satinMat : null) || materialFuerSchluessel(e.glas, ty.w, true) || glassMat, materialFuerSchluessel(e.rahmen, ty.w) || frameMat, e.kind, leafMat);
        g.position.set(hx, w.elevation, hz); g.rotation.y = rotY;
        // 2.3: the knee-wall part of a dormer window picks its dormer (it has no opening record of its own)
        const ausGaube = e.abgeleitet === "gaube";
        g.traverse((c) => { if (c.isMesh) { c.userData.layer = "openings"; c.userData.kind = ausGaube ? "gaube" : e.kind; c.userData.id = ausGaube ? e.gaube_idx : e._idx; if (ausGaube) c.userData.teil = "fenster"; else c.userData.scope = "env"; if (satin) c.userData.glasArt = "satiniert"; } });
        t.buildingGroup.add(g);
      });
    });

    // 108-06: the hull slabs with the derived stair openings (`oeffnungen_abgeleitet`, Shape.holes like the drawn slabs — no CSG)
    // User 08.11.2026 (z-fighting): the model slab already ends at the envelope insulation (createBuildingModel, deckenRand.js — one truth
    // for 3D, IFC, quantities); here only the invisible 1 mm against coplanar faces where no insulation layer exists
    const deckenEinzug = Z_FIGHT_M;
    mitTreppenLoechern(model, customStairs, gs).model.slabs.forEach((s) => {
      const shape = new THREE.Shape();
      polygonEinruecken(s.polygon, deckenEinzug).forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
      shape.closePath();
      (Array.isArray(s.oeffnungen_abgeleitet) ? s.oeffnungen_abgeleitet : []).forEach((loch) => {
        const path = new THREE.Path();
        loch.points.forEach((p, i) => (i ? path.lineTo(p.x, -p.z) : path.moveTo(p.x, -p.z)));
        path.closePath();
        shape.holes.push(path);
      });
      const lage = deckenLage(s, undefined, "huelle"); // 107-02: thickness/side from the slab (default 0.25 m on its plane)
      const geo = new THREE.ExtrudeGeometry(shape, { depth: lage.dicke_m, bevelEnabled: false });
      const m = new THREE.Mesh(geo, slabMat); m.castShadow = true; m.receiveShadow = true;
      m.rotation.x = -Math.PI / 2; m.position.y = lage.unterkante_m;
      m.userData.layer = "shell"; m.userData.kind = "slab";
      // Musterhaus 06.12.2026: which slab it is, so the exposé replaces exactly the storey slabs it draws itself (exposeSzene `ersetzt`)
      m.userData.level = s.level; if (s.id !== undefined) m.userData.slabId = s.id; if (s.kehlbalkenlage) m.userData.kehlbalkenlage = true;
      t.buildingGroup.add(m);
    });

    // Attika (Brüstung) oben auf dem Dach — nur beim Flachdach
    if (dachform === "flach") {
      (model.parapets || []).forEach((p) => {
        const len = Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z); if (len < 0.05) return;
        const geo = new THREE.BoxGeometry(len, p.height, p.thickness);
        const m = new THREE.Mesh(geo, wallMat); m.castShadow = true; m.receiveShadow = true;
        const pm = wandGeometrie(p).koerperMitte; // 107-01: parapet follows the hull reference line
        m.position.set(pm.x, p.elevation + p.height / 2, pm.z);
        m.rotation.y = -Math.atan2(p.b.z - p.a.z, p.b.x - p.a.x);
        m.userData.layer = "attika"; m.userData.kind = "parapet";
        t.buildingGroup.add(m);
      });
    }

    // Globale Dachform über dem Footprint (Sattel/Walm/Pult) auf der obersten Decke
    if (dachform && dachform !== "flach") {
      // 115-06: the roof covering of the model (catalogue colour/texture); without one the old default (tile red)
      const zweiseitig = (/** @type {any} */ m) => { if (m) m.side = THREE.DoubleSide; return m; };
      const roofMat = zweiseitig(materialFuerSchluessel(huellMaterial(materialLayer, "dach"), 4)) || (renderMode
        ? new THREE.MeshStandardMaterial({ color: 0x8a5a44, roughness: 0.85, side: THREE.DoubleSide }) // Ziegelrot im Render
        : new THREE.MeshStandardMaterial({ color: 0xb05a3c, roughness: 0.85, side: THREE.DoubleSide }));
      // 107-10: roof library (shed: slope as set, see there); 108-01: eaves from globaleTraufhoehe_m (one function for 3D, IFC, section)
      const dd = globalesDach(model, dachform, dachneigung, gs);
      const roof = dd && dd.ok ? dachMesh(dd, roofMat, wallMat, giebel.profile.size > 0) : null; // 108-03: gable = the hull wall itself (profile); without profiles the triangle in the facade material
      if (roof) {
        roof.position.y += Z_FIGHT_M; // user 08.11.2026: the roof plane and the gable wall top share a plane and flicker — 1 mm up (display only)
        roof.traverse((c) => { c.userData.layer = "attika"; c.userData.kind = "globalroof"; });
        t.buildingGroup.add(roof);
      }
      // 108-13: dormers on the global roof — faces from gauben.js (front, cheeks, dormer roof), window as a dark pane on the front; an
      // overlay on the roof faces (no CSG cut). A dormer the library refuses (gable edge, front under the roof) is left out; the inspector says why.
      const wandMat = new THREE.MeshStandardMaterial({ color: renderMode ? 0xe7e2d6 : 0xd9d4c7, roughness: 0.9, side: THREE.DoubleSide });
      const glasMat = new THREE.MeshStandardMaterial({ color: 0x5b7f9a, roughness: 0.2, metalness: 0.3, side: THREE.DoubleSide });
      gaubenGezeichnet.forEach((g) => {
        const erg = gaubeBerechnen(g, model, dd, gs);
        if (!erg.ok) return;
        const grp = new THREE.Group();
        // 115-06: front, cheeks and roof of THIS dormer from the model (dormer field, model default), else the defaults above
        const gMat = { front: zweiseitig(materialFuerSchluessel(gaubeMaterial(g, "front", materialLayer), 2)) || wandMat,
          wangen: zweiseitig(materialFuerSchluessel(gaubeMaterial(g, "wangen", materialLayer), 2)) || wandMat,
          dach: zweiseitig(materialFuerSchluessel(gaubeMaterial(g, "dach", materialLayer), 2)) || roofMat };
        for (const fl of erg.flaechen) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(gaubenDreiecke({ ...erg, flaechen: [fl] }), 3));
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, String(fl.id).startsWith("dach") ? gMat.dach : fl.id === "front" ? gMat.front : gMat.wangen); // "dach-2": second roof face of a cross gable m.castShadow = true; m.receiveShadow = true;
          m.userData.layer = "attika"; m.userData.kind = "gaube"; m.userData.id = g._idx; m.userData.teil = fl.id;
          grp.add(m);
        }
        if (erg.fenster) {
          const geo = new THREE.BufferGeometry();
          // the pane 2 cm in front of the dormer front (towards the outside = away from the ridge line)
          const n = { x: erg.frontLinie[0].x - erg.grundriss[3].x, z: erg.frontLinie[0].z - erg.grundriss[3].z };
          const nl = Math.hypot(n.x, n.z) || 1;
          // 2.3: a flush dormer's window below the wall crown is glazed in the knee wall (envOeffnungenModell) — the pane starts on the crown
          const yAb = erg.fenster.kniestock ? erg.fenster.kniestock.oben_m : -Infinity;
          const pts = erg.fenster.punkte3d.map((p) => ({ x: p.x + (n.x / nl) * 0.02, y: Math.max(p.y, yAb), z: p.z + (n.z / nl) * 0.02 }));
          geo.setAttribute("position", new THREE.Float32BufferAttribute(gaubenDreiecke({ ...erg, flaechen: [{ id: "front", punkte3d: pts }] }), 3));
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, glasMat);
          m.userData.layer = "openings"; m.userData.kind = "gaube"; m.userData.id = g._idx; m.userData.teil = "fenster";
          grp.add(m);
          // Musterhaus 15.12.2026: casement posts of the pane in the dormer front (the knee-wall part gets them from its hull opening)
          const [q0, q1, , q3] = pts;
          const bl = Math.hypot(q1.x - q0.x, q1.z - q0.z) || 1, hoch = q3.y - q0.y;
          if (hoch > 0.05) for (const p of erg.fenster.teilungen_m) {
            const breit = erg.fenster.pfosten_breite_m; // Musterhaus 23.12.2026: a wide post is a piece of the dormer front
            const pf = new THREE.Mesh(new THREE.BoxGeometry(breit, hoch, 0.08), breit >= GAUBE_WANDPFOSTEN_AB_M ? gMat.front : frameMat);
            pf.position.set(q0.x + ((q1.x - q0.x) / bl) * p, q0.y + hoch / 2, q0.z + ((q1.z - q0.z) / bl) * p);
            pf.rotation.y = -Math.atan2(q1.z - q0.z, q1.x - q0.x);
            pf.userData.layer = "openings"; pf.userData.kind = "gaube"; pf.userData.id = g._idx; pf.userData.teil = "pfosten";
            grp.add(pf);
          }
          // Musterhaus 23.12.2026: separate windows get their own frame, transom and casement posts, as in the elevation and the picture
          const leiste = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ y0, /** @type {number} */ y1) => {
            if (y1 - y0 < 0.01) return;
            const m = new THREE.Mesh(new THREE.BoxGeometry(s1 - s0, y1 - y0, 0.06), frameMat), sm = (s0 + s1) / 2;
            m.position.set(q0.x + ((q1.x - q0.x) / bl) * sm, (y0 + y1) / 2, q0.z + ((q1.z - q0.z) / bl) * sm);
            m.rotation.y = -Math.atan2(q1.z - q0.z, q1.x - q0.x);
            m.userData.layer = "openings"; m.userData.kind = "gaube"; m.userData.id = g._idx; m.userData.teil = "pfosten";
            grp.add(m);
          };
          const yRiegel = Number(g.fenster?.riegel_m) > 0 ? erg.fenster.punkte3d[0].y + Number(g.fenster?.riegel_m) : null;
          for (const f of gaubenEinzelfenster(erg.fenster, g.fenster)) {
            leiste(f.u0_m, f.u0_m + 0.065, q0.y, q3.y); leiste(f.u1_m - 0.065, f.u1_m, q0.y, q3.y); leiste(f.u0_m, f.u1_m, q3.y - 0.065, q3.y);
            const yFluegel = yRiegel != null && yRiegel > q0.y ? yRiegel : q0.y;
            if (yFluegel > q0.y) leiste(f.u0_m, f.u1_m, yFluegel - 0.035, yFluegel + 0.035);
            for (const s of f.fluegel_m) leiste(s - 0.04, s + 0.04, yFluegel, q3.y);
          }
        }
        t.buildingGroup.add(grp);
      });
    }

    // W-1118-29: canopies on a hull wall — plate and brackets from vordach.js (the same box the plan, the IFC export and the
    // quantities read), an overlay in front of the wall and independent of the roof form. A canopy the library refuses (too narrow,
    // edge missing) is left out; the inspector says why.
    if (vordaecher.length) {
      const glasPlatte = new THREE.MeshStandardMaterial({ color: 0x9fc4d6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
      const stahl = new THREE.MeshStandardMaterial({ color: 0x6b7075, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
      vordaecher.forEach((v) => {
        const erg = vordachBerechnen(v, model, gs);
        if (!erg.ok) return;
        const grp = new THREE.Group();
        const quader = (/** @type {Array<{x: number, y: number, z: number}>} */ p8, /** @type {any} */ mat, /** @type {string} */ teil) => {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(quaderDreiecke(p8), 3));
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, mat); m.castShadow = teil !== "platte"; m.receiveShadow = true; // a glass plate throws no hard shadow
          m.userData.layer = "shell"; m.userData.kind = "vordach"; m.userData.id = v._idx; m.userData.teil = teil;
          grp.add(m);
        };
        quader(erg.platte, glasPlatte, "platte");
        erg.konsolen.forEach((k) => quader(k, stahl, "konsole"));
        t.buildingGroup.add(grp);
      });
    }

    applyLayerVisibility(t, layersRef.current);
    // Hülle wurde neu gebaut — Aura auf Hüllwand/Auto-Fenster wiederherstellen
    applyPickHighlight(t, selectedRef.current, multiSelRef.current);
  }, [model, giebel, envOeffnungenModell, autoOpenings, fallhoeheAn, renderMode, facadePreset, huelleErscheinung, dachform, dachneigung, customSlabs, customStairs, gaubenGezeichnet, vordaecher, gs, durchbruchLoecher, vSolidsAktuell, seoJeSchluessel, materialLayer]);

  // Kamera nur bei Modelländerung neu ausrichten (nicht bei jeder Öffnung)
  useEffect(() => {
    const t = three.current; if (!t.target) return;
    const bb = modelBBox(model);
    const span = Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ, bb.height);
    t.target.set((bb.minX + bb.maxX) / 2, bb.height / 2, (bb.minZ + bb.maxZ) / 2);
    orbit.current.radius = Math.max(35, span * 2.2);
  }, [model]);

  // ---- 115-11 (D-115-46): furniture of the interior plan in 3D, visible when walking through ----
  // Own group beside customGroup (that one is cleared on every element change); the module loads on demand so the studio
  // chunk does not grow. Bodies from exposeMoebel.js through lib/moebelSzene.js (rooms by GUID, W-1118-02).
  const moebelDaten = complexData?.moeblierung || null;
  const moebelEigene = Array.isArray(complexData?.moebel_eigene) ? complexData.moebel_eigene : null;
  useEffect(() => {
    let aktuell = true;
    const t = three.current; if (!t.scene) return undefined;
    const leer = !moebelDaten || !Object.values(moebelDaten).some((l) => Array.isArray(l) && l.length);
    (async () => {
      /** @type {any} */
      let neu = null;
      if (!leer) {
        try {
          const { moebelQuader, moebelGruppe } = await import("@designer/lib/moebelSzene.js");
          if (!aktuell) return;
          neu = moebelGruppe(moebelQuader({ moeblierung: moebelDaten, zonen: customZones, eigene: moebelEigene, geschosse: gs }));
        } catch (e) {
          console.error("Möbel in 3D fehlgeschlagen:", e);
          return;
        }
      }
      if (!aktuell) return;
      if (t.moebelGruppe) {
        const { moebelGruppeFreigeben } = await import("@designer/lib/moebelSzene.js");
        moebelGruppeFreigeben(t.moebelGruppe);
        t.moebelGruppe = null;
      }
      if (neu) { t.scene.add(neu); t.moebelGruppe = neu; applyLayerVisibility(t, layersRef.current); }
    })();
    return () => { aktuell = false; };
  }, [moebelDaten, moebelEigene, customZones, gs]);

  // ---- W-1118-11: furniture and its movement areas for the floor plan sheet (PDF / DXF) ----
  // Resolved on demand like the 3D bodies (rooms by GUID first); aktuelleGrafik reads the ref synchronously. Level of the areas =
  // the project's choice in the interior plan (complexData.bewegung_stufe, default standard).
  const nutzungVorgabe = raumNutzungFuerProjekt(project).nutzung; // finding A-8: the same default usage as the interior plan
  const bewegungStufe = complexData?.bewegung_stufe === "B" || complexData?.bewegung_stufe === "R" ? complexData.bewegung_stufe : "standard";
  useEffect(() => {
    let aktuell = true;
    const leer = !moebelDaten || !Object.values(moebelDaten).some((l) => Array.isArray(l) && l.length);
    if (leer) { blattMoebelRef.current = null; return undefined; }
    (async () => {
      try {
        const [{ moebelAufloesen }, { alleKatalogTypen, raumGuid }, { blattMoebel }] = await Promise.all([
          import("@designer/lib/exposeMoebel.js"), import("@designer/lib/moebel.js"), import("@designer/lib/moebelBewegung.js")]);
        if (!aktuell) return;
        const liste = moebelAufloesen(moebelDaten, customZones.map((/** @type {any} */ z) => ({ ...z, guid: raumGuid(z) })), alleKatalogTypen(moebelEigene || []));
        blattMoebelRef.current = { liste, stufe: bewegungStufe, vorgabe: nutzungVorgabe, blatt: blattMoebel };
        setBlattMoebelStand((n) => n + 1);
      } catch (e) {
        console.error("Möbel für den Plan fehlgeschlagen:", e);
        blattMoebelRef.current = null;
      }
    })();
    return () => { aktuell = false; };
  }, [moebelDaten, moebelEigene, customZones, bewegungStufe, nutzungVorgabe]);

  // ---- Custom-Elemente (gezeichnete Wände/Stützen) in 3D ----
  useEffect(() => {
    const t = three.current; if (!t.customGroup) return;
    t.hoverLoeschen?.(); // 106-01: see above
    while (t.customGroup.children.length) { const c = t.customGroup.children.pop(); objektFreigeben(c); }
    customWallsAmDach.forEach((w) => {
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z); if (len < 0.05) return;
      const h = wandHoehe(w, gs), elev = unterkante(w, gs);
      // 107-01: normal, thickness, offset and middle from the one derivation (bauteil/referenz.js)
      const g = wandGeometrie(w);
      const nx = g.normale.x, nz = g.normale.z;
      const comp = compositeById(w.composite);
      const total = g.dicke_m;
      const o = g.versatz_m;
      const cx = g.mitte.x, cz = g.mitte.z;
      const rotY = -Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x);
      const myWins = customWindows.filter((cw) => cw.wallIdx === w._idx);
      const meineLoecher = durchbruchLoecher.filter((l) => l.schluessel === `cw:${w._idx}`);
      // 107-09: the intersected solid replaces the wall body (the glazing below stays); today's body is the preview and the fallback
      // a wall with a roof profile (attic) is drawn from the profile; the intersected solids would be the fallback preview only
      const vs = w.profil ? null : seoSolid(`cw:${w._idx}`) || (comp ? vSolidsAktuell?.waende.get(`cw:${w._idx}`) : null); // 107-10: a wall cut under a roof first
      if (vs?.geometrie) {
        const zugewiesen = materialFuerSchluessel(w.erscheinung, len);
        const m = zugewiesen
          ? solidMesh(vs, null, zugewiesen)
          : comp ? solidMesh(vs, comp) : solidMesh(vs, null, new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 }));
        m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
        if (!comp) m.userData.eigenesMaterial = true; // review 107-12: one own material (a wall without build-up = one core layer)
        strukturVorbereiten(m, w, tragendVon(w), strukturRef.current); // 107-12
        t.customGroup.add(m);
      }
      if (myWins.length || meineLoecher.length) {
        // Wand mit echten Öffnungen (einschichtig dargestellt) + Verglasung/Türblatt je Öffnung
        // 107-04: sizes of the record (own width/height/sill first), plus the executed penetrations of the openings planning in this wall
        const ops = [...myWins.map((cw) => { const ty = masseAmWand(cw, w, elev); return { u: cw.u, sill: ty.sill, width: ty.w, height: ty.h }; }),
          ...meineLoecher.map((l) => ({ u: l.u, sill: l.sill, width: l.width, height: l.height, rund: l.rund }))];
        if (vs?.geometrie) { /* 107-09: body from the solid above */ } else if (comp) {
          // Loch durch jede Schicht schneiden (mehrschichtig + Öffnung) — 107-04: one function for drawn and hull walls
          // 107-02: elevation = lower edge (storey + offset); a drawn wall has none stored
          buildSchichtWand({ ...w, height: h, elevation: elev }, comp, ops, materialFuerSchluessel(w.erscheinung, len)).forEach((m) => {
            m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
            strukturVorbereiten(m, w, tragendVon(w), strukturRef.current); // review 107-12
            t.customGroup.add(m);
          });
        } else {
          const wallMat = materialFuerSchluessel(w.erscheinung, len) || new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 });
          const m = buildWallMeshWithHoles({ ...w, height: h, elevation: elev }, wallMat, ops, total);
          m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
          m.userData.eigenesMaterial = true; strukturVorbereiten(m, w, tragendVon(w), strukturRef.current); // review 107-12
          t.customGroup.add(m);
        }
        const glassStd = new THREE.MeshStandardMaterial({ color: 0x7fb6d6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });
        const frameStd = new THREE.MeshStandardMaterial({ color: 0x3b4654, roughness: 0.6 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.7 });
        myWins.forEach((cw) => {
          if (istOeffnungOhneFuellung(cw)) return; // 107-04: an opening without a filling is only the hole
          const ty0 = typAmWand(cw, w, elev);
          const ty = { ...ty0, riegel_m: festverglasungUnten(cw, ty0, fallhoeheAn(w, oeffnungMitte_m(cw.u, ty0.w, len), ty0.w, elev))?.riegel_m ?? null }; // 124-10 × 108-10b
          const glassMat = materialFuerSchluessel(cw.glas, ty.w, true) || glassStd;
          const frameMat = materialFuerSchluessel(cw.rahmen, ty.w) || frameStd;
          const g = buildGlazing(ty, oeffnungMitte_m(cw.u, ty.w, len), glassMat, frameMat, cw.kind, leafMat); // position kept in the wall like the hole and the IFC
          g.position.set(w.a.x + nx * o, elev, w.a.z + nz * o);
          g.rotation.y = rotY;
          g.traverse((c) => { if (c.isMesh) { c.userData.layer = "openings"; c.userData.kind = cw.kind; c.userData.id = cw._idx; } });
          t.customGroup.add(g);
        });
      } else if (vs?.geometrie) {
        // 107-09: body from the solid above
      } else if (w.profil) {
        // attic wall cut at the roof: the profile polygon (per layer with a build-up, else one body) — same builders as the hull
        const meshes = comp ? buildSchichtWand({ ...w, height: h, elevation: elev }, comp, [], materialFuerSchluessel(w.erscheinung, len))
          : [buildWallMeshWithHoles({ ...w, height: h, elevation: elev }, materialFuerSchluessel(w.erscheinung, len) || new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 }), [], total)];
        meshes.forEach((m) => {
          m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
          if (!comp) m.userData.eigenesMaterial = true;
          strukturVorbereiten(m, w, tragendVon(w), strukturRef.current);
          t.customGroup.add(m);
        });
      } else if (comp) {
        // Schichten von außen (+n) nach innen stapeln
        let cur = o + total / 2;
        comp.skins.forEach((sk, si) => {
          const tk = sk.thickness / 1000; const mid = cur - tk / 2;
          const aussen = si === 0 ? materialFuerSchluessel(w.erscheinung, len) : null;
          const mat = aussen || new THREE.MeshStandardMaterial({ color: new THREE.Color(sk.color), roughness: 0.9 });
          const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, Math.max(0.005, tk)), mat);
          m.castShadow = true; m.receiveShadow = true;
          m.position.set(cx + nx * mid, elev + h / 2, cz + nz * mid);
          m.rotation.y = rotY;
          m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
          m.userData.schicht = si; m.userData.eigenesMaterial = true; strukturVorbereiten(m, w, tragendVon(w), strukturRef.current); // review 107-12
          t.customGroup.add(m);
          cur -= tk;
        });
      } else {
        const mat = materialFuerSchluessel(w.erscheinung, len) || new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, total), mat);
        m.castShadow = true; m.receiveShadow = true;
        m.position.set(cx + nx * o, elev + h / 2, cz + nz * o);
        m.rotation.y = rotY;
        m.userData.layer = "walls"; m.userData.kind = "wall"; m.userData.id = w._idx;
        m.userData.eigenesMaterial = true; strukturVorbereiten(m, w, tragendVon(w), strukturRef.current); // review 107-12: a plain wall = one core layer
        t.customGroup.add(m);
      }
    });
    // Eckfüller (Wand-Cleanup an Berührungspunkten) — 107-01: sits on the body corner, not on the line end
    // 107-09: with the switch the corners of walls drawn from their solid are closed by it — no filler there. Review 107-09: only walls
    // whose solid is really drawn; while it is computed or after a failed comparison the layer boxes come back and keep their filler
    // 29.11.2026: fillers of the attic are cut at the global roof like the walls they close (giebel.js eckfuellerAmDach)
    eckfuellerAmDach(eckfueller(vSolidsAktuell ? customWalls.filter((w) => !vSolidsAktuell.waende.get(`cw:${w._idx}`)?.geometrie) : customWalls, undefined, gs), globalDach, Math.max(0, storeys - 1)).forEach((f) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(f.dicke_m, f.hoehe_m, f.dicke_m), mat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(f.x, f.unterkante_m + f.hoehe_m / 2, f.z);
      m.userData.layer = "walls"; m.userData.kind = "wall";
      t.customGroup.add(m);
    });
    customColumns.forEach((c) => {
      const elev = unterkante(c, gs), s = c.size || 0.4, hc = stuetzenHoehe(c, gs);
      const mat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(s, hc, s), mat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(c.x, elev + hc / 2, c.z);
      m.userData.layer = "columns"; m.userData.kind = "column"; m.userData.id = c._idx;
      t.customGroup.add(m);
    });
    // W-1118-07: the chimney shaft from its lowest storey to above the roof (one box; the flue is shown in plan and section). The
    // exposé picture draws its own head over a gable roof and hides this box there (exposeSzene `ersetzt`, kind "kamin").
    if (kaminEl) {
      const hk = kaminEl.oberkante_m - kaminEl.unterkante_m;
      const m = new THREE.Mesh(new THREE.BoxGeometry(kaminEl.b_m, hk, kaminEl.t_m), new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.9 }));
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(kaminEl.x, kaminEl.unterkante_m + hk / 2, kaminEl.z);
      m.userData.layer = "walls"; m.userData.kind = "kamin";
      t.customGroup.add(m);
    }
    // W-1118-24: light wells — the U-shaped walls and the floor plate as extruded rings (model ring x/z → shape (x, −z), rotated up),
    // the grating as a thin dark plate at the top (on the terrain)
    for (const ls of lichtschaechte) {
      const prisma = (/** @type {Array<{x: number, z: number}>} */ ring, /** @type {number} */ unten_m, /** @type {number} */ hoehe_m, /** @type {any} */ mat, /** @type {string} */ teil) => {
        const form = new THREE.Shape(ring.map((q) => new THREE.Vector2(q.x, -q.z)));
        const geo = new THREE.ExtrudeGeometry(form, { depth: Math.max(0.005, hoehe_m), bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, mat);
        m.position.y = unten_m;
        m.castShadow = true; m.receiveShadow = true;
        m.userData.layer = "openings"; m.userData.kind = "lichtschacht"; m.userData.teil = teil;
        t.customGroup.add(m);
      };
      const ring = lichtschachtGrundriss3d(ls);
      const beton = new THREE.MeshStandardMaterial({ color: 0xb8b2a7, roughness: 0.95 });
      prisma(ring.koerper, ls.boden_m - ls.wand_m, ls.oben_m - ls.boden_m + ls.wand_m, beton, "wand");
      prisma(ring.innen, ls.boden_m - ls.wand_m, ls.wand_m, beton, "boden");
      prisma(ring.innen, ls.oben_m - 0.03, 0.03, new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.6, metalness: 0.5, transparent: true, opacity: 0.8 }), "rost");
    }
    // Decken (gezeichnete Slabs) — Polygon extrudiert, 107-02: Dicke/Bezug aus dicke_m/bezug (Standard 0,22 m, Oberkante = Geschossdecke)
    customSlabs.forEach((s) => {
      if (!s.points || s.points.length < 3) return;
      const shape = new THREE.Shape();
      s.points.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
      shape.closePath();
      // 107-04: holes of the slab (`oeffnungen: [{points}]`, plan polygon in m), non-destructive like the wall holes (Shape.holes, no CSG)
      (Array.isArray(s.oeffnungen) ? s.oeffnungen : []).forEach((loch) => {
        if (!Array.isArray(loch?.points) || loch.points.length < 3) return;
        const path = new THREE.Path();
        loch.points.forEach((p, i) => (i ? path.lineTo(p.x, -p.z) : path.moveTo(p.x, -p.z)));
        path.closePath();
        shape.holes.push(path);
      });
      const lage = deckenLage(s, gs, "decke");
      const mat = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.85 });
      // 107-09: a slab with a build-up shortened by the wall cores (solid of solidAbleitung.deckenSolid) once its comparison passed
      const ds = vSolidsAktuell?.decken.get(`decke:${s._idx}`);
      let m;
      if (ds?.geometrie) {
        m = new THREE.Mesh(ds.geometrie.clone(), mat); m.castShadow = true; m.receiveShadow = true;
        m.position.set(ds.platzierung.ursprung.x, ds.platzierung.ursprung.y, ds.platzierung.ursprung.z);
      } else {
        const geo = new THREE.ExtrudeGeometry(shape, { depth: lage.dicke_m, bevelEnabled: false });
        m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
        m.rotation.x = -Math.PI / 2; m.position.y = lage.unterkante_m;
      }
      m.userData.layer = "shell"; m.userData.kind = "cslab"; m.userData.id = s._idx;
      t.customGroup.add(m);
    });
    // 108-06: stairs — one box per tread (treppeKoerper: tread width × depth, massive down to the flight plate [ASSUMED]), placed along the
    // direction of ascent from the antritt on the floor of `level`; picked as one element (kind "stair")
    const stairMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a7, roughness: 0.8 });
    const gelMat = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.5, metalness: 0.4 });
    // Musterhaus 06.12.2026 evening: railing parts per look — steel (before), stainless steel, wood-look handrail (treppeGelaender.handlaufMaterial)
    /** @type {Record<"stahl"|"edelstahl"|"holz", THREE.Material>} */
    const gelMats = { stahl: gelMat, edelstahl: new THREE.MeshStandardMaterial({ color: 0xc3c7c9, roughness: 0.3, metalness: 0.85 }), holz: new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.6 }) };
    const glasMat = new THREE.MeshStandardMaterial({ color: 0xbfdbfe, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    // 115-13 part 2: a thin bar from a to b (three.js world points), `d` m thick — handrail pieces and infill bars of the railing
    // Musterhaus 06.12.2026: `rund` = a round tube of diameter d (handrail tube), `quer` = depth of a flat bar (d = its thickness) turned so
    // its depth lies along the plan direction `quer` (a unit {x, z}); every railing part carries userData.teil "gelaender" so the exposé
    // gives it metal instead of the concrete of the treads, and userData.gelMat (its look key "stahl" | "edelstahl" | "holz", evening)
    const stab = (/** @type {THREE.Vector3} */ a, /** @type {THREE.Vector3} */ b, /** @type {number} */ d, /** @type {"stahl"|"edelstahl"|"holz"} */ art, /** @type {number} */ idx, /** @type {{rund?: boolean, quer?: {x: number, z: number}, tiefe?: number}} */ opt = {}) => {
      const l = a.distanceTo(b); if (l < 1e-4) return;
      const geo = opt.rund ? new THREE.CylinderGeometry(d / 2, d / 2, l, 16) : new THREE.BoxGeometry(d, l, opt.quer ? Number(opt.tiefe) || d : d);
      const m = new THREE.Mesh(geo, gelMats[art] || gelMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      // a vertical flat bar: turn its depth (local z) into the railing direction
      if (opt.quer && Math.abs(b.x - a.x) + Math.abs(b.z - a.z) < 1e-6) m.rotation.y = Math.atan2(opt.quer.x, opt.quer.z);
      m.castShadow = true;
      m.userData.layer = "walls"; m.userData.kind = "stair"; m.userData.id = idx; m.userData.teil = "gelaender"; m.userData.gelMat = art;
      t.customGroup.add(m);
    };
    customStairs.forEach((st) => {
      if (!st?.start) return;
      const lvl = Math.round(Number(st.level) || 0);
      // 124-39 (B-115-13-2): the stair stands on the top of the slab below (treppeRegeln.treppenBezug), no longer 0.25 m deep in it
      const y0 = treppenBezug(model, lvl, gs).boden_m;
      // 115-13 part 2: railing (treppeGelaender.js) of every type — handrail gelaenderHoehe() above the nosing line, bars or a glass panel
      const ergAlle = treppeErgebnis(st, geschosshoehe(lvl, gs));
      const V = (/** @type {{x: number, z: number, h: number}} */ p, /** @type {number} */ dh) => new THREE.Vector3(p.x, y0 + p.h + dh, p.z);
      // handrail look of the record; the metal of posts, bars and brackets (flat steel too — review 06.12.2026, finding 2): stainless next
      // to a wood or stainless handrail, else steel
      const hm = handlaufMaterial(st), metall = hm === "stahl" ? "stahl" : "edelstahl";
      for (const g of gelaenderLinien(st, ergAlle)) {
        const fl = g.fuellung === "flachstahl", rs = g.fuellung === "rundstab", rohr = fl || rs || hm === "holz";
        // Musterhaus 08.12.2026: side-mounted (treppeGelaender gelaenderBefestigung "seitlich") — the infill hangs down beside the flight to a
        // lower rail SEITLICH_UNTERGURT_M below the nosing line, flat steel posts with a plate on the side face of the flight carry it
        const seitlich = g.befestigung === "seitlich", unten = seitlich ? -SEITLICH_UNTERGURT_M : 0;
        for (let i = 0; i < g.punkte.length - 1; i += 1) {
          const p = g.punkte[i], q = g.punkte[i + 1];
          // round handrail tube for flat steel, round stainless bars and every wood handrail; else a 45 mm square rail
          stab(V(p, g.hoehe_m), V(q, g.hoehe_m), rohr ? HANDLAUF_ROHR_M : 0.045, hm, st._idx, { rund: rohr });
          if (fl) {
            // flat bars between the corners of this segment, their depth ACROSS the segment (the plan normal), so a person facing the
            // railing sees the 10 mm edge — slender (06.12.2026: depth along the segment showed the 40 mm face and looked heavy)
            const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, quer = { x: -(q.z - p.z) / l, z: (q.x - p.x) / l };
            for (const sp of gelaenderStaebe({ ...g, punkte: [p, q] })) stab(V(sp, unten), V(sp, g.hoehe_m - HANDLAUF_ROHR_M / 2), FLACHSTAHL_M.dicke, metall, st._idx, { quer, tiefe: FLACHSTAHL_M.tiefe });
          }
          if (g.fuellung === "glas") {
            const geo = new THREE.BufferGeometry();
            const pts = [V(p, seitlich ? unten : 0.05), V(q, seitlich ? unten : 0.05), V(q, g.hoehe_m - 0.05), V(p, g.hoehe_m - 0.05)];
            geo.setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]]); geo.computeVertexNormals();
            const m = new THREE.Mesh(geo, glasMat); m.userData.layer = "walls"; m.userData.kind = "stair"; m.userData.id = st._idx;
            t.customGroup.add(m);
          }
        }
        // round stainless bars up to the underside of the handrail tube (evening, Musterhaus "Geländer aus Edelstahl rund")
        if (rs) for (const p of gelaenderStaebe(g)) stab(V(p, unten), V(p, g.hoehe_m - HANDLAUF_ROHR_M / 2), RUNDSTAB_M, "edelstahl", st._idx, { rund: true });
        else if (!fl) for (const p of gelaenderStaebe(g)) stab(V(p, unten), V(p, g.hoehe_m), STAB_M, metall, st._idx);
        if (seitlich) {
          // lower rail along the line (the bars end on it) — round with round bars, else square
          if (g.fuellung !== "keine" && g.fuellung !== "glas") {
            for (let i = 0; i < g.punkte.length - 1; i += 1) stab(V(g.punkte[i], unten), V(g.punkte[i + 1], unten), 0.02, rs ? "edelstahl" : metall, st._idx, { rund: rs });
          }
          // flat steel posts (12 × 50 mm, the depth across the railing plane) from below the plate up to the handrail, each with one plate
          // on the side face of the flight — as few as possible, at most 1.20 m apart (gelaenderPfosten)
          for (const pf of gelaenderPfosten(g, ergAlle)) {
            const yPl = -PLATTE_MITTE_UNTER_M, n = { x: pf.nx, z: pf.nz };
            stab(V(pf, yPl - PFOSTEN_PLATTE_M.hoehe / 2), V(pf, g.hoehe_m - HANDLAUF_ROHR_M / 2), PFOSTEN_FLACHSTAHL_M.dicke, rs ? "edelstahl" : metall, st._idx, { quer: n, tiefe: PFOSTEN_FLACHSTAHL_M.tiefe });
            // plate: in the plane of the flight edge (SEITLICH_ABSTAND_M from the railing plane towards the flight), local z = towards the flight
            const pl = new THREE.Mesh(new THREE.BoxGeometry(PFOSTEN_PLATTE_M.breite, PFOSTEN_PLATTE_M.hoehe, PFOSTEN_PLATTE_M.dicke), gelMats[rs ? "edelstahl" : metall] || gelMat);
            const a = SEITLICH_ABSTAND_M - PFOSTEN_PLATTE_M.dicke / 2;
            pl.position.copy(V({ x: pf.x + n.x * a, z: pf.z + n.z * a, h: pf.h }, yPl));
            pl.rotation.y = Math.atan2(n.x, n.z);
            pl.castShadow = true;
            pl.userData.layer = "walls"; pl.userData.kind = "stair"; pl.userData.id = st._idx; pl.userData.teil = "gelaender"; pl.userData.gelMat = rs ? "edelstahl" : metall;
            t.customGroup.add(pl);
          }
        } else {
          // end posts down to the nosing line, also without infill (flat steel: a 40 × 10 mm flat post; round bars: a round stainless post)
          for (const p of [g.punkte[0], g.punkte[g.punkte.length - 1]]) {
            if (rs) stab(V(p, 0), V(p, g.hoehe_m - HANDLAUF_ROHR_M / 2), RUNDPFOSTEN_M, "edelstahl", st._idx, { rund: true });
            else stab(V(p, 0), V(p, g.hoehe_m), fl ? FLACHSTAHL_M.dicke * 1.5 : 0.04, metall, st._idx, fl ? { quer: { x: 1, z: 0 }, tiefe: FLACHSTAHL_M.tiefe } : {});
          }
        }
      }
      // Musterhaus 06.12.2026: wall handrails (treppeGelaender.wandHandlaufLinien) — round tube on short round brackets to the wall
      for (const w of wandHandlaufLinien(st, ergAlle)) {
        for (let i = 0; i < w.punkte.length - 1; i += 1) stab(V(w.punkte[i], w.hoehe_m), V(w.punkte[i + 1], w.hoehe_m), HANDLAUF_ROHR_M, hm, st._idx, { rund: true });
        for (const h of w.halter) {
          const a = V(h, w.hoehe_m - HANDLAUF_ROHR_M / 2), l = GELAENDER_EINZUG_M + HANDLAUF_WANDABSTAND_M;
          // bracket: down from the tube, then horizontally to the wall
          const knie = a.clone().add(new THREE.Vector3(0, -0.06, 0));
          stab(a, knie, 0.014, metall, st._idx, { rund: true });
          stab(knie, knie.clone().add(new THREE.Vector3(h.nx * l, 0, h.nz * l)), 0.014, metall, st._idx, { rund: true });
        }
      }
      // 115-13: two-flight stair — treads of both flights and the landing plate as prisms over their plan rings (treppeUKoerper, m);
      // 115-13 part 2: the winder stair the same way (treppeWKoerper)
      // Every stair body is one closed solid (treppenKoerperGeo): group 0 = walking surface, 1 = underside and sides. The studio draws
      // it with the one stairMat (groups unused, selection tint intact); the exposé tiles the top and plasters the rest (exposeBild).
      // 05.12.2026: a tread with a sloped soffit (unten_ring_m, m per ring corner) keeps the flight's underside one smooth plane.
      // Review 06.12.2026: landing, winder and straight treads the same way (before: extrusions/boxes, concrete in the exposé).
      // 06.12.2026 evening: `vorne` = riser edges of the ring (tiled like the tread in the exposé)
      const koerper = (/** @type {Array<{x: number, z: number}>} */ ring, /** @type {number[]|number} */ unten, /** @type {number} */ oben, /** @type {string} */ teil, /** @type {number[]} */ vorne = []) => {
        const geo = treppenKoerperGeo(ring, Array.isArray(unten) ? unten.map((u) => y0 + u) : y0 + unten, y0 + oben, vorne);
        if (!geo) return;
        const m = new THREE.Mesh(geo, stairMat);
        m.castShadow = true; m.receiveShadow = true;
        m.userData.layer = "walls"; m.userData.kind = "stair"; m.userData.teil = teil; m.userData.id = st._idx;
        t.customGroup.add(m);
      };
      if (istUTreppe(st) || istWTreppe(st)) {
        treppePrismen(st, ergAlle).forEach((/** @type {any} */ k) => {
          const unten = Array.isArray(k.unten_ring_m) && k.unten_ring_m.length === k.ring.length ? k.unten_ring_m : k.unten_m;
          koerper(k.ring, unten, k.oben_m, k.teil || "stufe", k.vorne);
        });
        return;
      }
      const erg = treppeBerechnen(st, geschosshoehe(lvl, gs));
      const b = Math.max(0.1, Number(st.breite_m) || 1);
      const qx = -erg.richtung.z, qz = erg.richtung.x; // plan direction across the flight
      const P = (/** @type {number} */ d, /** @type {number} */ q) => ({ x: st.start.x + erg.richtung.x * d + qx * q, z: st.start.z + erg.richtung.z * d + qz * q });
      treppeKoerper(erg).forEach((k) => {
        koerper([P(k.d0_m, -b / 2), P(k.d1_m, -b / 2), P(k.d1_m, b / 2), P(k.d0_m, b / 2)], k.unten_m, k.oben_m, "lauf", [3]);
      });
    });
    // Dächer (Satteldach über Polygon-BBox)
    customRoofs.forEach((rf) => {
      if (!rf.points || rf.points.length < 3) return;
      const mat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9, side: THREE.DoubleSide });
      // 107-02: eaves = elevation of level + 1 (+ bezug/dicke_m of the roof plate), ridge rise from firsthoehe_m / neigung_grad
      // A slope of 0° (or rise 0) is a FLAT roof, as the data sheet and the IFC say: no `|| 2.5` fallback any more (dachFirsthoehe_m already
      // defaults to 2.5 m when the roof has no field at all) — a flat roof is drawn as a plate of the roof thickness, not as a gable.
      // 107-10: form from the optional field `form` (absent = the gable drawn since phase 14), faces from the roof library
      const lage = deckenLage(rf, gs, "dach"), { dach: rdach, anstieg_m: rise } = dachVonDachelement(rf);
      const dd = rdach.form !== "flach" && rise > 0.005 ? dachBerechnen(rf.points, rdach, { traufhoehe_m: lage.unterkante_m, anstieg_m: rise }) : null;
      let m;
      if (dd && dd.ok) m = dachMesh(dd, mat);
      else {
        const shape = new THREE.Shape();
        rf.points.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
        shape.closePath();
        m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: lage.dicke_m, bevelEnabled: false }), mat);
        m.rotation.x = -Math.PI / 2; m.position.y = lage.unterkante_m;
        m.castShadow = true; m.receiveShadow = true;
      }
      m.userData.layer = "attika"; m.userData.kind = "croof"; m.userData.id = rf._idx;
      t.customGroup.add(m);
    });
    // Räume/Zonen als Bodenfläche (dünne Extrusion) je Geschoss
    customZones.forEach((z) => {
      if (!z.points || z.points.length < 3) return;
      const shape = new THREE.Shape();
      z.points.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
      const belag = bodenBelag(z.belag);
      const xs = z.points.map((p) => p.x), zs = z.points.map((p) => p.z);
      const breite = Math.max(...xs) - Math.min(...xs);
      // ExtrudeGeometry writes the cap UV in shape metres, not 0–1. The repeat is one catalogue span.
      const mat = (belag?.sicht && materialFuerSchluessel(belag.sicht.schluessel, breite, false, "meter"))
        || new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.9, transparent: true, opacity: 0.35 });
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
      m.rotation.x = -Math.PI / 2; m.position.y = unterkante(z, gs) + 0.04;
      m.userData.layer = "zones"; m.userData.kind = "zone"; m.userData.id = z._idx;
      t.customGroup.add(m);
    });
    // 107-04: planned penetrations (not yet executed) as translucent boxes / cylinders at their place; not pickable (they sit in the wall surface)
    durchbruchVormerkungen.forEach((v) => {
      const geo = v.rund ? new THREE.CylinderGeometry(v.b / 2, v.b / 2, v.tiefe, 24) : new THREE.BoxGeometry(v.b, v.h, v.tiefe);
      if (v.rund) geo.rotateX(Math.PI / 2); // cylinder axis across the wall
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8, transparent: true, opacity: 0.45 }));
      m.position.set(v.x, v.y, v.z); m.rotation.y = -v.ang;
      m.raycast = () => {};
      m.userData.layer = "openings"; m.userData.kind = "durchbruch"; m.userData.id = v.nr;
      t.customGroup.add(m);
    });
    // 97-04b: in 3D, walls and columns with a decided status take its colour (one table:
    // Bestand grey, Neubau red, Abbruch yellow); elements without status keep their material.
    // Selection still highlights through the emissive channel.
    // 55-01: also store regelWerte (darstellungsWerte) so applyBrille3d can evaluate graphic rules in 3D.
    t.customGroup.children.forEach((m) => {
      const art = m.userData?.kind;
      const el = art === "wall" ? customWalls.find((w) => w._idx === m.userData.id)
        : art === "column" ? customColumns.find((c) => c._idx === m.userData.id)
        // 261110-vf2: drawn slabs, roofs and stairs carry their status too, so the lens of the 3D view can hide or fade them
        : art === "cslab" ? customSlabs.find((c) => c._idx === m.userData.id)
        : art === "croof" ? customRoofs.find((c) => c._idx === m.userData.id)
        : art === "stair" ? customStairs.find((c) => c._idx === m.userData.id) : null;
      const st = el?.status;
      // An assigned appearance stays visible. Status colour remains the view for
      // elements that have no catalogue surface (today's behaviour) — walls and columns only, as before.
      if ((art === "wall" || art === "column") && (st === "bestand" || st === "abbruch" || st === "neubau" || st === "temporaer") && m.material?.color && !el?.erscheinung) {
        m.material.color.set(statusFarbe(st));
        m.userData.status = st;
      } else if (st) m.userData.status = st;
      if (el) {
        const artKey = art === "column" ? "stuetze" : art === "cslab" || art === "croof" ? "decke" : "wand";
        m.userData.regelWerte = darstellungsWerte(el, artKey, { status: st ?? el.status ?? null, tragend: m.userData?.tragend ?? tragendVon(el, artKey) });
      }
    });
    // Hull walls: one status from the attribute layer (same source as the 3D lens effect below)
    const huelleSt = attributeVon(attributLayer, "hull-wall")?.status ?? null;
    t.buildingGroup?.children.forEach((m) => {
      if (m.userData?.regelWerte) return;
      const st = m.userData?.status ?? huelleSt;
      m.userData.regelWerte = {
        status: st ?? null,
        tragend: m.userData?.tragend !== false,
        feuerwiderstand: m.userData?.feuerwiderstand ?? null,
        bauteil_typ: m.userData?.bauteil_typ ?? null,
        material: m.userData?.material ?? null,
        schallschutz_rw_db: null,
        u_wert: null,
      };
    });
    applyLayerVisibility(t, layersRef.current);
    applyPickHighlight(t, selectedRef.current, multiSelRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customWalls, customWallsAmDach, customColumns, customWindows, customZones, customSlabs, customRoofs, customStairs, storeyHeight, gs, aufbautenKey, model, fallhoeheAn, durchbruchLoecher, durchbruchVormerkungen, vSolidsAktuell, seoJeSchluessel, globalDach, storeys, kaminEl, lichtschaechte]);

  // 261110-vf3: the section of the 3D view. The plane comes from kind, position and side over the model box (footprint ×
  // total height, m); "off" parks it far away. Storeys below ground are outside that box [ASSUMED: the box starts at
  // ±0.00 as modelBBox gives it] — the slider then does not reach them.
  useEffect(() => {
    const t = three.current;
    if (!t.schnittPlane) return;
    const b = modelBBox(model);
    const e = schnittEbene(schnitt3d, { min: [b.minX, 0, b.minZ], max: [b.maxX, b.height, b.maxZ] });
    if (e) { t.schnittPlane.normal.set(e.normale[0], e.normale[1], e.normale[2]); t.schnittPlane.constant = e.konstante; }
    else { t.schnittPlane.normal.set(0, -1, 0); t.schnittPlane.constant = 1e7; }
    t.schnittAktiv = !!e;
    t.schnittStand = e ? { ...schnitt3d, normale: e.normale, konstante: e.konstante } : { ...schnitt3d, normale: null, konstante: null };
  }, [schnitt3d, model]);

  // 261110-vf2 / 55-01: the lens of the 3D view + graphic rules (same list as plan when "Grafische Regeln" is on).
  const brille3dId = brillen["3d"] || STANDARD_BRILLE;
  const huelleStatus3d = attributeVon(attributLayer, "hull-wall")?.status ?? null;
  useEffect(() => {
    const t = three.current;
    if (!t.scene) return;
    t.brille3d = { brille: brilleVon(brille3dId), huelleStatus: huelleStatus3d, regeln: ansichtRegeln };
    applyLayerVisibility(t, layersRef.current);
    applyPickHighlight(t, selectedRef.current, multiSelRef.current);
  }, [brille3dId, huelleStatus3d, ansichtRegeln]);

  // 23.12.2026: the cost lens ("Kosten-Brille"). It is no status lens: the chooser entry "Kosten" leaves the input lens in place
  // (brilleVon falls back to it, everything stays visible) and lays the amounts on top — layers that are off stay off, a mesh a
  // graphic rule painted keeps the rule's look. kosten.szene changes with the amounts and the switches of the legend only.
  const kosten = useKostenBrille({ aktiv: view === "3d" && brille3dId === KOSTEN_BRILLE.id, projektId: projectId, modell: model });
  const kostenSzene = kosten.szene;
  useEffect(() => {
    const t = three.current;
    if (!t.scene) return;
    kostenZuruecknehmen(t);
    if (t.kosten3d && t.kosten3d !== kostenSzene) kostenAufraeumen(t.kosten3d);
    t.kosten3d = kostenSzene || undefined;
    applyLayerVisibility(t, layersRef.current);
    applyPickHighlight(t, selectedRef.current, multiSelRef.current);
  }, [kostenSzene]);
  useEffect(() => () => kostenAufraeumen(three.current.kosten3d), []); // leaving the studio: the tiles of the pattern go

  // Plan 2030 A4: construction state at a date — the bar computes the visible elements, the scene hides the rest.
  const bauzustandElemente = useMemo(() => (bauzustandOffen
    ? elementeAusPlan({ model, regelOeffnungen: autoOpenings, dachform, envOpenings, customWalls, customColumns, customSlabs, customRoofs, customWindows, customStairs },
      (q, el) => bauteilGuid(projectId || null, q, el)) : []),
  [bauzustandOffen, model, autoOpenings, dachform, envOpenings, customWalls, customColumns, customSlabs, customRoofs, customWindows, customStairs, projectId]);
  const bauzustandListen = useRef(/** @type {Record<string, any[]>} */ ({}));
  bauzustandListen.current = { envOpenings, customWalls, customColumns, customSlabs, customRoofs, customWindows, customStairs };
  const bauzustandGuid = useCallback((/** @type {string} */ q, /** @type {any} */ id) =>
    bauteilGuid(projectId || null, q, (bauzustandListen.current[q] || []).find((e) => e._idx === id) || { _idx: id }), [projectId]);
  const bauzustandSetzen = useCallback((/** @type {Set<string>|null} */ sichtbar) => {
    const t = three.current;
    t.bauzustand = sichtbar ? { sichtbar, guidVon: bauzustandGuid } : null;
    if (t.scene) applyLayerVisibility(t, layersRef.current);
  }, [bauzustandGuid]);

  // 3D-Auswahl hervorheben (Aura: emissive + pulsierende Kontur, inkl. Mehrfachauswahl)
  useEffect(() => { applyPickHighlight(three.current, selected, multiSel); }, [selected, multiSel]);
  // 106-03: the element group was rebuilt above - draw the previews of open proposals again (before the next frame)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { vorschauAlleNeu(); }, [customWalls, customColumns, customWindows, customZones, customSlabs, customRoofs, customStairs, gauben, vordaecher, storeyHeight, gs, view]);

  // Räume in die gemeinsame Quelle spiegeln (Massing-Studio zeigt sie dann mit an).
  // KD-18: NICHT unkonditional überschreiben. Der Store enthält auch die Zonen des
  // Wohnungsplaners (Marker „ ·W", siehe apartments.js) und der Wohnungs-Werkstatt
  // (Marker „ ·WT", siehe tesselierung.js, Phase 61) — die bleiben erhalten und
  // werden mit den eigenen Zonen zusammengeführt. Vorher wären sie nach einem
  // Wechsel in den BIM-Reiter still verworfen (beim Mount ist customZones leer).
  useEffect(() => {
    // Solange das Modell noch lädt, ist customZones leer — dann nicht spiegeln,
    // sonst verschwinden die eigenen Zonen kurz aus dem Store.
    if (loadingRef.current && !customZones.length) return;
    // Phase 43: id = the record's _idx; W-1118-02: guid = its stored GUID (the furniture key; same mapping as useBimModelSync). A room
    // drawn in this session gets it with the next save (the save effect writes the pinned GUIDs back, review R-W111802-1).
    const eigene = customZones.map((z) => ({ points: z.points, level: z.level, name: z.name, id: z._idx, guid: z.guid }));
    const fremde = (buildingProgram.get().zones || []).filter((z) => istGeneriert(z) || istWerkstattZone(z));
    const naechste = [...eigene, ...fremde];
    // Store nur schreiben, wenn sich wirklich etwas ändert (kein Ping-Pong).
    const alt = buildingProgram.get().zones || [];
    if (JSON.stringify(alt) === JSON.stringify(naechste)) return;
    bp.set({ zones: naechste });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customZones]);

  // Callbacks aus den 3D-Maus-Handlern (links = wählen, rechts = Kontextmenü)
  three.current.cb = {
    // 261110-mzl: double click on the wheel = whole model (Archicad "Optimieren"), called by kameraSteuerung
    ganzesModell: () => resetViewAll(),
    select: (hit) => {
      setCtxMenu(null);
      if (hit && hit.kind === "wall") setSelected({ type: "wall", index: hit.id });
      else if (hit && hit.kind === "column") setSelected({ type: "column", index: hit.id });
      else if (hit && (hit.kind === "window" || hit.kind === "door") && hit.id != null) setSelected({ type: "opening", index: hit.id, scope: hit.scope || "custom" });
      else if (hit && hit.kind === "zone" && hit.id != null) setSelected({ type: "zone", index: hit.id });
      else if (hit && hit.kind === "cslab" && hit.id != null) setSelected({ type: "slab", index: hit.id });
      else if (hit && hit.kind === "croof" && hit.id != null) setSelected({ type: "roof", index: hit.id });
      else if (hit && hit.kind === "stair" && hit.id != null) setSelected({ type: "stair", index: hit.id }); // 108-06
      else if (hit && hit.kind === "gaube" && hit.id != null) setSelected({ type: "gaube", index: hit.id }); // 108-13
      else if (hit && hit.kind === "vordach" && hit.id != null) setSelected({ type: "vordach", index: hit.id }); // W-1118-29
      else if (hit && hit.kind === "wallShell") setSelected({ type: "hullwall", level: hit.level ?? 0, edge: hit.edge ?? 0 });
      else if (hit && (hit.kind === "window" || hit.kind === "door") && hit.scope === "auto") setSelected({ type: "autowin", kind: hit.kind, level: hit.level ?? 0, edge: hit.edge ?? 0 });
      else setSelected(null);
    },
    context: (hit, x, y) => setCtxMenu(hit ? { x, y, hit } : null),
    // 107-04 (spec I.4 Glue-To, part IV "push a rectangle through"): with the tool window / door / oeffnung a click on a wall face in 3D places the
    // opening through the same function as the plan click (neueOeffnung). Window and door take the type size at the clicked position; the tool
    // "oeffnung" takes TWO clicks on the same wall face (rectangle: position, sill, width, height from the corners in wall coordinates) or on a
    // slab (a hole of the slab, no CSG). Returns true when the click was consumed — the studio then does not select.
    platziere: (/** @type {any} */ treffer) => {
      if (view !== "3d" || !(tool === "window" || tool === "door" || tool === "oeffnung")) return false;
      const ud = treffer?.objekt?.userData || null, p = treffer?.punkt;
      if (!ud || !p) { ecke3dRef.current = null; setHint(tz("Keine Fläche getroffen — Fenster, Türen und Öffnungen brauchen eine Wandfläche")); return true; }
      if (ud.kind === "wall" || ud.kind === "wallShell") {
        const wirt = wirtVon(ud.kind === "wall" ? { wallIdx: ud.id } : { level: ud.level, edge: ud.edge }, wirtModell);
        if (!wirt) { setHint(tz("Wand nicht gefunden")); return true; }
        const wp = wandPunkt(wirt.wand.a, wirt.wand.b, wirt.wand.unterkante_m, p);
        if (tool !== "oeffnung") {
          const typeId = tool === "door" ? doorType : winType;
          oeffnungSetzen(neueOeffnung({ wirt, u: wp.u, kind: tool, typeId, idx: idRef.current++ }));
          setHint("");
          return true;
        }
        const e = ecke3dRef.current;
        if (!e || e.art !== "wand" || e.schluessel !== wirt.schluessel) {
          ecke3dRef.current = { art: "wand", schluessel: wirt.schluessel, p: wp };
          setHint(tz("Öffnung: zweite Ecke auf derselben Wandfläche klicken"));
          return true;
        }
        ecke3dRef.current = null;
        const r = rechteckAufWand(e.p, wp, wirt.wand.laenge_m, wirt.wand.hoehe_m);
        if (!r) { setHint(tz("Rechteck zu klein (mindestens 10 cm je Seite)")); return true; }
        oeffnungSetzen(neueOeffnung({ wirt, u: r.u, kind: "oeffnung", typeId: "oeffnung", masse: { width: r.width, height: r.height, sill: r.sill }, idx: idRef.current++ }));
        setHint("");
        return true;
      }
      if (ud.kind === "cslab" && tool === "oeffnung") {
        const punkt = { x: p[0], z: p[2] };
        const e = ecke3dRef.current;
        if (!e || e.art !== "decke" || e.schluessel !== ud.id) {
          ecke3dRef.current = { art: "decke", schluessel: ud.id, p: punkt };
          setHint(tz("Deckenöffnung: zweite Ecke auf derselben Decke klicken"));
          return true;
        }
        ecke3dRef.current = null;
        const loch = deckenLochRechteck(e.p, punkt);
        if (!loch) { setHint(tz("Rechteck zu klein (mindestens 10 cm je Seite)")); return true; }
        const decke = customSlabs.find((s) => s._idx === ud.id);
        if (!decke || !lochInDecke(loch, decke.points)) { setHint(tz("Deckenöffnung: das Rechteck muss ganz auf der Decke liegen")); return true; }
        const alt = Array.isArray(decke.oeffnungen) ? decke.oeffnungen : [];
        if (lochUeberlappt(loch, alt)) { setHint(tz("Deckenöffnung: das Rechteck überschneidet eine andere Öffnung der Decke")); return true; }
        // own id per hole (unique within the slab): the IFC GUID hangs on it, not on the list position
        const lochId = alt.reduce((m, l) => Math.max(m, Number(l?.id) || 0), 0) + 1;
        setCustomSlabs((ss) => ss.map((s) => (s._idx === ud.id ? { ...s, oeffnungen: [...(Array.isArray(s.oeffnungen) ? s.oeffnungen : []), { points: loch, id: lochId }] } : s)));
        setHint("");
        return true;
      }
      ecke3dRef.current = null;
      setHint(tz(tool === "oeffnung" ? "Öffnungen gehören in eine Wand oder eine gezeichnete Decke" : "Fenster und Türen gehören in eine Wand"));
      return true;
    },
    // 106-01: which element is this mesh? Reads the userData tags and the element arrays (bauteilInfoAus,
    // unit-tested); null for anything that is no element of the model (context buildings, parapet,
    // corner fillers): refused. Hull walls carry the GUID the IFC export gives them.
    bauteilInfo: (ud) => bauteilInfoAus(ud, { customWalls, customColumns, customZones, customSlabs, customRoofs, customStairs, gauben, vordaecher }, { projektId: projectId || null, uebersetze: tz }),
  };

  // ---- Context buildings (echte OSM-Umgebung, extrudiert) ----
  useEffect(() => {
    const t = three.current; if (!t.contextGroup) return;
    while (t.contextGroup.children.length) { const c = t.contextGroup.children.pop(); objektFreigeben(c); }
    if (!showContext) return;
    if (osm.buildings?.length) {
      const ctxMat = new THREE.MeshStandardMaterial({ color: 0x6b7785, roughness: 0.95 });
      osm.buildings.forEach((b) => {
        try { const mesh = extrudeFootprint(b.points, b.height || 9, ctxMat); mesh.userData.layer = "context"; t.contextGroup.add(mesh); } catch (_) { /* skip kaputte Polygone */ }
      });
    }

    // ---- Echte Umgebung: Grünflächen, Straßen, Wege, Bäume (alles Ebene "context") ----
    // Grünflächen (flache Polygone, y=0.015)
    if (env.greens?.length) {
      const greenMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 1, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
      env.greens.forEach((poly) => {
        if (!poly || poly.length < 3) return;
        try {
          const shape = new THREE.Shape();
          poly.forEach((p, i) => (i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z)));
          shape.closePath();
          const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), greenMat);
          m.rotation.x = -Math.PI / 2; m.position.y = 0.015;
          m.receiveShadow = true; m.userData.layer = "context";
          t.contextGroup.add(m);
        } catch (_) { /* kaputtes Polygon überspringen */ }
      });
    }

    // Straßen + Gehwege als flache Segment-Bänder (max. ~800 Segmente gesamt)
    const streetMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.95 });
    let segBudget = 800;
    const addRibbon = (lines, mat, y, defWidth) => {
      (lines || []).forEach((line) => {
        const pts = line?.pts; if (!pts || pts.length < 2) return;
        const width = Math.max(0.5, line.width || defWidth);
        for (let i = 0; i < pts.length - 1 && segBudget > 0; i++) {
          const a = pts[i], b = pts[i + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.1) continue;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width), mat);
          // Rotationsreihenfolge YXZ: erst Gieren (Welt-Y) ausrichten, dann flach in die XZ-Ebene kippen
          m.rotation.order = "YXZ";
          m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
          m.rotation.x = -Math.PI / 2;
          m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
          m.receiveShadow = true; m.userData.layer = "context";
          t.contextGroup.add(m);
          segBudget--;
        }
      });
    };
    addRibbon(env.streets, streetMat, 0.03, 6);
    addRibbon(env.paths, pathMat, 0.045, 2);

    // Bäume (max. 150): Stamm + Krone
    if (env.trees?.length) {
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5a3a, roughness: 1 });
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 1, transparent: true, opacity: 0.95 });
      const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 2.2);
      const crownGeo = new THREE.SphereGeometry(1.6, 8, 6);
      env.trees.slice(0, 150).forEach((tr) => {
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.set(tr.x, 1.1, tr.z);
        trunk.castShadow = true; trunk.userData.layer = "context";
        const crown = new THREE.Mesh(crownGeo, crownMat);
        crown.position.set(tr.x, 3.2, tr.z);
        crown.castShadow = true; crown.userData.layer = "context";
        t.contextGroup.add(trunk, crown);
      });
    }

    applyLayerVisibility(t, layersRef.current);
  }, [osm.buildings, showContext, env.streets, env.paths, env.trees, env.greens]);

  // ---- Render-Modus: Atmosphaere (Himmel, Nebel, Hemisphaere, Sonnenstand) ----
  useEffect(() => {
    const t = three.current; if (!t.scene || !t.sun) return;
    if (renderMode) {
      t.scene.background = new THREE.Color(0x87ceeb); // hellblauer Himmel
      t.scene.fog = new THREE.Fog(0xcfe8f5, 260, 1100); // weiche Tiefe
      if (!t.hemi) { t.hemi = new THREE.HemisphereLight(0xbfdcff, 0xcdb89a, 0.75); t.scene.add(t.hemi); }
      t.ambient.intensity = 0.2;
      const s = sunFromHour(sunHour);
      t.sun.position.set(s.pos.x, s.pos.y, s.pos.z);
      t.sun.color.copy(s.color);
      t.sun.intensity = s.intensity;
      // Konstruktionshilfen im Praesentationsmodus ausblenden
      if (t.grid10) t.grid10.visible = false;
      if (t.axes) t.axes.visible = false;
    } else {
      // Editor-Standard wiederherstellen (heller Tageshimmel)
      t.scene.background = new THREE.Color(0xcfe1f0);
      t.scene.fog = new THREE.Fog(0xcfe1f0, 600, 1800);
      if (t.hemi) { t.scene.remove(t.hemi); t.hemi.dispose?.(); t.hemi = null; }
      t.ambient.intensity = 0.55;
      t.sun.color.set(0xfff4e0); t.sun.intensity = 1.1;
      t.sun.position.set(60, 120, 40);
      if (t.grid10) t.grid10.visible = true;
      if (t.axes) t.axes.visible = true;
    }
  }, [renderMode, sunHour]);

  // ---- Render-Modus: belebte Stadt (Autos auf Straßen, Fußgänger auf Wegen) ----
  useEffect(() => {
    const t = three.current; if (!t.scene || !renderMode) return;
    if (!(env.streets?.length || env.paths?.length)) return;
    const city = createCityLife(env.streets, env.paths, { cars: 16, peds: 16 });
    if (!city.items.length) { city.dispose(); return; }
    t.scene.add(city.group); t.stadtGruppe = city.group;
    animRef.current = city.items; // tick() bewegt die Figuren (dt-basiert)
    return () => {
      t.stadtGruppe = null;
      animRef.current = [];
      t.scene.remove(city.group);
      city.dispose();
    };
  }, [renderMode, env.streets, env.paths]);

  // ---- Ebenen-Sichtbarkeit live anwenden ----
  useEffect(() => { applyLayerVisibility(three.current, layers); }, [layers]);

  // 108-01 (D-EFH-04) hint "own entrance door — switch the automatic one off?"; 115-09: also marks the closed "Haus" button
  const eingangHinweisZeigen = entranceCfg.enabled === true && !eingangSchalterBenutzt && eigeneEgTuer(envOpenings);
  return (
    <Card ref={studioRootRef} data-testid="bim-studio" className="border-0 shadow-sm overflow-hidden min-w-0 max-w-full">
      <CardContent className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Boxes className="w-4 h-4 text-muted-foreground" /> Gebäudemodell
            <span className="text-slate-400 font-normal">· 1 Einheit = 1 m · ein Modell</span>
            {/* BIM 2.0: Persistenz-Status (Auto-Save je Projekt) */}
            {speichernWartet && saveState !== "loading" ? (
              <span data-testid="speichern-wartet" className="text-[10px] font-normal px-1.5 py-0.5 rounded-full border border-dashed border-warnung bg-warnung-flaeche text-warnung"
                title={tz("Ein Teil des Modells wird erst nach Ihrer Entscheidung im Konflikt gespeichert")}>
                ▲ {tz("wartet auf Entscheidung")}
              </span>
            ) : null}
            <span className={`text-[10px] font-normal px-1.5 py-0.5 rounded-full border ${
              saveState === "saved" ? "text-erfolg border-erfolg-rand bg-erfolg-flaeche"
              : saveState === "saving" || saveState === "loading" ? "text-amber-600 border-amber-200 bg-amber-50"
              : saveState === "error" ? "text-rose-600 border-rose-200 bg-rose-50"
              : saveState === "entwurf" ? "text-warnung border-warnung bg-warnung-flaeche"
              : "text-slate-400 border-slate-200"}`}
              title={tz("Änderungen am Modell sind ein Entwurf, bis „Speichern“ gedrückt wird")} data-testid="bim-speicher" data-zustand={saveState} data-bereit={bereitFuer && bereitFuer === projectId ? "1" : "0"}>
              {saveState === "saved" ? "✓ gespeichert" : saveState === "saving" ? "speichert…" : saveState === "loading" ? "lädt…" : saveState === "error" ? "Speicherfehler" : saveState === "entwurf" ? `● ${tz("Nicht gespeichert")}` : "✓ gespeichert"}
            </span>
            {/* 115-05a (A-3): the load failed — the editor is empty and nothing is saved until a reload (persistent, not the hint line) */}
            {nichtGeladen ? (
              <span role="alert" data-testid="bim-nicht-geladen" className="text-[11px] font-normal px-2 py-0.5 rounded-full border text-fehler border-fehler-rand bg-fehler-flaeche">
                {tz("Modell nicht geladen — bitte die Seite neu laden. Bis dahin wird nichts gespeichert.")}
              </span>
            ) : null}
            {!hatGespeichertesModell && !nichtGeladen && saveState !== "loading" && (
              <span className="text-[11px] font-normal px-2 py-0.5 rounded-full border text-amber-700 border-amber-300 bg-amber-50"
                title={tz("Erst „Speichern“ legt das Modell an")}>
                ⚠ kein gespeichertes Modell — Ansicht zeigt Editor-Defaults
              </span>
            )}
          </div>
          {/* Ansicht-Umschalter: 3D · Grundriss · Schnitt (alle aus demselben Modell) */}
          <div className="flex items-center rounded-lg border border-slate-200 overflow-hidden text-xs">
            {[
              { id: "3d", label: "3D", icon: Box },
              { id: "grundriss", label: "Grundriss", icon: Grid2x2 },
              { id: "schnitt", label: "Schnitt", icon: Scissors },
              { id: "ansicht", label: "Ansicht", icon: Eye }, // W-1118-23: elevations with the terrain line
            ].map((v) => (
              <button key={v.id} type="button" onClick={() => setView(v.id)} data-testid={`bim-ansicht-${v.id}`}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 ${view === v.id ? "bg-primary text-primary-foreground" : "text-slate-600 hover:bg-slate-50"}`}
                aria-pressed={view === v.id} aria-label={`Ansicht ${v.label}`}>
                <v.icon className="w-3.5 h-3.5" /> {v.label}
              </button>
            ))}
            {/* 34-05: parametrisches Zeichnen direkt im Grundriss (BIT Sketcher) */}
            <button onClick={() => (sketchEdit ? stopSketchEdit() : startSketchEdit())}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 border-l border-slate-200 ${sketchEdit ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
              aria-pressed={sketchEdit} aria-label="Sketch bearbeiten" title="Parametrisches Zeichnen (Skizze, Constraint-Modus) im Grundriss">
              ✏ Sketch
            </button>
          </div>
          {/* 108-01: section A-A (along x, as before) / B-B (along z); default across the ridge of a pitched roof, not saved */}
          {view === "schnitt" && (
            <div className="flex items-center rounded-lg border border-border overflow-hidden text-xs" role="group" aria-label={tz("Schnittachse")} data-testid="schnitt-achse">
              {/** @type {Array<["x"|"z", string]>} */ ([["x", "A-A"], ["z", "B-B"]]).map(([a, name]) => (
                <button key={a} type="button" onClick={() => setSchnittAchseWahl(a)} aria-pressed={schnittAchse === a} data-achse={a}
                  title={a === "x" ? tz("Schnitt A-A: entlang x durch die Gebäudemitte") : tz("Schnitt B-B: entlang z durch die Gebäudemitte")}
                  className={`px-2 py-1.5 ${schnittAchse === a ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                  {tz("Schnitt")} {name}
                </button>
              ))}
              {/* Musterhaus review 15.12.2026: the viewing direction of the section as a visible switch (before only by clicking the letter of the
                  section line in the floor plan) — what lies in front of the line is cut away, so turning round shows the other side */}
              <button type="button" data-testid="schnitt-blick-umkehren" aria-pressed={schnittR.umgekehrt}
                title={tz("Blickrichtung umkehren: was vor der Schnittlinie liegt, wird weggeschnitten — umgedreht sieht man die andere Seite")}
                onClick={() => { merken(); setSchnittLinien((alt) => schnittLinieSetzen(alt, schnittAchse, { umgekehrt: !schnittR.umgekehrt })); }}
                className={`px-2 py-1.5 border-l border-border ${schnittR.umgekehrt ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                ⇄ {tz("Blick umkehren")}
              </button>
              {/* 115-08: the line of this section is moved / turned round in the floor plan; back to the middle in one click (one undo step) */}
              {!schnittR.standard && (
                <button type="button" data-testid="schnitt-lage-zuruecksetzen" title={tz("Schnittlinie im Grundriss ziehen, Buchstabe anklicken dreht die Blickrichtung")}
                  onClick={() => { merken(); setSchnittLinien((alt) => schnittLinieSetzen(alt, schnittAchse, { lage_m: 0, umgekehrt: false })); }}
                  className="px-2 py-1.5 border-l border-border text-muted-foreground hover:bg-muted">
                  {tz("Schnittlage zurücksetzen")}
                </button>
              )}
            </div>
          )}
          {/* W-1118-23: which elevation (south, east, north, west — as the viewer stands); not saved */}
          {view === "ansicht" && (
            <div className="flex items-center rounded-lg border border-border overflow-hidden text-xs" role="group" aria-label={tz("Ansichtsseite")} data-testid="ansicht-richtung">
              {ANSICHT_RICHTUNGEN.map((r) => (
                <button key={r} type="button" onClick={() => setAnsichtRichtung(r)} aria-pressed={ansichtRichtung === r} data-richtung={r}
                  className={`px-2 py-1.5 ${ansichtRichtung === r ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
                  {tz(ANSICHT_NAMEN[r])}
                </button>
              ))}
            </div>
          )}
          {/* 115-04 (D-115-13): turn the floor plan view in 90° steps — display only (the model stays), stored with the project */}
          {view === "grundriss" && (
            <div className="flex items-center rounded-lg border border-border overflow-hidden text-xs" role="group" aria-label={tz("Plan drehen")} data-testid="plan-drehen" data-drehung={planDrehungen.plan}>
              {/** @type {Array<["links"|"rechts", string, typeof RotateCcw]>} */ ([["links", "Plan drehen 90° links", RotateCcw], ["rechts", "Plan drehen 90° rechts", RotateCw]]).map(([richtung, name, Zeichen]) => (
                <button key={richtung} type="button" onClick={() => planDrehen(richtung)} aria-label={tz(name)} data-testid={`plan-drehen-${richtung}`}
                  title={`${tz(name)} — ${tz("nur die Darstellung, das Modell bleibt unverändert")} (${planDrehungen.plan}°)`}
                  className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:bg-muted">
                  <Zeichen className="w-4 h-4" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {view !== "3d" && <BrillenLeiste wert={brilleId} onChange={setBrille} t={tz} sw={swPlan} onSw={setSwPlan} />}
          {view !== "3d" && (
            // 97-06: checks against wrong planning on the current state (drawn, workshop, hull, network, openings).
            <FehlplanungHinweise t={tz} befunde={fehlplanungPruefen({
              modell: { customWalls, customColumns, customWindows, envOpenings, customSlabs, customRoofs, netz_layer: netzLayer, bauteil_attribute_layer: attributLayer },
              werkstatt: werkstattBauteile(buildingProgram.get().zones || [], { storeyHeight, geschosse }),
              durchbrueche, projektId: projectId || null, bauart: bauartVon(project).bauart,
              huelle: model.walls, geschosse: gs, // 107-04: check 12 (penetration in its host) also finds hull walls and tests the height
            })} />
          )}
          {sketchEdit && (
            <div className="flex items-center gap-1.5 text-xs">
              <button onClick={() => { setSketchTool("line"); setSketchDraft(null); }}
                className={`px-2 py-1 rounded border ${sketchTool === "line" ? "bg-primary text-primary-foreground border-primary" : "border-slate-300 text-slate-600"}`}
                aria-label="Sketch-Werkzeug Linienzug">Linienzug</button>
              <button onClick={() => { setSketchTool("select"); setSketchDraft(null); }}
                className={`px-2 py-1 rounded border ${sketchTool === "select" ? "bg-primary text-primary-foreground border-primary" : "border-slate-300 text-slate-600"}`}
                aria-label="Sketch-Werkzeug Ziehen">Ziehen</button>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                sketchSolve == null ? "bg-slate-100 text-slate-500"
                : sketchSolve.conflicting.length ? "bg-rose-100 text-rose-700"
                : sketchSolve.dof === 0 ? "bg-erfolg-flaeche text-erfolg"
                : "bg-amber-100 text-amber-700"}`}>
                {sketchSolverStatus !== "bereit" ? `Solver ${sketchSolverStatus}`
                  : sketchSolve == null ? "—"
                  : sketchSolve.conflicting.length ? "Konflikt"
                  : sketchSolve.dof === 0 ? "voll bestimmt"
                  : `${sketchSolve.dof} DOF offen`}
              </span>
              <Link to="/SketchStudio?modus=constraint" className="text-link underline text-[11px]"
                title="Constraints, Maße und Parameter in der Skizze (Constraint-Modus) pflegen">In der Skizze öffnen</Link>
            </div>
          )}
          {/* 108-01 (9a): the right group wraps as well — at 1400 px it ran out of the card (overflow-hidden cut the controls off) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0 max-w-full" data-testid="bim-kopf-rechts">
            {/* 115-09 (D-115-01/02): zone "Haus" — one summary line; the house settings open as a band below the head row. It looks
                different on purpose from the current-storey strip at the drawing (W-1115-09: "Haus einstellen" ≠ "wo bin ich"). */}
            <button type="button" onClick={() => setHausOffen((o) => !o)} data-testid="haus-oeffnen" aria-expanded={hausOffen} aria-controls="bim-haus-feld"
              title={tz("Hauseinstellungen: Geschosse, Höhen, Dach, Fenster, Eingang")}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${hausOffen ? "border-foreground bg-muted text-foreground" : "border-border bg-card text-foreground hover:bg-muted"}`}>
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-semibold">{tz("Haus")}</span>
              <span className="text-muted-foreground" data-testid="haus-zusammenfassung">{hausZusammenfassung({ storeys, untergeschosse, dachform, dachneigung }, tz)}</span>
              {eingangHinweisZeigen ? <span className="text-warnung" title={tz("Eigene Eingangstür vorhanden — automatischen Eingang abschalten?")}>▲</span> : null}
              <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${hausOffen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {/* Wand-Referenzlinie + Aufbau — beim Zeichnen oder für ausgewählte Wand */}
            {(tool === "wall" || selected?.type === "wall") && (
              <>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  Bezug
                  <select value={selected?.type === "wall" ? (customWalls.find((w) => w._idx === selected.index)?.refLine || "center") : wallRef}
                    onChange={(e) => setWallRefLine(e.target.value)}
                    className="rounded-md border border-slate-300 px-1.5 py-0.5 bg-white" aria-label="Wand-Referenzlinie">
                    {bezugWahl(tz).map(([v, l, h]) => <option key={v} value={v} title={h}>{l}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  Aufbau
                  <select value={selected?.type === "wall" ? (customWalls.find((w) => w._idx === selected.index)?.composite || "single24") : wallComp}
                    onChange={(e) => setWallComposite(e.target.value)}
                    className="rounded-md border border-slate-300 px-1.5 py-0.5 bg-white" aria-label="Wand-Aufbau">
                    {aufbautenListe().map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              </>
            )}
            {/* 115-09 (D-115-01): zone "Ansicht" — what is shown and how (surroundings, terrain, layers, scale, unit) */}
            <span className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="group" aria-label={tz("Ansicht")} data-testid="bim-zone-ansicht">
            {view === "3d" && (
              <button
                onClick={() => setShowContext((s) => !s)}
                className={`text-xs rounded-md px-2 py-1 border ${showContext ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground border-input"}`}
                aria-label="Umgebungsgebäude ein-/ausblenden">
                Umgebung {osm.loading ? "…" : osm.offline ? "(offline)" : `(${osm.buildings.length})`}
              </button>
            )}
            {/* 261110-vf1: the render mode switch and the exposé picture live in the "3D-Fenster" bar on the 3D view now */}
            {view === "3d" && (gelaendeOffline
              ? <span className="flex items-center gap-1 text-warnung text-xs"><WifiOff className="w-3.5 h-3.5" /> Gelände offline</span>
              : <span className="text-erfolg text-xs">Gelände: Open-Meteo</span>)}
            {/* Layer-Kombination (wie ArchiCAD-Statusbar) */}
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Layers className="w-3.5 h-3.5" />
              <select value={combo} onChange={(e) => applyCombo(e.target.value)}
                className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Layer-Kombination">
                {Object.keys(LAYER_COMBOS).map((k) => <option key={k} value={k}>{k}</option>)}
                {combo === "Eigene" && <option value="Eigene">Eigene</option>}
              </select>
            </label>
            <button onClick={() => setShowLayers((s) => !s)}
              className={`text-xs rounded-md px-2 py-1 border ${showLayers ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground border-input"}`}
              aria-pressed={showLayers} aria-label="Ebenen-Panel ein-/ausblenden">Ebenen</button>
            {/* Maßstab */}
            <label className="flex items-center gap-1 text-xs text-muted-foreground">M
              <select value={scale} onChange={(e) => setScale(+e.target.value)} className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Maßstab">
                {/* review 107-12: the stages of the one level-of-detail function, 1:20 (detail, door frame, line group 1.0) included */}
                {[...ANSICHT_MASSSTAEBE].reverse().concat(ANSICHT_MASSSTAEBE.includes(scale) ? [] : [scale]).map((m) => <option key={m} value={m}>1:{m}</option>)}
              </select>
            </label>
            {/* Einheit (länderabhängig: m/cm/mm) */}
            <label className="flex items-center gap-1 text-xs text-muted-foreground">Einheit
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Maßeinheit">
                <option value="m">m</option><option value="cm">cm</option><option value="mm">mm</option>
              </select>
            </label>
            </div>
            {/* 115-09 (D-115-01): zone "Ausgabe" — everything that leaves the studio (exposé picture, sheet set, IFC) */}
            <span className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-label={tz("Ausgabe")} data-testid="bim-zone-ausgabe">
            {/* W-1118-28: the editor of the exposé layer (roof overhang, chimney, outside stairs, views, surroundings) */}
            <button type="button" className={`rounded-md border border-border px-1.5 py-0.5 text-xs hover:bg-muted ${exposeOffen ? "bg-muted text-foreground" : "bg-card text-muted-foreground"}`} data-testid="expose-oeffnen" aria-pressed={exposeOffen}
              title={tz("Angaben für das Exposé-Bild: Dachüberstand, Kamin, Außentreppe, Blickpunkte, Umfeld")} onClick={() => setExposeOffen((o) => !o)}>{tz("Exposé-Bild")}</button>
            {exposeOffen && (
              <React.Suspense fallback={null}>
                <ExposePanel layer={exposeLayer} onChange={setExposeLayer} onSchliessen={() => setExposeOffen(false)} onBild={(b) => exportExpose(false, b)}
                  tueren={envOpenings.filter((/** @type {any} */ o) => o.kind === "door" && (o.level ?? 0) === 0)}
                  // W-1118-07: storeys for the chimney's first storey and the mouth check (MFeuV § 9: ≥ 0.40 m above the ridge, a warning only)
                  geschossListe={(model.storeys || []).map((/** @type {any} */ s) => ({ level: s.level, name: s.name || String(s.level) }))}
                  kaminHinweis={kaminPruefung(kaminEl).status === "warn" ? tz("Kaminmündung weniger als 0,40 m über First (MFeuV § 9 Abs. 1)") : null}
                  kamera={() => {
                    const t3 = three.current, k = t3?.kameraPersp ?? t3?.camera;
                    if (view !== "3d" || !k || !t3.target) return null;
                    return { pos: [k.position.x, k.position.y, k.position.z], ziel: [t3.target.x, t3.target.y, t3.target.z], fov_grad: k.fov || 45 };
                  }} />
              </React.Suspense>
            )}
            <button onClick={() => setShowMappe((s) => !s)}
              className={`text-xs rounded-md px-2 py-1 border ${showMappe ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground border-input"}`}
              aria-pressed={showMappe} aria-label="Mappe ein-/ausblenden" title="Navigator: Zeichen-/Ausschnittmappe + Plan-Output">Mappe</button>
            <button onClick={downloadIFC}
              className="text-xs rounded-md px-2 py-1 border border-input text-muted-foreground hover:bg-muted"
              aria-label="Als IFC exportieren" title="Gebäudemodell als IFC (.ifc) exportieren">IFC-Export</button>
            <label className="flex items-center gap-1 text-xs text-muted-foreground" title={tz("IfcRelSpaceBoundary zwischen Räumen und Wänden sowie Brutto- und Netto-Fläche je Raum")}>
              <input type="checkbox" className="accent-primary" checked={raumGrenzenIfc} onChange={(e) => setRaumGrenzenIfc(e.target.checked)} data-testid="ifc-raumgrenzen" aria-label={tz("Raumgrenzen ins IFC")} />
              {tz("Raumgrenzen")}
            </label>
            </div>
            {/* BIM-D: Hilfe-Popover „Tastaturkürzel" — gespeist aus derselben SHORTCUTS-Map wie der Handler */}
            <span className="relative">
              <button onClick={() => setShowShortcuts((s) => !s)}
                className={`flex items-center gap-1 text-xs rounded-md px-2 py-1 border ${showShortcuts ? "bg-primary text-primary-foreground border-primary" : "text-slate-500 border-slate-300 hover:bg-slate-50"}`}
                aria-pressed={showShortcuts} aria-label="Tastaturkürzel anzeigen" title="Tastaturkürzel">
                <Keyboard className="w-3.5 h-3.5" />
              </button>
              {showShortcuts && (
                <div className="absolute right-0 top-full mt-1 z-30 w-[260px] rounded-lg border border-slate-200 bg-white shadow-lg text-xs">
                  <div className="flex items-center justify-between px-3 py-1.5 border-b bg-slate-50 rounded-t-lg">
                    <span className="font-semibold text-slate-700 flex items-center gap-1"><Keyboard className="w-3.5 h-3.5" /> Tastaturkürzel</span>
                    <button onClick={() => setShowShortcuts(false)} className="text-slate-400 hover:text-slate-700" aria-label="Schließen">✕</button>
                  </div>
                  <div className="py-1">
                    {SHORTCUTS.map((s) => (
                      <div key={s.keys} className="flex items-center justify-between gap-2 px-3 py-1">
                        <kbd className="shrink-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">{s.keys}</kbd>
                        <span className="text-right text-slate-500">{s.desc}</span>
                      </div>
                    ))}
                    <div className="px-3 pt-1.5 pb-1.5 mt-1 text-[10px] text-slate-400 border-t">Kürzel pausieren, solange ein Eingabefeld fokussiert ist.</div>
                  </div>
                </div>
              )}
            </span>
          </div>
        </div>
        {/* 115-09 (D-115-02): the fold-out field "Haus" — every setting that shapes the whole house (storeys, heights, roof, rule windows,
            glazing, entrance). Always mounted, only hidden while closed: the values stay readable for checks and the band does not
            remount its open sub-panels. Its own tinted band, so it never reads like the current-storey strip at the drawing. */}
        <div id="bim-haus-feld" data-testid="haus-feld" role="group" aria-label={tz("Haus")}
          className={`${hausOffen ? "flex" : "hidden"} flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5 border-b border-border bg-muted`}>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Layers className="w-3.5 h-3.5" /> Geschosse
              <select value={storeys} onChange={(e) => setStoreys(+e.target.value)} data-testid="bim-geschosse"
                className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Geschosse">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            {/* 107-13 (D-BK-20): basements as model storeys (levels −1 … −U); 0 = none, the record never gets the field */}
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {tz("Untergeschosse")}
              <select value={untergeschosse} onChange={(e) => setUntergeschosse(+e.target.value)} data-testid="untergeschosse"
                className="rounded-md border border-border px-1.5 py-0.5 bg-card" aria-label={tz("Untergeschosse")}>
                {Array.from({ length: MAX_UNTERGESCHOSSE + 1 }, (_, i) => i).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Höhe
              {/* range 2–8 m like the per-storey inputs; with a storey table whose heights differ the field still shows the uniform `storeyHeight` and says "uneinheitlich" */}
              <ZahlFeld min={2} max={8} step="0.1" value={storeyHeight} onCommit={(v) => setStoreyHeight(v)}
                className="w-16 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Geschosshöhe" />
              <span className="text-muted-foreground">m</span>
              {geschosse && new Set(geschosse.map((g) => g.hoehe_m)).size > 1 && (
                <span className="text-muted-foreground underline decoration-dotted" data-testid="geschosshoehe-abweichend" title={tz("Die Geschosse haben verschiedene Höhen (siehe Geschosshöhen); eine Eingabe hier setzt alle Geschosse gleich")}>{tz("uneinheitlich")}</span>
              )}
            </label>
            {/* 107-02 (D-BK-05): own height per storey; the first edit creates the table, "alle gleich" removes it */}
            <details className="relative text-xs text-muted-foreground" data-testid="geschosshoehen">
              <summary className="cursor-pointer select-none rounded-md border border-border px-1.5 py-0.5 bg-card">{tz("Geschosshöhen")}{geschosse ? " ●" : ""}</summary>
              <div className="absolute z-20 mt-1 w-56 rounded-md border border-border bg-card p-2 shadow-lg">
                {ebenenListe(model).map((st) => (
                  <React.Fragment key={st.level}>
                    <label className="flex items-center justify-between gap-2 py-0.5">
                      <span>{st.name}</span>
                      <ZahlFeld min={2} max={8} step="0.05" value={+geschosshoehe(st.level, gs).toFixed(3)} testid={`geschosshoehe-${st.level}`}
                        onCommit={(v) => setGeschossHoehe(st.level, v)} className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" ariaLabel={`${tz("Geschosshöhe")} ${st.name}`} />
                    </label>
                    {/* W-1118-27: clear height of this storey (OKFF to the underside of the ceiling slab); an entry changes the storey height by the
                        difference — the slab thickness stays the field "Dicke der Hüllplatten" */}
                    {(() => {
                      const lz = lichteHoehen.get(st.level);
                      if (!lz || lz.lichte_m == null) return null;
                      return (
                        <label className="flex items-center justify-between gap-2 py-0.5 pl-2"
                          title={tz("Lichte Höhe = OK Fertigfußboden bis UK Rohdecke ({{d}} m Decke). Eingabe ändert die Geschosshöhe um die Differenz.").replace("{{d}}", koteZahl(lz.deckenDicke_m))}>
                          <span>{tz("lichte Höhe")}</span>
                          <ZahlFeld min={1.5} max={7.5} step="0.05" value={+lz.lichte_m.toFixed(3)} testid={`lichte-hoehe-${st.level}`}
                            onCommit={(v) => { const h = geschosshoeheFuerLichteHoehe(lz, v); if (h != null) setGeschossHoehe(st.level, Math.max(2, Math.min(8, h))); }}
                            className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" ariaLabel={`${tz("lichte Höhe")} ${st.name}`} />
                        </label>
                      );
                    })()}
                    {/* 108-02 (D-EFH-01): knee wall only at the top storey and only under a pitched roof; empty = no knee wall */}
                    {st.level === storeys - 1 && dachform && dachform !== "flach" && (
                      <label className="flex items-center justify-between gap-2 py-0.5 pl-2">
                        <span>{tz("Kniestock")}</span>
                        <input type="number" min="0" max={MAX_KNIESTOCK_M} step="0.05" value={kniestockAus(gs, storeys) ?? ""} data-testid="kniestock"
                          onChange={(e) => setKniestock(e.target.value === "" ? null : Math.max(0, Math.min(MAX_KNIESTOCK_M, +e.target.value)))}
                          className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" aria-label={`${tz("Kniestock")} ${st.name}`} />
                      </label>
                    )}
                  </React.Fragment>
                ))}
                {/* review fix: a stored knee wall does nothing under a flat roof — say so instead of hiding it (it applies again under a pitched roof) */}
                {dachform === "flach" && kniestockAus(gs, storeys) != null && <div className="mt-1 text-[11px] text-muted-foreground" data-testid="kniestock-flachdach">{tz("Kniestock gespeichert, wirkt nur bei geneigtem Dach")}</div>}
                {kniestockVerwaist(geschosse, storeys) && <div className="mt-1 text-[11px] text-warnung" data-testid="kniestock-verwaist">{tz("Kniestock gilt nur für das oberste Geschoss — neu setzen")}</div>}
                {model.kehlbalkenlage_entfallen && <div className="mt-1 text-[11px] text-warnung" data-testid="kehlbalkenlage-entfallen">{tz("Kehlbalkenlage liegt über dem First — entfällt")}</div>}
                {geschosse && <button type="button" className="mt-1 text-[11px] underline" onClick={() => {
                  // 108-02: a knee wall survives the reset — the table becomes storeys × storeyHeight plus the knee wall on the top row
                  const knie = kniestockAus(gs, storeys);
                  if (knie != null) {
                    if (!window.confirm(tz("Der Kniestock bleibt erhalten, die einzelnen Geschosshöhen gehen verloren. Alle Geschosse gleich setzen?"))) return;
                    merken(); bp.set(patchKniestock({ storeys, storeyHeight, geschosse: null }, knie));
                    return;
                  }
                  // the individual heights are lost by the reset: ask first when they differ (107-02 review)
                  if (new Set(geschosse.map((g) => g.hoehe_m)).size > 1 && !window.confirm(tz("Die einzelnen Geschosshöhen gehen verloren. Alle Geschosse gleich setzen?"))) return;
                  merken(); bp.set({ geschosse: null }); // 108-02: one undo step like the storey heights
                }}>{tz("alle gleich (zurücksetzen)")}</button>}
              </div>
            </details>
            {/* 108-02: full-storey rule of the attic storey from the roof geometry (warning only, see vollgeschoss.js) */}
            {vollgeschossDg && vollgeschossDg.voll != null && (
              <span className="text-xs text-muted-foreground" data-testid="vollgeschoss" data-voll={vollgeschossDg.voll ? "ja" : "nein"}
                title={vollgeschossDg.grund === ""
                  ? tz("Fläche mit mindestens 2,30 m lichter Höhe bis zu den Dachebenen (ohne Dachaufbau, ab Oberkante Rohdecke), bezogen auf den Umriss. 2/3-Regel nach Landesbauordnung, Werte je Land verschieden (Annahme); die 1,40-m-Regel über Gelände ist erfüllt. Hinweis, keine Rechtsauskunft.")
                  : tz("Fläche mit mindestens 2,30 m lichter Höhe bis zu den Dachebenen (ohne Dachaufbau, ab Oberkante Rohdecke), bezogen auf den Umriss. 2/3-Regel nach Landesbauordnung, Werte je Land verschieden (Annahme); die 1,40-m-Regel über Gelände ist nicht geprüft. Hinweis, keine Rechtsauskunft.")}>
                {ebeneName(model, storeys - 1)} · {tz("Vollgeschoss: {{jaNein}} ({{p}} % ≥ 2,30 m)").replace("{{jaNein}}", tz(vollgeschossDg.voll ? "ja" : "nein")).replace("{{p}}", String(Math.round(vollgeschossDg.anteil * 1000) / 10).replace(".", ","))}
              </span>
            )}
            {/* Dachform */}
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              Dach
              <select value={dachform} onChange={(e) => setDachform(e.target.value)}
                className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Dachform">
                <option value="flach">Flachdach</option>
                <option value="sattel">Satteldach</option>
                <option value="walm">Walmdach</option>
                <option value="pult">Pultdach</option>
              </select>
              {dachform !== "flach" && (
                <>
                  <ZahlFeld min={5} max={60} step="1" value={dachneigung} onCommit={(v) => setDachneigung(v)}
                    className="w-14 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Dachneigung" />
                  <span className="text-muted-foreground">°</span>
                  {/* 107-10 review: the global roof goes into the IFC only when switched on (field dachform_ifc, default off) */}
                  <label className="flex items-center gap-1" title={tz("Gebäudedach als geneigte Dachplatten ins IFC schreiben")}>
                    <input type="checkbox" checked={dachIfc} onChange={(e) => { setDachIfc(e.target.checked); hatteDachIfcRef.current = true; }} className="accent-primary" data-testid="dach-ifc" aria-label={tz("Gebäudedach ins IFC")} />
                    {tz("ins IFC")}
                  </label>
                </>
              )}
            </label>
            {/* Attika (Brüstung) — nur beim Flachdach sinnvoll */}
            {dachform === "flach" && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" checked={parapet.enabled} onChange={(e) => setParapet((p) => ({ ...p, enabled: e.target.checked }))} className="accent-primary" aria-label="Attika" />
                Attika
                {parapet.enabled && (
                  <>
                    <ZahlFeld min={0.1} max={2} step="0.1" value={parapet.height} onCommit={(v) => setParapet((p) => ({ ...p, height: v }))}
                      className="w-16 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Attika-Höhe" />
                    <span className="text-muted-foreground">m</span>
                  </>
                )}
              </label>
            )}
            {/* 108-04 (part): rule windows of the hull (one per ~3.5 m) on / off for the whole house */}
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title={tz("Regelfenster der Gebäudehülle: je etwa 3,5 m ein Fenster 1,40 × 1,40 m, wo kein eigenes Fenster liegt. Aus: nur die gesetzten Fenster.")}>
              <input type="checkbox" checked={regelfensterAn(autoFenster, null)} data-testid="regelfenster-auto"
                onChange={(e) => setAutoFensterSchritt((/** @type {any} */ c) => ({ ...(c || {}), aus: !e.target.checked }))}
                className="accent-primary" aria-label={tz("Regelfenster")} />
              {tz("Regelfenster")}
            </label>
            {/* 124-11: project default of the glazing (empty = triple-glazing default of bauteil/verglasung.js); one undo step per value */}
            <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="verglasung-projekt"
              title={tz("Verglasung des Projekts: gilt für jedes Fenster ohne eigenen Wert (Raumklima, Bauphysik, IFC). Leer = Dreifachverglasung Ug 0,6 / Uw 0,8 W/(m²K), g 0,50 (Annahme).")}>
              {tz("Verglasung")}
              {/** @type {Array<["ug"|"uw"|"g", string, number]>} */ ([["ug", "Ug", MAX_U_GLAS], ["uw", "Uw", MAX_U_GLAS], ["g", "g", 1]]).map(([k, label, max]) => (
                <ZahlFeld key={k} min={0.01} max={max} step="0.05" value={verglasung?.[k] ?? ""} placeholder={`${label} ${String(VERGLASUNG_STANDARD[k]).replace(".", ",")}`}
                  className="w-14 rounded-md border border-input px-1 py-0.5 bg-background" ariaLabel={`${tz("Verglasung")} ${label}`} testid={`verglasung-${k}`}
                  onCommit={(v) => setVerglasungSchritt((/** @type {any} */ c) => ({ ...(c || {}), [k]: v }))}
                  onLeer={() => setVerglasungSchritt((/** @type {any} */ c) => { const n = { ...(c || {}) }; delete n[k]; return n; })} /* {} stays: the save writes the removal (studioPatch) */ />
              ))}
            </span>
            {/* Eingangstür — Vorgabe, aber konfigurierbar (KD-19) */}
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground"
              title="Eingangstür der Gebäudehülle. Vorgabe: 1,20 × 2,10 m, mittig (50 %) auf der ersten EG-Kante.">
              {/* 108-01: shows the entrance in effect; using the checkbox stores `enabled` explicitly */}
              <input type="checkbox" checked={eingangAn} data-testid="eingang-auto"
                onChange={(e) => { setEingangSchalterBenutzt(true); setEntranceCfgSchritt((c) => ({ ...c, enabled: e.target.checked })); }}
                className="accent-primary" aria-label="Eingangstür" />
              Eingang
              {eingangAn && (
                <>
                  <ZahlFeld min={0.8} max={3} step="0.05" value={entranceCfg.width} onCommit={(v) => setEntranceCfgSchritt((c) => ({ ...c, width: v }))}
                    className="w-14 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Eingangstür-Breite" />
                  <span className="text-muted-foreground">×</span>
                  <ZahlFeld min={1.9} max={3} step="0.05" value={entranceCfg.height} onCommit={(v) => setEntranceCfgSchritt((c) => ({ ...c, height: v }))}
                    className="w-14 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Eingangstür-Höhe" />
                  <span className="text-muted-foreground">m</span>
                  <select value={entranceCfg.edge ?? ""}
                    onChange={(e) => setEntranceCfgSchritt((c) => ({ ...c, edge: e.target.value === "" ? null : +e.target.value }))}
                    className="rounded-md border border-input px-1.5 py-0.5 bg-card" aria-label="Eingangstür-Kante">
                    <option value="">erste Kante</option>
                    {model.walls.filter((w) => w.level === 0).map((w) => (
                      <option key={w.edge} value={w.edge}>Kante {w.edge + 1}</option>
                    ))}
                  </select>
                  <ZahlFeld min={0} max={100} step="1" value={Math.round((entranceCfg.uRel ?? 0.5) * 100)}
                    onCommit={(v) => setEntranceCfgSchritt((c) => ({ ...c, uRel: v / 100 }))}
                    className="w-14 rounded-md border border-input px-1.5 py-0.5 bg-card" ariaLabel="Eingangstür-Lage" />
                  <span className="text-muted-foreground">%</span>
                  {entranceCfg.width === ENTRANCE_DEFAULT.width && entranceCfg.height === ENTRANCE_DEFAULT.height
                    && (entranceCfg.uRel ?? 0.5) === ENTRANCE_DEFAULT.uRel && entranceCfg.edge == null
                    && <span className="text-muted-foreground italic">Vorgabe</span>}
                </>
              )}
            </label>
            {/* 108-01 (D-EFH-04): stored "on" (old projects) plus an own ground-floor door — a hint, no silent migration; review: hidden once the
                checkbox was used in this session (a deliberate "on" is not asked again) */}
            {eingangHinweisZeigen && (
              <span className="flex items-center gap-1.5 text-[11px] text-warnung" data-testid="eingang-hinweis">
                {tz("Eigene Eingangstür vorhanden — automatischen Eingang abschalten?")}
                <button type="button" onClick={() => setEntranceCfgSchritt((c) => ({ ...c, enabled: false }))}
                  className="rounded border border-warnung px-1.5 py-0.5 hover:bg-warnung-flaeche">{tz("Abschalten")}</button>
              </span>
            )}
        </div>
        <ZeichenMasszeile t={tz} tool={tool} level={ebeneKlemmen(model, planLevel)} ebenen={ebenenListe(model)}
          werkzeuge={view === "grundriss"}
          waende={customWalls.filter((w) => (w.level ?? 0) === ebeneKlemmen(model, planLevel))}
          onWand={(spec) => zeichenRef.current.anwenden((/** @type {any} */ m) => wandAusRichtung(m, { ...spec, level: ebeneKlemmen(model, planLevel) }))}
          onOeffnung={(spec) => zeichenRef.current.anwenden((/** @type {any} */ m) => oeffnungAnlegen(m, spec))}
          onDecke={(spec) => zeichenRef.current.anwenden((/** @type {any} */ m) => deckeAnlegen(m, spec))}
          onZone={(spec) => zeichenRef.current.anwenden((/** @type {any} */ m) => zoneAnlegen(m, spec))}
          onKopieren={(spec) => zeichenRef.current.anwenden((/** @type {any} */ m) => geschossKopieren(m, spec))} />
        <div className="flex min-w-0 max-w-full" ref={zeichenZeileRef}>
          {/* ---- Werkzeugkasten (ArchiCAD-Stil) ---- */}
          <div className="w-[120px] shrink-0 border-r bg-slate-50/70 py-1 overflow-y-auto" style={{ maxHeight: planHoehe }}>
            {/* ---- BIM-F: Favoriten-Chips über der Werkzeugleiste (localStorage nc-bim-favs, max 6) ---- */}
            <div className="px-1.5 pt-1 pb-1.5 mb-1 border-b border-slate-200">
              <div className="flex items-center justify-between px-0.5 pb-1">
                <span className="text-[10px] font-semibold text-slate-400">Favoriten</span>
                <button onClick={() => addFavorite()} className="text-amber-400 hover:text-amber-600"
                  title="Aktuelles Werkzeug (+ Aufbau/Typ) als Favorit speichern (max 6)" aria-label="Favorit speichern">
                  <Star className="w-3.5 h-3.5" />
                </button>
              </div>
              {favs.length === 0
                ? <div className="px-0.5 text-[9px] leading-tight text-slate-400">Werkzeug wählen, dann ★ — oder ★ am Attribute-Panel.</div>
                : <div className="flex flex-wrap gap-1">
                    {favs.map((f, i) => (
                      <button key={`${f.tool}-${f.composite || f.typeId || i}`} onClick={() => applyFavorite(f)}
                        className="max-w-full truncate rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800 hover:bg-amber-100"
                        title={`Favorit anwenden: ${f.label}`}>{f.label}</button>
                    ))}
                  </div>}
            </div>
            {PALETTE.map((cat, ci) => (
              <div key={ci} className="mb-1">
                {/* 115-09: group names of studioLeiste.js, translated (were English "Design", "Viewpoint", "Document") */}
                <div className="px-2 pt-2 pb-0.5 text-[11px] font-semibold text-muted-foreground" data-testid={`bim-gruppe-${cat.group}`}>{tz(WERKZEUG_GRUPPEN.find((g) => g.id === cat.group)?.label || cat.group)}</div>
                {cat.items.map((it) => {
                  const active = tool === it.id;
                  const usable = FUNCTIONAL.includes(it.id);
                  return (
                    <button key={it.id} type="button" onClick={() => selectTool(it.id)} data-testid={`bim-werkzeug-${it.id}`}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left transition-colors
                        ${active ? "bg-primary text-primary-foreground" : usable ? "text-slate-700 hover:bg-slate-100" : "text-slate-400 hover:bg-slate-100"}`}
                      title={usable ? it.label : `${it.label} (geplant)`} aria-label={it.label} aria-pressed={active}>
                      <it.icon className="w-4 h-4 shrink-0" /> <span className="truncate">{it.label}</span>
                    </button>
                  );
                })}
                {cat.group === "planung" ? (<>
            {/* 115-09 (D-115-05): "Gaube / Vordach / Treppe einfügen" moved from the head row into the group "Planung" — they add a
                component, they are not house settings */}
            <div className="mt-0.5 border-t border-border pt-0.5" role="group" aria-label={tz("Einfügen")} data-testid="bim-einfuegen">
                  {/* 108-13: a new Schleppgaube on the first eave edge (gauben.js picks the roof face; a gable edge is refused in the inspector) */}
                  <button type="button" className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left text-foreground hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent" data-testid="gaube-einfuegen" disabled={dachform === "flach"}
                    title={dachform === "flach" ? tz("Gauben nur auf einem geneigten Gebäudedach (Haus → Dach)") : tz("Schleppgaube auf dem Gebäudedach einfügen")}
                    onClick={() => {
                      const fp = model.footprint || [];
                      // the first edge that is an eave (its roof face exists); else edge 0 and the inspector says why
                      const kante = fp.map((_, i) => i).find((i) => gaubeBerechnen({ edge: i, u_von_m: 0, u_bis_m: 1 }, model, globalDach, gs).ok) ?? 0;
                      const g = neueGaube(fp, kante, idRef.current++);
                      setGauben((alt) => [...alt, g]);
                      setSelected({ type: "gaube", index: g._idx });
                    }}><Plus className="w-4 h-4 shrink-0" aria-hidden="true" /> <span className="truncate">{tz("Gaube einfügen")}</span></button>
            {/* W-1118-29: a new canopy over the front door of the hull (else centred on the first hull edge); the user moves and sizes it in the inspector */}
            <button type="button" className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left text-foreground hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent" data-testid="vordach-einfuegen" title={tz("Vordach an der Hüllwand über der Haustür einfügen")}
              onClick={() => {
                const tuer = envOpenings.find((o) => o.kind === "door" && o.typeId === "entrance" && (o.level ?? 0) === 0) || envOpenings.find((o) => o.kind === "door" && (o.level ?? 0) === 0);
                const v = neuesVordach(model.footprint || [], tuer ? Number(tuer.edge) || 0 : 0, idRef.current++, tuer ? Number(tuer.u) : null, 0);
                setVordaecher((alt) => [...alt, v]);
                setSelected({ type: "vordach", index: v._idx });
              }}><Plus className="w-4 h-4 shrink-0" aria-hidden="true" /> <span className="truncate">{tz("Vordach einfügen")}</span></button>
            {/* 108-06: a new straight flight in the current storey (neueTreppe: in the largest room of the level, else the footprint; the user moves it) */}
            <button type="button" className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left text-foreground hover:bg-muted disabled:text-muted-foreground disabled:hover:bg-transparent" data-testid="treppe-einfuegen" title={tz("Gerade Treppe im aktuellen Geschoss einfügen")}
              onClick={() => {
                const lvl = ebeneKlemmen(model, planLevel);
                const raeume = customZones.filter((z) => z.level === lvl && Array.isArray(z.points) && z.points.length >= 3);
                const flaeche = (/** @type {Array<{x: number, z: number}>} */ pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.z - q.x * p.z; }, 0)) / 2;
                const groesster = raeume.sort((a, b) => flaeche(b.points) - flaeche(a.points))[0];
                const t = neueTreppe(groesster ? groesster.points : model.footprint, lvl, geschosshoehe(lvl, gs), idRef.current++);
                setCustomStairs((alt) => [...alt, t]);
                setSelected({ type: "stair", index: t._idx });
              }}><Plus className="w-4 h-4 shrink-0" aria-hidden="true" /> <span className="truncate">{tz("Treppe einfügen")}</span></button>
            </div>
                </>) : null}
              </div>
            ))}
          </div>

          {/* 115-09 (D-115-03): the current storey as a narrow strip at the drawing, top storey on top like a section; the active one
              is filled. Page Up / Page Down step through it (keyboard handler). Replaces the select "Geschoss" of the head row. */}
          <div role="group" aria-label={tz("Geschoss wählen")} data-testid="bim-geschoss" data-level={ebeneKlemmen(model, planLevel)}
            className="w-14 shrink-0 border-r border-border bg-card py-1 flex flex-col gap-0.5 overflow-y-auto" style={{ maxHeight: planHoehe }}>
            <div className="px-1 pb-0.5 text-center text-[11px] text-muted-foreground" aria-hidden="true">{tz("Geschoss")}</div>
            {[...ebenenListe(model)].reverse().map((st) => {
              const aktiv = st.level === ebeneKlemmen(model, planLevel);
              return (
                <button key={st.level} type="button" onClick={() => setPlanLevel(st.level)} data-testid={`bim-geschoss-${st.level}`} aria-pressed={aktiv}
                  title={`${st.name} — ${tz("Bild↑ / Bild↓ wechselt das Geschoss")}`}
                  className={`mx-1 rounded px-1 py-1 text-xs truncate ${aktiv ? "bg-primary text-primary-foreground font-semibold" : "text-foreground hover:bg-muted"}`}>
                  {st.name}
                </button>
              );
            })}
          </div>
          {/* ---- Zeichenfläche ---- */}
          <div className="flex-1 min-w-0 relative">
            <div ref={mountRef} className="w-full" style={{ height: planHoehe, display: view === "3d" ? "block" : "none" }} />
            {/* 106-01: what is under the pointer, in words; the form (dotted outline) matches the 3D highlight. */}
            <div ref={hoverBoxRef} data-testid="zeigen-hover" style={{ display: "none" }}
              className="pointer-events-none absolute left-0 top-0 z-20 max-w-[16rem] rounded bg-card px-2 py-1 text-xs text-foreground shadow">
              <div ref={hoverTextRef} data-testid="zeigen-hover-text" className="truncate font-medium" />
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <span ref={hoverSymbolRef} className="inline-block h-2.5 w-2.5 border-2" style={{ borderColor: ZEIGE_ZUSTAENDE.fokus.hex, borderStyle: ZEIGE_CSS_RAND[ZEIGE_ZUSTAENDE.fokus.umriss] }} />
                <span ref={hoverZustandRef}>{tz(ZEIGE_ZUSTAENDE.fokus.label)}</span>
              </div>
            </div>
            {/* 106-03: proposed changes in words with check and origin, Übernehmen / Verwerfen, and the history of steps. */}
            {/* 106-05: speech and typed sentences; what is understood becomes a proposal card, a change runs only after "ja" by the person. */}
            {/* review 106-07: in the tablet layout both stand FIXED at the bottom of the screen (speech right = thumb, cards left), so they */}
            {/* are reachable without scrolling even when the 520 px view reaches below the visible part of the page (TABLETT_PLATZ, @core). */}
            <SprechFeld register={befehle} kontext={() => bimKontext(auswahlEintraege())} ansicht={() => aenderung.current.ansicht()} zeigepunkt={() => aenderung.current.zeigepunkt()} punkte={() => zeigePunkteRef.current} nda={project?.nda === true} t={tz}
              projektId={project?.id ?? null} bild={(o) => /** @type {any} */ (aktuell.current).ansichtBild(o)} grob={grob} fernRef={sprechFernRef}
              bildSperre={() => xrZeigtGerade(three.current)}
              className={grob ? TABLETT_PLATZ.sprechen : "absolute bottom-2 right-2 z-30 w-[22rem] max-w-[40%]"} />
            {/* 261110-mzl / 261110-vf1: the "3D-Fenster" bar and, under it, the VR button. One column, not two absolute
                boxes: the bar wraps to a second row on a narrow or finger-sized view (40 px buttons), and a fixed
                top-11 offset then covered the VR control. Walk through (F3; not while a drawing tool is active, its
                keys are tool keys), whole model, selection, exposé picture (2x PNG), render mode (sky + sun, facade
                presets, city life). "Render-Modus umschalten" is the accessible name the former head-row button had
                (E2E erscheinung-material finds it by that name). VR stays top-left (review 106-08: the attribute
                card covers the top right) and only appears with a WebXR device. */}
            {view === "3d" ? (
              <div className="absolute left-2 top-2 z-30 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1">
              <DreiDLeiste t={tz} grob={grob} eintraege={[
                { id: "lauf", text: "Durchlaufen", symbol: Footprints, taste: "F3", testid: "lauf-start", aktiv: lauf.aktiv,
                  onClick: laufUmschalten },
                { id: "alles", text: "Ganzes Modell zeigen", symbol: Maximize, testid: "leiste-alles", onClick: resetViewAll },
                { id: "auswahl", text: "Auswahl zeigen", symbol: Focus, taste: "F", testid: "leiste-auswahl", gesperrt: !selected && !multiSel.length, onClick: zoomToSelection },
                { id: "projektion", text: "Axonometrie (Parallelprojektion)", symbol: Box, testid: "leiste-projektion", aktiv: projektion === "parallel",
                  onClick: () => projektionWechseln(projektion === "parallel" ? "perspektive" : "parallel") },
                { id: "schnitt", text: "3D-Schnitt", symbol: Scissors, testid: "leiste-schnitt", aktiv: schnittOffen || schnitt3d.art !== "aus", onClick: () => setSchnittOffen((o) => !o) },
                { id: "bauzustand", text: "Bauzustand", symbol: CalendarClock, testid: "leiste-bauzustand", aktiv: bauzustandOffen, onClick: () => setBauzustandOffen((o) => !o) },
                { id: "bild", text: "Exposé-Bild speichern", symbol: Camera, testid: "leiste-bild", onClick: () => exportExpose(false) },
                { id: "bilder", text: tz("Exposé-Bilder der gespeicherten Blickpunkte"), symbol: Images, testid: "leiste-bilder", onClick: () => exportExpose(true) },
                { id: "render", text: "Render-Modus umschalten", symbol: Sparkles, testid: "leiste-render", aktiv: renderMode, onClick: () => setRenderMode((r) => !r) },
              ]} />
              <XrKnopf quelle={xrQuelle} t={tz} hook="bimXr" />
              </div>
            ) : null}
            {/* 261110-vf2: the lens of the 3D view — the "Umbaufilter" of the quick options. A compact chooser inside the view
                (bottom left), so the head row does not reflow; the full lens bar with legend stays with plan and section. */}
            {view === "3d" ? (
              <label className="absolute bottom-2 left-2 z-30 flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground shadow">
                <Eye className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">{tz("Brille")}</span>
                <select data-testid="brille-3d" value={brille3dId} onChange={(e) => setBrille(e.target.value)} aria-label={tz("Brille")}
                  title={`${tz((brille3dId === KOSTEN_BRILLE.id ? KOSTEN_BRILLE : brilleVon(brille3dId)).label)} — ${tz((brille3dId === KOSTEN_BRILLE.id ? KOSTEN_BRILLE : brilleVon(brille3dId)).zweck)}`}
                  className="rounded border border-border bg-card px-1 py-0.5 text-xs text-foreground">
                  {BRILLEN.map((b) => <option key={b.id} value={b.id}>{tz(b.label)}</option>)}
                  <option value={KOSTEN_BRILLE.id}>{tz(KOSTEN_BRILLE.label)}</option>
                </select>
              </label>
            ) : null}
            {/* 23.12.2026: legend, switches and the selected element's amount of the cost lens, above the chooser */}
            {view === "3d" ? <KostenLegende kosten={kosten} gewaehlt={!!selected} auswahl={kosten.eintrag(netzSchluesselAusAuswahl(selected))} t={tz} /> : null}
            {/* 261110-vf3: the panel of the 3D section, bottom centre of the 3D view above the place of the walk hint, only while
                it is open (below the bar it would cover the VR button, the right side belongs to the attribute card).
                Kind, position (% of the model box) and side; "Kein Schnitt" switches the section off. */}
            {view === "3d" && bauzustandOffen ? <BauzustandLeiste projektId={projectId} elemente={bauzustandElemente} t={tz} onSichtbar={bauzustandSetzen}
              gewaehlt={schluesselAusAuswahl(selected, bauzustandGuid)} /> : null}
            {view === "3d" && schnittOffen ? (
              <div data-testid="schnitt-3d" className="absolute bottom-12 left-1/2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground shadow">
                <Scissors className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <select data-testid="schnitt-art" value={schnitt3d.art} aria-label={tz("3D-Schnitt")}
                  onChange={(e) => setSchnitt3d((alt) => ({ ...alt, art: /** @type {any} */ (e.target.value) }))}
                  className="rounded border border-border bg-card px-1 py-0.5 text-xs text-foreground">
                  <option value="aus">{tz("Kein Schnitt")}</option>
                  <option value="h">{tz("Schnitt waagerecht")}</option>
                  <option value="x">{tz("Schnitt senkrecht (X)")}</option>
                  <option value="z">{tz("Schnitt senkrecht (Z)")}</option>
                </select>
                <input type="range" min="0" max="100" step="1" data-testid="schnitt-lage" value={schnitt3d.lage} disabled={schnitt3d.art === "aus"}
                  aria-label={tz("Lage der Schnittebene")} title={`${tz("Lage der Schnittebene")}: ${schnitt3d.lage} %`}
                  onChange={(e) => setSchnitt3d((alt) => ({ ...alt, lage: Number(e.target.value) }))} className="w-32" />
                <span className="w-9 tabular-nums text-muted-foreground">{schnitt3d.lage} %</span>
                <label className="flex items-center gap-1">
                  <input type="checkbox" data-testid="schnitt-seite" checked={schnitt3d.umgekehrt} disabled={schnitt3d.art === "aus"}
                    onChange={(e) => setSchnitt3d((alt) => ({ ...alt, umgekehrt: e.target.checked }))} />
                  {tz("Schnittseite wechseln")}
                </label>
              </div>
            ) : null}
            {view === "3d" ? (
              <LaufModusHinweis zustand={lauf} t={tz} onEnde={() => three.current.navigation?.laufBeenden()} className="absolute bottom-2 left-1/2 z-40 -translate-x-1/2" />
            ) : null}
            {/* 106-09: what arrived from another device (note with origin) and conflicts (both versions), top centre of the view. */}
            {abgleichZeigen(abgleich, STUDIO_QUELLEN) ? (
              <React.Suspense fallback={null}>
                <AbgleichHinweise t={tz} darfAendern={darfAendern} grob={grob} quellen={STUDIO_QUELLEN} className="absolute left-1/2 top-2 z-30 w-[24rem] max-w-[60%] -translate-x-1/2 max-h-[60%] overflow-y-auto" />
              </React.Suspense>
            ) : null}
            <AenderungsFeld speicher={vorschlaege} t={tz} darfUebernehmen={darfAendern} grob={grob} className={grob ? TABLETT_PLATZ.karten : `absolute bottom-2 z-30 w-[22rem] max-w-[60%] max-h-[480px] overflow-y-auto ${renderMode ? "left-[200px]" : "left-2"}`}
              onUebernehmen={(v) => aenderungBefehl("bestaetigen", { vorschlag_id: v.id, durch: "hand" })}
              onVerwerfen={(v) => aenderungBefehl("verwerfen", { vorschlag_id: v.id })}
              onZuruecknehmen={(sch) => aenderungBefehl("rueckgaengig", { vorschlag_id: sch.vorschlag_id })} />
            {/* ---- Render-Modus: Fassaden-Presets + Sonnenstand (klein, unten links) ---- */}
            {view === "3d" && renderMode && (
              <div className="absolute z-10 left-2 bottom-2 w-[180px] rounded-lg border border-slate-200 bg-white/90 backdrop-blur shadow-lg text-xs p-2">
                <div className="text-[10px] font-semibold text-slate-400 pb-1 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Fassade
                </div>
                <div className="flex flex-col gap-1">
                  {FACADE_PRESETS.map((p) => (
                    <button key={p.id} onClick={() => setFacadePreset(p.id)}
                      className={`flex items-center gap-2 rounded-md border px-2 py-1 text-left ${facadePreset === p.id ? "border-sky-500 bg-sky-50 text-slate-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                      aria-pressed={facadePreset === p.id} title={p.name}>
                      <span className="w-3.5 h-3.5 rounded-sm border border-slate-300 shrink-0"
                        style={{ backgroundColor: `#${p.color.toString(16).padStart(6, "0")}` }} />
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
                {huelleErscheinung && <p className="pt-1 text-[10px] text-muted-foreground" data-testid="render-oberflaeche">{tz("Gesetzte Oberfläche bleibt im Render sichtbar.")}</p>}
                <label className="flex items-center gap-1.5 pt-2 text-[11px] text-slate-600">
                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="w-12 shrink-0">{sunHour % 1 ? sunHour.toFixed(1) : sunHour} Uhr</span>
                  <input type="range" min="0" max="24" step="0.5" value={sunHour}
                    onChange={(e) => setSunHour(+e.target.value)}
                    className="accent-amber-500 min-w-0 flex-1" aria-label="Sonnenstand (Uhrzeit)" />
                </label>
              </div>
            )}
            {/* W-1118-23: the elevation — the same graphic as the PDF sheet (ansichtGrafik), drawn by AnsichtSvg */}
            {view === "ansicht" && (
              <div className="relative w-full overflow-auto bg-white" style={{ height: planHoehe }} data-testid="bim-ansicht">
                <AnsichtSvg grafik={ansichtGrafikFuer(ansichtRichtung, scale, swPlan, layerVis)} massstab={scale} hoehe={planHoehe - 4}
                  leerText={tz("Kein Umriss — erst einen Baukörper anlegen.")} />
              </div>
            )}
            {view !== "3d" && view !== "ansicht" && (() => {
              // 97-03: the lens hides statuses (never elements without status); openings go with
              // their wall. The input lens returns the same arrays — plan unchanged.
              const brille = brilleVon(brilleId);
              const planWalls = sichtbarUnter(brille, customWalls);
              const wandDa = new Set(planWalls.map((w) => w._idx));
              const planWindows = sichtbarUnter(brille, customWindows).filter((o) => planWalls === customWalls || wandDa.has(o.wallIdx));
              const huelleSichtbar = zeigtStatus(brille, attributeVon(attributLayer, "hull-wall")?.status);
              const planLayerVis = huelleSichtbar ? layerVis : { ...layerVis, shell: false };
              return (
              <div ref={planWrapRef} className="contents">
              {/* 106-11: the note of unreleased AI changes over the plan views - no close button, it ends with the release */}
              <KiVermerkHinweis stand={kiStand} t={tz} className="absolute left-2 top-2 z-20 max-w-[45%]"
                // review 106-11: say how many affected elements carry a mark in THIS view (the section and other storeys: fewer or none)
                markiert={kiStand?.guids?.length ? (view === "grundriss" ? kiMarkierungen(modellRef.current, kiStand.guids, { projektId: projectId || null, huellWaende: huelleSichtbar ? model.walls : [] })
                  .filter((m) => m.level === ebeneKlemmen(model, planLevel)).length : 0) : undefined} />
              {/* 261111-zs1: quick buttons at the points / the selection - the same register commands as the sentences */}
              {view === "grundriss" && <ZeigenSchnellKnoepfe knoepfe={schnellKnoepfe()} hinweis={zeigePunkte.length ? `${zeigePunkte.length} ${tz(zeigePunkte.length === 1 ? "Punkt" : "Punkte")}` : ""}
                className="absolute right-2 top-2 z-20 max-w-[45%]" />}
              <BimPlan2D
                fuellen kompakt={kompakterPlan} height={planHoehe} // 108-01 (9a): the plan fills the panel height (usePlanHoehe, fill mode 75-16) instead of 460 px
                model={model} mode={/** @type {"grundriss"|"schnitt"} */ (view)} level={ebeneKlemmen(model, planLevel)} storeyHeight={storeyHeight}
                // Musterhaus review 15.12.2026: the section draws the drawn walls and their openings (innenwandSchnitt.js); the plan gets them through edit
                elements={view === "schnitt" ? { customWalls: sichtbarUnter(brille, customWalls), customWindows, customSlabs } : undefined}
                brille={brille} huelleStatus={attributeVon(attributLayer, "hull-wall")?.status ?? null} sw={swPlan}
                werkstattWaende={attributLayer?.attribute ? sichtbarUnter(brille, werkstattMitAttributen(werkstattBauteile(buildingProgram.get().zones || [], { storeyHeight, geschosse }), attributLayer).waende || []) : null}
                ansicht={ansichtAktiv} // 107-12: structure display, options and rules of the applied view (null = the plan as before)
                detailMassstab={scale} // review 107-12: level of detail from the chosen scale, like the PDF and the option boxes
                schichtFlaechen={planFlaechenMitSeo} schnittFlaechen={schnittAchse === "x" ? schnittMitSeo : null} // 107-10: plus the walls cut under a roof (plan and section, review); 107-09: intersected layers (solid cut or bands), null = today's plan; 108-01: the cut layers exist for A-A only
                drehung={planDrehungen.plan} // 115-04: floor plan turned in 90° steps (display only; the section is never turned)
                dach={globalDach} achse={schnittAchse} gelaendeSchnitt={gelaendeSchnitt} eingang={eingangOeffnung} autoFenster={autoFenster} autoOpenings={autoOpenings} huellOeffnungen={huellOeffnungen} fallhoeheFn={fallhoeheFuerPlan} baufeldUmriss={baufeldUmriss} baufeldMittig={baufeldMittig} // 108-01: roof in the section, section axis, entrance in effect, building envelope
                layerVis={planLayerVis} envOpenings={huelleSichtbar ? sichtbarUnter(brille, envOeffnungenModell) : []} customZones={customZones} customSlabs={sichtbarUnter(brille, customSlabs)} customRoofs={sichtbarUnter(brille, customRoofs)} unit={unit}
                vordaecher={vordaecher} // W-1118-29: canopy outline in its storey
                kamin={kaminEl} schnittHoehe={cutHeight} raumNachweise={raumNachweise} lichtschaechte={lichtschaechte} // W-1118-24: light wells; 2.8: chimney (W-07), low walls as view lines (W-08), window-area proof in the room stamp (W-26)
                customStairs={customStairs} gauben={gaubenGezeichnet} geschosse={gs} // 108-06 / 108-13: stair symbol (this storey and the one above), dormer outline in the top storey
                schnittLinien={schnittLinien ?? {}} onSchnittLinien={setSchnittLinien} // 115-08: section lines in the plan (drag, turn round; undo via onGriffStart), the section cuts there
                edit={view === "grundriss" && !sketchEdit ? { tool, draft, hover, customWalls: planWalls, customColumns: sichtbarUnter(brille, customColumns), customWindows: planWindows, selected, multiSel, onPoint, onHover: (/** @type {any} */ q, /** @type {any} */ roh, /** @type {any} */ e, /** @type {number} */ pxJeM) => {
                  const p = planFang(q, roh, e, pxJeM, true);
                  const alt = planHoverRef.current;
                  if (p && alt && p.x === alt.x && p.z === alt.z) return;
                  if (!p && !alt) return;
                  planHoverRef.current = p;
                  setHover(p);
                }, onFinish, onPick, onMarquee, onClear, onMoveWallPt, onMoveWall, onMoveColumn, onMoveOpening, onMovePolyVert, onMoveFootVert, onMoveFootEdge, onInsertFootVert, onDeleteFootVert, onGriffStart: griffStart, onGriffEnde: () => { griffEnde(); fangZeigen(null); },
                  zugTreffer, onAuswahlZugStart: auswahlZugStart, onAuswahlZug: auswahlZug, onAuswahlZugEnde: auswahlZugEnde } : undefined}
                focus={focus2d}
                overlayBounds={sketchEdit ? sketchEditBounds : sketchBounds}
                overlay={(ovArgs) => (<>{(
                  sketchEdit && sketchEditRef.current
                    ? ({ X, Z, SCALE, toMeters, bounds }) => (
                        // 34-05: parametrisches Zeichnen/Ziehen direkt im Plan.
                        // BIM-Editierung ist derweil aus (edit=undefined oben).
                        <SketchEditOverlay
                          sketch={sketchEditRef.current}
                          version={sketchVersion}
                          lastSolve={sketchSolve}
                          tool={sketchTool}
                          draft={sketchDraft}
                          setDraft={setSketchDraft}
                          onAddSegment={sketchAddSegment}
                          onDragPoint={sketchDragPoint}
                          onDragEnd={() => resolveSketch()}
                          X={X}
                          Z={Z}
                          SCALE={SCALE}
                          toMeters={toMeters}
                          bounds={bounds}
                        />
                      )
                    : sketchObj
                      ? ({ X, Z, SCALE }) => (
                          // PW-05: Sketch aus dem BIT Sketcher, read-only. Y-Flip
                          // Sketch (+y oben) ↔ Plan (Z nach unten): Y(wy) = Z(−wy).
                          <g style={{ pointerEvents: "none" }} opacity="0.9">
                            <SketchGeometry sketch={sketchObj} X={X} Y={(wy) => Z(-wy)} scale={SCALE} masstab={0.6} />
                          </g>
                        )
                      : undefined
                )?.(ovArgs)}
                {/* 106-11: marks of unreleased AI changes (dashed frame + "?"), the plan counterpart of the marks on the sheet */}
                {view === "grundriss" && <KiVermerkPlan modell={() => modellRef.current} guids={kiStand?.guids || []} projektId={projectId || null} huellWaende={huelleSichtbar ? model.walls : []}
                  level={ovArgs.level} X={ovArgs.X} Z={ovArgs.Z} SCALE={ovArgs.SCALE} drehung={ovArgs.drehung} aufrecht={ovArgs.aufrecht} />}
                {/* 261111-zs1: numbered pointing points and the text notes of the plan */}
                {view === "grundriss" && <ZeigePunktePlan punkte={zeigePunkte} notizen={planNotizen} level={ovArgs.level} X={ovArgs.X} Z={ovArgs.Z} px={ovArgs.px} aufrecht={ovArgs.aufrecht} />}
                {/* 106-03: the open proposals in the plan (dashed outline; blocked: solid) - the plan is the main view */}
                <PlanVorschau speicher={vorschlaege} modell={() => modellRef.current} projektId={projectId || null} geschosshoehe_m={storeyHeight}
                  level={ovArgs.level} X={ovArgs.X} Z={ovArgs.Z} SCALE={ovArgs.SCALE} />
                {/* Grundriss-Bedienung part 1: snap marker of the plan (one glyph per kind, FangGlyphe) with the name of the snap kind */}
                {view === "grundriss" && fangZeichen && (() => {
                  const f = fangZeichen, px = ovArgs.px, x = ovArgs.X(f.x), y = ovArgs.Z(f.z);
                  const st = f.strahl ? strahlEnden({ x: ovArgs.X(f.strahl.von.x), y: ovArgs.Z(f.strahl.von.z) }, { x, y }, px(40), f.strahl.winkel_grad) : null;
                  const name = /** @type {Record<string, string>} */ (FANG_LABEL)[f.art];
                  return (
                    <g data-testid="bim-fang-marke" data-art={f.art} style={{ pointerEvents: "none" }}>
                      <FangGlyphe x={x} y={y} s={px(1)} art={f.art} strahl={st} testid="bim-fang" textTransform={ovArgs.aufrecht(x, y)} />
                      {name && <text x={x + px(9)} y={y + px(18)} fontSize={px(10)} className="fill-erfolg" data-testid="bim-fang-name" transform={ovArgs.aufrecht(x, y)}>{tz(name)}</text>}
                    </g>
                  );
                })()}
                {/* Grundriss-Bedienung part 2: while the selection is dragged with Alt held, "+ Kopie" up-left of the pointer (the snap name
                    sits down-right, FangGlyphe); the release decides */}
                {view === "grundriss" && zugHinweis?.kopie && (
                  <text x={ovArgs.X(zugHinweis.x) - ovArgs.px(12)} y={ovArgs.Z(zugHinweis.z) - ovArgs.px(12)} textAnchor="end" fontSize={ovArgs.px(11)} fontWeight="600"
                    className="fill-primary" style={{ pointerEvents: "none" }} data-testid="bim-zug-kopie" transform={ovArgs.aufrecht(ovArgs.X(zugHinweis.x), ovArgs.Z(zugHinweis.z))}>{tz("+ Kopie")}</text>
                )}
                {/* Grundriss-Bedienung part 3: the typed length of the wall chain beside the pointer; error state after a refused Enter */}
                {view === "grundriss" && massEingabe && tool === "wall" && draft.length > 0 && hover && (() => {
                  const px = ovArgs.px, x = ovArgs.X(hover.x) + px(14), y = ovArgs.Z(hover.z) + px(14), text = `${massEingabe} m`;
                  return (
                    <g style={{ pointerEvents: "none" }} data-testid="bim-mass-feld" data-fehler={massFehler ? "1" : "0"} transform={ovArgs.aufrecht(ovArgs.X(hover.x), ovArgs.Z(hover.z))}>
                      <rect x={x} y={y} width={px(10 + text.length * 7)} height={px(18)} rx={px(3)} strokeWidth={px(1)}
                        className={massFehler ? "fill-fehler-flaeche stroke-fehler" : "fill-card stroke-border"} />
                      <text x={x + px(5)} y={y + px(13)} fontSize={px(11)} className={massFehler ? "fill-fehler" : "fill-foreground"} data-testid="bim-mass-text">{text}</text>
                    </g>
                  );
                })()}</>)}
              />
              {/* 108-01: the cut layers of the intersection exist for A-A only (bewusste Grenze) — B-B draws the wall rectangles */}
              {view === "schnitt" && schnittAchse === "z" && Array.isArray(schnittMitSeo) && schnittMitSeo.length > 0 && (
                <div className="absolute bottom-9 left-1/2 -translate-x-1/2 z-10 rounded bg-card/90 px-2 py-0.5 text-[11px] text-muted-foreground" data-testid="schnitt-bb-hinweis">
                  {tz("Schnitt B-B zeigt die Wände als Rechtecke — die verschnittenen Schichten gibt es nur im Schnitt A-A.")}
                </div>
              )}
              </div>
              );
            })()}
            {/* 3D-Kontextmenü (Rechtsklick) */}
            {view === "3d" && ctxMenu && (
              <div className="absolute z-20 min-w-[180px] rounded-lg border border-slate-200 bg-white shadow-lg text-xs py-1"
                style={{ left: Math.min(ctxMenu.x, 520), top: ctxMenu.y }} onMouseLeave={() => setCtxMenu(null)}>
                <div className="px-3 py-1 text-[10px] text-slate-400 border-b">
                  {{ wall: "Wand", column: "Stütze", zone: "Raum", cslab: "Decke", croof: "Dach", wallShell: "Hüllwand", window: "Fenster", door: "Tür", slab: "Decke", parapet: "Attika", context: "Umgebungsgebäude" }[ctxMenu.hit.kind] || "Objekt"}
                </div>
                {ctxMenu.hit.kind === "wall" && (
                  <>
                    <div className="px-3 pt-1.5 pb-0.5 text-[10px] text-slate-400">Aufbau</div>
                    {aufbautenListe().map((c) => (
                      <button key={c.id} onClick={() => { setWallComposite(c.id, ctxMenu.hit.id); setCtxMenu(null); }}
                        className="w-full text-left px-3 py-1 hover:bg-slate-50 text-slate-700">{c.name}</button>
                    ))}
                    <div className="px-3 pt-1.5 pb-0.5 text-[10px] text-slate-400 border-t">Referenzlinie</div>
                    {bezugWahl(tz).map(([v, l, h]) => (
                      <button key={v} title={h} onClick={() => { setCustomWalls((ws) => ws.map((w) => w._idx === ctxMenu.hit.id ? { ...w, refLine: v } : w)); setCtxMenu(null); }}
                        className="w-full text-left px-3 py-1 hover:bg-slate-50 text-slate-700">{l}</button>
                    ))}
                    <button onClick={ctxDuplicate} className="w-full flex items-center gap-1.5 text-left px-3 py-1.5 mt-1 border-t text-slate-700 hover:bg-slate-50"><Copy className="w-3 h-3" /> Duplizieren (+1 m)</button>
                    <button onClick={ctxDelete} className="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50">Löschen</button>
                  </>
                )}
                {(["column", "zone", "cslab", "croof"].includes(ctxMenu.hit.kind) || ((ctxMenu.hit.kind === "window" || ctxMenu.hit.kind === "door") && ctxMenu.hit.id != null)) && (
                  <>
                    <button onClick={ctxDuplicate} className="w-full flex items-center gap-1.5 text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50"><Copy className="w-3 h-3" /> Duplizieren (+1 m)</button>
                    <button onClick={ctxDelete} className="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50">Löschen</button>
                  </>
                )}
                {/* 108-06 / 108-13: stairs and dormers — delete only (no +1 m copy: a dormer lives on its edge, a stair in its room) */}
                {["stair", "gaube", "vordach"].includes(ctxMenu.hit.kind) && ctxMenu.hit.id != null && (
                  <button onClick={ctxDelete} className="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50">Löschen</button>
                )}
                {!["wall", "column", "zone", "cslab", "croof", "stair", "gaube", "vordach"].includes(ctxMenu.hit.kind) && !((ctxMenu.hit.kind === "window" || ctxMenu.hit.kind === "door") && ctxMenu.hit.id != null) && (
                  <div className="px-3 py-1.5 text-slate-400">Keine Optionen (Hüllen-/Umgebungselement)</div>
                )}
              </div>
            )}

            {/* ---- BIM-E: Attribute-Panel der Auswahl (Einzel- bzw. letztes Element der Mehrfachauswahl) ---- */}
            {(() => {
              if (attrHidden) return null;
              const panelSel = selected || attrSel; // Einzelauswahl hat Vorrang, sonst letztes Element der Mehrfachauswahl
              if (!panelSel) return null;
              const numCls = "w-20 rounded border border-slate-300 px-1 py-0.5 text-right bg-white";
              const selCls = "rounded border border-slate-300 px-1 py-0.5 bg-white max-w-[120px]";
              // Plain-Funktion (kein Komponententyp!) -> Inputs verlieren beim Tippen nicht den Fokus.
              const field = (label, child) => (
                <label key={label} className="flex items-center justify-between gap-2 px-3 py-1 text-[11px] text-slate-600">
                  <span className="text-slate-500">{label}</span>{child}
                </label>
              );
              const storeyOpts = ebenenListe(model).map((s) => <option key={s.level} value={s.level}>{s.name}</option>); // 107-13: basements included, ascending
              /**
               * 108-04: rule windows of ONE hull edge (model field autoFenster.kanten, regelOeffnungen.kanteSetzen) — "Automatisch" = the
               * house rule (none next to an own opening, D-EFH-03; none in the basement), "An" = also next to own openings and in the
               * basement (there only above the ground), "Aus" = none. One undo step (setAutoFensterSchritt).
               * @param {{level?: number, edge?: number}} wand hull wall
               */
              const kantenFeld = (wand) => {
                const wahl = kantenWahl(autoFenster, wand);
                return field(tz("Regelfenster dieser Kante"), (
                  <select className={selCls} data-testid="regelfenster-kante" aria-label={tz("Regelfenster dieser Kante")} value={wahl === true ? "an" : wahl === false ? "aus" : "auto"}
                    title={tz("Automatisch: je etwa 3,5 m ein Regelfenster, außer die Kante hat ein eigenes Fenster oder eine eigene Tür (im Keller keine). An: auch neben eigenen Öffnungen, im Keller nur über dem Gelände. Aus: keine.")}
                    onChange={(e) => { const v = e.target.value; setAutoFensterSchritt((/** @type {any} */ c) => kanteSetzen(c, wand, v === "an" ? true : v === "aus" ? false : undefined)); }}>
                    <option value="auto">{tz("Automatisch")}</option><option value="an">{tz("An")}</option><option value="aus">{tz("Aus")}</option>
                  </select>
                ));
              };
              // 73-07: condition + Erfassungsgrad rows, only in an existing-building project.
              const zfOpts = { bauart: bauartVon(project).bauart, field, selCls, t: tz };
              // 97-02a: data sheet rows under the attributes (same element object, optional fields).
              const sbCtx = { projektId: projectId || null, storeyHeight, geschosse: gs };
              const sbFelder = (el, typ, quelle, patch, extra = {}, felderOpt = {}) => steckbriefFelder(steckbrief(el, typ, { ...sbCtx, quelle, ...extra }), patch,
                { field, selCls, t: tz, schichtStatus: zfOpts.bauart === "bestand" ? { wert: el?.schicht_status || null } : null,
                  schichtDetail: { funktion: el?.schicht_funktion || null, prioritaet: el?.schicht_prioritaet || null }, ...felderOpt }); // 107-03: layer function/priority rows
              let title = "Objekt", body = null, readOnly = false, favSpec = null; // favSpec: ★-Favorit aus der Auswahl (BIM-F)

              if (panelSel.type === "wall") {
                const w = customWalls.find((x) => x._idx === panelSel.index); if (!w) return null;
                const hasComp = !!compositeById(w.composite);
                title = "Wand"; favSpec = { tool: "wall", composite: w.composite || null };
                body = [
                  field("Geschoss", <select className={selCls} value={w.level} onChange={(e) => patchWall(w._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  // Grundriss-Bedienung part 1: typed length — the start a stays, the end b moves along the wall; openings stay clamped in it
                  field(tz("Länge (m)"), <ZahlFeld className={numCls} step="0.05" min={0} max={500} value={Math.round(Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) * 1000) / 1000}
                    onCommit={(v) => wandLaengeEintragen(w._idx, v)} ariaLabel={tz("Länge (m)")} testid="wand-laenge" />),
                  // 107-02 (D-BK-04): the top edge either stays absolute (`height`) or follows a storey (`oberkante_bezug: "geschoss"`, + offset)
                  field(tz("Oberkante"), <select className={selCls} value={oberkanteFolgtGeschoss(w) ? "geschoss" : "absolut"} aria-label={tz("Oberkante")}
                    onChange={(e) => patchWall(w._idx, e.target.value === "geschoss"
                      ? { oberkante_bezug: "geschoss", oberkante_geschosse: w.oberkante_geschosse ?? 1, oberkante_versatz_m: w.oberkante_versatz_m ?? 0 }
                      : { oberkante_bezug: "absolut", height: Math.round(wandHoehe(w, gs) * 100) / 100 })}>
                    <option value="absolut">{tz("absolut")}</option><option value="geschoss">{tz("bis Geschoss (+Versatz)")}</option></select>),
                  ...(oberkanteFolgtGeschoss(w) ? [
                    // 107-02 review fix: how many storeys the wall reaches up (default 1 = the storey above; 2 = a wall over two storeys)
                    field(tz("Geschosse bis Oberkante"), <ZahlFeld className={numCls} step="1" min={1} max={Math.max(1, ebenenGrenzen(model).max + 1 - w.level)} value={Math.max(1, Math.round(w.oberkante_geschosse ?? 1))} onCommit={(v) => patchWall(w._idx, { oberkante_geschosse: Math.max(1, Math.round(v) || 1) })} ariaLabel={tz("Geschosse bis Oberkante")} testid="wand-oberkante-geschosse" />),
                    field(tz("Versatz Oberkante (m)"), <ZahlFeld className={numCls} step="0.05" min={-2} max={2} value={w.oberkante_versatz_m ?? 0} onCommit={(v) => patchWall(w._idx, { oberkante_versatz_m: v })} ariaLabel={tz("Versatz Oberkante (m)")} />),
                    field("Höhe (m)", <span className="text-muted-foreground" data-testid="wand-hoehe-abgeleitet">{wandHoehe(w, gs).toFixed(2)}</span>),
                  ] : [
                    field("Höhe (m)", <ZahlFeld className={numCls} step="0.1" min={2} max={8} value={w.height ?? storeyHeight} onCommit={(v) => patchWall(w._idx, { height: v })} ariaLabel="Höhe (m)" />),
                  ]),
                  field(tz("Versatz Unterkante (m)"), <ZahlFeld className={numCls} step="0.05" min={-2} max={2} value={w.unterkante_versatz_m ?? 0} onCommit={(v) => patchWall(w._idx, { unterkante_versatz_m: v })} ariaLabel={tz("Versatz Unterkante (m)")} />),
                  field("Aufbau", <select className={selCls} value={w.composite || "single24"} onChange={(e) => patchWall(w._idx, { composite: e.target.value })} data-testid="wand-aufbau">{aufbautenListe().map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>),
                  field(tz("Oberfläche aus dem Katalog"), <select className={selCls} value={w.erscheinung || ""} data-testid="wand-erscheinung" aria-label={tz("Oberfläche aus dem Katalog")}
                    onChange={(e) => patchWall(w._idx, { erscheinung: e.target.value || undefined })}>
                    <option value="">{tz("Aufbau oder Standard")}</option>
                    {wandOberflaechen().map((s) => <option key={s.schluessel} value={s.schluessel}>{s.name}</option>)}
                  </select>),
                  // 107-03 task 5: copy the build-up into the project / edit a project build-up (fachlayer aufbauten_layer)
                  ...aufbauEditorFelder({ layer: aufbautenLayer, setLayer: setAufbautenLayer, composite: w.composite || null, dicke_m: w.thickness,
                    // id = null: the build-up was deleted, the wall keeps its thickness (m)
                    waehlen: (id, d) => patchWall(w._idx, id ? { composite: id } : { composite: undefined, thickness: d }),
                    // per-layer settings are stored by layer index: they move with the layers behind a removed one (walls and slabs of this build-up)
                    schichtEntfernt: (id, i) => { const neu = (/** @type {any[]} */ liste) => liste.map((el) => (el.composite === id ? { ...el, ...(overridesNachEntfernen(el, i) || {}) } : el)); setCustomWalls(neu); setCustomSlabs(neu); },
                    geloescht: (id) => { setWallComp((c) => (c === id ? "single24" : c)); setFavs((fs) => fs.filter((f) => f.composite !== id)); },
                    verwendet: (id) => customWalls.filter((x) => x.composite === id).length + customSlabs.filter((x) => x.composite === id).length + (envComposite === id ? 1 : 0), field, selCls, numCls, t: tz }),
                  !hasComp && field("Dicke (m)", <ZahlFeld className={numCls} step="0.05" min={0.1} max={0.6} value={w.thickness ?? 0.3} testid="wand-dicke-feld" ariaLabel={tz("Dicke (m)")} onCommit={(v) => patchWall(w._idx, { thickness: v })} />),
                  field("Bezug", <select className={selCls} value={w.refLine || "center"} onChange={(e) => patchWall(w._idx, { refLine: e.target.value })} data-testid="wand-bezug">{bezugWahl(tz).map(([v, l, h]) => <option key={v} value={v} title={h}>{l}</option>)}</select>),
                  // 107-11: a wall that does not bound rooms (free-standing partition) is left out of the room detection; stored only when false
                  field(tz("Raumbegrenzend"), <input type="checkbox" className="accent-primary" checked={w.raumbegrenzend !== false} data-testid="wand-raumbegrenzend" aria-label={tz("Raumbegrenzend")}
                    onChange={(e) => patchWall(w._idx, { raumbegrenzend: e.target.checked ? undefined : false })} />),
                  ...zustandFelder(w, (p) => patchWall(w._idx, p), zfOpts),
                  ...(() => { const ty = typFuerWand(w); return sbFelder(w, ty.typ, "customWalls", (p) => patchWall(w._idx, p), { typAbgeleitet: ty.abgeleitet, verschneidung: vInfo(`cw:${w._idx}`), abschraegung: seoInfo(`cw:${w._idx}`) }); })(),
                  ...seoFelder(`cw:${w._idx}`, field, selCls), // 107-10
                ];
              } else if (panelSel.type === "column") {
                const c = customColumns.find((x) => x._idx === panelSel.index); if (!c) return null;
                title = "Stütze";
                body = [
                  field("Geschoss", <select className={selCls} value={c.level} onChange={(e) => patchColumn(c._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  field("Größe (m)", <ZahlFeld className={numCls} step="0.05" min={0.2} max={1.2} value={c.size ?? 0.4} onCommit={(v) => patchColumn(c._idx, { size: v })} ariaLabel="Größe (m)" />),
                  ...zustandFelder(c, (p) => patchColumn(c._idx, p), zfOpts),
                  ...sbFelder(c, "stuetze", "customColumns", (p) => patchColumn(c._idx, p)),
                ];
              } else if (panelSel.type === "opening") {
                const scope = panelSel.scope || "custom";
                const o = (scope === "env" ? envOpenings : customWindows).find((x) => x._idx === panelSel.index); if (!o) return null;
                const types = o.kind === "door" ? DOOR_TYPES : WINDOW_TYPES;
                const ohneFuellung = istOeffnungOhneFuellung(o); // 107-04: opening without a filling (IfcOpeningElement only)
                title = o.kind === "door" ? "Tür" : ohneFuellung ? tz("Öffnung") : "Fenster"; favSpec = ohneFuellung ? null : { tool: o.kind, typeId: o.typeId };
                // 107-04: own sizes (empty = the size of the type) and the height anchor of the sill; the lintel is shown, not stored
                const wirtO = wirtVon(o, wirtModell);
                const mO = wirtO ? masseAmWand(o, wirtO.wand, wirtO.wand.unterkante_m) : oeffnungsMasse(o);
                const typ0 = openingTypeById(o.kind, o.typeId);
                const masseFeld = (feld, platz, label, min) => field(label, <ZahlFeld className={numCls} step="0.05" min={Number(min)} placeholder={String(platz)} title={tz("leer = Maß des Typs")}
                  value={o[feld] ?? ""} ariaLabel={label} testid={`oeffnung-${feld}`} onCommit={(v) => patchOpening(o._idx, scope, { [feld]: v })} onLeer={() => patchOpening(o._idx, scope, { [feld]: undefined })} />);
                body = [
                  field("Art", <select className={selCls} value={o.kind} onChange={(e) => { const k = e.target.value; const def = k === "door" ? DOOR_TYPES[0].id : k === "oeffnung" ? "oeffnung" : WINDOW_TYPES[0].id; patchOpening(o._idx, scope, { kind: k, typeId: def }); }}><option value="window">Fenster</option><option value="door">Tür</option><option value="oeffnung">{tz("Öffnung (ohne Füllung)")}</option></select>),
                  ...(ohneFuellung ? [] : [field("Typ", <select className={selCls} value={o.typeId} onChange={(e) => patchOpening(o._idx, scope, { typeId: e.target.value })}>{types.map((ty) => <option key={ty.id} value={ty.id}>{tz(ty.name)}</option>)}</select>)]),
                  field("Position (m)", <ZahlFeld className={numCls} step="0.25" min={0.2} value={+o.u.toFixed(2)} testid="oeffnung-u" ariaLabel={tz("Abstand (m)")} onCommit={(v) => patchOpening(o._idx, scope, { u: Math.max(0.2, v) })} />),
                  masseFeld("width", typ0.w, tz("Breite (m)"), "0.1"),
                  masseFeld("height", typ0.h, tz("Höhe (m)"), "0.1"),
                  masseFeld("sill", typ0.sill, tz("Brüstung (m)"), "0"),
                  field(tz("Brüstung ab"), <select className={selCls} value={BRUESTUNG_BEZUEGE.includes(o.bruestung_bezug) ? o.bruestung_bezug : "wand_uk"} data-testid="oeffnung-bezug" aria-label={tz("Höhenbezug der Brüstung")}
                    title={tz("Woher die Brüstung gemessen wird: Wand-Unterkante, Oberkante Rohdecke (OKRD) oder Oberkante Fertigfußboden (OKFF)")}
                    onChange={(e) => patchOpening(o._idx, scope, { bruestung_bezug: e.target.value === "wand_uk" ? undefined : e.target.value })}>
                    <option value="wand_uk">{tz("Wand-Unterkante")}</option><option value="okrd">{tz("OK Rohdecke (OKRD)")}</option><option value="okff">{tz("OK Fertigfußboden (OKFF)")}</option></select>),
                  field(tz("Sturz (m)"), <span className="text-muted-foreground" data-testid="oeffnung-sturz">{mO.sturz.toFixed(2)}</span>),
                  // 124-10: fall-protection height of the fixed lower glazing (empty = default by fall height: 0.90 m, above 12 m 1.10 m)
                  ...(() => {
                    const fv = festverglasungUnten(o, mO, wirtO ? fallhoeheAn(wirtO.wand, wirtO.u ?? o.u, mO.w, wirtO.wand.unterkante_m) : 0); // 108-10b: terrain in front
                    if (!fv) return [];
                    return [
                      field(tz("Absturzsicherung (m)"), <ZahlFeld className={numCls} step="0.05" min={0.5} max={2} placeholder={fv.absturzhoehe_m.toFixed(2)} value={o.absturzhoehe ?? ""}
                        title={tz("Oberkante der festen, absturzsichernden Verglasung über Unterkante Öffnung; leer = Vorgabe nach Absturzhöhe (bis 12 m 0,90 m, darüber 1,10 m, BayBO Art. 36 Abs. 4)")}
                        ariaLabel={tz("Absturzsicherung (m)")} testid="oeffnung-absturzhoehe"
                        onCommit={(v) => patchOpening(o._idx, scope, { absturzhoehe: v })} onLeer={() => patchOpening(o._idx, scope, { absturzhoehe: undefined })} />),
                      <p key="absturz-hinweis" className="px-3 py-1 text-[10px] leading-snug text-warnung" data-testid="oeffnung-absturz-hinweis">
                        {tz("Feste Verglasung unten absturzsichernd nach")} {ABSTURZ_NORM} {tz("(Kategorie A) — Nachweis durch Hersteller oder Prüfzeugnis; Höhe ab Unterkante Öffnung, bei Fußbodenaufbau Brüstung ab OKFF wählen.")}
                        {fv.riegel_m == null ? ` ${tz("Kein Riegel: das Element ist niedriger als die Absturzsicherung.")}` : ""}
                      </p>,
                    ];
                  })(),
                  // 124-11: glazing of this window (empty = project default; Uw is the data-sheet U-value `u_wert`, one field for both places)
                  ...(o.kind === "window" ? (() => {
                    const pv = verglasungVon(null, verglasung);
                    return /** @type {Array<["ug"|"u_wert"|"g", string, number, number]>} */ ([["ug", "Ug (W/(m²K))", pv.ug, MAX_U_GLAS], ["u_wert", "Uw (W/(m²K))", pv.uw, MAX_U_GLAS], ["g", tz("g-Wert"), pv.g, 1]])
                      .map(([k, label, platz, max]) => field(label, <ZahlFeld className={numCls} step="0.05" min={0.01} max={max} placeholder={String(platz).replace(".", ",")} value={o[k] ?? ""}
                        title={tz("leer = Verglasung des Projekts")} ariaLabel={label} testid={`oeffnung-${k}`}
                        onCommit={(v) => patchOpening(o._idx, scope, { [k]: v })} onLeer={() => patchOpening(o._idx, scope, { [k]: undefined })} />));
                  })() : []),
                  field(tz("Rahmenbaustoff"), <select className={selCls} value={o.rahmen || ""} data-testid="oeffnung-rahmen" aria-label={tz("Rahmenbaustoff")}
                    onChange={(e) => patchOpening(o._idx, scope, { rahmen: e.target.value || undefined })}>
                    <option value="">{tz("wie bisher")}</option>
                    {rahmenBaustoffe().map((s) => <option key={s.schluessel} value={s.schluessel}>{s.name}</option>)}
                  </select>),
                  field(tz("Glasbaustoff"), <select className={selCls} value={o.glas || ""} data-testid="oeffnung-glas" aria-label={tz("Glasbaustoff")}
                    onChange={(e) => patchOpening(o._idx, scope, { glas: e.target.value || undefined })}>
                    <option value="">{tz("wie bisher")}</option>
                    {glasBaustoffe().map((s) => <option key={s.schluessel} value={s.schluessel}>{s.name}</option>)}
                  </select>),
                  // 108-05: hinge and swing of a door (additive fields; defaults links/innen = the picture before 108-05), "Spiegeln" flips the hinge
                  ...(o.kind === "door" && o.typeId !== "sliding" ? [
                    field(tz("Anschlag"), <span className="flex items-center gap-1">
                      <select className={selCls} value={o.anschlag === "rechts" ? "rechts" : "links"} data-testid="tuer-anschlag" aria-label={tz("Anschlag")} onChange={(e) => patchOpening(o._idx, scope, { anschlag: e.target.value === "rechts" ? "rechts" : undefined })}>
                        <option value="links">{tz("links")}</option><option value="rechts">{tz("rechts")}</option></select>
                      <button type="button" className="underline" data-testid="tuer-spiegeln" onClick={() => patchOpening(o._idx, scope, { anschlag: o.anschlag === "rechts" ? undefined : "rechts" })}>{tz("Spiegeln")}</button></span>),
                    field(tz("Aufschlag"), <select className={selCls} value={o.aufschlag === "aussen" ? "aussen" : "innen"} data-testid="tuer-aufschlag" aria-label={tz("Aufschlag")} onChange={(e) => patchOpening(o._idx, scope, { aufschlag: e.target.value === "aussen" ? "aussen" : undefined })}>
                      <option value="innen">{tz("innen")}</option><option value="aussen">{tz("außen")}</option></select>),
                  ] : []),
                  // W-1118-24: light well in front of a window of a hull wall (part of the opening; record field `lichtschacht`, absent = none)
                  ...(scope === "env" && o.kind !== "door" ? (() => {
                    const lsRec = o.lichtschacht && typeof o.lichtschacht === "object" ? o.lichtschacht : {};
                    const lsSetzen = (/** @type {Record<string, any>} */ p) => {
                      const neu = { ...lsRec, ...p };
                      for (const k of Object.keys(neu)) if (neu[k] === undefined) delete neu[k];
                      patchOpening(o._idx, scope, { lichtschacht: neu });
                    };
                    const an = !!lichtschachtVon(o);
                    const k = an ? lichtschaechte.find((x) => x.schluessel === `env:${o.level}:${o.edge}:${o._idx}`) : null;
                    // the sill against the ground in front (the check of 108-10) — warning without a well, a note for a very deep one
                    const sillO = wirtO ? wirtO.wand.unterkante_m + mO.sill : null;
                    const gg = wirtO && gelaendeFn && sillO != null ? oeffnungGegenGelaende({ a: wirtO.wand.a, b: wirtO.wand.b, u: wirtO.u ?? o.u, breite_m: mO.w, bruestung_m: sillO, oben_m: sillO + mO.h, umriss: model.footprint, hoeheFn: gelaendeFn }) : null;
                    const pr = kellerfensterPruefung({ unter_m: gg ? gg.unter_m : null, schacht: k || null });
                    const z = (/** @type {number} */ v) => koteZahl(v);
                    return [
                      field(tz("Lichtschacht"), <input type="checkbox" className="accent-primary" checked={an} data-testid="oeffnung-lichtschacht" aria-label={tz("Lichtschacht")}
                        onChange={(e) => patchOpening(o._idx, scope, { lichtschacht: e.target.checked ? {} : undefined })} />),
                      ...(an ? [
                        field(tz("Schachttiefe (m)"), <ZahlFeld className={numCls} step="0.05" min={0.2} max={3} placeholder={String(LICHTSCHACHT_STANDARD.tiefe_m)} value={lsRec.tiefe_m ?? ""}
                          title={tz("Lichte Tiefe vor der Außenfläche der Wand; leer = 0,40 m (Annahme: übliches Fertigteil)")} ariaLabel={tz("Schachttiefe (m)")} testid="lichtschacht-tiefe"
                          onCommit={(v) => lsSetzen({ tiefe_m: v })} onLeer={() => lsSetzen({ tiefe_m: undefined })} />),
                        field(tz("Schachtbreite (m)"), <ZahlFeld className={numCls} step="0.05" min={0.3} max={6} placeholder={(mO.w + 2 * LICHTSCHACHT_STANDARD.seitlich_m).toFixed(2)} value={lsRec.breite_m ?? ""}
                          title={tz("Lichte Breite längs der Wand; leer = Fensterbreite + 2 × 0,10 m")} ariaLabel={tz("Schachtbreite (m)")} testid="lichtschacht-breite"
                          onCommit={(v) => lsSetzen({ breite_m: v })} onLeer={() => lsSetzen({ breite_m: undefined })} />),
                        field(tz("Rost"), <select className={selCls} value={lichtschachtVon(o)?.rost || "maschen"} data-testid="lichtschacht-rost" aria-label={tz("Rost")}
                          onChange={(e) => lsSetzen({ rost: e.target.value === "maschen" ? undefined : e.target.value })}>
                          {Object.entries(LICHTSCHACHT_ROSTE).map(([kk, label]) => <option key={kk} value={kk}>{tz(label)}</option>)}</select>),
                        ...(k ? [field(tz("Schachthöhen"), <span className="text-muted-foreground" data-testid="lichtschacht-hoehen" data-oben={k.oben_m} data-boden={k.boden_m} data-quelle={k.quelle}
                          title={tz(k.quelle === "gelaende" ? "Oberkante Rost = maßgebendes Gelände an der Außenkante des Schachts (höchster Punkt, Höhen je Gebäudeecke)" : "Kein Gelände modelliert: Oberkante Rost = Sturz des Fensters (Annahme)")}>
                          {tz("UK {{u}} · OK Rost {{o}} · {{h}} m").replace("{{u}}", z(k.boden_m)).replace("{{o}}", z(k.oben_m)).replace("{{h}}", z(k.hoehe_m))}</span>)] : []),
                      ] : []),
                      ...(pr.status !== "pass" ? [<p key="lichtschacht-pruefung" className="px-3 py-1 text-[10px] leading-snug text-warnung" data-testid="lichtschacht-pruefung" data-code={pr.code}>
                        {pr.code === "ohne_schacht"
                          ? tz("Brüstung {{m}} m unter Gelände ohne Lichtschacht — Lichtschacht, Abgrabung oder dichtes Festelement vorsehen (Hinweis, keine Sperre).").replace("{{m}}", z(pr.unter_m ?? 0))
                          : tz("Lichtschacht tiefer als 1,30 m — Aufstockelement, Ortbetonschacht oder Abgrabung prüfen (Hinweis).")}
                      </p>] : []),
                    ];
                  })() : []),
                  field("Lage", <span className="text-slate-400">{scope === "env" ? "Hüllwand" : "Innenwand"}</span>),
                  ...zustandFelder(o, (p) => patchOpening(o._idx, scope, p), zfOpts),
                  ...sbFelder(o, o.kind === "door" ? (scope === "env" ? "tuer-aussen" : "tuer-innen") : ohneFuellung ? "oeffnung" : "fenster", `oeffnung|${scope === "env" ? `env:${o.level}:${o.edge}` : `cw:${o.wallIdx}`}|${o.kind}|${o._idx}`, (p) => patchOpening(o._idx, scope, p)),
                ];
              } else if (panelSel.type === "zone") {
                const z = customZones.find((x) => x._idx === panelSel.index); if (!z) return null;
                const area = Math.abs(z.points.reduce((a, p, i) => { const q = z.points[(i + 1) % z.points.length]; return a + (p.x * q.z - q.x * p.z); }, 0) / 2);
                title = "Raum";
                body = [
                  field("Name", <input type="text" className="w-28 rounded border border-slate-300 px-1 py-0.5 bg-white" value={z.name} onChange={(e) => patchZone(z._idx, { name: e.target.value })} />),
                  field(tz("Bodenbelag"), <select className={selCls} value={z.belag || ""} data-testid="zone-belag" aria-label={tz("Bodenbelag")}
                    onChange={(e) => patchZone(z._idx, { belag: e.target.value || undefined })}>
                    <option value="">{tz("Markierung, kein Belag")}</option>
                    {bodenBelaege().map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>),
                  field("Geschoss", <select className={selCls} value={z.level} onChange={(e) => patchZone(z._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  field("Fläche", <span className="text-slate-500">{area.toFixed(1)} m²</span>),
                  // 107-11 (BK-53/54): measuring rule, net area (columns, shafts, with "referenzlinie" the wall bodies deducted) and DIN 277 group
                  field(tz("Messregel"), <select className={selCls} value={messregelVon(z)} data-testid="raum-messregel" aria-label={tz("Messregel")}
                    onChange={(e) => patchZone(z._idx, { messregel: e.target.value === "referenzlinie" ? "referenzlinie" : undefined })}>
                    <option value="innenkante">{tz("Innenkante")}</option><option value="referenzlinie">{tz("Referenzlinie")}</option></select>),
                  field(tz("Netto-Fläche"), <span className="text-muted-foreground" data-testid="raum-netto">{nettoFlaeche_m2(z, { stuetzen: customColumns, zonen: customZones, waende: [...model.walls, ...customWalls] }).toFixed(2)} m²</span>),
                  // 124-12 (W-1118-06): living area after WoFlV — attic rooms by clear height (§ 4 Nr. 1–2), stairs/basement/balcony by rule
                  (() => {
                    const w = woflvRaum(z, nettoFlaeche_m2(z, { stuetzen: customColumns, zonen: customZones, waende: [...model.walls, ...customWalls] }), dgHoehen);
                    const titel = tz(w.grund) + (w.hoehen ? ` · ${tz("unter 1 m")} ${w.hoehen.unter1m_m2.toFixed(2)} m² · ${tz("1–2 m")} ${w.hoehen.zwischen1und2m_m2.toFixed(2)} m² · ${tz("ab 2 m")} ${w.hoehen.ab2m_m2.toFixed(2)} m²` : "");
                    return field(tz("Wohnfläche (WoFlV)"), <span className="text-muted-foreground" data-testid="raum-woflv" data-regel={w.regel} title={titel}>{w.woflv_m2.toFixed(2)} m²{w.faktor < 1 ? ` (${Math.round(w.faktor * 100)} %)` : ""}</span>);
                  })(),
                  field(tz("DIN 277"), <select className={selCls} value={z.din277_gruppe || ""} data-testid="raum-din277" aria-label={tz("DIN-277-Gruppe")}
                    onChange={(e) => patchZone(z._idx, { din277_gruppe: e.target.value || undefined })}>
                    <option value="">{tz("abgeleitet: {{gruppe}}").replace("{{gruppe}}", tz(DIN277_ZU_NUTZUNG[din277Gruppe({ ...z, din277_gruppe: undefined }).gruppe]?.label || ""))}</option>
                    {Object.entries(DIN277_ZU_NUTZUNG).map(([k, v]) => <option key={k} value={k}>{tz(v.label)}</option>)}</select>),
                  // W-1118-26: habitable room (stated or derived) and the window-area proof 1/8 (BayBO Art. 45 Abs. 2) — a hint, not a block
                  field(tz("Aufenthaltsraum"), <select className={selCls} value={z.aufenthaltsraum === true ? "ja" : z.aufenthaltsraum === false ? "nein" : ""} data-testid="raum-aufenthalt" aria-label={tz("Aufenthaltsraum")}
                    onChange={(e) => patchZone(z._idx, { aufenthaltsraum: e.target.value === "ja" ? true : e.target.value === "nein" ? false : undefined })}>
                    <option value="">{tz("abgeleitet: {{gruppe}}").replace("{{gruppe}}", aufenthaltsraumVon({ ...z, aufenthaltsraum: undefined }).ja ? tz("ja") : tz("nein"))}</option>
                    <option value="ja">{tz("ja")}</option><option value="nein">{tz("nein")}</option></select>),
                  (() => {
                    const n = raumNachweise.get(z._idx)?.fenster;
                    if (!n || n.status === "entfaellt") return field(tz("Fensterfläche"), <span className="text-muted-foreground" data-testid="raum-fenster" data-status="entfaellt">{tz("kein Aufenthaltsraum")}</span>);
                    return field(tz("Fensterfläche"), <span className={n.status === "warn" ? "text-warnung" : "text-muted-foreground"} data-testid="raum-fenster" data-status={n.status}
                      title={`${n.norm}: ${tz("Rohbaumaß der Fenster mindestens 1/8 der Netto-Grundfläche")} · ${n.anzahl} ${tz("Fenster")}`}>
                      {`${n.fenster_m2.toFixed(2)} m² ${n.status === "warn" ? "<" : "≥"} ${n.bedarf_m2.toFixed(2)} m² (1/8)`}</span>);
                  })(),
                  // W-1118-12: underfloor heating yes / no / not stated (read by Haustechnik and the IFC export)
                  field(tz("Fußbodenheizung"), <select className={selCls} value={hatFussbodenheizung(z) === true ? "ja" : hatFussbodenheizung(z) === false ? "nein" : ""} data-testid="raum-fbh" aria-label={tz("Fußbodenheizung")}
                    onChange={(e) => patchZone(z._idx, { fussbodenheizung: e.target.value === "ja" ? true : e.target.value === "nein" ? false : undefined })}>
                    <option value="">{tz("keine Angabe")}</option><option value="ja">{tz("ja")}</option><option value="nein">{tz("nein")}</option></select>),
                  ...sbFelder(z, "raum", "customZones", (p) => patchZone(z._idx, p)),
                ];
              } else if (panelSel.type === "slab") {
                const s = customSlabs.find((x) => x._idx === panelSel.index); if (!s) return null;
                title = "Decke";
                const sLage = deckenLage(s, gs, "decke");
                body = [field("Geschoss", <select className={selCls} value={s.level} onChange={(e) => patchSlab(s._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  // 107-02: thickness and reference side of the slab (default 0.22 m, upper edge on the storey ceiling = today)
                  field(tz("Dicke (m)"), <ZahlFeld className={numCls} step="0.01" min={0.05} max={1} value={+sLage.dicke_m.toFixed(3)} onCommit={(v) => patchSlab(s._idx, { dicke_m: v })} ariaLabel={tz("Dicke (m)")} />),
                  field(tz("Bezug"), <select className={selCls} value={s.bezug === "unten" ? "unten" : "oben"} title={tz("Welche Kante der Decke auf der Geschossebene liegt")} aria-label={tz("Bezug der Decke")} onChange={(e) => patchSlab(s._idx, { bezug: e.target.value })}><option value="oben">{tz("Oberkante auf Geschossebene")}</option><option value="unten">{tz("Unterkante auf Geschossebene")}</option></select>),
                  // 107-04: holes of the slab (`oeffnungen`), drawn with the tool "Öffnung" on the slab in 3D
                  ...((s.oeffnungen || []).length ? [field(tz("Öffnungen"), <span className="flex items-center gap-1"><span data-testid="decke-oeffnungen">{s.oeffnungen.length}</span>
                    <button type="button" className="text-destructive hover:underline" onClick={() => patchSlab(s._idx, { oeffnungen: s.oeffnungen.length > 1 ? s.oeffnungen.slice(0, -1) : undefined })}>{tz("letzte entfernen")}</button></span>)] : []),
                  // 107-03 task 5: optional build-up of the slab from the project build-ups (data and data sheet only; the thickness above still leads the geometry)
                  ...(Object.keys(aufbautenLayer?.aufbauten || {}).length ? [field("Aufbau", <select className={selCls} value={s.composite || ""} data-testid="decke-aufbau" aria-label={tz("Projektaufbau")}
                    onChange={(e) => patchSlab(s._idx, { composite: e.target.value || undefined })}><option value="">—</option>{aufbautenListe().filter((c) => aufbautenLayer?.aufbauten?.[c.id]).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>)] : []),
                  ...zustandFelder(s, (p) => patchSlab(s._idx, p), zfOpts), ...sbFelder(s, "decke", "customSlabs", (p) => patchSlab(s._idx, p), { verschneidung: vInfo(`decke:${s._idx}`) })];
              } else if (panelSel.type === "stair") {
                // 108-06 / 115-13: the stair rows (type with preview, straight flight or two flights with landing, derived values, DIN 18065
                // warnings — never a block) live in the lazily loaded TreppeInspektor; every change goes through patchStair (undo + autosave)
                const st = customStairs.find((x) => x._idx === panelSel.index); if (!st) return null;
                title = tz("Treppe");
                body = [<TeilFehlergrenze key="treppe" teil="TreppeInspektor" hinweis="Treppen-Eingaben nicht verfügbar – neu laden" className="m-2"><React.Suspense fallback={null}><TreppeInspektor st={st} model={model} gs={gs} field={field} numCls={numCls} selCls={selCls} storeyOpts={storeyOpts} patch={(/** @type {Record<string, any>} */ p) => patchStair(st._idx, p)} /></React.Suspense></TeilFehlergrenze>];
              } else if (panelSel.type === "gaube") {
                // 108-13: Schleppgaube on the global roof — edge, position, slope, setback, front height, window; derived depth/ridge and the checks
                const g = gauben.find((x) => x._idx === panelSel.index); if (!g) return null;
                // Musterhaus 16.12.2026: computed from the drawn copy, so the automatic post at an inner wall shows in the fields
                const erg = gaubeBerechnen(gaubenGezeichnet.find((x) => x._idx === g._idx) || g, model, globalDach, gs);
                const fw = g.fenster === null ? null : { ...GAUBE_STANDARD.fenster, ...(g.fenster || {}) };
                const kanten = (model.footprint || []).map((_, i) => i);
                // 2.3 / W-1118-25: the input limits come from the main roof of this eave (gaubeGrenzen); without one the old fixed limits
                const gr = gaubeGrenzen(model, globalDach, g, gs);
                const buendig = gaubeBuendig(g);
                // a floor-length window shows its derived sill/height (it follows the front height) and locks the two inputs
                const fe = erg.ok && erg.fenster ? erg.fenster : null;
                const bodentief = fw?.bodentief === true;
                title = tz("Gaube");
                const zwerch = g.typ === "zwerch";
                body = [
                  // 108-13d: dormer type. To a cross gable: its pitch follows the main roof (neigung_grad dropped) and the front moves into the
                  // facade plane (setback 0) [ASSUMED: the usual cross gable]; back to a shed dormer: the default shed pitch. One patch = one undo step.
                  field(tz("Gaubenart"), <select className={selCls} value={zwerch ? "zwerch" : "schlepp"} data-testid="gaube-typ" aria-label={tz("Gaubenart")}
                    onChange={(e) => patchGaube(g._idx, e.target.value === "zwerch" ? { typ: "zwerch", neigung_grad: undefined, ruecksprung_m: 0 } : { typ: "schlepp", neigung_grad: GAUBE_STANDARD.neigung_grad })}>
                    <option value="schlepp">{tz("Schleppgaube")}</option><option value="zwerch">{tz("Zwerchgiebel")}</option></select>),
                  field(tz("Traufseite"), <select className={selCls} value={Number(g.edge) || 0} data-testid="gaube-kante" aria-label={tz("Traufseite")} onChange={(e) => patchGaube(g._idx, { edge: +e.target.value })}>{kanten.map((i) => <option key={i} value={i}>{tz("Kante")} {i}</option>)}</select>),
                  field(tz("Lage von / bis (m)"), <span className="flex gap-1"><input type="number" className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" step="0.05" min="0" max={gr?.lage_max_m} value={g.u_von_m} data-testid="gaube-von" aria-label={tz("Lage von (m)")} onChange={(e) => patchGaube(g._idx, { u_von_m: +e.target.value })} />
                    <input type="number" className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" step="0.05" min="0" max={gr?.lage_max_m} value={g.u_bis_m} data-testid="gaube-bis" aria-label={tz("Lage bis (m)")} onChange={(e) => patchGaube(g._idx, { u_bis_m: +e.target.value })} /></span>),
                  field(tz("Neigung (°)"), <input type="number" className={numCls} step="1" min={gr?.neigung_min_grad ?? 5} max={gr?.neigung_max_grad ?? 45} value={g.neigung_grad ?? (erg.ok ? Math.round(erg.dach_neigung_grad * 10) / 10 : GAUBE_STANDARD.neigung_grad)} data-testid="gaube-neigung" aria-label={tz("Neigung (°)")} onChange={(e) => patchGaube(g._idx, { neigung_grad: +e.target.value })} />),
                  field(tz("Rücksprung (m)"), <span className="flex gap-2 items-center">
                    <input type="number" className={numCls} step="0.05" min="0" max={gr?.ruecksprung_max_m ?? 5} value={g.ruecksprung_m ?? GAUBE_STANDARD.ruecksprung_m} data-testid="gaube-rueck" aria-label={tz("Rücksprung (m)")} onChange={(e) => patchGaube(g._idx, { ruecksprung_m: +e.target.value })} />
                    {/* 2.3 / W-1118-05: flush = setback 0; unticking puts the dormer back on the roof (default setback, within the limit) */}
                    <label className="flex gap-1 items-center whitespace-nowrap"><input type="checkbox" checked={buendig} data-testid="gaube-buendig"
                      onChange={(e) => patchGaube(g._idx, { ruecksprung_m: e.target.checked ? 0 : Math.min(GAUBE_STANDARD.ruecksprung_m, gr?.ruecksprung_max_m ?? GAUBE_STANDARD.ruecksprung_m) })} />{tz("fassadenbündig")}</label></span>),
                  field(tz("Front OK über Boden (m)"), <input type="number" className={numCls} step="0.05" min="1" max="4" value={g.front_hoehe_m ?? GAUBE_STANDARD.front_hoehe_m} data-testid="gaube-front" aria-label={tz("Front OK über Boden (m)")} onChange={(e) => patchGaube(g._idx, { front_hoehe_m: +e.target.value })} />),
                  field(tz("Fenster b × h / Brüstung (m)"), fw ? <span className="flex flex-wrap gap-1 items-center">
                    <input type="number" className="w-14 rounded border border-border px-1 py-0.5 text-right bg-card" step="0.05" min="0.3" value={fw.b} aria-label={tz("Fensterbreite (m)")} onChange={(e) => patchGaube(g._idx, { fenster: { ...fw, b: +e.target.value } })} />
                    <input type="number" className="w-14 rounded border border-border px-1 py-0.5 text-right bg-card disabled:opacity-60" step="0.05" min="0.3" value={bodentief && fe ? fe.h : fw.h} disabled={bodentief} aria-label={tz("Fensterhöhe (m)")} onChange={(e) => patchGaube(g._idx, { fenster: { ...fw, h: +e.target.value } })} />
                    <input type="number" className="w-14 rounded border border-border px-1 py-0.5 text-right bg-card disabled:opacity-60" step="0.05" min="0" value={bodentief ? 0 : fw.bruestung_m} disabled={bodentief} aria-label={tz("Brüstung (m)")} onChange={(e) => patchGaube(g._idx, { fenster: { ...fw, bruestung_m: +e.target.value } })} />
                    {/* 2.3 / W-1118-25: floor-length window — sill 0, height up to the front top minus the lintel (gauben.js GAUBE_FENSTER_STURZ_M) */}
                    <label className="flex gap-1 items-center whitespace-nowrap"><input type="checkbox" checked={bodentief} data-testid="gaube-bodentief"
                      onChange={(e) => { const { bodentief: _alt, ...rest } = fw; patchGaube(g._idx, { fenster: e.target.checked ? { ...rest, bodentief: true } : rest }); }} />{tz("bodentief")}</label>
                    <button type="button" className="text-destructive hover:underline" onClick={() => patchGaube(g._idx, { fenster: null })}>{tz("ohne")}</button></span>
                    : <button type="button" className="underline" onClick={() => patchGaube(g._idx, { fenster: { ...GAUBE_STANDARD.fenster } })}>{tz("Fenster einsetzen")}</button>),
                  // Musterhaus 15.12.2026: casement post at a distance from the window start (gauben.fensterTeilungen); empty = none, "Mitte" = half the
                  // window as built. The fields as the chains measure them (1,70 | 1,70) next to it.
                  ...(fw ? [field(tz("Teilung ab Fensteranfang (m)"), <span className="flex flex-wrap gap-1 items-center">
                    <input type="number" className={numCls} step="0.05" min="0" value={Array.isArray(fw.teilung_u_m) ? (fw.teilung_u_m[0] ?? "") : (fw.teilung_u_m ?? "")} placeholder={fe?.teilung_quelle === "auto" ? tz("automatisch") : tz("keine")} data-testid="gaube-teilung" aria-label={tz("Teilung ab Fensteranfang (m)")}
                      onChange={(e) => { const { teilung_u_m: _alt, ...rest } = fw; patchGaube(g._idx, { fenster: e.target.value === "" ? rest : { ...rest, teilung_u_m: +e.target.value } }); }} />
                    <button type="button" className="underline" data-testid="gaube-teilung-mitte" onClick={() => { const { teilung_u_m: _alt, ...rest } = fw; patchGaube(g._idx, { fenster: { ...rest, teilung_u_m: Math.round(((fe ? fe.b : Number(fw.b)) / 2) * 1000) / 1000 } }); }}>{tz("Mitte")}</button>
                    {/* Musterhaus 16.12.2026: post where an inner wall meets the window, unless switched off or given above */}
                    <label className="inline-flex items-center gap-1" title={tz("Pfosten dort, wo eine Innenwand auf das Fenster trifft")}><input type="checkbox" checked={fw.teilung_auto !== false} data-testid="gaube-teilung-auto"
                      onChange={(e) => { const { teilung_auto: _alt, ...rest } = fw; patchGaube(g._idx, { fenster: e.target.checked ? rest : { ...rest, teilung_auto: false } }); }} />{tz("an Innenwänden")}</label>
                    {fe && fe.teilungen_m.length ? <span data-testid="gaube-felder">{tz("Felder")} {[0, ...fe.teilungen_m, fe.b].slice(1).map((t, k, a) => (t - (k ? a[k - 1] : 0)).toFixed(2).replace(".", ",")).join(" | ")}</span> : null}
                  </span>)] : []),
                  // 124-10 (open point of 108-13b): type of the knee-wall part of a floor-length dormer window — the floor-standing types of the
                  // library (sill 0: "french" default, "raumhochFest" = fixed fall-protecting lower glazing); gaubenHuellOeffnungen passes it on
                  ...(fw && bodentief ? [field(tz("Fenstertyp"), <select className={selCls} value={fw.typeId || "french"} data-testid="gaube-fenstertyp" aria-label={tz("Fenstertyp")}
                    onChange={(e) => { const { typeId: _alt, ...rest } = fw; patchGaube(g._idx, { fenster: e.target.value === "french" ? rest : { ...rest, typeId: e.target.value } }); }}>
                    {WINDOW_TYPES.filter((ty) => ty.sill === 0).map((ty) => <option key={ty.id} value={ty.id}>{tz(ty.name)}</option>)}</select>)] : []),
                  // 108-13d: covering of a shed dormer's roof in the building model (exposé picture reads it before expose_layer.gaube_dach_material);
                  // a cross gable is always tiled like the main roof, so no choice there
                  ...(!zwerch ? [field(tz("Gaubendeckung"), <select className={selCls} value={g.dach_material === "ziegel" || g.dach_material === "zink" ? g.dach_material : ""} data-testid="gaube-deckung" aria-label={tz("Gaubendeckung")}
                    onChange={(e) => patchGaube(g._idx, { dach_material: e.target.value || undefined })}>
                    <option value="">{tz("wie Exposé-Vorgabe")}</option><option value="ziegel">{tz("Ziegel wie Hauptdach")}</option><option value="zink">{tz("Zink")}</option></select>)] : []),
                  // 115-06: catalogue materials of THIS dormer (before the model default and the older covering choice above)
                  field(tz("Material Gaubenfront"), <MaterialWahl rolle="gaube_front" value={g.material_front} onChange={(v) => patchGaube(g._idx, { material_front: v || undefined })} tz={tz} className={selCls} testid="gaube-material-front" label="Material Gaubenfront" leer="wie Gebäudemodell" />),
                  field(tz("Material Gaubenwangen"), <MaterialWahl rolle="gaube_wangen" value={g.material_wangen} onChange={(v) => patchGaube(g._idx, { material_wangen: v || undefined })} tz={tz} className={selCls} testid="gaube-material-wangen" label="Material Gaubenwangen" leer="wie Gebäudemodell" />),
                  field(tz("Material Gaubendach"), <MaterialWahl rolle="gaube_dach" value={g.material_dach} onChange={(v) => patchGaube(g._idx, { material_dach: v || undefined })} tz={tz} className={selCls} testid="gaube-material-dach" label="Material Gaubendach" leer="wie Gebäudemodell" />),
                  ...(fe?.kniestock ? [field(tz("Fenster im Kniestock"), <span data-testid="gaube-kniestock">{fe.kniestock.h_m.toFixed(2).replace(".", ",")} m · {tz("Öffnung in der Außenwand")}</span>)] : []),
                  erg.ok
                    ? field(tz("Ergebnis"), <span data-testid="gaube-ergebnis">{erg.breite_m.toFixed(2).replace(".", ",")} × {erg.tiefe_m.toFixed(2).replace(".", ",")} m · {tz("Front")} {erg.front_m.toFixed(2).replace(".", ",")} m · {tz("Gaubenfirst")} {erg.y_first_m.toFixed(2).replace(".", ",")} m</span>)
                    : field(tz("Ergebnis"), <span className="text-warnung" data-testid="gaube-fehler">{tz(/** @type {{text: string}} */ (erg).text)}</span>),
                  ...(erg.ok ? [field(tz("Abstände"), <span data-testid="gaube-abstaende">{tz("Giebel")} {erg.masse.abstandGiebel_m.toFixed(2).replace(".", ",")} m · {tz("unter First")} {erg.masse.abstandFirstVertikal_m.toFixed(2).replace(".", ",")} m</span>)] : []),
                  ...(erg.ok && erg.warnungen.length ? [field(tz("Hinweise"), <ul className="list-disc pl-4 text-warnung" data-testid="gaube-warnungen">{erg.warnungen.map((w) => <li key={w.code}>{tz(w.text)} ({w.wert.toFixed(2).replace(".", ",")} {w.code === "neigung_flach" ? "°" : "m"})</li>)}</ul>)] : []),
                ];
              } else if (panelSel.type === "vordach") {
                // W-1118-29: canopy on a hull wall — wall, storey, position, projection, underside, plate, brackets; derived size and the checks
                const v = vordaecher.find((x) => x._idx === panelSel.index); if (!v) return null;
                const erg = vordachBerechnen(v, model, gs);
                const kanten = (model.footprint || []).map((_, i) => i);
                const de = (/** @type {number} */ n) => n.toFixed(2).replace(".", ",");
                title = tz("Vordach");
                body = [
                  field(tz("Hüllwand"), <select className={selCls} value={Number(v.edge) || 0} data-testid="vordach-kante" aria-label={tz("Hüllwand")} onChange={(e) => patchVordach(v._idx, { edge: +e.target.value })}>{kanten.map((i) => <option key={i} value={i}>{tz("Kante")} {i}</option>)}</select>),
                  field("Geschoss", <select className={selCls} value={v.level ?? 0} aria-label="Geschoss" onChange={(e) => patchVordach(v._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  field(tz("Lage von / bis (m)"), <span className="flex gap-1"><input type="number" className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" step="0.05" min="0" value={v.u_von_m} data-testid="vordach-von" aria-label={tz("Lage von (m)")} onChange={(e) => patchVordach(v._idx, { u_von_m: +e.target.value })} />
                    <input type="number" className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" step="0.05" min="0" value={v.u_bis_m} data-testid="vordach-bis" aria-label={tz("Lage bis (m)")} onChange={(e) => patchVordach(v._idx, { u_bis_m: +e.target.value })} /></span>),
                  field(tz("Ausladung (m)"), <input type="number" className={numCls} step="0.05" min="0.2" max="4" value={v.tiefe_m ?? VORDACH_STANDARD.tiefe_m} data-testid="vordach-tiefe" aria-label={tz("Ausladung (m)")} onChange={(e) => patchVordach(v._idx, { tiefe_m: +e.target.value })} />),
                  field(tz("Unterkante über Boden (m)"), <input type="number" className={numCls} step="0.05" min="1.8" max="6" value={v.unterkante_m ?? VORDACH_STANDARD.unterkante_m} data-testid="vordach-unterkante" aria-label={tz("Unterkante über Boden (m)")} onChange={(e) => patchVordach(v._idx, { unterkante_m: +e.target.value })} />),
                  field(tz("Plattendicke (m)"), <input type="number" className={numCls} step="0.002" min="0.008" max="0.3" value={v.dicke_m ?? VORDACH_STANDARD.dicke_m} data-testid="vordach-dicke" aria-label={tz("Plattendicke (m)")} onChange={(e) => patchVordach(v._idx, { dicke_m: +e.target.value })} />),
                  field(tz("Konsolen (Stück)"), <input type="number" className={numCls} step="1" min="0" max="6" value={v.konsolen ?? VORDACH_STANDARD.konsolen} data-testid="vordach-konsolen" aria-label={tz("Konsolen (Stück)")} onChange={(e) => patchVordach(v._idx, { konsolen: +e.target.value })} />),
                  erg.ok
                    ? field(tz("Ergebnis"), <span data-testid="vordach-ergebnis">{de(erg.breite_m)} × {de(erg.tiefe_m)} m · {de(erg.flaeche_m2)} m² · {tz("Unterkante")} +{de(erg.y_unten_m)} m</span>)
                    : field(tz("Ergebnis"), <span className="text-warnung" data-testid="vordach-fehler">{tz(/** @type {{text: string}} */ (erg).text)}</span>),
                  ...(erg.ok && erg.warnungen.length ? [field(tz("Hinweise"), <ul className="list-disc pl-4 text-warnung" data-testid="vordach-warnungen">{erg.warnungen.map((w) => <li key={w.code}>{tz(w.text)} ({de(w.wert)} m)</li>)}</ul>)] : []),
                ];
              } else if (panelSel.type === "roof") {
                const rf = customRoofs.find((x) => x._idx === panelSel.index); if (!rf) return null;
                title = "Dach";
                body = [
                  field("Geschoss", <select className={selCls} value={rf.level} onChange={(e) => patchRoof(rf._idx, { level: +e.target.value })}>{storeyOpts}</select>),
                  // 107-02: ridge rise (m) and slope (°) are two fields; the one typed last leads, the other follows (old field `pitch` mirrors the rise)
                  field("Firsthöhe (m)", <ZahlFeld className={numCls} step="0.25" min={0.5} max={6} value={+dachFirsthoehe_m(rf).toFixed(2)} ariaLabel="Firsthöhe (m)" onCommit={(v) => patchRoof(rf._idx, { firsthoehe_m: v, pitch: v, neigung_grad: undefined })} />),
                  // 107-10: the rise follows the run of the form (a shed roof rises over the full span, hoehen.dachLauf_m)
                  field(tz("Neigung (°)"), <ZahlFeld className={numCls} step="1" min={0} max={MAX_NEIGUNG_GRAD} value={+dachNeigung_grad(rf).toFixed(1)} ariaLabel={tz("Neigung (°)")} testid="dach-neigung" onCommit={(g) => { const h = Math.round(dachFirsthoehe_m({ ...rf, neigung_grad: g }) * 100) / 100; patchRoof(rf._idx, { neigung_grad: g, firsthoehe_m: h, pitch: h }); }} />),
                  // 107-10: roof form (optional field `form`; empty = the gable drawn since phase 14) and ridge direction (roof library)
                  field(tz("Dachform"), <select className={selCls} value={rf.form || ""} data-testid="dach-form" aria-label={tz("Dachform")} onChange={(e) => patchRoof(rf._idx, { form: e.target.value || undefined })}>
                    <option value="">{tz("Ohne Form (3D Satteldach, im IFC flache Platte)")}</option><option value="sattel">{tz("Satteldach")}</option><option value="walm">{tz("Walmdach")}</option><option value="pult">{tz("Pultdach")}</option><option value="flach">{tz("Flachdach")}</option></select>),
                  field(tz("First"), <select className={selCls} value={rf.firstrichtung === "quer" ? "quer" : "laengs"} data-testid="dach-first" aria-label={tz("First")} onChange={(e) => patchRoof(rf._idx, { firstrichtung: e.target.value === "quer" ? "quer" : undefined })}>
                    <option value="laengs">{tz("längs zur längsten Seite")}</option><option value="quer">{tz("quer zur längsten Seite")}</option></select>),
                  field(tz("Dicke (m)"), <ZahlFeld className={numCls} step="0.01" min={0.05} max={1} value={+deckenLage(rf, gs, "dach").dicke_m.toFixed(3)} onCommit={(v) => patchRoof(rf._idx, { dicke_m: v })} ariaLabel={tz("Dicke (m)")} />),
                  field(tz("Bezug"), <select className={selCls} value={rf.bezug === "oben" ? "oben" : "unten"} aria-label={tz("Bezug des Dachs")} onChange={(e) => patchRoof(rf._idx, { bezug: e.target.value })}><option value="unten">{tz("Unterkante auf Traufe")}</option><option value="oben">{tz("Oberkante auf Traufe")}</option></select>),
                  ...zustandFelder(rf, (p) => patchRoof(rf._idx, p), zfOpts),
                  ...sbFelder(rf, dachNeigung_grad(rf) <= FLACHDACH_BIS_GRAD ? "dach-flach" : "dach-geneigt", "customRoofs", (p) => patchRoof(rf._idx, p)),
                ];
              } else if (panelSel.type === "hullwall") {
                const w = model.walls.find((x) => x.level === panelSel.level && x.edge === panelSel.edge); if (!w) return null;
                const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
                const hasComp = !!compositeById(envComposite);
                title = "Hüllwand"; readOnly = true; // generiert → kein Löschen, aber Aufbau/Dicke editierbar (ganze Hülle)
                body = [
                  field("Geschoss", <span className="text-slate-500">{model.storeys.find((s) => s.level === w.level)?.name}</span>),
                  field("Länge", <span className="text-slate-500">{len.toFixed(2)} m</span>),
                  kantenFeld(w), // 108-04: rule windows of this edge
                  // 107-13 review: a basement wall has its own build-up (UG_AUFBAU_STANDARD, A2) - shown, not editable here (the facade
                  // build-up select below would change the storeys above ground, not this wall; own basement build-up with 107-03)
                  w.level < 0 // basement wall (unterirdisch)
                    ? field("Aufbau", <span className="text-muted-foreground" data-testid="ug-aufbau">{compositeById(w.composite)?.name || w.composite} · {Number(w.thickness).toFixed(2)} m</span>)
                    : field("Aufbau", <select className={selCls} value={envComposite || "single"} onChange={(e) => setEnvComposite(e.target.value === "single" ? null : e.target.value)}><option value="single">Einschichtig</option>{aufbautenListe().map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>),
                  field(tz("Hüllen-Oberfläche"), <select className={selCls} value={huelleErscheinung || ""} data-testid="huelle-erscheinung" aria-label={tz("Hüllen-Oberfläche")}
                    onChange={(e) => setHuelleErscheinung(e.target.value || null)}>
                    <option value="">{tz("Aufbau oder Standard")}</option>
                    {wandOberflaechen().map((s) => <option key={s.schluessel} value={s.schluessel}>{s.name}</option>)}
                  </select>),
                  // 115-06 (W-1115-06): roof covering, plinth and window frames of the whole model (material_layer)
                  field(tz("Material Dachdeckung"), <MaterialWahl rolle="dach" value={huellMaterial(materialLayer, "dach")} onChange={(v) => setzeMaterial("dach", v)} tz={tz} className={selCls} testid="material-dach" label="Material Dachdeckung" />),
                  field(tz("Material Sockel"), <MaterialWahl rolle="sockel" value={huellMaterial(materialLayer, "sockel")} onChange={(v) => setzeMaterial("sockel", v)} tz={tz} className={selCls} testid="material-sockel" label="Material Sockel" />),
                  field(tz("Material Fensterrahmen"), <MaterialWahl rolle="fenster_rahmen" value={huellMaterial(materialLayer, "fenster_rahmen")} onChange={(v) => setzeMaterial("fenster_rahmen", v)} tz={tz} className={selCls} testid="material-fensterrahmen" label="Material Fensterrahmen" />),
                  !(w.level < 0) && !hasComp && field("Dicke (m)", <ZahlFeld className={numCls} step="0.05" min={0.1} max={0.6} value={envThickness} onCommit={(v) => setEnvThickness(v)} ariaLabel="Dicke (m)" />),
                  // 107-01 (D-BK-02): where the hull wall lies against the footprint line; footprint, slabs and zones never move
                  field(tz("Bezug der Hülle"), <select className={selCls} value={huelleBezug} onChange={(e) => setHuelleBezug(e.target.value)} title={tz("Nur die Wandkörper verschieben sich; Grundrisslinie, Decken und Räume bleiben")} aria-label={tz("Bezug der Hülle")}>{bezugWahl(tz, true).map(([v, l, h]) => <option key={v} value={v} title={h}>{l}</option>)}</select>),
                  // 107-02 review: the hull slabs (all storeys and the base plate) get a thickness and a reference side like drawn slabs
                  field(tz("Dicke der Hüllplatten (m)"), <ZahlFeld className={numCls} step="0.01" min={0.05} max={1} value={huelleDeckeDicke} onCommit={(v) => { if (v > 0) setHuelleDeckeDicke(v); }} ariaLabel={tz("Dicke der Hüllplatten (m)")} testid="huelle-decke-dicke" />),
                  field(tz("Bezug der Hüllplatten"), <select className={selCls} value={huelleDeckeBezug} aria-label={tz("Bezug der Hüllplatten")} onChange={(e) => setHuelleDeckeBezug(e.target.value === "oben" ? "oben" : "unten")}><option value="unten">{tz("Unterkante auf Geschossebene")}</option><option value="oben">{tz("Oberkante auf Geschossebene")}</option></select>),
                  field("Hinweis", <span className="text-slate-400 text-[10px]">Griffe ziehen verformt den Grundriss (alle Geschosse)</span>),
                  // 97-02: the hull's decisions live in the attribute table ("hull-wall" — one entry for the
                  // whole generated envelope, as the AVA classifies it); written at once, not with the debounce.
                  ...(() => {
                    const huellPatch = (p) => {
                      const neu = attributPatch(attributLayer, "hull-wall", p);
                      // 115-05c (D-115-12): a draft change like the other values of the studio ("Speichern" writes it; before: at once)
                      setAttributLayer(neu);
                    };
                    // 107-13 review: the same record as the IFC export (huellwandDaten) - a basement wall keeps its own build-up and thickness
                    const huelle = mitAttributen(huellwandDaten(w, { composite: envComposite, thickness: envThickness }), attributeVon(attributLayer, "hull-wall"));
                    // 107-09: the generated hull walls have no own record: their intersection group is the default 1 (shown, not editable)
                    return [...zustandFelder(/** @type {{status?: string, erfassung?: string}} */ (huelle), huellPatch, zfOpts), ...sbFelder(huelle, "wand-aussen", "huelle", huellPatch, { verschneidung: vInfo(`env:${w.level}:${w.edge}`), abschraegung: seoInfo(`env:${w.level}:${w.edge}`) }, { gruppeFest: true })];
                  })(),
                  ...seoFelder(`env:${w.level}:${w.edge}`, field, selCls), // 107-10
                ];
              } else if (panelSel.type === "autowin") {
                title = panelSel.kind === "door" ? "Tür (Hülle)" : "Fenster (Hülle)"; readOnly = true;
                body = [
                  field("Geschoss", <span className="text-slate-500">{model.storeys.find((s) => s.level === panelSel.level)?.name}</span>),
                  field("Typ", <span className="text-slate-400">automatisch</span>),
                  // 108-04: the edge switch also here (the rule window is what the planner clicked)
                  ...(panelSel.kind === "window" ? [kantenFeld({ level: panelSel.level, edge: panelSel.edge })] : []),
                  field("Hinweis", <span className="text-slate-400 text-[10px]">{tz("Ein eigenes Fenster oder eine eigene Tür auf der Kante schaltet ihre Regelfenster ab.")}</span>),
                ];
              } else return null;

              const ziel = view === "grundriss" && tool === "arrow" ? attributZiel : null;
              const panel = (
                <div data-testid="bauteil-attribute"
                  className={`${ziel ? "relative w-full" : "absolute z-20 top-2 right-2 w-[230px]"} overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg text-xs`}
                  style={{ maxHeight: ziel ? Math.floor(planHoehe / 2) : planHoehe - 76 }}>
                  <div className="flex items-center justify-between px-3 py-1.5 border-b bg-slate-50 rounded-t-lg">
                    <span className="font-semibold text-slate-700">{title} · Attribute{multiSel.length > 1 ? ` (1 von ${multiSel.length})` : ""}</span>
                    <span className="flex items-center gap-1.5">
                      {favSpec && (
                        <button onClick={() => addFavorite(favSpec)} className="text-amber-400 hover:text-amber-600"
                          title="Als Favorit speichern (Werkzeug + Aufbau/Typ)" aria-label="Als Favorit speichern">
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button onClick={() => setAttrHidden(true)} className="text-slate-400 hover:text-slate-700" aria-label="Schließen">✕</button>
                    </span>
                  </div>
                  <div className="py-1 divide-y divide-slate-100">{body}</div>
                  {!readOnly && (
                    <div className="px-3 py-1.5 border-t">
                      <button onClick={() => { if (selected) deleteSelected(); else deleteMany([panelSel]); }} className="flex items-center gap-1 text-rose-600 hover:underline"><Trash2 className="w-3 h-3" /> Löschen (Entf)</button>
                    </div>
                  )}
                </div>
              );
              return ziel ? createPortal(panel, ziel) : panel;
            })()}
          </div>

          {/* ---- Bibliothek (Fenster/Türen) — sichtbar bei aktivem Fenster-/Tür-Werkzeug ---- */}
          {(tool === "window" || tool === "door") && (() => {
            const isDoor = tool === "door";
            const types = isDoor ? DOOR_TYPES : WINDOW_TYPES;
            const cur = isDoor ? doorType : winType;
            const setCur = isDoor ? setDoorType : setWinType;
            return (
              <div className="w-[180px] shrink-0 border-l bg-slate-50/70 overflow-y-auto" style={{ maxHeight: planHoehe }}>
                <div className="px-3 pt-2 pb-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                  {isDoor ? <DoorOpen className="w-3 h-3" /> : <AppWindow className="w-3 h-3" />} {isDoor ? "Tür-Bibliothek" : "Fenster-Bibliothek"}
                </div>
                <div className="grid grid-cols-2 gap-1.5 px-2 pb-2">
                  {types.map((ty) => (
                    <button key={ty.id} onClick={() => setCur(ty.id)}
                      className={`rounded-md border p-1 flex flex-col items-center gap-1 ${cur === ty.id ? "border-primary bg-muted" : "border-slate-200 hover:bg-slate-100"}`}
                      title={ty.name}>
                      <svg viewBox="0 0 40 44" className="w-full h-12">
                        <rect x="3" y="2" width="34" height="40" fill={isDoor && !ty.glass ? "#cbb89c" : "#dbeafe"} stroke="#64748b" strokeWidth="2" />
                        {Array.from({ length: ty.cols - 1 }).map((_, i) => <line key={`v${i}`} x1={3 + (34 / ty.cols) * (i + 1)} y1="2" x2={3 + (34 / ty.cols) * (i + 1)} y2="42" stroke="#64748b" strokeWidth="2" />)}
                        {Array.from({ length: ty.rows - 1 }).map((_, i) => <line key={`h${i}`} x1="3" y1={2 + (40 / ty.rows) * (i + 1)} x2="37" y2={2 + (40 / ty.rows) * (i + 1)} stroke="#64748b" strokeWidth="2" />)}
                        {/* 124-10: fixed lower glazing (darker) below the transom at 0.90 of 2.35 m */}
                        {/** @type {any} */ (ty).festUnten && <><rect x="3" y="26.7" width="34" height="15.3" fill="#bfdbfe" stroke="none" /><line x1="3" y1="26.7" x2="37" y2="26.7" stroke="#334155" strokeWidth="3" /></>}
                      </svg>
                      <span className="text-[9px] leading-tight text-center text-slate-600">{tz(ty.name)}</span>
                    </button>
                  ))}
                </div>
                <div className="px-2 py-2 border-t text-[10px] text-slate-400">In den Grundriss auf eine Wand klicken, um {isDoor ? "die Tür" : "das Fenster"} zu setzen.</div>
              </div>
            );
          })()}

          {/* ---- Mappe / Navigator (Zeichenmappe → Ausschnitte → Plan-Output) ---- */}
          {showMappe && (
            <div className="w-[200px] shrink-0 border-l bg-slate-50/70 overflow-y-auto text-xs" style={{ maxHeight: planHoehe }}>
              <div ref={setAttributZiel} />
              <div className="px-3 pt-2 pb-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                <Boxes className="w-3 h-3" /> Mappe · ein Modell
              </div>
              {/* Zeichenmappe (Modell) */}
              <div className="px-2 pb-1">
                <div className="text-[10px] text-slate-400 px-1 py-0.5">Zeichenmappe</div>
                {ebenenListe(model).map((s) => (
                  <button key={`gr${s.level}`} onClick={() => { setView("grundriss"); setPlanLevel(s.level); }}
                    className={`w-full flex items-center gap-1.5 px-2 py-1 rounded text-left ${view === "grundriss" && planLevel === s.level ? "bg-primary text-primary-foreground" : "text-slate-700 hover:bg-slate-100"}`}>
                    <Grid2x2 className="w-3.5 h-3.5" /> Grundriss {s.name}
                  </button>
                ))}
                <button onClick={() => setView("schnitt")} className={`w-full flex items-center gap-1.5 px-2 py-1 rounded text-left ${view === "schnitt" ? "bg-primary text-primary-foreground" : "text-slate-700 hover:bg-slate-100"}`}><Scissors className="w-3.5 h-3.5" /> Schnitt</button>
                <button onClick={() => setView("3d")} className={`w-full flex items-center gap-1.5 px-2 py-1 rounded text-left ${view === "3d" ? "bg-primary text-primary-foreground" : "text-slate-700 hover:bg-slate-100"}`}><Box className="w-3.5 h-3.5" /> 3D / IFC-Modell</button>
              </div>
              {/* Ausschnittmappe */}
              <div className="px-2 py-1 border-t">
                <div className="flex items-center justify-between px-1 py-0.5">
                  <span className="text-[10px] text-muted-foreground">{tz("Ausschnitte")}</span>
                  <button onClick={saveView} data-testid="ausschnitt-speichern" className="text-primary hover:underline text-[11px]">{tz("+ speichern")}</button>
                </div>
                {/* 107-12: optional name of the next view (empty = "Grundriss EG · 1:100" as before) */}
                <input value={ausschnittName} onChange={(e) => setAusschnittName(e.target.value)} placeholder={tz("Name des Ausschnitts (optional)")}
                  data-testid="ausschnitt-name" aria-label={tz("Name des Ausschnitts (optional)")}
                  className="mx-1 mb-1 w-[calc(100%-0.5rem)] rounded border border-border bg-card px-1 py-0.5 text-[11px] text-foreground" />
                {views.length === 0 && <div className="px-1 text-[10px] text-muted-foreground">{tz("Aktuelle Ansicht (Maßstab, Ebenen, Brille, Darstellung) als Ausschnitt sichern — bleibt im Projekt gespeichert.")}</div>}
                {views.map((v) => (
                  <div key={v.id} className="flex items-center gap-1 px-1 py-0.5" data-testid="ausschnitt" data-ausschnitt-id={v.id} data-aktiv={aktiverAusschnitt?.id === v.id ? "1" : undefined}>
                    <button onClick={() => applyView(v)} data-testid="ausschnitt-anwenden"
                      className={`flex-1 text-left px-1 py-0.5 rounded truncate ${aktiverAusschnitt?.id === v.id ? "bg-muted font-medium text-foreground" : "text-foreground hover:bg-muted"}`}
                      title={`${v.name} · ${v.combo}${v.ki_vermerk ? ` · ${tz("enthielt ungeprüfte KI-Änderungen")}` : ""}`}>{aktiverAusschnitt?.id === v.id ? "▸ " : ""}{v.name}</button>
                    {v.type !== "3d" && <button onClick={() => { applyView(v); setAusgabeWunsch({ id: v.id, art: "pdf" }); }} disabled={ausgabeLaeuft} data-testid="ausschnitt-pdf"
                      className="text-[10px] text-muted-foreground hover:underline disabled:opacity-40" title={tz("PDF aus diesem Ausschnitt")}>{tz("PDF")}</button>}
                    <button onClick={() => deleteView(v.id)} className="text-muted-foreground hover:text-destructive" aria-label={tz("Ausschnitt löschen")}><Trash2 className="w-3 h-3" /></button>
                  </div>
                ))}
              </div>
              {/* 107-09: switch "Wände verschneiden" (default off; walls with a build-up only) and its state */}
              <div className="px-3 py-1 border-t text-[11px] text-muted-foreground">
                <label className="flex items-center justify-between gap-2" title={tz("Mehrschichtige Wände an Ecken und Stößen nach der Priorität ihrer Schichten verschneiden (Standard aus)")}>
                  {tz("Wände verschneiden")}
                  <input type="checkbox" checked={verschneidung} data-testid="verschneidung-schalter" aria-label={tz("Wände verschneiden")}
                    onChange={(e) => { setVerschneidung(e.target.checked); hatteVerschneidungRef.current = true; }} /></label>
                {verschneidung && (vFehler || vRechnet || vMeldungText.length > 0) && (
                  <div className="pt-0.5 text-[10px] leading-snug text-warnung" role="status" data-testid="verschneidung-status" data-rechnet={vRechnet ? "1" : undefined}>
                    {vFehler ? <div>▲ {tz("Verschneidung nicht verfügbar: {{text}}").replace("{{text}}", vFehler)}</div> : vRechnet ? <div>{tz("3D-Verschneidung wird gerechnet …")}</div> : null}
                    {vMeldungText.slice(0, 3).map((m) => <div key={m}>▲ {m}</div>)}
                  </div>
                )}
              </div>
              {/* Schnitthöhe (Schnittebene) */}
              <div className="px-3 py-1 border-t text-[11px] text-slate-600">
                <label className="flex items-center justify-between gap-2">Schnitthöhe
                  <ZahlFeld step="0.1" min={0.5} max={2.5} value={cutHeight} onCommit={(v) => setCutHeight(v)} className="w-16 rounded border border-border px-1 py-0.5 text-right bg-card" ariaLabel="Schnitthöhe" /></label>
              </div>
              {/* 107-12: structure display, view options and the standard rules (lazy block, part of this navigator) */}
              <React.Suspense fallback={null}>
                <AnsichtOptionen t={tz} strukturdarstellung={strukturdarstellung} onStruktur={setStrukturdarstellung}
                  optionen={optionenFuer(detailgradFuer(scale, brilleVon(brilleId)), ansichtOptionen)}
                  onOption={(k, v) => setAnsichtOptionen((alt) => optionenOhneStandard({ ...(alt || {}), [k]: v }, detailgradFuer(scale, brilleVon(brilleId))))}
                  regelnAn={!!ansichtRegeln?.length}
                  onRegeln={(an) => setAnsichtRegeln(an ? regelnKlonen(STANDARD_REGELN) : null)}
                  regeln={ansichtRegeln}
                  onRegelnChange={setAnsichtRegeln}
                  vorlagen={ansichtDaten.regel_vorlagen}
                  onVorlageSpeichern={(vorlage) => {
                    setAnsichtLayer((alt) => {
                      const n = ansichtLayerNormalisieren(alt);
                      return { ...(alt || {}), regel_vorlagen: [...n.regel_vorlagen, vorlage] };
                    });
                    setHint(tz("Regel-Vorlage gespeichert"));
                  }} />
              </React.Suspense>
              {/* Plan-Output */}
              <div className="px-2 py-2 border-t">
                <div className="text-[10px] text-slate-400 px-1 pb-1">Pläne / Output</div>
                {/* 115-04 (D-115-13): sheet orientation of the floor plan in PDF / DXF — an own setting, stored with the project;
                    "wie am Bildschirm" follows the rotation of the plan view. The section is never turned. */}
                <label className="flex items-center justify-between gap-2 px-1 pb-1.5 text-xs text-muted-foreground" title={tz("Blattausrichtung des Grundrisses in PDF und DXF — unabhängig von der Drehung am Bildschirm")}>
                  {tz("Blattausrichtung")}
                  <select value={planDrehungen.blatt === null ? "bild" : String(planDrehungen.blatt)} onChange={(e) => blattDrehungSetzen(e.target.value === "bild" ? null : Number(e.target.value))}
                    className="h-8 rounded-md border border-border bg-card px-1.5 text-foreground" data-testid="bim-blatt-drehung" aria-label={tz("Blattausrichtung")}>
                    <option value="bild">{tz("wie am Bildschirm")} ({planDrehungen.plan}°)</option>
                    <option value="0">0°</option>
                    <option value="90">{tz("90° links")}</option>
                    <option value="180">180°</option>
                    <option value="270">{tz("90° rechts")}</option>
                  </select>
                </label>
                <button onClick={() => vorschauOeffnen("pdf")} disabled={ausgabeLaeuft} data-testid="bim-plan-pdf" className="w-full rounded-md bg-primary text-primary-foreground px-2 py-1.5 hover:bg-primary/90 disabled:opacity-50">{ausgabeLaeuft ? tz("Plan wird erstellt …") : tz("Aktuellen Plan als PDF")}</button>
                <div className="mt-1 flex items-stretch gap-1">
                  <button onClick={() => vorschauOeffnen("plansatz")} disabled={ausgabeLaeuft} data-testid="bim-plansatz-pdf" title={tz("Alle Geschosse als Grundriss mit Maßketten, beide Schnitte, vier Ansichten und die Isometrie in einem PDF.")} className="min-w-0 flex-1 rounded-md border border-border text-foreground px-2 py-1.5 hover:bg-muted disabled:opacity-50">{tz("Plansatz mit Maßketten als PDF")}</button>
                  <select value={plansatzMassstab} onChange={(e) => setPlansatzMassstab(Number(e.target.value))} disabled={ausgabeLaeuft} data-testid="bim-plansatz-massstab" aria-label={tz("Maßstab des Plansatzes")}
                    className="rounded-md border border-border bg-card px-1.5 text-foreground disabled:opacity-50">
                    <option value={50}>1:50</option>
                    <option value={100}>1:100</option>
                  </select>
                </div>
                <button onClick={() => vorschauOeffnen("dxf")} disabled={ausgabeLaeuft} data-testid="bim-plan-dxf" className="w-full mt-1 rounded-md border border-border text-muted-foreground px-2 py-1.5 hover:bg-muted disabled:opacity-50">{tz("Aktuellen Plan als DXF")}</button>
                {vorschauProps && <React.Suspense fallback={null}><PlanVorschauDialog key={`${vorschauArt}:${vorschauProps.titel}`} {...vorschauProps} onSchliessen={() => setVorschauArt(null)} /></React.Suspense>}
                {/* 110 follow-up: file the current sheet directly on a plan of the plan list (Werkplanung) */}
                {projectId && (
                  <div className="mt-2 rounded-md border border-border bg-card p-1.5" data-testid="bim-plan-ablage">
                    <label className="block text-[10px] text-muted-foreground px-0.5 pb-0.5" htmlFor="bim-plan-ablage-wahl">{tz("PDF an Plan ablegen")}</label>
                    {ablagePlaene.length === 0 ? (
                      <div className="px-0.5 text-[10px] text-muted-foreground">{tz("Noch keine Pläne in diesem Projekt.")}</div>
                    ) : (
                      <>
                        <select id="bim-plan-ablage-wahl" data-testid="bim-plan-ablage-wahl" value={ablageZiel?.id || ""}
                          onChange={(e) => setAblagePlanId(e.target.value)}
                          className="w-full rounded border border-border bg-background text-foreground px-1 py-0.5 text-[11px]">
                          {!ablageZiel && <option value="">{tz("Plan wählen …")}</option>}
                          {ablagePlaene.map((p) => <option key={p.id} value={p.id}>{planWahlText(p)}{p.datei_ref ? " ●" : ""}</option>)}
                        </select>
                        <button onClick={planPdfAblegen} disabled={ausgabeLaeuft || !ablageZiel || view === "3d"} data-testid="bim-plan-ablegen"
                          className="w-full mt-1 rounded-md bg-primary text-primary-foreground px-2 py-1 text-[11px] hover:bg-primary/90 disabled:opacity-50">
                          {ablageZiel?.datei_ref ? tz("PDF am Plan ersetzen") : tz("An Plan ablegen")}</button>
                        <div className="px-0.5 pt-0.5 text-[10px] text-muted-foreground">{tz("● = Plan hat schon ein PDF. Nur Grundriss und Schnitt aus dem Modell.")}</div>
                      </>
                    )}
                  </div>
                )}
                {aktiverAusschnitt && <div className="px-1 pt-1 text-[10px] text-muted-foreground" data-testid="ausgabe-ausschnitt">{tz("Ausgabe aus dem Ausschnitt „{{name}}“").replace("{{name}}", aktiverAusschnitt.name)}</div>}
                <button onClick={downloadIFC} className="w-full mt-1 rounded-md border border-slate-300 text-slate-600 px-2 py-1.5 hover:bg-slate-50">Modell als IFC</button>
                <div className="px-1 pt-1 text-[10px] text-slate-400">Grundriss und Schnitt: Vektor-PDF im gewählten Maßstab mit Plankopf und Brille (Blatt A3–A0 nach Größe), Schnitt mit Höhenkoten.</div>
              </div>
            </div>
          )}

          {/* ---- Ebenen-Panel (Layers, ArchiCAD-Stil) ---- */}
          {tool !== "window" && showLayers && (
            <div className="w-[180px] shrink-0 border-l bg-slate-50/70 overflow-y-auto" style={{ maxHeight: planHoehe }}>
              {!showMappe && <div ref={setAttributZiel} />}
              <div className="px-3 pt-2 pb-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                <Layers className="w-3 h-3" /> Ebenen
              </div>
              <div className="px-2 text-[11px] text-slate-400 pb-1">Kombination: <b className="text-slate-600">{combo}</b></div>
              {layers.map((l) => (
                <div key={l.id} className={`flex items-center gap-1.5 px-2 py-1 text-xs ${l.visible ? "text-slate-700" : "text-slate-400"}`}>
                  <button onClick={() => toggleLayer(l.id, "visible")} title={l.visible ? "Sichtbar" : "Ausgeblendet"} aria-label={`Sichtbarkeit ${l.name}`}>
                    {l.visible ? <Eye className="w-3.5 h-3.5 text-foreground" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </button>
                  <button onClick={() => toggleLayer(l.id, "locked")} title={l.locked ? "Gesperrt" : "Entsperrt"} aria-label={`Sperre ${l.name}`}>
                    {l.locked ? <Lock className="w-3.5 h-3.5 text-rose-500" /> : <LockOpen className="w-3.5 h-3.5 text-slate-300" />}
                  </button>
                  <span className="truncate flex-1">{l.name}</span>
                </div>
              ))}
              {/* 108-10: where the two terrain layers come from and the earthworks between them (cut / fill, KG 310 of DIN 276) */}
              <div className="px-2 py-2 mt-1 border-t text-[11px] text-muted-foreground space-y-0.5" data-testid="gelaende-ebenen-info">
                <div data-testid="gelaende-bestand-quelle">
                  {tz("Gelände Bestand")}: {gelaende.quelleBestand === "aufnahme" ? tz("Aufnahme aus dem Massing-Studio")
                    : gelaende.quelleBestand === "ecken" ? tz("Höhen je Gebäudeecke")
                    : gelaende.quelleBestand === "hoehenmodell" ? (gelaendeDemo ? tz("Demo-Höhen (offline)") : tz(gelaende.bezugQuelle === "bauaufnahme" ? "Höhenmodell, ±0,00 = {{h}} m ü. NHN (Bauaufnahme)" : "Höhenmodell, ±0,00 = {{h}} m ü. NHN (Annahme)").replace("{{h}}", koteZahl(gelaende.bezugNHN_m)))
                    : tz("keine Daten")}
                </div>
                <div data-testid="gelaende-neu-quelle">{tz("Gelände neu")}: {gelaende.quelleNeu === "ecken" ? tz("Höhen je Gebäudeecke") : gelaende.neu ? tz("Gelände aus dem Massing-Studio") : tz("nicht modelliert (Massing-Studio, Werkzeug Gelände, oder je Gebäudeecke unten)")}</div>
                {erdmassen && (
                  <div data-testid="gelaende-erdmassen" className="text-foreground">
                    {tz("Erdmassen KG 310")}: {tz("Abtrag {{a}} m³, Auftrag {{b}} m³").replace("{{a}}", koteZahl(erdmassen.abtrag_m3)).replace("{{b}}", koteZahl(erdmassen.auftrag_m3))}
                    {gelaende.quelleBestand === "hoehenmodell" && <span className="text-muted-foreground"> — {tz("grob: Bestand aus dem Höhenmodell")}</span>}
                  </div>
                )}
                {(gelaende.bestand && !gelaendeDemo) || gelaende.neu ? (
                  <button type="button" data-testid="gelaende-landxml" onClick={() => void gelaendeLandXml()} className="rounded border border-input bg-background px-1.5 py-0.5 text-foreground hover:bg-muted"
                    title={tz("DGM und Gebäudekante für den Tiefbau. Mit Georeferenz aus der Bauaufnahme in Landeskoordinaten, sonst lokal.")}>{tz("Gelände als LandXML")}</button>
                ) : null}
              </div>
              {/* W-1118-23: terrain heights per building corner, visible plinth per side, outside stair at the entrance */}
              <GelaendeEckenKarte zeilen={gelaendeEckZeilen} quelleBestand={gelaende.quelleBestand} quelleNeu={gelaende.quelleNeu ?? null}
                sockel={gelaendeSockel} treppe={aussentreppe} fehler={gelaendeEckFehler} onSetzen={gelaendeEckeSetzen} />
              {/* 108-10: openings below the ground and the 1,40-m rule of the basements (warnings, see gelaendePruefung.js) */}
              {gelaendePruefung && (gelaendePruefung.unter.length > 0 || gelaendePruefung.geschosse.length > 0) && (
                <div className="px-2 py-2 border-t text-[11px] space-y-1" data-testid="gelaende-pruefung">
                  {gelaendePruefung.geschosse.map((g) => (
                    <div key={`vg${g.level}`} data-testid="gelaende-vollgeschoss" data-voll={g.voll140 ? "ja" : "nein"} className={g.voll140 ? "text-warnung" : "text-muted-foreground"}
                      title={tz("Deckenoberkante = Höhe des Geschosses darüber (Rohdecke), gemittelt entlang der Außenwände über dem maßgebenden Gelände. Vollgeschoss, wenn mehr als 1,40 m und lichte Höhe ≥ 2,30 m auf 2/3 der Fläche (MBO; Landesrecht kann abweichen). Hinweis, keine Rechtsauskunft.")}>
                      {tz(g.voll140 ? "{{geschoss}}: Decke im Mittel {{m}} m über Gelände — Vollgeschoss (1,40-m-Regel)" : "{{geschoss}}: Decke im Mittel {{m}} m über Gelände — kein Vollgeschoss (1,40-m-Regel)")
                        .replace("{{geschoss}}", ebeneName(model, g.level)).replace("{{m}}", koteZahl(g.mittel_m))}
                    </div>
                  ))}
                  {gelaendePruefung.unter.length > 0 && (
                    <div data-testid="gelaende-unter" data-anzahl={gelaendePruefung.unter.length} data-ohne-schacht={gelaendePruefung.unter.filter((o) => !o.schacht).length}
                      className={gelaendePruefung.unter.some((o) => !o.schacht) ? "text-warnung" : "text-muted-foreground"}
                      title={tz("Öffnungen der Außenwände 50 cm vor der Wand gegen das maßgebende Gelände geprüft (neues Gelände, sonst Bestand). Lichtschacht, Abgrabung oder Außentreppe nötig — Hinweis, keine Sperre.")}>
                      <div className="font-medium">{tz("Unter Gelände")}</div>
                      {gelaendePruefung.unter.slice(0, 4).map((o, i) => (
                        <div key={i} data-schacht={o.schacht ? "ja" : "nein"} data-oeffnung={`${o.level}:${o.edge}:${o.kind}`}>
                          {tz(o.kind === "door" ? "Tür {{geschoss}}, Kante {{kante}}" : o.kind === "oeffnung" ? "Öffnung {{geschoss}}, Kante {{kante}}" : "Fenster {{geschoss}}, Kante {{kante}}")
                            .replace("{{geschoss}}", ebeneName(model, o.level)).replace("{{kante}}", String(Number(o.edge) + 1))}
                          {": "}
                          {o.ganz ? tz("ganz unter Gelände") : tz("Brüstung {{m}} m unter Gelände").replace("{{m}}", koteZahl(o.unter_m))}
                          {/* W-1118-24: covered by its light well — no longer a warning */}
                          {o.schacht ? ` · ${tz("mit Lichtschacht")}` : ` · ${tz("ohne Lichtschacht")}`}
                        </div>
                      ))}
                      {gelaendePruefung.unter.length > 4 && <div className="text-muted-foreground">{tz("+{{n}} weitere").replace("{{n}}", String(gelaendePruefung.unter.length - 4))}</div>}
                    </div>
                  )}
                </div>
              )}
              <div className="px-2 py-2 mt-1 border-t text-[10px] text-slate-400">
                Geschosse ≠ Ebenen: Geschosse sind Stockwerke, Ebenen sortieren Bauteile.
              </div>
            </div>
          )}
        </div>

        {/* ---- Statusleiste (ArchiCAD-Stil) ---- */}
        <div className="px-4 py-1.5 text-[11px] text-slate-500 border-t bg-slate-50/60 flex items-center gap-4 flex-wrap">
          <span className="font-medium text-slate-600">Maßstab 1:{scale}</span>
          <span>Geschoss: <b className="text-slate-700">{ebeneName(model, ebeneKlemmen(model, planLevel))}</b></span>
          <span>Werkzeug: <b className="text-slate-700">{PALETTE.flatMap((c) => c.items).find((i) => i.id === tool)?.label || "Pfeil"}</b></span>
          {(() => {
            const z = zaehleGeschoss({ customWalls, customColumns, customWindows, envOpenings, customZones, customSlabs, customRoofs }, ebeneKlemmen(model, planLevel), { slabs: model.slabs, dach: globalDach, oberstesGeschoss: storeys - 1 });
            const dH = z.decken_huelle ?? 0, rH = z.daecher_huelle ?? 0;
            const treppen = customStairs.filter((t) => (t.level ?? 0) === z.level).length;
            return (
              <span data-testid="bim-zaehler" data-bereich="geschoss" data-geschoss={z.level} data-waende={z.waende} data-stuetzen={z.stuetzen} data-fenster={z.fenster} data-tueren={z.tueren} data-raeume={z.raeume} data-decken={z.decken} data-daecher={z.daecher} data-decken-huelle={dH} data-daecher-huelle={rH}>
                {tz("dieses Geschoss")}: {tz("Wände")} <b>{z.waende}</b> · {tz("Stützen")} <b>{z.stuetzen}</b> · {tz("Fenster")} <b>{z.fenster}</b> · {tz("Türen")} <b>{z.tueren}</b>
                {z.oeffnungen > 0 && <> · {tz("Öffnungen")} <b>{z.oeffnungen}</b></>}
                {" "}· {tz("Räume")} <b>{z.raeume}</b> · {tz("Decken")} <b>{z.decken}</b>{dH > 0 && <span title={tz("Erzeugt aus dem Gebäudemodell, nicht gezeichnet")}> (+{dH} {tz("Modell")})</span>}
                {" "}· {tz("Dächer")} <b>{z.daecher}</b>{rH > 0 && <span title={tz("Erzeugt aus dem Gebäudemodell, nicht gezeichnet")}> (+{rH} {tz("Modell")})</span>}
                {treppen > 0 && <> · {tz("Treppen")} <b>{treppen}</b></>}
                {gauben.length > 0 && <> · {tz("Gauben")} <b>{gauben.length}</b></>}
                {vordaecher.length > 0 && <> · {tz("Vordächer")} <b>{vordaecher.length}</b></>}
              </span>
            );
          })()}
          {/* BIM-B: Auswahl-Zähler-Badge + BIM-A/C: Kontextaktionen der Auswahl */}
          {selCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-muted text-foreground font-semibold" title="Anzahl ausgewählter Elemente (Shift+Klick erweitert)">{selCount} ausgewählt</span>
          )}
          {selCount > 0 && (
            <button onClick={zoomToSelection} className="flex items-center gap-1 text-slate-600 hover:underline" title="Zoom auf Auswahl (Taste F) — 2D-Ausschnitt bzw. 3D-Kamera"><Focus className="w-3 h-3" /> Zoom (F)</button>
          )}
          {selCount > 0 && (
            <button onClick={() => duplicateSelection()} className="flex items-center gap-1 text-slate-600 hover:underline" title="Auswahl duplizieren, +1 m versetzt (Strg+D)"><Copy className="w-3 h-3" /> Duplizieren (Strg+D)</button>
          )}
          <button onClick={resetViewAll} className="flex items-center gap-1 text-slate-500 hover:underline" title="Ansicht zurücksetzen: 3D-Kamera aufs Gesamtmodell bzw. 2D-Zoom 100 %"><RotateCcw className="w-3 h-3" /> Ansicht zurücksetzen</button>
          {selected && <button type="button" onClick={deleteSelected} data-testid="bim-loeschen" className="flex items-center gap-1 text-rose-600 hover:underline"><Trash2 className="w-3 h-3" /> {tz("Auswahl löschen")} (Entf)</button>}
          {multiSel.length > 0 && <button onClick={() => deleteMany(multiSel)} className="flex items-center gap-1 text-rose-600 hover:underline"><Trash2 className="w-3 h-3" /> {multiSel.length} ausgewählt löschen (Entf)</button>}
          <button type="button" onClick={() => historieApiRef.current.zurueck()} disabled={!(historieTick >= 0 && historieRef.current.stack.past.length > 0)} data-testid="bim-undo" data-past={historieRef.current.stack.past.length} className="flex items-center gap-1 text-muted-foreground hover:underline disabled:opacity-40" title={tz("Rückgängig") + " (Strg+Z)"}><Undo2 className="w-3 h-3" /> {tz("Rückgängig")}</button>
          <button type="button" onClick={() => historieApiRef.current.vor()} disabled={!(historieTick >= 0 && historieRef.current.stack.future.length > 0)} data-testid="bim-redo" data-future={historieRef.current.stack.future.length} className="flex items-center gap-1 text-muted-foreground hover:underline disabled:opacity-40" title={tz("Wiederholen") + " (Strg+Y)"}><Redo2 className="w-3 h-3" /> {tz("Wiederholen")}</button>
          {(customWalls.length > 0 || customColumns.length > 0) && (
            <button onClick={clearCustom} className="flex items-center gap-1 text-slate-500 hover:underline"><Trash2 className="w-3 h-3" /> Leeren</button>
          )}
          {tool === "zone" && (
            <button type="button" onClick={raeumeVorschlagen} className="flex items-center gap-1 text-foreground hover:underline" data-testid="raeume-vorschlagen">
              <Frame className="w-3 h-3" /> {tz("Räume vorschlagen")}
            </button>
          )}
          {tool === "zone" && (
            <button type="button" onClick={() => setDin277Offen((o) => !o)} className="flex items-center gap-1 text-foreground hover:underline" data-testid="din277-zeigen" aria-pressed={din277Offen}>
              <Layers className="w-3 h-3" /> {tz("DIN 277")}
            </button>
          )}
          {/* 108-07: the type of the stair the tool draws (the inspector switches it later as well) */}
          {tool === "treppe" && (
            <select className="ml-2 rounded border border-border bg-card px-1 py-0.5 text-xs" value={treppenWerkzeugArt} data-testid="treppe-werkzeug-art" aria-label={tz("Treppenart")}
              onChange={(ev) => setTreppenWerkzeugArt(ev.target.value)}>
              <option value="gerade">{tz("gerade, einläufig")}</option>
              <option value={TREPPE_U}>{tz("zweiläufig mit Zwischenpodest")}</option>
              <option value={TREPPE_W}>{tz("viertelgewendelt")}</option>
            </select>
          )}
          <span className="ml-auto text-slate-400" data-testid="bim-entwurf" data-punkte={tool === "wall" ? draft.length : 0}>
            {hint
              ? <span className="text-amber-600">{hint}</span>
              : tool === "wall" ? "Wand: klicken für Punkte · Doppelklick beendet · Esc bricht die angefangene Wand ab, Esc noch einmal beendet das Werkzeug"
              : tool === "column" ? "Stütze: klicken zum Platzieren"
              : tool === "treppe" ? tz("Treppe: Antritt klicken, dann in Laufrichtung klicken (15°-Fang, Alt = frei) · Esc bricht ab")
              : tool === "window" ? "Fenster: Typ links wählen, dann auf eine Wand klicken"
              : tool === "door" ? "Tür: Typ links wählen, dann auf eine Wand klicken"
              : tool === "oeffnung" ? tz("Öffnung: im Grundriss auf eine Wand klicken — oder in 3D zwei Ecken auf einer Wand- oder Deckenfläche")
              : tool === "zone" ? "Raum: in eine von Wänden umschlossene Fläche klicken — wird automatisch erkannt"
              : tool === "slab" ? "Decke: Eckpunkte klicken, Doppelklick schließt das Polygon"
              : tool === "roof" ? "Dach: Eckpunkte klicken, Doppelklick → Satteldach über der Fläche"
              : view === "3d" ? "Links = wählen · Rechts = Optionen · Mittlere Taste = verschieben · Shift+Mitte = drehen · Mausrad = zoom"
              : "Pfeil: anklicken wählt · Rahmen ziehen → (umschließt) bzw. ← (berührt) · Mausrad = zoom · Mittel-Taste = verschieben · Entf löscht · Dppl-Klick Griff: Ecke +/-"}
          </span>
        </div>
        {/* 107-11 (D-BK-13): room proposals of the storey — taken over one by one or all; nothing is stored before that */}
        {raumVorschlaege && (
          <div className="mt-2 rounded-md border border-border bg-card p-2 text-xs" data-testid="raum-vorschlaege">
            <div className="flex items-center gap-2">
              <b className="text-foreground">{tz("Raumvorschläge aus den Wänden")}</b>
              <span className="text-muted-foreground">{ebeneName(model, raumVorschlaege.level)}</span>
              <label className="ml-auto flex items-center gap-1 text-muted-foreground">{tz("Messregel")}
                <select className="rounded border border-border bg-background px-1 py-0.5" value={vorschlagRegel} onChange={(e) => setVorschlagRegel(e.target.value)} aria-label={tz("Messregel neuer Räume")}>
                  <option value="innenkante">{tz("Innenkante")}</option><option value="referenzlinie">{tz("Referenzlinie")}</option></select>
              </label>
              {/* "Alle übernehmen" leaves out island rooms (their polygon contains the free-standing walls and would overlap the inner
                  room, zones have no holes) — those are taken over one by one, on purpose */}
              {raumVorschlaege.raeume.some((v) => !v.insel && !vorschlagVorhanden(v, customZones)) && (
                <button type="button" className="text-primary hover:underline" data-testid="raum-vorschlaege-alle" title={tz("Ohne Räume mit freistehenden Wänden — diese einzeln übernehmen")}
                  onClick={() => raeumeUebernehmen(raumVorschlaege.raeume.filter((v) => !v.insel && !vorschlagVorhanden(v, customZones)))}>{tz("Alle übernehmen")}</button>
              )}
              <button type="button" className="text-muted-foreground hover:underline" onClick={() => setVorschlaegeOffen(false)}>{tz("Schließen")}</button>
            </div>
            {!raumVorschlaege.raeume.length && <div className="mt-1 text-muted-foreground">{tz("Keine geschlossenen Räume gefunden")}</div>}
            <ul className="mt-1 space-y-0.5">
              {raumVorschlaege.raeume.map((v, i) => {
                const da = vorschlagVorhanden(v, customZones);
                return (
                  <li key={i} className="flex items-center gap-2" data-testid="raum-vorschlag">
                    <span className="text-foreground">{tz("Vorschlag {{n}}").replace("{{n}}", String(i + 1))}</span>
                    <span className="text-muted-foreground">{tz("{{innen}} m² innen · {{achse}} m² an der Referenzlinie").replace("{{innen}}", v.flaeche_m2.toFixed(2)).replace("{{achse}}", v.flaeche_referenzlinie_m2.toFixed(2))}</span>
                    {da ? <span className="text-muted-foreground">{tz("übernommen")}</span>
                      : <button type="button" className="text-primary hover:underline" data-testid="raum-vorschlag-uebernehmen" onClick={() => raeumeUebernehmen([v])}>{tz("Übernehmen")}</button>}
                  </li>
                );
              })}
            </ul>
            {raumVorschlaege.meldungen.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-warnung" data-testid="raum-vorschlaege-meldungen">
                {raumVorschlaege.meldungen.map((m, i) => <li key={i}>△ {meldungText(m, tz)}</li>)}
              </ul>
            )}
          </div>
        )}
        {/* 107-11 review: DIN 277 per storey (basements as rows of their own) with the sums above ground, below ground and in total */}
        {din277 && (
          <div className="mt-2 overflow-x-auto rounded-md border border-border bg-card p-2 text-xs" data-testid="din277-tabelle">
            <div className="flex items-center gap-2">
              <b className="text-foreground">{tz("DIN 277 je Geschoss")}</b>
              <span className="text-muted-foreground">{tz("aus Hüllwänden, gezeichneten Wänden, Stützen und Räumen dieses Studios, m²")}</span>
              <button type="button" className="ml-auto text-muted-foreground hover:underline" onClick={() => setDin277Offen(false)}>{tz("Schließen")}</button>
            </div>
            <table className="mt-1 w-full text-right tabular-nums">
              <thead className="text-muted-foreground">
                <tr><th className="text-left font-normal">{tz("Geschoss")}</th>{["BGF", "KGF", "NGF", "NUF", "VF", "TF"].map((k) => <th key={k} className="font-normal">{k}</th>)}<th className="font-normal" title={tz("Wohnfläche nach WoFlV aus den Räumen: Dachgeschoss nach lichter Höhe (§ 4 WoFlV)")}>{tz("WoFl")}</th></tr>
              </thead>
              <tbody>
                {[...din277.geschosse].sort((a, b) => b.level - a.level).map((g) => (
                  <tr key={g.level} data-testid="din277-zeile" data-level={g.level}>
                    <td className="text-left text-foreground">{g.name || ebeneName(model, g.level)}{g.quelle === "ohne-zonen" ? <span className="text-muted-foreground"> · {tz("ohne Räume")}</span> : null}</td>
                    {[g.bgf, g.kgf, g.ngf, g.nuf, g.vf, g.tf].map((v, i) => <td key={i}>{v.toFixed(2)}</td>)}
                    <td data-testid="din277-woflv">{(woflv?.jeGeschoss.get(g.level) ?? 0).toFixed(2)}</td>
                  </tr>
                ))}
                {[["oberirdisch", tz("oberirdisch")], ["unterirdisch", tz("unterirdisch")], ["gesamt", tz("gesamt")]].map(([k, label]) => {
                  const s = /** @type {any} */ (din277)[k];
                  if (k === "unterirdisch" && !din277.geschosse.some((g) => g.level < 0)) return null;
                  return (
                    <tr key={k} className="border-t border-border font-medium" data-testid={`din277-summe-${k}`}>
                      <td className="text-left text-foreground">{label}</td>
                      {[s.bgf, s.kgf, s.ngf, s.nuf, s.vf, s.tf].map((v, i) => <td key={i}>{Number(v).toFixed(2)}</td>)}
                      {/* 124-12: WoFlV sum per row group (basements count 0 by § 2 Abs. 3 WoFlV, so "gesamt" = "oberirdisch") */}
                      <td data-testid={`din277-woflv-${k}`}>{(woflv ? [...woflv.jeGeschoss].filter(([l]) => (k === "oberirdisch" ? l >= 0 : k === "unterirdisch" ? l < 0 : true)).reduce((a, [, v]) => a + v, 0) : 0).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {din277.meldungen.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-warnung">{din277.meldungen.map((m, i) => <li key={i}>△ {meldungText(m, tz)}</li>)}</ul>
            )}
            <div className="mt-1 text-[10px] text-muted-foreground">{tz("Zuordnung der Raumarten zu den DIN-277-Gruppen [ASSUMED]; ohne Räume ist die ganze NGF Nutzungsfläche.")}</div>
            <div className="text-[10px] text-muted-foreground">{tz("WoFl: Wohnfläche nach WoFlV — Dachgeschoss ab 2 m voll, 1–2 m zur Hälfte, unter 1 m nicht; Treppen, Keller und Technik nicht, Balkone zu einem Viertel. Rechenhilfe, vom Planer zu prüfen.")}</div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
