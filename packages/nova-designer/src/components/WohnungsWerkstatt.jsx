import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Puzzle, Eraser, Plus, Trash2, Lock, Unlock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Badge } from "@core/components/ui/badge";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@core/components/ui/select";
import { NumberField } from "@core/components/Field";
import { STATUS_STYLE } from "@designer/lib/compliance";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { useBuildingProgram, polygonAreaM } from "@core/lib/useBuildingProgram";
import { geschosseAus, okfObersterGeschoss, geschosshoehe } from "@core/lib/bauteil/hoehen.js"; // 107-02: storey table and the one top-storey level
import { useProject } from "@core/lib/ProjectContext";
import { oeffnungsTyp } from "@core/lib/bauteil/oeffnungen.js";
import { autoEnvOpenings, fensterJeRaum, raeumeOhneRegelfenster } from "@designer/lib/autoOpenings";
import { usePlanModel } from "@designer/lib/usePlanModel";
import { projektWandaufbau } from "@designer/lib/variantenBewertung";
import { useFachlayer } from "@designer/lib/useFachlayer";
import { useSvgDrag } from "@core/lib/useSvgDrag";
import {
  ERSCHLIESSUNG, tesseliere, istWerkstattZone, tesselierungsChecks, empfehleErschliessung,
  // 75-13: core rules (lift default = duty), balcony rule values.
  kernRegeln, TREPPENRAUM, BALKON, AUFZUG_SCHWELLEN,
  // 84-01: the rules tesseliere() really applies (apartment layout always on).
  // 84-07: + stair core standard for MFH/Spänner.
  effektiveRegeln, KERN_STANDARD_TYPEN,
  // 84-10: level per unit (standard / B / R): the switch key and the three values.
  stufeSchluessel, STUFEN,
} from "@designer/lib/tesselierung";
import {
  WERKSTATT_TYPEN, validiereTyp, woflvFlaeche, mfgFlaeche, belichtungJeWE, KONSTRUKTIONS_AUFBAU,
} from "@designer/lib/wohnungsTypen";
import { woflvAusRaeumen, hatRaumZonen, einheitKennzahlen } from "@designer/lib/woflvRaeume"; // run-B review round 3: WoFlV from the net rooms
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@core/components/ui/tabs";
import { kellerLayout, kellerChecks, kellerOptionen, eindeutigeWEs, footprintBBox } from "@designer/lib/keller";
import { tiefgarageLayout, tiefgarageChecks, tiefgarageOptionen, rampeLaenge, TG_STPL_B, TG_ZUSCHLAG_WAND } from "@designer/lib/tiefgarage";
import TiefgaragenPlaner from "./TiefgaragenPlaner";
import KatalogPanel from "./KatalogPanel";
import WohnungsFokus from "./WohnungsFokus";
import KellerabteilPlaner from "./KellerabteilPlaner";
import BimPlan2D from "./BimPlan2D";
import { usePlanHoehe } from "@designer/lib/usePlanHoehe";
// 75-09 Task 6: occupant count for the focus auto-furnishing (pure lib read).
import { personenFuerTyp } from "@designer/lib/wohnMoebel";
// 75-14: room-quality checks per unit (hall/doors/access, 10 m², ratio, wardrobe
// wall) — computed HERE once, the focus gets its unit's record as a prop.
import { pruefeAlle, wohnungsRegeln, raumQualitaetVorgabe } from "@designer/lib/raumQualitaet";
import ZonenTueren from "./ZonenTueren";
import { kurzRaumname } from "@designer/lib/massstab";
// 86-05b: building proposals — tab panel (Worker + cards) and the stale check of the stored one.
import VorschlaegePanel from "./VorschlaegePanel";
import { typologieLabel } from "./VorschlagKarte";
import { vorschlagVeraltet } from "@designer/lib/bebauungsvorschlaege";
// 91-02: rainwater plant — cistern under the garage (overlay) + services room in the cellar.
import { useRegenwasser } from "@designer/lib/useRegenwasser";
import { zisternenRechteck } from "@designer/lib/regenwassernutzung";
// 107-11 (D-BK-14): WoFlV partial areas under the roof from the roof geometry; English texts of this plan load with this chunk.
import { dachgeschossDach, dachschraegenJeRaum, KNIESTOCK_STANDARD_M, DACHFORM_NAMEN } from "@designer/lib/dachschraegenAnteile";
import { EN as EN_RAEUME_10711 } from "@core/lib/i18nTeile/raeume-107-11.js";
import { EN as EN_EFH_108 } from "@core/lib/i18nTeile/efh-108.js"; // 108-02: lazy part of phase 108
// 115-12 (D-115-47): rooms selected, sized and moved in the storey plan — pure geometry, selection layer, info panel,
// the shared snap switches of the drawing surfaces (F3 object snap, F9 grid) and the lazy English part of this plan.
import {
  raumHandSchluessel, istBearbeitbar, raumGeometrie, raumMasse, minMasse, raumUmgebung, groesseAendern, verschieben,
  masseSetzen, rahmenSchritt, eintragAus, raumHandSetzen, punkteAus, RAUM_HAND_RASTER_M, RAUM_HAND_FANG_M,
} from "@designer/lib/raumBearbeiten";
import { useFangEinstellungen } from "@core/lib/fangEinstellungen.js";
import RaumGriffe from "./RaumGriffe";
import RaumInfo from "./RaumInfo";
import { EN as EN_RAEUME_11512 } from "@core/lib/i18nTeile/raeume-115-12.js";

import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";
import { werkstattProjektAbgleich, efhUmstellenPatch } from "@designer/lib/werkstattProjektAbgleich";
import ProjektTypologie from "./ProjektTypologie";

englischErgaenzen(EN_RAEUME_10711);
englischErgaenzen(EN_EFH_108); // 108-02: knee wall from the building model
englischErgaenzen(EN_RAEUME_11512);
englischErgaenzen(EN_DATEN_SYNC); // fix/projekt-daten-sync: project dwellings vs workshop units

const de1 = (n) => (Number(n) || 0).toLocaleString("de-DE", { maximumFractionDigits: 1 });
/** 115-12: metres / m² with two decimals and decimal comma (room sizes). @param {number} n */
const de2 = (n) => (Number(n) || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 115-12: two taps on the same room within this time open the unit's focus view, ms [ASSUMED: usual double-click time]. */
const DOPPELTIPP_MS = 400;
/** 115-12: capture distance of the edge snap on screen, px [ASSUMED 10 px, the same order as the plan's object snap]; never more than RAUM_HAND_FANG_M. */
const RAUM_FANG_PX = 10;
/** 115-12: plan ink of the hand marker (sheet colour — the plan sheet stays light in dark mode). */
const PLAN_TINTE = "#0f172a";
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// "offen" ergänzen (SP_STATUS-Muster aus SchallschutzPlanner) — "fail" wird nie gerendert.
const WT_STATUS = {
  ...STATUS_STYLE,
  offen: { color: "bg-slate-100 text-slate-600", dot: "bg-slate-400", label: "offen" },
};

// Persistente Werkstatt-Konfiguration (werkstatt_layer im BimModel, KD-17).
// Zonen selbst sind Session-State im Store; beim angewendet: true wird live
// deterministisch re-generiert (D-P61-04). Schema-Erweiterungen (61-05):
// eigeneTypen, gesperrteGrenzen, balkonJeTyp — Migrations-Guard defaultet.
// 75-06 Task 0: the defaults table moved to @designer/lib/werkstattDefaults.js
// (pure .js) so useWerkstattRehydrate — and the unit tests under bare node,
// which cannot parse JSX — read the SAME table. Re-exported here for every
// existing importer of the component.
export { WERKSTATT_DEFAULT } from "@designer/lib/werkstattDefaults";
import { WERKSTATT_DEFAULT, einheitenAnreichern, mixEintragHinzufuegen, zerlegungsArt } from "@designer/lib/werkstattDefaults";
// 89-02: workshop result as classified BIM components (walls/doors/rooms, stable GUIDs).
import { werkstattBauteile } from "@core/lib/werkstattBauteile";
// 86-01: while mounted, the workshop regenerates the zones itself — the footprint follower stays quiet.
import { nordwinkelEingabe, nordwinkelFuer } from "@designer/lib/nordwinkel";
import { useWerkstattAngemeldet } from "@designer/lib/useWerkstattRehydrate";

// [ASSUMED] Automatic garage length when the user gives none and the cellar is
// active: 60 % of the footprint length, but never less than ramp + two stalls —
// on the 40 m demo footprint 60 % (24 m) left ONE stall beside the 20 m ramp
// (pane finding 05.09.). Capped at the footprint; shown in the UI as the length.
const TG_LAENGE_ANTEIL_MIT_KELLER = 0.6;
const TG_LAENGE_MIN_NEBEN_RAMPE_M = 2 * TG_STPL_B + 2 * TG_ZUSCHLAG_WAND; // two regular stalls incl. wall surcharge, m

const RAUM_ARTEN = [
  { id: "aufenthalt", label: "Aufenthalt" },
  { id: "kueche", label: "Küche" },
  { id: "sanitaer", label: "Bad/WC" },
  { id: "abstell", label: "Abstell" },
  { id: "flur", label: "Flur" },
];

// Wohnungs-Werkstatt (Phase 61): regelbasierter Typen-Editor, Typologie-
// Live-Switch, ±-Knautschzonen (sperrbar), Bewohnbarkeits-Checks und
// WoFlV/MF-G-Anzeige je WE, Wohnungs-Fokusansicht (TESS-07). Fachlogik kommt
// aus den Libs (61-02/03/04) — diese Komponente rendert und verdrahtet nur.
//
// 75-09 Task 6: vier OPTIONALE Möbel-Props (ohne sie verhält sich die Werkstatt
// exakt wie vorher; der Fokus zeigt Möbel dann nur an). Der Fokus schreibt nie
// selbst — onMoeblierungChange reicht er nach ComplexDesigner (updateComplexData).
/**
 * @param {object} [props]
 * @param {Record<string, Array<object>>} [props.moeblierung] complexData.moeblierung (Schlüssel zoneKey)
 * @param {Array<object>} [props.moebelEigene] complexData.moebel_eigene (eigene Möbeltypen)
 * @param {(m: Record<string, Array<object>>) => void} [props.onMoeblierungChange]
 *   ein Schreibweg: updateComplexData('moeblierung', …) — fehlt er, ist der Fokus read-only
 * @param {boolean} [props.speicherbar] Entwurf hat Name + Standort („Entwurf speichern" möglich)
 * @param {{lat?: number, lng?: number}|null} [props.standort] 91-02: site location (complexData.location) —
 *   the rainwater figures use the same precipitation as the drainage planner
 * @param {number|null} [props.wohneinheitenProjekt] fix/projekt-daten-sync (issue 3): dwellings the project declares
 *   (BuildingComplex.kennzahlen_hand.wohneinheiten, null = not declared) — compared with the units of the tessellation,
 *   see lib/werkstattProjektAbgleich.js
 * @param {string|null} [props.typologieProjekt] PROPOSAL: project typology (lib/projektTypologie.js)
 * @param {number|null} [props.nordwinkelProjekt] north angle of the project (complexData.nordwinkel), degrees — applies while the
 *   workshop has none of its own
 * @param {string|null} [props.typologieQuelle] where the dwellings come from (projektTypologie().quelle)
 */
export default function WohnungsWerkstatt({ moeblierung, moebelEigene, onMoeblierungChange, speicherbar, standort = null, wohneinheitenProjekt = null, typologieProjekt = null, typologieQuelle = null, nordwinkelProjekt = null } = {}) {
  const { t } = useI18n();
  const { project } = useProject();
  const plan = usePlanModel(project?.id);
  const wandaufbau = projektWandaufbau(plan);
  /** 108-02 (D-EFH-01): knee wall of the building model in m (pitched roof + `kniestock_m` on the top storey row), else null. */
  const modellKniestock = plan.model?.kniestock_m ?? null;
  const store = useBuildingProgram();
  useWerkstattAngemeldet();
  const zones = Array.isArray(store.zones) ? store.zones : [];
  const [layer, setLayer] = useFachlayer(project?.id, "werkstatt_layer", WERKSTATT_DEFAULT);
  // 75-16: floor-plan height follows the window (≥ the old fixed 420 px).
  const planHoehe = usePlanHoehe();
  const [level, setLevel] = useState(0);
  const [selIdx, setSelIdx] = useState(0);
  const [offenIdx, setOffenIdx] = useState(null); // aufgeklappte Check-Card (WE-Index)
  const [fokusWe, setFokusWe] = useState(null);
  const fokusNonce = useRef(0);
  const checkCardRef = useRef(null); // "Checks dieser WE" scrolls here

  // Migrations-Guard: fehlende Felder defaulten statt den Layer zu ersetzen.
  // Gespeicherte Einheiten im Alt-Format (61-01: ohne raumprogramm/balkon)
  // werden hier additiv mit den Katalog-Definitionen angereichert — so bleibt
  // der raumzonen-Modus auch für ältere Layer funktionsfähig.
  // 75-06 Task 0: Anreicherung als geteilter reiner Pfad in werkstattDefaults
  // (einheitenAnreichern) — useWerkstattRehydrate benutzt dieselbe Funktion,
  // damit der Reload exakt die Zonen regeneriert, die die Werkstatt bauen würde.
  // Memoised on the layer (61-05 finish): a fresh array per render made
  // `ergebnis`, the store-sync effect and every downstream useMemo recompute
  // on every render — including each keystroke in the editor.
  const angereicherteEinheiten = useMemo(() => einheitenAnreichern(layer?.einheiten), [layer?.einheiten]);
  const cfg = useMemo(() => ({
    ...WERKSTATT_DEFAULT,
    ...(layer || {}),
    einheiten: angereicherteEinheiten,
    // Migrations-Guard 61-06: ältere Layer ohne keller-Feld defaulten additiv.
    keller: {
      ...WERKSTATT_DEFAULT.keller,
      ...(layer?.keller || {}),
      optionen: kellerOptionen(layer?.keller?.optionen),
    },
    // Migrations-Guard 62-02: ältere Layer ohne tiefgarage-Feld defaulten additiv.
    tiefgarage: {
      ...WERKSTATT_DEFAULT.tiefgarage,
      ...(layer?.tiefgarage || {}),
      optionen: tiefgarageOptionen(layer?.tiefgarage?.optionen),
    },
    // Migrations-Guard 61-07: plain objects, never null.
    anordnung: layer?.anordnung && typeof layer.anordnung === "object" ? layer.anordnung : {},
    grenzenPositionen: layer?.grenzenPositionen && typeof layer.grenzenPositionen === "object" ? layer.grenzenPositionen : {},
    // Migrations-Guard 75-07: ältere Layer ohne regeln/nordwinkel.
    regeln: layer?.regeln && typeof layer.regeln === "object" ? layer.regeln : {},
    nordwinkel: nordwinkelEingabe(layer?.nordwinkel),
    // Migrations-Guard 75-14: door-swing overrides, plain object.
    tuerAufschlaege: layer?.tuerAufschlaege && typeof layer.tuerAufschlaege === "object" ? layer.tuerAufschlaege : {},
    // Migrations-Guard 84-10: level switch per unit, plain object.
    stufeJeWe: layer?.stufeJeWe && typeof layer.stufeJeWe === "object" ? layer.stufeJeWe : {},
    // Migrations-Guard 75-12: interior-wall offsets, plain object.
    raumGrenzen: layer?.raumGrenzen && typeof layer.raumGrenzen === "object" ? layer.raumGrenzen : {},
    // Migrations-Guard 115-12: rooms sized / moved by hand, plain object (older layers: none).
    raumHand: layer?.raumHand && typeof layer.raumHand === "object" ? layer.raumHand : {},
    // Migrations-Guard 86-04: building form + storeys per bar.
    zerlegung: zerlegungsArt(layer?.zerlegung),
    geschosseJeRiegel: layer?.geschosseJeRiegel && typeof layer.geschosseJeRiegel === "object" ? layer.geschosseJeRiegel : {},
    // Migrations-Guard 75-10: project weights of the variant evaluation.
    bewertungsGewichte: layer?.bewertungsGewichte && typeof layer.bewertungsGewichte === "object" ? layer.bewertungsGewichte : {},
    // Migrations-Guard 86-05b (schema v2): bar minimum > 0 or the solver default; stored proposal or null.
    riegelMinFlaeche_m2: Number(layer?.riegelMinFlaeche_m2) > 0 ? Number(layer.riegelMinFlaeche_m2) : WERKSTATT_DEFAULT.riegelMinFlaeche_m2,
    gewaehlterVorschlag: layer?.gewaehlterVorschlag && typeof layer.gewaehlterVorschlag === "object" ? layer.gewaehlterVorschlag : null,
  }), [layer, angereicherteEinheiten]);
  const setCfg = (patch) => setLayer({ ...cfg, ...patch });
  // the angle in effect: the workshop's own, else the project's — cfg keeps null, so saving never turns "not entered" into 0
  const nordWirksam = nordwinkelFuer({ projekt: nordwinkelProjekt, layer: cfg.nordwinkel }).winkel;
  const [ansicht, setAnsicht] = useState("geschosse"); // Sub-Tab: Geschosse | Kellerabteile | Tiefgarage | Vorschläge (86-05b)
  // 86-05b: is the stored proposal still the one computed for this footprint and algorithm?
  const vorschlagStand = useMemo(() => vorschlagVeraltet(cfg.gewaehlterVorschlag, store.footprintM), [cfg.gewaehlterVorschlag, store.footprintM]);

  const maxLevel = Math.max(0, Math.round(store.storeys || 1) - 1);
  const lvl = Math.min(level, maxLevel);

  // Deterministisches Tesselierungs-Ergebnis (raumzonen-Modus, Knautsch-Sperren).
  const ergebnis = useMemo(
    () => tesseliere({
      footprintM: store.footprintM,
      storeys: store.storeys,
      typ: cfg.typ,
      einheiten: cfg.einheiten,
      gesperrteGrenzen: cfg.gesperrteGrenzen,
      raumzonen: true,
      // 61-07: manual arrangement inputs
      anordnung: cfg.anordnung,
      grenzenPositionen: cfg.grenzenPositionen,
      // 75-07: Architekturregeln + Nordwinkel (optional; ohne Regeln byte-gleich zu 61).
      regeln: cfg.regeln,
      nordwinkel: nordWirksam,
      // 75-14: door swings toggled in the focus (only read with regeln.wohnungsgrundriss).
      tuerAufschlaege: cfg.tuerAufschlaege,
      // 84-10: R units — switch per unit (beats the mix level) read by the generator.
      stufeJeWe: cfg.stufeJeWe,
      // 75-12: interior walls moved in the focus (offsets per wall, m).
      raumGrenzen: cfg.raumGrenzen,
      // 115-12: rooms sized / moved by hand in the plan (hand locks rule).
      raumHand: cfg.raumHand,
      // 86-04: perimeter block + own storey count per bar.
      zerlegung: cfg.zerlegung,
      geschosseJeRiegel: cfg.geschosseJeRiegel,
      // 86-07: centre line drawn in the massing studio (building programme).
      achse: store.achseM ?? null,
      // 75-13: top-storey floor level for the lift duty (OKF = elevation of the top storey; 107-02: reads the storey table).
      okf_m: okfObersterGeschoss(store.storeys || 1, geschosseAus(store)),
      // 86-05b: bar minimum of the applied proposal (default 120 → byte-identical to before).
      riegelMinFlaeche_m2: cfg.riegelMinFlaeche_m2,
    }),
    [store.footprintM, store.storeys, store.storeyHeight, store.geschosse, cfg.typ, cfg.einheiten, cfg.gesperrteGrenzen, cfg.anordnung, cfg.grenzenPositionen, cfg.regeln, nordWirksam, cfg.tuerAufschlaege, cfg.stufeJeWe, cfg.raumGrenzen, cfg.raumHand, cfg.zerlegung, cfg.geschosseJeRiegel, store.achseM, cfg.riegelMinFlaeche_m2]
  );
  // 89-02: workshop components (live from the result, not only after "apply") of the shown storey.
  const bauteileAlle = useMemo(() => werkstattBauteile(ergebnis.zonen, { storeyHeight: store.storeyHeight, geschosse: store.geschosse }), [ergebnis.zonen, store.storeyHeight, store.geschosse]); // 107-02: wall height per storey with a storey table
  const bauteileLevel = useMemo(() => {
    const w = bauteileAlle.waende.filter((x) => x.level === lvl);
    if (!w.length) return null;
    return {
      waende: w.length, aussen: w.filter((x) => x.huelle).length, tragend: w.filter((x) => x.klasse === "tragend").length, leicht: w.filter((x) => x.klasse === "leicht").length,
      tueren: bauteileAlle.tueren.filter((x) => x.level === lvl).length, raeume: bauteileAlle.raeume.filter((x) => x.level === lvl).length,
      rohbau: bauteileAlle.rohbau.find((r) => r.level === lvl) || null,
    };
  }, [bauteileAlle, lvl]);
  // 84-10 (D-P84-R): level of every unit — the mix entry gives the default, the switch of the
  // unit beats it. `schluesselJeWe` = key in cfg.stufeJeWe (type + position, not the unit number).
  const schluesselJeWe = useMemo(() => stufeSchluessel(ergebnis.weListe), [ergebnis.weListe]);
  const projektAbgleich = useMemo(
    () => werkstattProjektAbgleich({ typ: cfg.typ, weAnzahl: eindeutigeWEs(ergebnis.weListe).length, wohneinheitenProjekt, typologie: typologieProjekt }),
    [cfg.typ, ergebnis.weListe, wohneinheitenProjekt, typologieProjekt]
  );
  /** @param {string} we unit id @returns {string} level of the mix entry of this unit */
  const mixStufeVonWe = (we) => {
    const w = ergebnis.weListe.find((x) => x.we === we);
    return String(cfg.einheiten.find((e) => e.key === w?.typKey)?.stufe || "standard");
  };
  /** The ONE write path of the per-unit switch: equal to the mix level → entry removed. */
  const setzeStufeFuerWe = (we, stufe) => {
    const key = schluesselJeWe.get(String(we));
    if (!key || !STUFEN.includes(stufe)) return;
    const next = { ...cfg.stufeJeWe };
    if (stufe === mixStufeVonWe(we)) delete next[key]; else next[key] = stufe;
    setCfg({ stufeJeWe: next });
  };
  const rWohnungen = useMemo(() => ergebnis.weListe.filter((w) => w.stufe === "R").length, [ergebnis.weListe]);
  // 75-13: resolved core rules for the switches (lift default = duty by office rule / OKF).
  // 84-07: from the effective rules — MFH/Spänner always have the stair enclosure.
  const kernStandard = KERN_STANDARD_TYPEN.includes(String(cfg.typ));
  const kernInfo = useMemo(
    () => kernRegeln(effektiveRegeln(cfg.regeln, { typ: cfg.typ }), Math.max(1, Math.round(store.storeys || 1)), okfObersterGeschoss(store.storeys || 1, geschosseAus(store))),
    [cfg.regeln, cfg.typ, store.storeys, store.storeyHeight, store.geschosse]
  );
  // 75-13: per-room window cap by ZONE name, expanded from the type|room keys of the
  // layer (fensterJeRaum only knows zone names, the editor only knows type rooms).
  const raumBasis = (name) => String(name || "").replace(/(?: \d+)? \([^)]*\) ·WT$/, "");
  const typKeyJeWe = useMemo(() => /** @type {Map<string, string>} */ (new Map(ergebnis.weListe.map((w) => /** @type {[string, string]} */ ([w.we, w.typKey])))), [ergebnis.weListe]);
  const fensterMaxJeZone = useMemo(() => {
    const m = cfg.regeln?.fensterMaxJeRaum;
    if (!m || typeof m !== "object") return {};
    /** @type {Record<string, number>} */
    const out = {};
    for (const z of ergebnis.zonen) {
      if (!z.we) continue;
      const v = m[`${typKeyJeWe.get(z.we)}|${raumBasis(z.name)}`];
      if (v === 1 || v === 2) out[String(z.name)] = v;
    }
    return out;
  }, [cfg.regeln, ergebnis.zonen, typKeyJeWe]);
  // 75-14: quality list per unit (access graph, 10 m², ratio, wardrobe wall); the
  // footprint bbox marks the window walls of legacy zones. 84-01: the apartment
  // layout is always on, so this reads the effective rules (normally true).
  const wohnungsgrundrissAktiv = wohnungsRegeln(effektiveRegeln(cfg.regeln)).aktiv;
  const qualitaetJeWe = useMemo(() => {
    if (!wohnungsgrundrissAktiv) return [];
    const bb = footprintBBox(store.footprintM);
    // 84-10: R/B units are measured against their level (bath movement area, door width, wardrobe).
    const stufeJeWe = Object.fromEntries(ergebnis.weListe.filter((w) => w.stufe).map((w) => [w.we, w.stufe]));
    return pruefeAlle(ergebnis.zonen, { bbox: { minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ }, regeln: effektiveRegeln(cfg.regeln), stufeJeWe });
  }, [wohnungsgrundrissAktiv, ergebnis.zonen, ergebnis.weListe, store.footprintM, cfg.regeln]);
  // run-B review round 3: which preset the list is measured against (use per unit from the workshop types)
  const qualitaetVorgabe = useMemo(() => raumQualitaetVorgabe(ergebnis.weListe.map((w) => (cfg.einheiten.find((e) => e.key === w.typKey)?.nutzung === "gewerbe" ? "gewerbe" : "wohnen"))), [ergebnis.weListe, cfg.einheiten]);
  const qualitaetZaehler = useMemo(() => qualitaetJeWe.reduce((s, q) => ({
    ok: s.ok + (q.zaehler.ok || 0), warn: s.warn + (q.zaehler.warn || 0), fail: s.fail + (q.zaehler.fail || 0),
  }), { ok: 0, warn: 0, fail: 0 }), [qualitaetJeWe]);
  // 75-07: Erschließungs-Empfehlung aus der kürzeren Footprint-Seite (Blatt 06).
  const empfehlung = useMemo(() => {
    const bb = footprintBBox(store.footprintM);
    return empfehleErschliessung(Math.min(bb.w, bb.d), { typologie: typologieProjekt, wohneinheiten: wohneinheitenProjekt });
  }, [store.footprintM, typologieProjekt, wohneinheitenProjekt]);
  const setRegel = (k, v) => setCfg({ regeln: { ...cfg.regeln, [k]: v } });

  // 62-02: Tiefgarage im Kopfbereich des Footprints (level −1). Effective length:
  // user value, else the whole footprint, else 60 % when the cellar is active.
  const tgErgebnis = useMemo(() => {
    const bb = footprintBBox(store.footprintM);
    const L = Math.max(bb.w, bb.d);
    const rampe = rampeLaenge(plan.storeyHeight, cfg.tiefgarage.optionen.rampeNeigung);
    const auto = Math.min(L, Math.max(L * TG_LAENGE_ANTEIL_MIT_KELLER, rampe + TG_LAENGE_MIN_NEBEN_RAMPE_M));
    const laenge = cfg.tiefgarage.optionen.laenge_m ?? (cfg.keller.aktiv ? Math.round(auto * 10) / 10 : null);
    return tiefgarageLayout({
      footprintM: store.footprintM,
      storeyHeight: plan.storeyHeight,
      weAnzahl: eindeutigeWEs(ergebnis.weListe).length,
      optionen: { ...cfg.tiefgarage.optionen, laenge_m: laenge },
    });
  }, [store.footprintM, plan.storeyHeight, ergebnis.weListe, cfg.tiefgarage.optionen, cfg.keller.aktiv]);
  const tgChecksListe = useMemo(() => tiefgarageChecks(tgErgebnis), [tgErgebnis]);

  // 91-02: the same rainwater figures as the drainage planner (useRegenwasser; this component owns
  // werkstatt_layer and passes it live). The cistern is drawn under the garage; the services room
  // "Haustechnik Regenwasser" becomes a mandatory cellar room of the size the plant needs.
  const rw = useRegenwasser({ werkstatt: layer, location: standort });
  const rwTechnik_m2 = rw.nutzung.aktiv && rw.speicher.gesamt_m3 > 0 ? rw.technikraum.m2 : 0;
  const tgZisterne = useMemo(() => {
    if (!rw.nutzung.aktiv || rw.zisterne.lage !== "unter_tg" || rw.zisterne.volumen_m3 <= 0) return null;
    const points = zisternenRechteck(tgErgebnis.zonen, rw.zisterne.grundflaeche_m2);
    return points ? { points, volumen_m3: rw.zisterne.volumen_m3, nutzhoehe_m: rw.zisterne.nutzhoehe_m, passt: rw.zisterne.passt, eingaben: rw.eingaben, klimaStatus: rw.klimaStatus } : null;
  }, [rw.nutzung.aktiv, rw.zisterne, tgErgebnis.zonen, rw.eingaben, rw.klimaStatus]);

  // 61-06: Kellergeschoss aus DERSELBEN weListe — ein Abteil je WE, level −1.
  // 62-02: with the garage applied the cellar starts behind it (uStart).
  const kellerErgebnis = useMemo(
    () => kellerLayout({
      footprintM: store.footprintM, weListe: ergebnis.weListe, optionen: { ...cfg.keller.optionen, regenwasser_m2: rwTechnik_m2 },
      uStart: cfg.tiefgarage.aktiv ? tgErgebnis.laenge_m : 0,
    }),
    [store.footprintM, ergebnis.weListe, cfg.keller.optionen, cfg.tiefgarage.aktiv, tgErgebnis.laenge_m, rwTechnik_m2]
  );
  const kellerChecksListe = useMemo(() => kellerChecks(kellerErgebnis), [kellerErgebnis]);

  // Live-Regenerieren: bei angewendet: true jede Parameter-/Typologie-Änderung
  // sofort in den Store spiegeln. Ping-Pong-Guard wie BitBimStudio (JSON-
  // Vergleich vor set, T-61-15).
  //
  // I-01 (externe Review 02.09.): the 61-01 tracer guarded this effect with
  // `!zones.some(istWerkstattZone)` — once ·WT zones existed nothing updated
  // them, so a footprint or storey change in the Gebäudemodell left the old
  // bands standing outside the building. There is no such guard any more:
  // `ergebnis` depends on store.footprintM/storeys, and every change replaces
  // the ·WT part of the store. The D-P61-04 mount regeneration is the same
  // path, idempotent through the JSON guard. Documented limit: while this tab
  // is unmounted nothing regenerates; the next mount catches up.
  //
  // 61-06: the basement (level −1) rides the same path. With keller.aktiv the
  // kellerLayout zones are appended, so a changed unit mix regenerates the
  // compartments too; the persisted AVA hand-over list (keller.mengen) follows
  // through the same JSON guard.
  useEffect(() => {
    if (!cfg.angewendet) return undefined;
    const ohneWT = zones.filter((z) => !istWerkstattZone(z));
    // 62-02: the garage rides the same path — one effect owns every ·WT zone.
    const naechste = [
      ...ohneWT, ...ergebnis.zonen,
      ...(cfg.tiefgarage.aktiv ? tgErgebnis.zonen : []),
      ...(cfg.keller.aktiv ? kellerErgebnis.zonen : []),
    ];
    if (JSON.stringify(zones) !== JSON.stringify(naechste)) store.set({ zones: naechste });
    const patch = {};
    if (cfg.keller.aktiv && JSON.stringify(cfg.keller.mengen) !== JSON.stringify(kellerErgebnis.mengen)) {
      patch.keller = { ...cfg.keller, mengen: kellerErgebnis.mengen };
    }
    if (cfg.tiefgarage.aktiv && JSON.stringify(cfg.tiefgarage.mengen) !== JSON.stringify(tgErgebnis.mengen)) {
      patch.tiefgarage = { ...cfg.tiefgarage, mengen: tgErgebnis.mengen };
    }
    if (Object.keys(patch).length) setCfg(patch);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.angewendet, ergebnis, cfg.keller.aktiv, kellerErgebnis, cfg.tiefgarage.aktiv, tgErgebnis]);

  // D-P61-04: bei angewendet: true (persistierte Konfiguration) beim Tab-Mount
  // einmalig deterministisch re-generieren — der Live-Effekt oben erledigt das
  // idempotent (JSON-Guard).

  const anwenden = () => setCfg({ angewendet: true });
  // Entfernt ALLE ·WT-Zonen (Geschosse und Keller) — der Keller hängt an der
  // Tesselierung und kann ohne sie nicht stehen bleiben.
  const entfernen = () => {
    store.set({ zones: zones.filter((z) => !istWerkstattZone(z)) });
    setCfg({ angewendet: false, keller: { ...cfg.keller, aktiv: false }, tiefgarage: { ...cfg.tiefgarage, aktiv: false } });
    setFokusWe(null);
  };
  // 61-06: Keller anwenden/entfernen — isoliert (T-61-18): die Geschoss-Zonen
  // bleiben unangetastet, der Live-Effekt oben schreibt den Store. 62-02: the
  // basement now holds cellar AND garage zones, so "level === -1" is no longer
  // selective — cellar zones carry `keller`, garage zones carry `tg`.
  const kellerAnwenden = () => setCfg({ keller: { ...cfg.keller, aktiv: true, mengen: kellerErgebnis.mengen } });
  const kellerEntfernen = () => {
    store.set({ zones: zones.filter((z) => !(istWerkstattZone(z) && z.level === -1 && z.keller)) });
    setCfg({ keller: { ...cfg.keller, aktiv: false } });
  };
  const setKellerOptionen = (patch) => setCfg({
    keller: { ...cfg.keller, optionen: kellerOptionen({ ...cfg.keller.optionen, ...patch }) },
  });
  // 62-02: Tiefgarage anwenden/entfernen — same isolation, keyed on `tg`.
  const tgAnwenden = () => setCfg({ tiefgarage: { ...cfg.tiefgarage, aktiv: true, mengen: tgErgebnis.mengen } });
  const tgEntfernen = () => {
    store.set({ zones: zones.filter((z) => !(istWerkstattZone(z) && z.level === -1 && z.tg)) });
    setCfg({ tiefgarage: { ...cfg.tiefgarage, aktiv: false } });
  };
  const setTgOptionen = (patch) => setCfg({
    tiefgarage: { ...cfg.tiefgarage, optionen: tiefgarageOptionen({ ...cfg.tiefgarage.optionen, ...patch }) },
  });

  // --- Typen-Katalog (beide Preset-Gruppen + eigene Typen) --------------------
  const katalog = useMemo(() => [
    {
      gruppe: "Referenzmix Laubengang (2023)",
      typen: WERKSTATT_TYPEN.filter((t) => t.gruppe === "referenz")
        .map((t) => ({ id: t.key, name: t.name, zimmer: t.zimmer, min_m2: t.min_m2, max_m2: t.max_m2, nutzung: t.nutzung })),
    },
    {
      gruppe: "1–5 Zimmer (Richtwerte dt. Baurecht)",
      typen: WERKSTATT_TYPEN.filter((t) => t.gruppe === "standard")
        .map((t) => ({ id: t.key, name: t.name, zimmer: t.zimmer, min_m2: t.min_m2, max_m2: t.max_m2, nutzung: t.nutzung })),
    },
    {
      gruppe: "Eigene Typen",
      typen: (cfg.eigeneTypen || []).map((t, i) => ({
        id: `eigen:${i}`, name: t.name, zimmer: t.zimmer, min_m2: t.min_m2, max_m2: t.max_m2, nutzung: t.nutzung,
      })),
    },
  ], [cfg.eigeneTypen]);

  const typHinzufuegen = (id) => {
    const quelle = id.startsWith("eigen:")
      ? cfg.eigeneTypen[Number(id.slice(6))]
      : WERKSTATT_TYPEN.find((t) => t.key === id);
    if (!quelle) return;
    // 84-10: a second entry of the same type gets its own key (so "2-Zi R" can stand next to "2-Zi").
    setCfg({ einheiten: mixEintragHinzufuegen(cfg.einheiten, quelle), angewendet: cfg.angewendet });
    setSelIdx(cfg.einheiten.length);
  };

  // --- Typen-Editor (ausgewählte Einheit) --------------------------------------
  const sel = cfg.einheiten[Math.min(selIdx, cfg.einheiten.length - 1)];
  const setSel = (patch) => {
    const einheiten = cfg.einheiten.map((e, i) => (i === Math.min(selIdx, cfg.einheiten.length - 1) ? { ...e, ...patch } : e));
    setCfg({ einheiten });
  };
  const validierung = useMemo(() => (sel ? validiereTyp(sel) : null), [sel]);

  const alsEigenenTypSpeichern = () => {
    if (!sel) return;
    setCfg({ eigeneTypen: [...(cfg.eigeneTypen || []), { ...sel, key: `eigen-${Date.now()}` }] });
  };

  // --- Fenster für die Belichtungs-Checks (platziert + auto) -------------------
  // 75-11 Task 3 (MSB-13): with cfg.regeln.fensterJeRaum the windows come from
  // the rooms' OWN facade segments (fensterJeRaum); default off = the old
  // autoEnvOpenings path, byte-identical to before. The zones MUST come from
  // ergebnis.zonen, NOT plan.zones: usePlanModel reduces the zones to
  // points/level/name/we/raumart and drops fensterpflicht (usePlanModel.js:60-65)
  // — that is why the wiring lives here and not in usePlanModel.
  const fensterJeRaumAktiv = cfg.regeln?.fensterJeRaum === true;
  const fensterListe = useMemo(() => {
    const walls = plan.model?.walls || [];
    const platziert = (plan.envOpenings || []).map((o) => {
      const ty = oeffnungsTyp(o); // 107-04: own width/height of the opening first, then the type
      return { ...o, width: ty.w, height: ty.h };
    });
    const platziertKurz = platziert.map((o) => ({ level: o.level, edge: o.edge, u: o.u, width: o.width }));
    // 75-13: window cap 1|2 (global + per room) rides on the same cfg object.
    const auto = fensterJeRaumAktiv
      ? fensterJeRaum(ergebnis.zonen, walls, { ...(plan.entranceCfg ? { entrance: plan.entranceCfg } : {}), fensterMax: cfg.regeln?.fensterMax === 2 ? 2 : 1, fensterMaxJeRaum: fensterMaxJeZone }, platziertKurz)
      : autoEnvOpenings(walls, { ...(plan.entranceCfg ? { entrance: plan.entranceCfg } : {}), autoFenster: plan.autoFenster }, platziertKurz); // 108-04 (part)
    // Rename width/height → breite/hoehe unchanged so belichtungJeWE computes
    // WITHOUT any API change (only the input data gets better).
    // 107-04 review: an opening without a filling (kind "oeffnung") is a hole, it brings no glass area into the daylight calculation. It still
    // takes the place of a rule window (platziertKurz above). Doors keep counting here as they always did (not decided in 107-04).
    return [...platziert.filter((o) => o.kind !== "oeffnung"), ...auto].map((w) => ({
      level: w.level, edge: w.edge, u: w.u, breite: w.width, hoehe: w.height, raum: w.raum, hinweis: w.hinweis,
    }));
  }, [plan.model, plan.envOpenings, plan.entranceCfg, plan.autoFenster, fensterJeRaumAktiv, ergebnis.zonen, cfg.regeln?.fensterMax, fensterMaxJeZone]);

  // 75-11 Task 3: rooms without a rule window (narrowed or none) — shown in the
  // existing hint box while the rule is ON. Empty when the rule is off.
  const raeumeOhneFenster = useMemo(
    () => (fensterJeRaumAktiv
      ? raeumeOhneRegelfenster(ergebnis.zonen, plan.model?.walls || [], fensterListe.map((f) => ({ ...f, kind: "window", width: f.breite })))
      : []),
    [fensterJeRaumAktiv, ergebnis.zonen, plan.model, fensterListe]
  );
  // 75-11 Task 3: window ticks for the overlay — the NEW windows only (the
  // placed ones are drawn by BimPlan2D from envOpenings already).
  const fensterTicks = useMemo(
    () => (fensterJeRaumAktiv ? fensterListe.filter((f) => f.raum !== undefined) : []),
    [fensterJeRaumAktiv, fensterListe]
  );

  // --- Bewohnbarkeits-Checks je WE (geometrische Belichtung, 61-04) ------------
  const checksJeWe = useMemo(
    () => belichtungJeWE({
      zonen: ergebnis.zonen,
      fenster: fensterListe,
      waende: plan.model?.walls || [],
      northAngle: 0,
      storeyHeight: plan.storeyHeight,
      amErschliessungsweg: true, // Bänder liegen konstruktiv am Erschließungsweg
    }),
    [ergebnis.zonen, fensterListe, plan.model, plan.storeyHeight]
  );

  // angefordert = number of unit TYPES (the list is repeated per band and
  // storey, M-04) — the check reports both types and apartments.
  const tessChecks = useMemo(
    () => tesselierungsChecks({
      weListe: ergebnis.weListe, restNachfrage_m2: ergebnis.restNachfrage_m2, angefordert: cfg.einheiten.length,
      // 84-09: building corridor at the outer wall (warn).
      zonen: ergebnis.zonen, footprintM: store.footprintM,
    }),
    [ergebnis, cfg.einheiten.length, store.footprintM]
  );
  const toteCheck = tessChecks.find((c) => c.key === "zwischenraeume");
  const anzahlCheck = tessChecks.find((c) => c.key === "anzahl");
  const flurCheck = tessChecks.find((c) => c.key === "gebaeudeflur");
  const ueberbelegung = ergebnis.restNachfrage_m2 > 0.05;

  // --- WoFlV/MF-G je WE ----------------------------------------------------------
  const woflvJeWe = useMemo(() => {
    const oberstes = maxLevel;
    return ergebnis.weListe.map((w) => {
      const eintrag = cfg.einheiten.find((e) => e.key === w.typKey) || {};
      const nutzung = eintrag.nutzung === "gewerbe" ? "gewerbe" : "wohnen";
      // 75-13: balcony zones are NOT rooms — they enter via `balkone` below.
      // 84-04: houses (Reihenhaus/EFH) keep one `we` over all storeys — every storey
      // counts (the level filter used to drop the upper floors); apartment ids carry
      // their storey, so the plain `we` match is the same set there.
      const alleZonen = ergebnis.zonen.filter((z) => z.we === w.we);
      // WoFlV §3 Abs. 3 Nr. 2: stairs with more than three risers (and their landings)
      // do not count (checked against gesetze-im-internet.de 12.11.2026).
      const raumZonen = alleZonen.filter((z) => z.raumart !== "balkon" && z.art !== "treppe");
      const balkonZonen = alleZonen.filter((z) => z.raumart === "balkon");
      // run-B review round 3: with generated rooms the living area comes from their NET areas (walls deducted, stairs out, § 4 heights
      // — lib/woflvRaeume.js); the zone sum ("Pauschale") is only the fallback for units without rooms. The zones tile the footprint,
      // the outer line of the building, so summing them gave ~95 % of the BGF.
      const netto = nutzung === "wohnen" && hatRaumZonen(alleZonen, w.we)
        ? woflvAusRaeumen({ zonen: alleZonen, we: w.we, waende: bauteileAlle.waende, lichteHoehe: (l) => geschosshoehe(l, geschosseAus(store)) - KONSTRUKTIONS_AUFBAU })
        : null;
      const nettoJeName = new Map((netto?.raeume || []).map((r) => [r.name, r]));
      /** @type {Array<{name: string, flaeche_m2: number, dachschraege?: {unter1m_m2?: number, zwischen1und2m_m2?: number}}>} */
      let raeume = netto
        ? netto.raeume.map((r) => ({ name: r.name, flaeche_m2: r.flaeche_m2 }))
        : raumZonen.map((z) => ({ name: z.name, flaeche_m2: num(z.flaeche_m2, polygonAreaM(z.points)) }));
      // Gross zone area of the unit = what the Wohnungsplaner used to call "Wohnfläche" (the flat value, "Pauschale"); with rooms the
      // zone sum incl. stairs, the start of the shown derivation.
      const brutto_m2 = netto ? netto.brutto_m2 : raeume.reduce((s, r) => s + r.flaeche_m2, 0);
      const methode = netto ? "raeume" : "pauschale";
      // Dachschrägen (CITED WoFlV §4 Abs. 2) — v1 [ASSUMED]: the partial areas
      // are entered per TYPE and apply to the unit as a whole in the top storey
      // only. They are booked once against the unit's total, not repeated per
      // room (woflvFlaeche clamps them to the room area — per room they would
      // have been deducted several times).
      // 107-11 (D-BK-14): with `dachschraege_quelle: "geometrie"` the partial areas come per ROOM from the roof (global roof form
      // of the BIM studio over the footprint, eaves at the knee wall above the top storey's floor, dachschraegenAnteile.js); the hand
      // input stays the override ("hand" or missing = the typed-in values as before). Same woflvFlaeche either way.
      const ds = eintrag.dachschraege;
      let dsGeometrie = null;
      if (nutzung === "wohnen" && w.level === oberstes && eintrag.dachschraege_quelle === "geometrie") {
        // 108-02 (D-EFH-01): ONE source — the knee wall of the building model when it has one, the unit type's own field only as fallback
        const dach = dachgeschossDach({ footprint: plan.model?.footprint, dachform: plan.dachform, dachneigung: plan.dachneigung, kniestock_m: modellKniestock ?? eintrag.kniestock_m });
        raeume = dachschraegenJeRaum(raumZonen.map((z) => ({ name: z.name, flaeche_m2: num(z.flaeche_m2, polygonAreaM(z.points)), points: z.points })), dach)
          // net area of the room (slopes handle the height, so the net area without the § 4 height factor)
          .map((r) => (nettoJeName.has(r.name) ? { ...r, flaeche_m2: nettoJeName.get(r.name).netto_m2 } : r));
        dsGeometrie = {
          unter1m_m2: raeume.reduce((s, r) => s + num(r.dachschraege?.unter1m_m2), 0),
          zwischen1und2m_m2: raeume.reduce((s, r) => s + num(r.dachschraege?.zwischen1und2m_m2), 0),
          dach: !!dach,
        };
      } else if (nutzung === "wohnen" && w.level === oberstes && ds
        && (num(ds.unter1m_m2) > 0 || num(ds.zwischen1und2m_m2) > 0)) {
        raeume = [{ name: w.we, flaeche_m2: netto ? netto.raeume.reduce((s, r) => s + r.netto_m2, 0) : brutto_m2, dachschraege: ds }];
      }
      if (nutzung === "gewerbe") {
        // any: the two branches return different WoFlV/MF-G shapes, readers use `|| 0`.
        return /** @type {any} */ ({ we: w.we, nutzung, brutto_m2, methode, ...mfgFlaeche({ raeume }) });
      }
      // Balkon: 75-13 — GEOMETRY first: balcony zones of this unit (polygon area ×
      // anrechnung); without any balcony zone the old flat value stays as fallback
      // (type default of the reference presets or the per-type editor entry; 0 m² =
      // "kein Balkon").
      const balkonCfg = cfg.balkonJeTyp?.[w.typKey] || {};
      const anrechnung = balkonCfg.anrechnung ?? BALKON.anrechnung;
      let balkone;
      if (balkonZonen.length) {
        balkone = balkonZonen.map((z) => ({ m2: num(z.flaeche_m2, polygonAreaM(z.points)), anrechnung }));
      } else {
        const balkonM2 = num(balkonCfg.m2, (eintrag.balkon?.anzahl || 0) > 0 ? num(eintrag.balkon?.m2, 8) : 0);
        balkone = balkonM2 > 0 ? [{ m2: balkonM2, anrechnung }] : [];
      }
      return /** @type {any} */ ({ we: w.we, typKey: w.typKey, nutzung, brutto_m2, methode, netto, balkon_m2: balkone.reduce((s, b) => s + b.m2, 0), balkonGeometrie: balkonZonen.length > 0, dsGeometrie, ...woflvFlaeche({ raeume, balkone }) });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- store.geschosse/storeyHeight are read via geschosseAus(store)
  }, [ergebnis, cfg.einheiten, cfg.balkonJeTyp, maxLevel, plan.model?.footprint, plan.dachform, plan.dachneigung, modellKniestock, bauteileAlle.waende, store.geschosse, store.storeyHeight]);
  const woflvMethode = woflvJeWe.length && woflvJeWe.every((w) => w.methode === "raeume") ? "raeume" : woflvJeWe.some((w) => w.methode === "raeume") ? "gemischt" : "pauschale";
  const wohnflaecheGesamt = woflvJeWe.reduce((s, w) => s + (w.wohnflaeche_m2 || 0), 0);
  const mfgGesamt = woflvJeWe.reduce((s, w) => s + (w.mfg_m2 || 0), 0);
  const bruttoGesamt = woflvJeWe.reduce((s, w) => s + (w.brutto_m2 || 0), 0);

  // 75-09 Task 6: occupant count of the focused unit for the auto-furnishing
  // inventory — read from the SAME type entry the workshop table uses
  // (weListe[].typKey → cfg.einheiten), so the focus never re-derives a type.
  // personenFuerTyp reads "/nP" from the name, else zimmer, else 2 (pure lib).
  const personenFokusWe = useMemo(() => {
    if (!fokusWe) return 2;
    const weEintrag = ergebnis.weListe.find((w) => w.we === fokusWe);
    const typ = cfg.einheiten.find((e) => e.key === weEintrag?.typKey) || null;
    return personenFuerTyp(typ);
  }, [fokusWe, ergebnis.weListe, cfg.einheiten]);

  // Editor writes per type key (balkonJeTyp, Plan 61-05 schema).
  const setBalkon = (key, patch) => setCfg({
    balkonJeTyp: { ...(cfg.balkonJeTyp || {}), [key]: { ...(cfg.balkonJeTyp?.[key] || {}), ...patch } },
  });
  // 75-13: per-room switches, keyed "<typKey>|<raum>" in regeln.balkon / regeln.fensterMaxJeRaum
  // (one layer write path — the focus toggles call the same setters).
  const balkonKey = (typKey, raum) => `${typKey}|${raum}`;
  const setBalkonRaum = (typKey, raum, an) => {
    const m = { ...(cfg.regeln?.balkon || {}) };
    if (an) m[balkonKey(typKey, raum)] = true; else delete m[balkonKey(typKey, raum)];
    setRegel("balkon", m);
  };
  const setFensterMaxRaum = (typKey, raum, wert) => {
    const m = { ...(cfg.regeln?.fensterMaxJeRaum || {}) };
    if (wert === 1 || wert === 2) m[balkonKey(typKey, raum)] = wert; else delete m[balkonKey(typKey, raum)];
    setRegel("fensterMaxJeRaum", m);
  };

  // --- 61-07: manual arrangement by drag --------------------------------------------
  // A WE dragged onto another WE of the same band swaps the two in that band's
  // order; a boundary dragged along its band becomes a lock at the wanted
  // position (the solver clamps it to the neighbours' Knautschzone). Taps keep
  // the old behaviour (focus view / lock toggle). The overlay hands us
  // `toMeters(e)` from BimPlan2D, so no pixel arithmetic lives here.
  const bandKeyOf = (w) => `L${w.level}-B${w.band}`;
  // Extent of a unit along its band axis, from the zones that carry its `we`
  // (room slicing makes every room a zone). weListe's _a/_b are internal solver
  // fields and are not guaranteed in the raumzonen result — measure the geometry.
  const weExtent = (we, level, achse) => {
    let lo = Infinity, hi = -Infinity;
    for (const z of ergebnis.zonen) {
      if (z.we !== we || (z.level ?? 0) !== level || !Array.isArray(z.points)) continue;
      for (const p of z.points) { const u = achse === "x" ? p.x : p.z; if (u < lo) lo = u; if (u > hi) hi = u; }
    }
    return lo <= hi ? { lo, hi } : null;
  };
  const achseOf = (level, band) => ergebnis.grenzen.find((g) => g.level === level && g.band === band)?.achse || "x";
  const bandOrderOf = (w) => {
    const achse = achseOf(w.level, w.band);
    return ergebnis.weListe
      .filter((x) => x.level === w.level && x.band === w.band)
      .map((x) => ({ x, e: weExtent(x.we, x.level, achse) }))
      .sort((a, b) => (a.e?.lo ?? 0) - (b.e?.lo ?? 0))
      .map((o) => o.x.typKey);
  };
  const weTauschen = (weVon, weNach) => {
    const a = ergebnis.weListe.find((x) => x.we === weVon);
    const b = ergebnis.weListe.find((x) => x.we === weNach);
    if (!a || !b || a.we === b.we || a.level !== b.level || a.band !== b.band) return false;
    const order = bandOrderOf(a);
    const ia = order.indexOf(a.typKey), ib = order.indexOf(b.typKey);
    if (ia < 0 || ib < 0) return false;
    [order[ia], order[ib]] = [order[ib], order[ia]];
    setCfg({ anordnung: { ...(cfg.anordnung || {}), [bandKeyOf(a)]: order } });
    return true;
  };
  const weUnterPunkt = (level, band, p) => {
    const achse = achseOf(level, band);
    const u = achse === "x" ? p.x : p.z;
    return ergebnis.weListe.find((x) => {
      if (x.level !== level || x.band !== band) return false;
      const e = weExtent(x.we, level, achse);
      return !!e && u >= e.lo - 1e-6 && u <= e.hi + 1e-6;
    });
  };
  const grenzeSetzen = (g, p) => {
    const pos = g.achse === "x" ? p.x : p.z;
    if (!Number.isFinite(pos)) return;
    setCfg({ grenzenPositionen: { ...(cfg.grenzenPositionen || {}), [g.id]: Math.round(pos * 100) / 100 } });
  };
  const grenzeFreigeben = (id) => {
    const rest = { ...(cfg.grenzenPositionen || {}) };
    delete rest[id];
    setCfg({ grenzenPositionen: rest });
  };
  const anordnungZuruecksetzen = () => setCfg({ anordnung: {}, grenzenPositionen: {} });
  const hatManuell = Object.keys(cfg.anordnung || {}).length > 0 || Object.keys(cfg.grenzenPositionen || {}).length > 0;
  const toMetersRef = useRef(null); // the overlay's converter, set on every render

  // --- 115-12 (D-115-47): rooms selected, sized and moved in the storey plan -------------------
  // Selection = key "<level>|<zone name>" (survives every regeneration). The geometry is pure (raumBearbeiten.js);
  // a drag only moves a PREVIEW, the layer is written once at the end (the tessellation re-reads raumHand and the plan
  // redraws from data). Snap switches are the shared ones of the drawing surfaces (object snap, grid); Alt = free.
  const fang = useFangEinstellungen();
  const [raumWahl, setRaumWahl] = useState(/** @type {string|null} */ (null));
  const [raumVorschau, setRaumVorschau] = useState(/** @type {{key: string, rechteck: {a0: number, a1: number, c0: number, c1: number}, fang: {a: number|null, c: number|null}}|null} */ (null));
  const raumVorschauRef = useRef(/** @type {any} */ (null)); // the drag end reads the last preview before React re-renders
  const [raumMeldung, setRaumMeldung] = useState(/** @type {string|null} */ (null));
  const rawMetersRef = useRef(/** @type {any} */ (null)); // overlay converter without the 0,25 m grid
  const pxJeMRef = useRef(40); // screen px per metre of the plan (overlay), for the capture distance
  const raumElRef = useRef(/** @type {any} */ (null));
  const raumFokusWunsch = useRef(false); // focus the room after a selection by pointer (arrow keys work at once)
  const letzterTipp = useRef({ key: "", t: 0 });
  const raumGewaehlt = useMemo(() => {
    if (!raumWahl) return null;
    const zone = ergebnis.zonen.find((z) => z.we && (z.level ?? 0) === lvl && raumHandSchluessel(z.level ?? 0, z.name) === raumWahl);
    if (!zone) return null;
    const geo = istBearbeitbar(zone) ? raumGeometrie(zone) : null;
    return { key: raumWahl, zone, geo, umgebung: geo ? raumUmgebung(ergebnis.zonen, zone) : null, min: geo ? minMasse(zone) : null, masse: geo ? raumMasse(zone) : null };
  }, [raumWahl, ergebnis.zonen, lvl]);
  /** Rooms of the shown storey for the picker (balconies are not rooms). */
  const raumListe = useMemo(
    () => ergebnis.zonen
      .filter((z) => z.we && (z.level ?? 0) === lvl && z.raumart !== "balkon" && Array.isArray(z.points) && z.points.length >= 3)
      .map((z) => ({ key: raumHandSchluessel(z.level ?? 0, z.name), label: `${kurzRaumname(z.name)} · ${z.we}` })),
    [ergebnis.zonen, lvl]
  );
  useEffect(() => {
    if (!raumFokusWunsch.current || !raumGewaehlt) return;
    raumFokusWunsch.current = false;
    raumElRef.current?.focus?.({ preventScroll: true });
  }, [raumGewaehlt]);
  /** Snap / clamp options of the selected room (capture distance from the plan scale, switches from the shared snap settings). */
  const raumOptionen = (extra = {}) => ({
    grenzen: raumGewaehlt?.umgebung?.grenzen, linien: raumGewaehlt?.umgebung?.linien, min: raumGewaehlt?.min || undefined,
    raster_m: RAUM_HAND_RASTER_M, fang_m: Math.min(RAUM_HAND_FANG_M, RAUM_FANG_PX / Math.max(1, pxJeMRef.current)),
    kantenfang: fang.objektfang, raster: fang.raster, ...extra,
  });
  /** The ONE write path of a hand room: entry set, or removed when the rectangle is the rule rectangle again. */
  const raumSchreiben = (key, rechteck, regel) => setCfg({ raumHand: raumHandSetzen(cfg.raumHand, key, eintragAus(rechteck, regel)) });
  const raumZuruecksetzen = () => {
    if (raumWahl) setCfg({ raumHand: raumHandSetzen(cfg.raumHand, raumWahl, null) });
    setRaumMeldung(null);
  };
  const raumWaehlen = (key, mitFokus = false) => {
    setRaumWahl(key);
    setRaumMeldung(null);
    raumFokusWunsch.current = !!key && mitFokus;
  };
  /** Typed width / depth in m ("Breite" = the sheet-horizontal side, mapped to the room's own axes). */
  const raumMasseTippen = ({ breite_m, tiefe_m }) => {
    const g = raumGewaehlt;
    if (!g?.geo || !g.masse) return;
    const breiteIstU = g.masse.breiteAchse === "u";
    const r = masseSetzen(g.geo.rechteck, { u_m: breiteIstU ? breite_m : tiefe_m, v_m: breiteIstU ? tiefe_m : breite_m }, raumOptionen());
    setRaumMeldung(r.geklemmt.u || r.geklemmt.v ? t("Maß angepasst: Mindestmaß 1,20 m (bzw. Türbreite) und Wohnungsumriss begrenzen den Raum.") : null);
    raumSchreiben(g.key, r.rechteck, g.geo.regel);
  };
  /** One grid step on the sheet (arrow key or step button): dx / dz ∈ {−1, 0, 1}, z down. */
  const raumSchritt = (dx, dz) => {
    const g = raumGewaehlt;
    if (!g?.geo) return;
    const r = verschieben(g.geo.rechteck, rahmenSchritt(g.geo.rahmen, { x: dx, z: dz }, RAUM_HAND_RASTER_M), raumOptionen({ alt: true }));
    setRaumMeldung(null);
    raumSchreiben(g.key, r.rechteck, g.geo.regel);
  };
  /** @param {string} key @returns {boolean} second tap on the same room within DOPPELTIPP_MS */
  const doppelTipp = (key) => {
    const jetzt = Date.now();
    const doppel = letzterTipp.current.key === key && jetzt - letzterTipp.current.t < DOPPELTIPP_MS;
    letzterTipp.current = doppel ? { key: "", t: 0 } : { key, t: jetzt };
    return doppel;
  };

  const { startDrag, cancelDrag, isDragging } = useSvgDrag({
    // 115-12: live preview of a room drag (handle = resize, body = move); nothing is written before the release.
    onDrag: (d, e, { moved }) => {
      if (d.kind !== "raum" || !moved || !rawMetersRef.current) return;
      const p = rawMetersRef.current(e);
      if (!p) return;
      const dx = p.x - d.start.x, dz = p.z - d.start.z;
      const delta = { da: dx * d.rahmen.u.x + dz * d.rahmen.u.z, dc: dx * d.rahmen.v.x + dz * d.rahmen.v.z };
      const o = { ...d.optionen, alt: e.altKey === true };
      const r = d.seiten ? groesseAendern(d.rechteck, d.seiten, delta, o) : verschieben(d.rechteck, delta, o);
      const v = { key: d.key, rechteck: r.rechteck, fang: r.fang };
      raumVorschauRef.current = v;
      setRaumVorschau(v);
    },
    onDragEnd: (d, e, { cancelled }) => {
      if (d.kind === "raum") {
        const v = raumVorschauRef.current;
        raumVorschauRef.current = null;
        setRaumVorschau(null);
        if (!cancelled && v && v.key === d.key) { setRaumMeldung(null); raumSchreiben(d.key, v.rechteck, d.regel); }
        return;
      }
      if (cancelled || !toMetersRef.current) return;
      const p = toMetersRef.current(e);
      if (!p) return;
      if (d.kind === "we") {
        const src = ergebnis.weListe.find((x) => x.we === d.we);
        const ziel = src ? weUnterPunkt(src.level, src.band, p) : null;
        if (ziel && ziel.we !== d.we) weTauschen(d.we, ziel.we);
      } else if (d.kind === "grenze") {
        grenzeSetzen(d.grenze, p);
      }
    },
    onTap: (d) => {
      // 115-12: a tap selects the ROOM (it used to open the unit); the second tap on the same room opens the unit's
      // focus view, as does the button in the room info.
      if (d.kind === "raum") {
        raumVorschauRef.current = null;
        setRaumVorschau(null);
        if (!d.seiten && doppelTipp(d.key)) fokusOeffnen(d.we);
      } else if (d.kind === "we") {
        if (doppelTipp(d.key)) fokusOeffnen(d.we);
        else raumWaehlen(d.key, true);
      } else if (d.kind === "grenze") {
        if (d.grenze.verschoben) grenzeFreigeben(d.grenze.id);
        else toggleSperre(d.grenze.id);
      }
    },
  });

  // --- Knautschzonen-Sperre umschalten ------------------------------------------
  const toggleSperre = (id) => {
    const hat = (cfg.gesperrteGrenzen || []).includes(id);
    setCfg({
      gesperrteGrenzen: hat
        ? (cfg.gesperrteGrenzen || []).filter((x) => x !== id)
        : [...(cfg.gesperrteGrenzen || []), id],
    });
  };

  const grenzenImLevel = ergebnis.grenzen.filter((g) => g.level === lvl);

  // --- Fokusansicht ---------------------------------------------------------------
  const fokusOeffnen = (we) => {
    fokusNonce.current += 1;
    setFokusWe(we);
  };
  const fokusSchliessen = () => setFokusWe(null);
  // 115-12: keys of the selected room (the room body has the focus): arrow keys = one grid step, Esc = cancel the
  // running drag or drop the selection. Other keys pass (Tab leaves the plan as usual).
  const raumTaste = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (isDragging()) cancelDrag(); else raumWaehlen(null);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const richtung = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!richtung) return;
    e.preventDefault(); // no page scroll while a room is nudged
    e.stopPropagation();
    raumSchritt(richtung[0], richtung[1]);
  };
  /** Pointer down on the selected room: body (seiten = null → move) or a handle (seiten → resize). */
  const raumZugStart = (e, seiten) => {
    const g = raumGewaehlt;
    if (e.button !== 0 || !g?.geo || !rawMetersRef.current) return;
    const start = rawMetersRef.current(e);
    if (!start) return;
    e.stopPropagation(); // left button is ours, the plan must not pan (same rule as the unit drag)
    raumElRef.current?.focus?.({ preventScroll: true });
    startDrag(e, { kind: "raum", key: g.key, we: g.zone.we, seiten, start, rechteck: g.geo.rechteck, rahmen: g.geo.rahmen, regel: g.geo.regel, optionen: raumOptionen() });
  };
  // 75-05 (MS-05): Deep-Link ?we=<key> aus dem Massing-Studio (Doppelklick auf ein WE-Label) öffnet
  // den Fokus dieser WE. Der Parameter wird danach in EINEM setSearchParams entfernt (Stolperstein
  // 20.09.: zwei Aufrufe im selben Render überschreiben sich). Unbekannte WE → Klartext, kein Fallback.
  const [searchParams, setSearchParams] = useSearchParams();
  const weParam = searchParams.get("we");
  const [weHinweis, setWeHinweis] = useState(null);
  useEffect(() => {
    if (!weParam) return;
    const zonenListe = ergebnis?.zonen || [];
    if (!zonenListe.length) return; // layer/plan still loading — keep the parameter and wait
    const bekannt = zonenListe.some((z) => String(z?.we ?? "") === weParam);
    if (bekannt) fokusOeffnen(weParam);
    else setWeHinweis(weParam);
    const next = new URLSearchParams(searchParams);
    next.delete("we");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weParam, ergebnis?.zonen]);
  // Sprungbrett "Checks dieser WE": back to the storey plan, that unit's
  // check card expanded and scrolled into view.
  const zuChecks = (we) => {
    const i = checksJeWe.findIndex((c) => c.we === we);
    setFokusWe(null);
    setOffenIdx(i >= 0 ? i : null);
    setTimeout(() => checkCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const gotoInnenausbau = () => {
    // Sprungbrett: CustomEvent statt Prop-Drilling — ComplexDesigner abonniert
    // „werkstatt:goto-innenausbau" und wechselt den Tab (einfachste im Code
    // verfügbare Variante, begründet im Plan 61-05 Task 3).
    window.dispatchEvent(new CustomEvent("werkstatt:goto-innenausbau"));
  };

  // 115-12: figures of the selected room for the info panel (live while a handle is dragged).
  const raumInfo = raumGewaehlt ? (() => {
    const { key, zone, geo, masse } = raumGewaehlt;
    const vor = geo && raumVorschau && raumVorschau.key === key ? raumVorschau.rechteck : null;
    let breite = masse?.breite_m, tiefe = masse?.tiefe_m;
    if (vor && masse) {
      const lu = vor.a1 - vor.a0, lv = vor.c1 - vor.c0;
      breite = masse.breiteAchse === "u" ? lu : lv;
      tiefe = masse.breiteAchse === "u" ? lv : lu;
    }
    return {
      key, name: kurzRaumname(zone.name), we: String(zone.we), art: RAUM_ARTEN.find((a) => a.id === zone.art)?.label,
      editierbar: !!geo && cfg.angewendet, breite_m: breite, tiefe_m: tiefe,
      flaeche_m2: geo && breite != null && tiefe != null ? breite * tiefe : num(zone.flaeche_m2, polygonAreaM(zone.points)),
      hand: !!zone.hand || !!cfg.raumHand?.[key], regelBreite_m: masse?.regelBreite_m, regelTiefe_m: masse?.regelTiefe_m,
    };
  })() : null;

  return (
    <div className="space-y-4">
      {/* Ehrlichkeits-Banner — NICHT konditional (Ehrlichkeits-Konvention). */}
      <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
        <span>
          {t("Regel-Grundriss — Konzept, kein geprüfter Bauantrag")}
          {t(". Richtwerte teils [ASSUMED].")}
        </span>
      </div>

      {/* 75-16: control column fixed (20/22 rem ≈ the old ¼ at 1280 px), the
          plan column takes the rest — it used to stop at ¾ of a 1280 px page. */}
      <div className="grid grid-cols-1 xl:grid-cols-[20rem_minmax(0,1fr)] 2xl:grid-cols-[22rem_minmax(0,1fr)] gap-4">
        {/* Linke Spalte: Katalog + Steuerung + Typen-Editor */}
        <div className="space-y-4 min-w-0">
          <KatalogPanel
            titel={t("Typen-Katalog")}
            katalog={katalog}
            onAdd={typHinzufuegen}
            chipTitle={(t2) => `${t2.name} · ${t2.zimmer || 0} Zi · ${de1(t2.min_m2)}–${de1(t2.max_m2)} m²${t2.nutzung === "gewerbe" ? " · Gewerbe" : ""}`}
          />

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Puzzle className="w-4 h-4" /> {t("Werkstatt")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <ProjektTypologie wert={{ typologie: typologieProjekt, wohneinheiten: wohneinheitenProjekt, quelle: typologieQuelle }} />
                <div className="text-xs text-slate-500">{t("Erschließung")}</div>
                <Select value={cfg.typ} onValueChange={(v) => setCfg({ typ: v })}>
                  <SelectTrigger aria-label={t("Erschließung")} data-testid="wt-typologie"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(ERSCHLIESSUNG).map(([key, e]) => (
                      <SelectItem key={key} value={key}>{e.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {projektAbgleich.abweichend && (
                  <div className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche px-2 py-1 text-[11px] text-warnung" data-testid="wt-projekt-abgleich"
                    data-projekt={projektAbgleich.projekt} data-werkstatt={projektAbgleich.werkstatt}>
                    {t("Projekt")}: {projektAbgleich.projekt} {t("WE")} · {t("Werkstatt")}: {projektAbgleich.werkstatt} {t("WE")}.
                    {projektAbgleich.vorschlagTyp && (
                      <button type="button" className="ml-1 underline underline-offset-2" data-testid="wt-auf-efh" onClick={() => setCfg(projektAbgleich.vorschlagTyp === "efh" ? efhUmstellenPatch() : { typ: projektAbgleich.vorschlagTyp })}>
                        {projektAbgleich.vorschlagTyp === "efh" ? t("Auf Einfamilienhaus umstellen") : `${t("Umstellen auf")} ${ERSCHLIESSUNG[projektAbgleich.vorschlagTyp]?.label || projektAbgleich.vorschlagTyp}`}
                      </button>
                    )}
                  </div>
                )}
                {/* run-B review (finding 3): EFH chosen by hand without the house programme or without applying — one click makes the rooms */}
                {cfg.typ === "efh" && (!cfg.angewendet || !cfg.einheiten.some((e) => (e.basisKey ?? e.key) === "efh-haus")) && (
                  <div className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche px-2 py-1 text-[11px] text-warnung" data-testid="wt-efh-ohne-raeume">
                    {t("Einfamilienhaus ohne Räume im Modell.")}{" "}
                    <button type="button" className="underline underline-offset-2" data-testid="wt-efh-raeume" onClick={() => setCfg(efhUmstellenPatch())}>
                      {t("Grundriss mit Räumen erzeugen")}
                    </button>
                  </div>
                )}
                {/* 75-07: Empfehlung aus der Tiefe — Chip, kein Zwang. [ASSUMED] Blatt 06 */}
                <div
                  className={`mt-1 rounded border px-2 py-1 text-[11px] ${empfehlung.typen.includes(cfg.typ) ? "border-erfolg-rand bg-erfolg-flaeche text-erfolg" : "border-amber-200 bg-amber-50 text-amber-900"}`}
                  data-testid="wt-empfehlung" data-stufe={empfehlung.stufe} title={t("Richtwert aus der Gebäudetiefe, kein Norm-Anspruch")}
                >
                  {t("Empfehlung")}: {empfehlung.text}
                  {!empfehlung.typen.includes(cfg.typ) && (
                    <span> · {t("passend")}: {empfehlung.typen.map((k) => ERSCHLIESSUNG[k]?.label || k).join(" / ")}</span>
                  )}
                </div>
                {/* 86-04: building form — automatic decomposition (86-01/86-03) or a perimeter
                    block around a court; per bar its own storey count (werkstatt_layer). Native
                    controls (one-click, E2E-stable). */}
                <div className="mt-2 space-y-1" data-testid="wt-bebauung">
                  <label className="flex items-center gap-2 text-xs text-slate-500">
                    {t("Bebauung")}
                    <select
                      value={zerlegungsArt(cfg.zerlegung)}
                      onChange={(e) => setCfg({ zerlegung: zerlegungsArt(e.target.value) })}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs text-slate-700"
                      data-testid="wt-zerlegung"
                    >
                      <option value="auto">{t("automatisch (Riegel/Zeilen)")}</option>
                      <option value="rand">{t("Randbebauung (Hof)")}</option>
                      <option value="achse">{t("entlang der Achse (Studio)")}</option>
                      <option value="skelett">{t("Adern aus dem Skelett (Freiform)")}</option>
                    </select>
                  </label>
                  {zerlegungsArt(cfg.zerlegung) === "achse" && !(Array.isArray(store.achseM) && store.achseM.length >= 2) && (
                    <div className="text-[11px] text-amber-700" data-testid="wt-achse-fehlt">{t("Keine Achse gezeichnet — im Studio „Achse zeichnen“; bis dahin automatisch.")}</div>
                  )}
                  {(ergebnis.form?.riegel || []).length > 1 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600" data-testid="wt-riegel-geschosse-liste">
                      <span className="text-slate-500">{t("Geschosse je Haus")}:</span>
                      {(ergebnis.form?.riegel || []).map((r) => {
                        const wert = Number(cfg.geschosseJeRiegel?.[r.nr]) >= 1 ? Number(cfg.geschosseJeRiegel[r.nr]) : Math.max(1, Math.round(store.storeys || 1));
                        return (
                          <label key={r.nr} className="flex items-center gap-1">
                            {t("Riegel")} {r.nr}
                            <input
                              type="number" min={1} max={30} step={1} value={wert}
                              onChange={(e) => {
                                const n = Math.round(Number(e.target.value));
                                const rest = { ...(cfg.geschosseJeRiegel || {}) };
                                if (!Number.isFinite(n) || n < 1 || n === Math.max(1, Math.round(store.storeys || 1))) delete rest[r.nr];
                                else rest[r.nr] = Math.min(30, n);
                                setCfg({ geschosseJeRiegel: rest });
                              }}
                              className="w-12 rounded border border-slate-300 px-1 py-0.5 text-right tabular-nums"
                              data-testid="wt-riegel-geschosse" data-riegel={r.nr}
                            />
                          </label>
                        );
                      })}
                      <span className="text-slate-400">{t("(nur Werkstatt — das Massing-Volumen bleibt einheitlich hoch)")}</span>
                    </div>
                  )}
                </div>
                {/* 86-05b: the applied proposal — or the warning that footprint/algorithm moved on
                    since it was computed (never silently recomputed under the same id). Plain spans. */}
                {cfg.gewaehlterVorschlag && (vorschlagStand.veraltet ? (
                  <div className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900"
                    data-testid="wt-vorschlag-veraltet" data-grund={vorschlagStand.grund} data-vorschlag={cfg.gewaehlterVorschlag.id}>
                    {t("Vorschlag veraltet")} ({vorschlagStand.grund === "algorithmus" ? t("Algorithmus geändert") : t("Grundfläche geändert")}): {typologieLabel(cfg.gewaehlterVorschlag.typologie)}
                  </div>
                ) : (
                  <div className="mt-1 rounded border border-erfolg-rand bg-erfolg-flaeche px-2 py-1 text-[11px] text-erfolg"
                    data-testid="wt-vorschlag-aktiv" data-vorschlag={cfg.gewaehlterVorschlag.id}>
                    {t("Vorschlag")}: {typologieLabel(cfg.gewaehlterVorschlag.typologie)}
                  </div>
                ))}
              </div>

              {/* 75-07: Architekturregeln — jede optional, Default aus (Phase 61 unverändert). */}
              <div className="space-y-1" data-testid="wt-regeln">
                <div className="text-xs text-slate-500">{t("Architekturregeln")} <span className="text-slate-400">[ASSUMED]</span></div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {[
                    ["mindestbreiten", t("Mindestbreiten je Raumart")],
                    ["himmelsrichtung", t("Himmelsrichtung je WE")],
                    ["phi", t("φ-Proportion (Ziel + Hinweis)")],
                    ["wandstaerken", t("Wandstärken zeigen")],
                    ["rettungsweg", t("Rettungsweg ≤ 35 m (MBO §35)")],
                    // 75-11 (MSB-13): windows per room instead of every 3.5 m.
                    ["fensterJeRaum", t("Fenster je Raum (statt je 3,5 m)")],
                    // 75-13: necessary stair enclosure (+ lift switch, + extension) for MFH/Spänner.
                    ["treppenraum", t("Notwendiger Treppenraum + Aufzug (MBO §35/§39)")],
                  ].map(([k, label]) => {
                    // 84-07: MFH/Spänner always have the stair enclosure — shown checked and locked.
                    const fest = k === "treppenraum" && kernStandard;
                    return (
                      // min-w-0 + wrapping span: the long 75-13/75-14 labels no longer run into the neighbour column.
                      <label key={k} className={`flex min-w-0 items-start gap-1.5${fest ? " text-slate-500" : ""}`}
                        title={fest ? t("Bei Mehrfamilienhaus und Spänner immer an (Phase 84): Treppenkern mit Aufzug-Schalter und Eingangshalle im EG") : undefined}>
                        <input type="checkbox" className="mt-0.5 shrink-0" checked={fest || !!cfg.regeln?.[k]} disabled={fest} readOnly={fest}
                          onChange={fest ? undefined : (e) => setRegel(k, e.target.checked)} data-testid={`wt-regel-${k}`} />
                        <span className="min-w-0 break-words">{label}{fest && <> — {t("Standard")}</>}</span>
                      </label>
                    );
                  })}
                  {/* 84-01: hall + doors + access graph are no longer a switch (D-P84-A) — shown
                      checked and locked so the rule list still says what the plan contains. */}
                  <label className="flex min-w-0 items-start gap-1.5 text-slate-500" title={t("Seit Phase 84 immer an: jede Wohnung bekommt Diele und Türen; Erschließung und Rettungsweg laufen über die Türen")}>
                    <input type="checkbox" className="mt-0.5 shrink-0" checked readOnly disabled data-testid="wt-regel-wohnungsgrundriss" />
                    <span className="min-w-0 break-words">{t("Wohnungsgrundriss: Diele, Türen, ≥ 10 m², ≤ 1 : 1,8, Schrankwand 3 m")} — {t("immer an")}</span>
                  </label>
                </div>
                {/* 75-13 Task 2: global window cap — only meaningful with the per-room window rule. */}
                {cfg.regeln?.fensterJeRaum && (
                  <label className="flex items-center gap-2 text-xs" title={t("Deckel je Raum: 1 Fenster mittig auf der längsten Fassade (Eckraum 2, eins je Fassade); Belichtung 1/8 verbreitert zuerst bis 2,4 m, erst dann ein zweites Fenster")}>
                    {t("Fenster je Raum")}
                    <select className="h-7 rounded-md border border-slate-200 px-1 text-xs" value={cfg.regeln?.fensterMax === 2 ? "2" : "1"}
                      onChange={(e) => setRegel("fensterMax", Number(e.target.value))} data-testid="wt-fenster-max">
                      <option value="1">1 ({t("Eckraum 2")})</option>
                      <option value="2">2</option>
                    </select>
                  </label>
                )}
                {/* 75-13 Task 4: lift switch (default = duty) + stair-enclosure extension slider. */}
                {kernInfo.aktiv && (
                  <div className="space-y-1 rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs" data-testid="wt-treppenraum">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={kernInfo.aufzug} onChange={(e) => setRegel("aufzug", e.target.checked)} data-testid="wt-regel-aufzug" />
                      {t("Aufzug")} ({kernInfo.aufzug ? `${t("Kern")} ${de1(TREPPENRAUM.mitAufzug.gesamt)} × ${de1(TREPPENRAUM.mitAufzug.tiefe)} m` : `${t("Treppenraum")} ${de1(TREPPENRAUM.treppe.w)} × ${de1(TREPPENRAUM.treppe.d)} m`})
                      {cfg.regeln?.aufzug === undefined && <span className="text-slate-400">— {t("Vorgabe")}: {kernInfo.aufzugPflicht ? t("Pflicht") : t("keine Pflicht")}</span>}
                    </label>
                    <div className="text-[10px] text-slate-500" data-testid="wt-aufzug-hinweis">
                      {t("Büro-Vorgabe: Aufzug ab mehr als")} {AUFZUG_SCHWELLEN.geschosse} {t("Geschossen")} · MBO §39 Abs. 4 (OKF &gt; {AUFZUG_SCHWELLEN.okf_m} m) [CITED] / BayBO Art. 37 Abs. 4 ({t("Gebäudehöhe")} &gt; {AUFZUG_SCHWELLEN.okf_m} m, 06.10.2026 geprüft)
                    </div>
                    <label className="flex items-center gap-2" title={t("Treppenraum wächst entlang des Flurs; Grenze = Brandwand mit T30-RS-Tür, Messung endet dort (MBO §35 Abs. 4–6)")}>
                      {t("Treppenraum-Erweiterung")}
                      <input type="range" min={0} max={TREPPENRAUM.erweiterungMax_m} step={0.5} value={kernInfo.erweiterung_m}
                        onChange={(e) => setRegel("treppenraumErweiterung_m", Number(e.target.value))} className="w-28 accent-red-700" data-testid="wt-treppenraum-erweiterung"
                        // 75-16: explicit name + spoken value — the browser pane read the slider without a name (Sichtprüfung 07.10.).
                        aria-label={t("Treppenraum-Erweiterung je Seite (m)")}
                        aria-valuetext={`${kernInfo.erweiterung_m.toLocaleString("de-DE", { minimumFractionDigits: 1 })} m ${t("je Seite")}`} />
                      <span className="tabular-nums" data-testid="wt-treppenraum-erweiterung-wert">{kernInfo.erweiterung_m.toLocaleString("de-DE", { minimumFractionDigits: 1 })} m {t("je Seite")}</span>
                    </label>
                  </div>
                )}
                {cfg.regeln?.himmelsrichtung && (
                  <label className="flex items-center gap-2 text-xs">
                    {t("Nordwinkel")} (°)
                    {/* natives input statt <Input>: jede shadcn-Instanz zählt in der tsc-Altlast (CLAUDE.md Typecheck-Hinweis) */}
                    <input type="number" step="1" className="h-7 w-20 rounded-md border border-slate-200 px-2 text-xs" value={cfg.nordwinkel ?? ""}
                      placeholder={String(nordWirksam)} title={t("Leer = Nordwinkel des Projekts")}
                      onChange={(e) => setCfg({ nordwinkel: nordwinkelEingabe(e.target.value) })} data-testid="wt-nordwinkel" />
                  </label>
                )}
              </div>

              <div className="space-y-1">
                <div className="text-xs text-slate-500">{t("Geschoss")}</div>
                <Select value={String(lvl)} onValueChange={(v) => setLevel(Number(v))}>
                  <SelectTrigger aria-label={t("Geschoss")}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: maxLevel + 1 }, (_, i) => (
                      <SelectItem key={i} value={String(i)}>{i === 0 ? t("EG") : `${i}. ${t("OG")}`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={anwenden} disabled={cfg.angewendet}>{t("Tesselierung anwenden")}</Button>
                <Button size="sm" variant="outline" onClick={entfernen} disabled={!zones.some(istWerkstattZone)}>
                  <Eraser className="w-3.5 h-3.5 mr-1" /> {t("Entfernen")}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Einheiten-Liste (freier Ziel-Mix) */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t("Einheiten")} ({cfg.einheiten.length})</CardTitle>
              {/* 84-10: how many units of the generated building are wheelchair units (mix + switch). */}
              <div className="text-[11px] text-slate-500" data-testid="r-zaehler" data-r={rWohnungen}>
                {t("R-Wohnungen im Gebäude")}: {rWohnungen} / {ergebnis.weListe.length}
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              {cfg.einheiten.map((e, i) => (
                <button
                  key={`einheit-${i}`}
                  type="button"
                  data-testid={`einheit-${i}`}
                  onClick={() => setSelIdx(i)}
                  className={`w-full text-left rounded border px-2 py-1 text-xs transition-colors ${
                    // explicit text colour: the light tint stays readable in dark mode
                    i === selIdx ? "border-sky-400 bg-sky-50 text-slate-800" : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <span className="font-medium">{e.name}</span>
                  {/* D-BW-02 follow-up: area and room count from the generated rooms (same WoFlV function as the WoFlV card); the
                      catalogue values only without rooms, labelled */}
                  {(() => {
                    const k = einheitKennzahlen(e, woflvJeWe);
                    return (
                      <span className="text-muted-foreground" data-testid={`einheit-kennzahlen-${i}`} data-quelle={k.quelle} data-m2={Math.round(k.flaeche_m2 * 10) / 10} data-zimmer={k.zimmer}>
                        {" "}· {k.zimmer || 0} {t("Zi")} · {k.we > 1 ? "Ø " : ""}{de1(k.flaeche_m2)} m²
                        {" "}<span className="text-[10px]">{k.quelle === "raeume" ? t("WoFlV aus Räumen") : t("Katalogwert (ohne Räume)")}</span>
                        {e.nutzung === "gewerbe" ? ` · ${t("Gewerbe")}` : ""}
                      </span>
                    );
                  })()}
                  {(e.stufe === "R" || e.stufe === "B") && (
                    <span data-testid={`einheit-stufe-${i}`} className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">{e.stufe}</span>
                  )}
                </button>
              ))}
              {sel && (
                <div className="pt-1">
                  <Button
                    size="sm" variant="ghost"
                    onClick={() => {
                      setCfg({ einheiten: cfg.einheiten.filter((_, i) => i !== selIdx) });
                      setSelIdx(0);
                    }}
                    disabled={cfg.einheiten.length <= 1}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" /> {t("Ausgewählte Einheit entfernen")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Typen-Editor */}
          {sel && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t("Typ bearbeiten")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">{t("Name")}</div>
                  <Input value={sel.name || ""} onChange={(e) => setSel({ name: e.target.value.slice(0, 40) })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500">{t("Nutzung")}</div>
                    <Select value={sel.nutzung || "wohnen"} onValueChange={(v) => setSel({ nutzung: v })}>
                      <SelectTrigger aria-label={t("Nutzung")}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="wohnen">{t("Wohnen")}</SelectItem>
                        <SelectItem value="gewerbe">{t("Gewerbe/Büro")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <NumberField label={t("Zimmer")} value={sel.zimmer ?? 0} min={0} onChange={(v) => setSel({ zimmer: v })} />
                </div>
                {/* 84-10 (D-P84-R): level of every unit of this type — "R" = wheelchair measures in
                    the generator (doors 1,01 m, bath 1,50 × 2,05 m, hall 1,50 m). A single unit can
                    be switched in the focus view (the switch beats this). */}
                <div className="space-y-1" data-testid="einheit-stufe">
                  <div className="text-xs text-slate-500">{t("Ausführung (barrierefrei)")}</div>
                  {/* native select: new shadcn elements each add a tsc children error (Altlast) */}
                  <select
                    data-testid="einheit-stufe-wahl"
                    value={sel.stufe === "R" || sel.stufe === "B" ? sel.stufe : "standard"}
                    onChange={(e) => {
                      const neu = e.target.value;
                      // 84-10: switches of units of THIS type that now equal the mix level do
                      // nothing any more — drop them (otherwise they would silently override a later
                      // mix change). Switches with a different level stay (switch beats mix).
                      const stufeJeWe = Object.fromEntries(Object.entries(cfg.stufeJeWe || {})
                        .filter(([k, v]) => !(k.split("|")[1] === String(sel.key) && v === neu)));
                      const einheiten = cfg.einheiten.map((x, i) => (i === Math.min(selIdx, cfg.einheiten.length - 1) ? { ...x, stufe: neu === "standard" ? undefined : neu } : x));
                      setCfg({ einheiten, stufeJeWe });
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="standard">{t("Standard")}</option>
                    <option value="B">{t("B — barrierefrei nutzbar")}</option>
                    <option value="R">{t("R — rollstuhlgerecht")}</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2" data-testid="einheit-flaechen">
                  <NumberField label={t("Fläche")} suffix="m²" value={sel.flaeche_m2} onChange={(v) => setSel({ flaeche_m2: v })} />
                  <NumberField label={t("min")} suffix="m²" value={sel.min_m2} onChange={(v) => setSel({ min_m2: v })} />
                  <NumberField label={t("max")} suffix="m²" value={sel.max_m2} onChange={(v) => setSel({ max_m2: v })} />
                </div>

                {sel.nutzung === "gewerbe" ? (
                  <div className="space-y-2 rounded border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900">
                    <div>{t("Gewerbe-Regel-Set: MF/G-Flächen statt WoFlV [ASSUMED].")}</div>
                    <div className="space-y-1">
                      <div className="text-blue-800">{t("Schallschutz-Raumart")}</div>
                      <Select value={sel.raumartSchall || "buero"} onValueChange={(v) => setSel({ raumartSchall: v })}>
                        <SelectTrigger aria-label={t("Schallschutz-Raumart")}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="buero">{t("Büro")}</SelectItem>
                          <SelectItem value="laut">{t("laut (Technik/Gewerbe)")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <NumberField label={t("Balkon")} suffix="m²" min={0}
                        value={cfg.balkonJeTyp?.[sel.key]?.m2 ?? ((sel.balkon?.anzahl || 0) > 0 ? (sel.balkon?.m2 ?? 8) : 0)}
                        onChange={(v) => setBalkon(sel.key, { m2: Math.max(0, v) })} />
                      <NumberField label={t("Anrechnung")} suffix="%" min={0}
                        value={Math.round((cfg.balkonJeTyp?.[sel.key]?.anrechnung ?? 0.25) * 100)}
                        onChange={(v) => setBalkon(sel.key, { anrechnung: Math.max(0, Math.min(50, v)) / 100 })} />
                    </div>
                    {/* 107-11 (D-BK-14): source of the sloping areas — typed in (override, default) or from the roof geometry */}
                    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{t("Dachschrägen")}</span>
                      <select className="h-7 rounded-md border border-border bg-background px-1 text-xs" data-testid="einheit-dachschraege-quelle"
                        aria-label={t("Quelle der Dachschrägen")} value={sel.dachschraege_quelle === "geometrie" ? "geometrie" : "hand"}
                        onChange={(e) => setSel({ dachschraege_quelle: e.target.value })}>
                        <option value="hand">{t("von Hand")}</option>
                        <option value="geometrie">{t("aus Dachgeometrie")}</option>
                      </select>
                    </label>
                    {sel.dachschraege_quelle === "geometrie" ? (() => {
                      const jeWe = woflvJeWe.filter((x) => x.typKey === sel.key && x.dsGeometrie);
                      const u1 = jeWe.reduce((s, x) => s + num(x.dsGeometrie.unter1m_m2), 0);
                      const z12 = jeWe.reduce((s, x) => s + num(x.dsGeometrie.zwischen1und2m_m2), 0);
                      return (
                        <div className="space-y-1" data-testid="einheit-dachschraege-geometrie">
                          {/* 108-02: with a knee wall in the building model that value is shown read-only (one source) */}
                          {modellKniestock != null ? (
                            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground" data-testid="einheit-kniestock-modell">
                              <span>{t("Kniestock")}</span>
                              <span>{(Number(modellKniestock) || 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m · {t("aus dem Gebäudemodell")}</span>
                            </div>
                          ) : (
                            <NumberField label={t("Kniestock")} suffix="m" min={0} value={sel.kniestock_m ?? KNIESTOCK_STANDARD_M}
                              onChange={(v) => setSel({ kniestock_m: Math.max(0, v) })} />
                          )}
                          <div className="text-[10px] text-muted-foreground">
                            {plan.dachform === "flach" || !plan.dachform
                              ? t("Flachdach im BIM-Studio — keine Dachschrägen")
                              : jeWe.length
                                ? t("Aus der Dachform ({{form}}, {{grad}}°): < 1 m {{u1}} m² · 1–2 m {{z12}} m² im obersten Geschoss")
                                  .replace("{{form}}", t(DACHFORM_NAMEN[plan.dachform] || plan.dachform)).replace("{{grad}}", String(plan.dachneigung)).replace("{{u1}}", de1(u1)).replace("{{z12}}", de1(z12))
                                : t("Keine Wohnung dieses Typs im obersten Geschoss")}
                          </div>
                          <div className="text-[10px] text-muted-foreground">{t("Berechnungshilfe nach WoFlV § 4, keine Rechtsberatung. Kniestock = Traufe über dem Fußboden des obersten Geschosses [ASSUMED].")}</div>
                          {/* 107-11 review: named deviation — the building model has no roof storey (roof on top of the top full storey) */}
                          {plan.dachform && plan.dachform !== "flach" && modellKniestock == null && (
                            <div className="text-[10px] text-warnung" data-testid="einheit-dachschraege-modell-hinweis">{t("Modell ohne Dachgeschoss: im BIM-Studio sitzt das Dach auf dem obersten Vollgeschoss — der Kniestock gilt nur für diese Rechnung, 3D und IFC zeigen ihn nicht.")}</div>
                          )}
                        </div>
                      );
                    })() : (
                    /* Dachschrägen je Typ (CITED WoFlV §4 Abs. 2) — v1 [ASSUMED]:
                        gilt für die WE als Ganzes, nur im obersten Geschoss. */
                    <div className="grid grid-cols-2 gap-2" data-testid="einheit-dachschraege">
                      <NumberField label={t("Dachschräge < 1 m")} suffix="m²" min={0} value={sel.dachschraege?.unter1m_m2 ?? 0}
                        onChange={(v) => setSel({ dachschraege: { ...(sel.dachschraege || {}), unter1m_m2: Math.max(0, v) } })} />
                      <NumberField label={t("Dachschräge 1–2 m")} suffix="m²" min={0} value={sel.dachschraege?.zwischen1und2m_m2 ?? 0}
                        onChange={(v) => setSel({ dachschraege: { ...(sel.dachschraege || {}), zwischen1und2m_m2: Math.max(0, v) } })} />
                    </div>
                    )}
                    <div className="text-[10px] text-slate-400">
                      {t("Balkon 0 m² = kein Balkon. Dachschrägen-Teilflächen gelten je WE im obersten Geschoss [ASSUMED v1].")}
                    </div>
                  </div>
                )}

                {/* Escher-Varianten */}
                <div className="grid grid-cols-2 gap-2 items-end">
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input type="checkbox" checked={!!sel.verschraenkbar} onChange={(e) => setSel({ verschraenkbar: e.target.checked })} />
                    {t("verschraenkbar (L-Paar)")}
                  </label>
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500">{t("Variante")}</div>
                    <Select value={sel.variante === "gespiegelt" ? "gespiegelt" : "normal"} onValueChange={(v) => setSel({ variante: v })}>
                      <SelectTrigger aria-label={t("Variante")}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="normal">{t("normal")}</SelectItem>
                        <SelectItem value="gespiegelt">{t("gespiegelt")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">{t("Verzahnungsraum (max. einer je Typ)")}</div>
                  <Select
                    value={sel.verzahnungsRaum || "—"}
                    onValueChange={(v) => setSel({ verzahnungsRaum: v === "—" ? undefined : v })}
                  >
                    <SelectTrigger aria-label={t("Verzahnungsraum (max. einer je Typ)")}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="—">{t("— kein Zahn —")}</SelectItem>
                      {(sel.raumprogramm || []).map((r, i) => (
                        <SelectItem key={`${r.raum}-${i}`} value={r.raum}>{r.raum}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Raumprogramm-Zeilen: Raum · Art · min · max · Fensterpflicht · löschen.
                    Row key is the index, not the name — a name-based key remounted
                    the input on every keystroke and lost the focus. */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-slate-500">{t("Raumprogramm")}</div>
                    <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" data-testid="raum-add"
                      onClick={() => setSel({
                        raumprogramm: [...(sel.raumprogramm || []),
                          { raum: t("Raum"), art: "aufenthalt", min_m2: 10, max_m2: 16, fensterpflicht: true }],
                      })}>
                      <Plus className="w-3 h-3 mr-0.5" /> {t("Raum")}
                    </Button>
                  </div>
                  <div className="grid grid-cols-12 gap-1 px-0.5 text-[10px] text-slate-400">
                    <span className="col-span-3">{t("Raum")}</span>
                    <span className="col-span-3">{t("Art")}</span>
                    <span className="col-span-2">min m²</span>
                    <span className="col-span-2">max m²</span>
                    <span className="col-span-1 text-center" title={t("Fensterpflicht")}>{t("Fe.")}</span>
                    <span className="col-span-1" />
                  </div>
                  {/* 75-13: per-room switches for OUTER rooms only (fensterpflicht = facade
                      row): balcony and window cap 1|2. Inner rooms show nothing. */}
                  {(sel.raumprogramm || []).some((r) => r.fensterpflicht) && (
                    <div className="grid grid-cols-12 gap-1 px-0.5 text-[10px] text-slate-400">
                      <span className="col-span-6">{t("Außenliegende Räume")}</span>
                      <span className="col-span-3" title={t("Balkon 1,5 m tief vor der Raumfassade, 0,5 m Rand [ASSUMED]")}>{t("Balkon")}</span>
                      <span className="col-span-3" title={t("Fenster je Raum (leer = Regel)")}>{t("Fenster")}</span>
                    </div>
                  )}
                  {(sel.raumprogramm || []).filter((r) => r.fensterpflicht).map((r) => (
                    <div key={`raum-aussen-${r.raum}`} className="grid grid-cols-12 items-center gap-1 text-xs" data-testid="raum-aussen" data-raum={r.raum}>
                      <span className="col-span-6 truncate text-slate-600">{r.raum}</span>
                      <label className="col-span-3 flex items-center">
                        <input type="checkbox" checked={cfg.regeln?.balkon?.[balkonKey(sel.key, r.raum)] === true}
                          onChange={(e) => setBalkonRaum(sel.key, r.raum, e.target.checked)} data-testid="raum-balkon" />
                      </label>
                      <select className="col-span-3 h-6 rounded border border-slate-200 text-[11px]" value={String(cfg.regeln?.fensterMaxJeRaum?.[balkonKey(sel.key, r.raum)] ?? "")}
                        onChange={(e) => setFensterMaxRaum(sel.key, r.raum, e.target.value === "" ? null : Number(e.target.value))} data-testid="raum-fenster-max">
                        <option value="">{t("Regel")}</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                      </select>
                    </div>
                  ))}
                  {(sel.raumprogramm || []).map((r, ri) => {
                    const setRaum = (patch) => setSel({
                      raumprogramm: sel.raumprogramm.map((x, xi) => (xi === ri ? { ...x, ...patch } : x)),
                    });
                    return (
                      <div key={`raum-${ri}`} className="grid grid-cols-12 gap-1 items-center text-xs" data-testid={`raum-${ri}`}>
                        <Input className="col-span-3 h-7 text-xs" value={r.raum}
                          onChange={(e) => setRaum({ raum: e.target.value.slice(0, 40) })} />
                        <select className="col-span-3 h-7 rounded border border-slate-200 text-xs" value={r.art}
                          onChange={(e) => setRaum({ art: e.target.value })}>
                          {RAUM_ARTEN.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                        </select>
                        <Input className="col-span-2 h-7 text-xs" type="number" min={0} value={r.min_m2 ?? ""}
                          onChange={(e) => setRaum({ min_m2: Math.max(0, Number(e.target.value) || 0) })} />
                        <Input className="col-span-2 h-7 text-xs" type="number" min={0} value={r.max_m2 ?? ""}
                          onChange={(e) => setRaum({ max_m2: Math.max(0, Number(e.target.value) || 0) })} />
                        <label className="col-span-1 flex items-center justify-center" title={t("Fensterpflicht")}>
                          <input type="checkbox" checked={!!r.fensterpflicht}
                            onChange={(e) => setRaum({ fensterpflicht: e.target.checked })} />
                        </label>
                        <button aria-label={t("Raum entfernen")} type="button" className="col-span-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                          title={t("Raum entfernen")} data-testid={`raum-del-${ri}`}
                          disabled={(sel.raumprogramm || []).length <= 1}
                          onClick={() => setSel({
                            raumprogramm: sel.raumprogramm.filter((_, xi) => xi !== ri),
                            // a removed room cannot stay the Verzahnungsraum
                            verzahnungsRaum: sel.verzahnungsRaum === r.raum ? undefined : sel.verzahnungsRaum,
                          })}>
                          <Trash2 className="w-3 h-3 mx-auto" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Validierung live */}
                {validierung && (
                  <div className="flex flex-wrap gap-1">
                    <Badge className={validierung.warns ? WT_STATUS.warn.color : WT_STATUS.pass.color}>
                      {validierung.warns ? `${validierung.warns} ${t("Hinweise")}` : t("vollständig")}
                    </Badge>
                    {validierung.checks.filter((c) => c.status === "warn").map((c) => (
                      <Badge key={c.key} className={WT_STATUS.warn.color} title={c.detail}>{c.label}</Badge>
                    ))}
                  </div>
                )}

                <Button size="sm" variant="outline" onClick={alsEigenenTypSpeichern}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> {t("Als eigenen Typ speichern")}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Rechte Spalte: Sub-Tabs Geschosse | Kellerabteile (61-06) */}
        <div className="min-w-0 space-y-4">
          <Tabs value={ansicht} onValueChange={setAnsicht}>
            <TabsList>
              <TabsTrigger value="geschosse" data-testid="wt-tab-geschosse">{t("Geschosse")}</TabsTrigger>
              <TabsTrigger value="keller" data-testid="wt-tab-keller">
                {t("Kellerabteile")}{cfg.keller.aktiv ? ` (${kellerErgebnis.mengen.abteile_stk})` : ""}
              </TabsTrigger>
              <TabsTrigger value="tiefgarage" data-testid="wt-tab-tiefgarage">
                {t("Tiefgarage")}{cfg.tiefgarage.aktiv ? ` (${tgErgebnis.mengen.stellplaetze_stk})` : ""}
              </TabsTrigger>
              <TabsTrigger value="vorschlaege" data-testid="wt-tab-vorschlaege">{t("Vorschläge")}</TabsTrigger>
            </TabsList>
            <TabsContent value="vorschlaege">
              {/* 86-05b: proposals compute only while this tab is open (Worker); applying one
                  writes the whole configuration through the layer's ONE write path. */}
              <VorschlaegePanel
                footprintM={store.footprintM}
                cfg={cfg}
                nordwinkel={nordWirksam}
                storeys={store.storeys}
                storeyHeight={store.storeyHeight}
                aktiv={ansicht === "vorschlaege"}
                aufbauId={wandaufbau.aufbauId}
                aufbauStand={wandaufbau.stand}
                onUebernehmen={(neu) => setLayer(neu)}
                /* 75-10: evaluation weights (werkstatt_layer.bewertungsGewichte, ONE write path). */
                onGewichteChange={(g) => setCfg({ bewertungsGewichte: g })}
              />
            </TabsContent>
            <TabsContent value="tiefgarage">
              <TiefgaragenPlaner
                plan={plan}
                ergebnis={tgErgebnis}
                checks={tgChecksListe}
                optionen={cfg.tiefgarage.optionen}
                setOptionen={setTgOptionen}
                aktiv={cfg.tiefgarage.aktiv}
                tesselierungAngewendet={cfg.angewendet}
                kellerAktiv={cfg.keller.aktiv}
                onAnwenden={tgAnwenden}
                onEntfernen={tgEntfernen}
                /* 107-13 (D-BK-20): explicit step that puts the basement storey into the model (programme field) */
                onUgAnlegen={() => store.set({ untergeschosse: 1 })}
                mengenPersistiert={cfg.tiefgarage.mengen}
                zisterne={tgZisterne}
              />
            </TabsContent>
            <TabsContent value="keller">
              <KellerabteilPlaner
                plan={plan}
                ergebnis={kellerErgebnis}
                checks={kellerChecksListe}
                optionen={cfg.keller.optionen}
                setOptionen={setKellerOptionen}
                aktiv={cfg.keller.aktiv}
                tesselierungAngewendet={cfg.angewendet}
                onAnwenden={kellerAnwenden}
                onEntfernen={kellerEntfernen}
                /* 107-13 (D-BK-20): explicit step that puts the basement storey into the model (programme field) */
                onUgAnlegen={() => store.set({ untergeschosse: 1 })}
                mengenPersistiert={cfg.keller.mengen}
              />
            </TabsContent>
            <TabsContent value="geschosse" className="space-y-4">
          {weHinweis && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
              {t("Wohneinheit aus dem Link nicht gefunden")}: {weHinweis} — {t("Tesselierung anwenden oder WE im Plan wählen.")}
            </div>
          )}
          {fokusWe ? (
            <WohnungsFokus
              plan={plan}
              we={fokusWe}
              zonen={ergebnis.zonen}
              checks={checksJeWe.find((c) => c.we === fokusWe)}
              nonce={fokusNonce.current}
              onClose={fokusSchliessen}
              onGotoInnenausbau={gotoInnenausbau}
              onGotoChecks={() => zuChecks(fokusWe)}
              /* 75-09 Task 6: furniture wiring (all optional — without
                 onMoeblierungChange the focus only DISPLAYS furniture) +
                 the KPI inputs from the SAME computation paths as the
                 workshop table (woflvJeWe / checksJeWe) — no second calc. */
              moeblierung={moeblierung}
              moebelEigene={moebelEigene}
              onMoeblierungChange={onMoeblierungChange}
              speicherbar={speicherbar}
              woflv={woflvJeWe.find((w) => w.we === fokusWe) || null}
              personen={personenFokusWe}
              fensterNaeherung={!fensterJeRaumAktiv}
              /* 75-14: door swings (layer field, ONE write path) + this unit's quality record. */
              tuerAufschlaege={cfg.tuerAufschlaege}
              onTuerAufschlaegeChange={wohnungsgrundrissAktiv ? (m) => setCfg({ tuerAufschlaege: m }) : undefined}
              qualitaet={qualitaetJeWe.find((q) => q.we === fokusWe) || null}
              /* 84-10 (D-P84-R): effective level of this unit (switch > mix), the mix default
                 for the hint, and the ONE write path of the switch (werkstatt_layer.stufeJeWe). */
              stufe={ergebnis.weListe.find((w) => w.we === fokusWe)?.stufe || "standard"}
              stufeVorgabe={mixStufeVonWe(fokusWe)}
              onStufeChange={(s) => setzeStufeFuerWe(fokusWe, s)}
              /* 75-13: balcony toggle at the room (type|room key — same setter as the editor row). */
              balkonAktiv={(zone) => cfg.regeln?.balkon?.[balkonKey(typKeyJeWe.get(zone?.we), raumBasis(zone?.name))] === true}
              onBalkonToggle={(zone, an) => setBalkonRaum(typKeyJeWe.get(zone?.we), raumBasis(zone?.name), an)}
              /* 75-12: interior-wall offsets (layer field, ONE write path — the solver re-reads it). */
              raumGrenzen={cfg.raumGrenzen}
              onRaumGrenzenChange={(m) => setCfg({ raumGrenzen: m })}
            />
          ) : (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {t("Grundriss")} ({lvl === 0 ? t("EG") : `${lvl}. ${t("OG")}`}) — {t("Klick wählt einen Raum · Doppelklick öffnet die Wohnung")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {/* 115-12 (D-115-06): plan left, info of the selected room right — the column is always there, so the
                    plan keeps its size when a room is selected (D-115-41); below xl the info sits under the plan. */}
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_15rem]">
                <div className="min-w-0">
                <BimPlan2D
                  model={plan.model}
                  mode="grundriss"
                  level={lvl}
                  storeyHeight={plan.storeyHeight}
                  readOnly
                  /* 75-13: balcony zones are drawn by the overlay (outline + hatch), not as rooms.
                     75-17: the lift shaft keeps its fill but gets the overlay's plan symbol
                     + label instead of a collision-checked room label (it lost every
                     collision against the bigger stair enclosure next to it). */
                  customZones={plan.zones.filter((z) => z.raumart !== "balkon").map((z) => (z.raumart === "aufzug" ? { ...z, ohneLabel: true } : z))}
                  envOpenings={plan.envOpenings}
                  unit={plan.unit}
                  height={planHoehe}
                  fuellen
                  overlay={({ X, Z, SCALE, level: overlayLevel, toMeters, rawMeters, px: pxOv, pxJeM: pxJeMOv, sicht }) => {
                    toMetersRef.current = toMeters;
                    rawMetersRef.current = rawMeters; // 115-12: room drags work on the raw point (own snap chain)
                    if (pxJeMOv > 0) pxJeMRef.current = pxJeMOv;
                    const beschriftungen = zones.filter((z) => z.we && (z.level ?? 0) === overlayLevel);
                    const grenzen = grenzenImLevel.filter((g) => g.level === overlayLevel);
                    // 75-07: Wandstärken als Darstellung (D-P75-06) — Strichstärke in
                    // Metern über den Plan-Maßstab, Zonen bleiben lichte Maße.
                    const pxJeM = Math.abs(X(1) - X(0)) || 1;
                    const waende = (ergebnis.waende || []).filter((w) => w.level === overlayLevel);
                    // 75-11 Task 3 (MSB-13): window ticks in the wall — a short
                    // segment perpendicular to the wall axis at position u,
                    // length = window width. World point from the wall
                    // (a + (b−a)·u/len), light colour = opening. Playwright
                    // trap: axis-parallel lines count as hidden → specs count().
                    const walls = plan.model?.walls || [];
                    const ticks = (fensterTicks || []).filter((f) => (f.level ?? 0) === overlayLevel);
                    // 75-13: balcony zones (outline + hatch) and fire walls of the stair extension.
                    const balkone = ergebnis.zonen.filter((z) => z.raumart === "balkon" && z.level === overlayLevel);
                    const brandwaende = ergebnis.zonen
                      .filter((z) => z.level === overlayLevel && Array.isArray(z.brandwaende) && z.brandwaende.length)
                      .flatMap((z) => z.brandwaende.map((bi) => ({ a: z.points[bi], b: z.points[(bi + 1) % z.points.length] })))
                      .filter((s) => s.a && s.b);
                    // 75-17: lift shafts with the usual plan symbol (diagonal cross) and a label.
                    const aufzuege = ergebnis.zonen.filter((z) => z.raumart === "aufzug" && z.level === overlayLevel && Array.isArray(z.points) && z.points.length >= 3);
                    const bildPx = (n) => (pxOv ? pxOv(n) : n); // screen px → viewBox units
                    // 115-12: the selected room (live preview while dragging), its snap lines and the hand markers.
                    const gew = raumGewaehlt && (raumGewaehlt.zone.level ?? 0) === overlayLevel ? raumGewaehlt : null;
                    const vorschau = gew && raumVorschau && raumVorschau.key === gew.key ? raumVorschau : null;
                    const gewPunkte = gew ? (vorschau && gew.geo ? punkteAus(gew.geo.rahmen, vorschau.rechteck) : gew.zone.points) : null;
                    const gewRechteck = gew?.geo ? (vorschau ? vorschau.rechteck : gew.geo.rechteck) : null;
                    /** @type {Array<[{x: number, z: number}, {x: number, z: number}]>} */
                    const fangLinien = [];
                    if (gew?.geo && gew.umgebung && vorschau) {
                      const { o, u, v } = gew.geo.rahmen, gr = gew.umgebung.grenzen;
                      const P = (a, c) => ({ x: o.x + u.x * a + v.x * c, z: o.z + u.z * a + v.z * c });
                      if (vorschau.fang.a !== null) fangLinien.push([P(vorschau.fang.a, gr.c0), P(vorschau.fang.a, gr.c1)]);
                      if (vorschau.fang.c !== null) fangLinien.push([P(gr.a0, vorschau.fang.c), P(gr.a1, vorschau.fang.c)]);
                    }
                    let gewMass = "";
                    if (gew?.masse && gewRechteck) {
                      const lu = gewRechteck.a1 - gewRechteck.a0, lv = gewRechteck.c1 - gewRechteck.c0;
                      gewMass = `${de2(gew.masse.breiteAchse === "u" ? lu : lv)} × ${de2(gew.masse.breiteAchse === "u" ? lv : lu)} m`;
                    }
                    const handRaeume = ergebnis.zonen.filter((z) => z.hand && (z.level ?? 0) === overlayLevel && Array.isArray(z.points) && z.points.length >= 3);
                    return (
                      <g>
                        {/* 115-12: a click beside the rooms drops the selection (the rect lies under every overlay element and does not stop the event, so the plan's own pan / zoom is untouched) */}
                        {gew && sicht && <rect x={sicht.x} y={sicht.y} width={sicht.w} height={sicht.h} fill="transparent" onClick={() => raumWaehlen(null)} data-testid="wt-raum-abwahl" />}
                        <defs>
                          <pattern id="wt-balkon-schraffur" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                            <line x1="0" y1="0" x2="0" y2="6" stroke="#0369a1" strokeWidth="0.6" />
                          </pattern>
                          <pattern id="wt-rest-schraffur" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                            <line x1="0" y1="0" x2="0" y2="8" stroke="#94a3b8" strokeWidth="0.8" />
                          </pattern>
                        </defs>
                        {/* 86-01: footprint parts outside the fitted rectangle — left empty in this stage. */}
                        {(ergebnis.form?.rest || []).map((poly, i) => (
                          <polygon key={`rest-${i}`} points={poly.map((p) => `${X(p.x)},${Z(p.z)}`).join(" ")}
                            fill="url(#wt-rest-schraffur)" stroke="#94a3b8" strokeWidth="0.8" strokeDasharray="4 3" pointerEvents="none"
                            data-testid="wt-form-rest" />
                        ))}
                        {/* 86-03: every bar is a house of its own — outline and number near its first corner. */}
                        {(ergebnis.form?.riegel || []).map((r) => {
                          const ecken = r.rechteck.map((p) => ({ x: X(p.x), y: Z(p.z) }));
                          const mx = ecken.reduce((s, p) => s + p.x, 0) / ecken.length, my = ecken.reduce((s, p) => s + p.y, 0) / ecken.length;
                          const dx = mx - ecken[0].x, dy = my - ecken[0].y, l = Math.hypot(dx, dy) || 1;
                          const fs = bildPx(11);
                          const tx = ecken[0].x + (dx / l) * bildPx(22), ty = ecken[0].y + (dy / l) * bildPx(22);
                          return (
                            <g key={`riegel-${r.nr}`} pointerEvents="none" data-testid="wt-riegel" data-riegel={r.nr} data-we={r.we}>
                              <polygon points={ecken.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#334155" strokeWidth={bildPx(1)} strokeDasharray={`${bildPx(6)} ${bildPx(3)}`} />
                              <text x={tx} y={ty} dy={fs * 0.35} fontSize={fs} fontWeight="700" textAnchor="middle" fill="#334155"
                                stroke="#f8fafc" strokeWidth={bildPx(3)} paintOrder="stroke">{`${t("Riegel")} ${r.nr}`}</text>
                            </g>
                          );
                        })}
                        {/* 86-06/86-07: veins (corridor centre lines) — line weight after the Murray
                            width (m → screen via pxJeM), the drawn axis dashed. Display only. */}
                        {(ergebnis.form?.adern || []).map((a, i) => (
                          <polyline key={`ader-${i}`} points={a.punkte.map((p) => `${X(p.x)},${Z(p.z)}`).join(" ")} fill="none"
                            stroke={a.zwang ? "#dc2626" : "#0d9488"} strokeOpacity="0.8" strokeWidth={Math.max(bildPx(1.5), (a.breite_m || 1.2) * pxJeM * 0.5)}
                            strokeDasharray={a.zwang ? `${bildPx(8)} ${bildPx(4)}` : undefined} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"
                            data-testid="wt-ader" data-ordnung={a.ordnung} data-breite={a.breite_m} data-zwang={a.zwang ? "1" : "0"} />
                        ))}
                        {balkone.map((z, i) => (
                          <polygon key={`bk-${i}`} points={z.points.map((p) => `${X(p.x)},${Z(p.z)}`).join(" ")}
                            fill="url(#wt-balkon-schraffur)" stroke="#0369a1" strokeWidth="0.7" pointerEvents="none"
                            data-testid="wt-balkon" data-we={z.we} data-raum={z.raum} data-m2={Math.round((z.flaeche_m2 || 0) * 100) / 100} />
                        ))}
                        {brandwaende.map((s, i) => (
                          <line key={`bw-${i}`} x1={X(s.a.x)} y1={Z(s.a.z)} x2={X(s.b.x)} y2={Z(s.b.z)}
                            stroke="#b91c1c" strokeWidth={Math.max(2, 0.24 * pxJeM)} strokeLinecap="square" pointerEvents="none" data-testid="wt-brandwand" />
                        ))}
                        {aufzuege.map((z, i) => {
                          const xs = z.points.map((p) => p.x), zs = z.points.map((p) => p.z);
                          const x0 = X(Math.min(...xs)), x1 = X(Math.max(...xs)), y0 = Z(Math.min(...zs)), y1 = Z(Math.max(...zs));
                          const fs = bildPx(10);
                          // Rotate the label when the shaft is narrower on screen than the word (~0,6 · font · 6 chars).
                          const hoch = Math.abs(x1 - x0) < fs * 0.6 * 6 + bildPx(4) && Math.abs(y1 - y0) > Math.abs(x1 - x0);
                          const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
                          // 86-01: the cross runs along the shaft's own diagonals (a turned footprint turns the shaft).
                          const [a, b, c, d] = z.points.length === 4 ? z.points : [{ x: Math.min(...xs), z: Math.min(...zs) }, { x: Math.max(...xs), z: Math.min(...zs) }, { x: Math.max(...xs), z: Math.max(...zs) }, { x: Math.min(...xs), z: Math.max(...zs) }];
                          return (
                            <g key={`az-${i}`} pointerEvents="none" data-testid="wt-aufzug" data-name={z.name}>
                              <line x1={X(a.x)} y1={Z(a.z)} x2={X(c.x)} y2={Z(c.z)} stroke="#475569" strokeWidth={bildPx(0.8)} />
                              <line x1={X(b.x)} y1={Z(b.z)} x2={X(d.x)} y2={Z(d.z)} stroke="#475569" strokeWidth={bildPx(0.8)} />
                              <text x={cx} y={cy} dy={fs * 0.35} fontSize={fs} fontWeight="600" textAnchor="middle" fill="#1e293b"
                                stroke="#f8fafc" strokeWidth={bildPx(3)} paintOrder="stroke" transform={hoch ? `rotate(-90 ${cx} ${cy})` : undefined}>
                                {t("Aufzug")}
                              </text>
                            </g>
                          );
                        })}
                        {waende.map((w, i) => (
                          <line key={`wd-${i}`} x1={X(w.a.x)} y1={Z(w.a.z)} x2={X(w.b.x)} y2={Z(w.b.z)}
                            stroke={w.klasse === "leicht" ? "#64748b" : "#1e293b"} strokeWidth={Math.max(0.6, w.staerke * pxJeM)}
                            strokeLinecap="square" pointerEvents="none" data-testid="wt-wand" data-klasse={w.klasse} />
                        ))}
                        {ticks.map((f, i) => {
                          const w = walls.find((x) => x.level === (f.level ?? 0) && x.edge === f.edge);
                          if (!w) return null;
                          const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
                          const dx = (w.b.x - w.a.x) / len, dz = (w.b.z - w.a.z) / len;
                          // Centre of the window ON the wall axis (a + dir·u) and
                          // the tick PERPENDICULAR to the axis (normal (−dz, dx)),
                          // length = window width — readable as an opening in the wall.
                          const mitte = { x: w.a.x + dx * f.u, z: w.a.z + dz * f.u };
                          const halb = Math.max(0.2, (f.breite || 0.6) / 2);
                          return (
                            <line key={`wf-${i}`}
                              x1={X(mitte.x + dz * halb)} y1={Z(mitte.z - dx * halb)}
                              x2={X(mitte.x - dz * halb)} y2={Z(mitte.z + dx * halb)}
                              stroke="#38bdf8" strokeWidth={Math.max(1.2, 0.15 * pxJeM)}
                              strokeLinecap="round" pointerEvents="none"
                              data-testid="wt-fenster" data-raum={f.raum} data-breite={f.breite} />
                          );
                        })}
                        {/* 75-14: door symbols of the room zones. Since 75-16 the overview fills the
                            window (≈ 1:50 on a wide screen), so leaf + swing arc are drawn like in the
                            focus as soon as a door reads on screen; below ~14 px per metre (a 0,885-m
                            leaf under 12 px) only the opening remains (user 10.10.: "Türen wie
                            Architekturtüren"). [ASSUMED threshold] */}
                        <ZonenTueren zonen={ergebnis.zonen.filter((z) => z.level === overlayLevel)} X={X} Z={Z} SCALE={SCALE} px={bildPx} nurOeffnung={pxJeM / (bildPx(1) || 1) < 14} prefix="wt" />
                        {/* WE-Zonen: Tipp = Fokusansicht, Drag auf eine Nachbar-WE
                            desselben Bands = Reihenfolge tauschen (61-07). Labels
                            rendert BimPlan2D selbst (Zonen sind in customZones). */}
                        {beschriftungen.map((z, i) => {
                          if (!z.points || z.points.length < 3) return null;
                          const d = z.points.map((p, k) => `${k ? "L" : "M"}${X(p.x)},${Z(p.z)}`).join(" ") + " Z";
                          const w = ergebnis.weListe.find((x) => x.we === z.we);
                          return (
                            <path
                              key={`wt-${i}`} d={d} fill="transparent"
                              stroke="#0f766e" strokeWidth="0.8" strokeDasharray="3 2"
                              style={{ cursor: cfg.angewendet ? "grab" : "pointer" }}
                              data-testid="wt-we" data-we={z.we} data-typ={w?.typKey || ""} data-band={w ? bandKeyOf(w) : ""}
                              onPointerDown={(e) => {
                                // Middle button belongs to BimPlan2D's pan; left button is ours —
                                // stop it here or the plan pans instead of the unit moving.
                                if (e.button !== 0) return;
                                e.stopPropagation();
                                // 115-12: the payload carries the room key — a tap selects this room, a drag still swaps the unit
                                startDrag(e, { kind: "we", we: z.we, key: raumHandSchluessel(z.level ?? 0, z.name) });
                              }}
                            />
                          );
                        })}
                        {/* Knautschzonen: ± je Grenze, Klick = sperren/freigeben.
                            N-01: min_m/max_m of a grenze are the neighbours' width
                            limits, NOT a travel corridor of the boundary — only
                            delta_m (deviation from the target position) is drawn. */}
                        {cfg.angewendet && grenzen.map((g) => {
                          // Grenze steht senkrecht zur Band-Laufrichtung und
                          // spannt quer über die Bandtiefe (achse/quer0/quer1
                          // aus tesseliere, serialisierbar).
                          const deltaCm = Math.round((g.delta_m || 0) * 100);
                          // 61-07: a dragged boundary shows where it was pinned by hand.
                          const label = g.verschoben ? `📌 ${t("verschoben")}` : `${g.gesperrt ? "🔒 " : "±"}${deltaCm} cm`;
                          const verzahnt = !!(g.verzahnung && !g.verzahnung.warn);
                          const p = g.pos_m;
                          // 86-01: in a turned footprint the boundary comes with its world end points.
                          const x1 = g.gedreht ? X(g.p0.x) : g.achse === "z" ? X(g.quer0) : X(p);
                          const y1 = g.gedreht ? Z(g.p0.z) : g.achse === "z" ? Z(p) : Z(g.quer0);
                          const x2 = g.gedreht ? X(g.p1.x) : g.achse === "z" ? X(g.quer1) : X(p);
                          const y2 = g.gedreht ? Z(g.p1.z) : g.achse === "z" ? Z(p) : Z(g.quer1);
                          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
                          // gesperrt rot · verzahnt violett (gestufte Trennwand,
                          // der Zahn selbst ist die Raum-Zone) · flexibel amber
                          const farbe = g.gesperrt ? "#dc2626" : verzahnt ? "#7c3aed" : "#f59e0b";
                          return (
                            <g key={`gr-${g.id}`} data-testid="wt-grenze" data-gesperrt={g.gesperrt ? "1" : "0"}
                              data-verschoben={g.verschoben ? "1" : "0"} data-pos={Math.round(g.pos_m * 100) / 100} data-id={g.id}
                              style={{ cursor: g.achse === "x" ? "ew-resize" : "ns-resize" }}
                              onPointerDown={(e) => { if (e.button !== 0 || g.gedreht) return; e.stopPropagation(); startDrag(e, { kind: "grenze", grenze: g }); }}>
                              <title>{g.verzahnung?.warn
                                ? `${t("Verzahnung")}: ${g.verzahnung.warn}`
                                : g.verschoben ? t("von Hand gesetzt — Ziehen verschiebt, Klick gibt frei")
                                  : g.gesperrt ? t("gesperrt — Klick gibt frei, Ziehen verschiebt") : t("flexibel — Klick sperrt, Ziehen verschiebt")}</title>
                              {/* wide invisible hit area so the thin line is easy to grab */}
                              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth="10" />
                              <line x1={x1} y1={y1} x2={x2} y2={y2}
                                stroke={farbe} strokeWidth={g.gesperrt || verzahnt ? 2 : 1.2}
                                strokeDasharray={g.gesperrt ? undefined : verzahnt ? "2 2" : "4 3"} />
                              <rect x={mx - 22} y={my - 6} width="44" height="12" rx="3"
                                fill={g.gesperrt ? "#fecaca" : "#fef3c7"} stroke="none" />
                              <text x={mx} y={my + 3} textAnchor="middle" fontSize="8"
                                fill={g.gesperrt ? "#b91c1c" : "#92400e"} fontWeight="600">
                                {label}
                              </text>
                              {verzahnt && (
                                <text x={mx} y={my - 9} textAnchor="middle" fontSize="7" fill="#7c3aed">
                                  {t("Verzahnung")}: {g.verzahnung.raum}
                                </text>
                              )}
                            </g>
                          );
                        })}
                        {/* 115-12: hand markers — a small ink square in the first corner of every room sized / moved by hand
                            (form + legend word below the plan, no colour). */}
                        {handRaeume.map((z) => {
                          const cx = z.points.reduce((m, q) => m + X(q.x), 0) / z.points.length, cy = z.points.reduce((m, q) => m + Z(q.z), 0) / z.points.length;
                          const ex = X(z.points[0].x), ey = Z(z.points[0].z), l = Math.hypot(cx - ex, cy - ey) || 1;
                          const m = bildPx(5), ab = bildPx(9);
                          return <rect key={`hand-${z.name}`} x={ex + ((cx - ex) / l) * ab - m / 2} y={ey + ((cy - ey) / l) * ab - m / 2} width={m} height={m}
                            fill={PLAN_TINTE} pointerEvents="none" data-testid="wt-raum-handmarke" data-raum={z.name} />;
                        })}
                        {gew && gewPunkte && (
                          <RaumGriffe
                            punkte={gewPunkte} X={X} Z={Z} px={bildPx} editierbar={!!gew.geo && cfg.angewendet}
                            regelPunkte={gew.geo && (gew.zone.hand || vorschau) ? punkteAus(gew.geo.rahmen, { a0: 0, a1: gew.geo.regel.u_m, c0: 0, c1: gew.geo.regel.v_m }) : null}
                            fangLinien={fangLinien} massText={gewMass}
                            name={`${t("Raum")} ${kurzRaumname(gew.zone.name)}, ${gew.zone.we}${gewMass ? `, ${gewMass}` : ""}${gew.geo ? ` — ${t("Pfeiltasten verschieben, Esc hebt die Auswahl auf")}` : ""}`}
                            griffTitel={t("Ziehen ändert die Größe")}
                            onKoerperDown={(e) => raumZugStart(e, null)} onGriffDown={raumZugStart} onTaste={raumTaste} elRef={raumElRef}
                          />
                        )}
                      </g>
                    );
                  }}
                />
                </div>
                <RaumInfo
                  bereit={cfg.angewendet && raumListe.length > 0}
                  raeume={cfg.angewendet ? raumListe : []}
                  raum={raumInfo}
                  meldung={raumMeldung}
                  schritt_m={RAUM_HAND_RASTER_M}
                  maxHoehe={planHoehe}
                  onWahl={(key) => raumWaehlen(key)}
                  onMasse={raumMasseTippen}
                  onSchritt={raumSchritt}
                  onZuruecksetzen={raumZuruecksetzen}
                  onWohnungOeffnen={() => raumGewaehlt && fokusOeffnen(raumGewaehlt.zone.we)}
                />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="font-semibold text-slate-600">{t("Knautschzonen — hier atmet das Puzzle")}</span>
                  <span><Unlock className="inline w-3 h-3 mr-0.5" />{t("flexibel (Klick sperrt)")}</span>
                  <span><Lock className="inline w-3 h-3 mr-0.5 text-red-600" />{t("gesperrt (bleibt beim nächsten Lauf stehen)")}</span>
                  <span>📌 {t("Grenze ziehen = von Hand setzen · WE auf Nachbar ziehen = tauschen")}</span>
                  {/* 115-12: legend of the hand marker (form + word) */}
                  {Object.keys(cfg.raumHand || {}).length > 0 && (
                    <span data-testid="wt-raum-legende"><span className="mr-1 inline-block h-1.5 w-1.5 bg-foreground align-middle" aria-hidden="true" />{t("von Hand gesetzter Raum (bleibt beim Neu-Erzeugen stehen)")}</span>
                  )}
                  {grenzenImLevel.length > 0 && <span>{grenzenImLevel.length} {t("Grenzen im Geschoss")}</span>}
                  {hatManuell && (
                    <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={anordnungZuruecksetzen} data-testid="wt-anordnung-reset">
                      <Eraser className="w-3 h-3 mr-1" /> {t("Anordnung zurücksetzen")}
                    </Button>
                  )}
                </div>
                {/* 75-13: escape-route exceedances are WARN (legal limit MBO §35 Abs. 2) — red, above the hints. */}
                {(ergebnis.rettungswegWarnungen || []).map((w) => (
                  <div key={`rw-${w.we}`} className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
                    data-testid="wt-rettungsweg-warn" data-we={w.we} data-laenge={w.laenge_m} data-vorschlag={w.vorschlag_m} data-stufe="warn">
                    <span className="font-semibold">warn</span> · {w.text}
                  </div>
                ))}
                {/* 84-09: building corridor at the outer wall — WARN (heat loss), above the hints. */}
                {flurCheck && flurCheck.status === "warn" && (
                  <div className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
                    data-testid="wt-gebaeudeflur-warn" data-stufe="warn">
                    <span className="font-semibold">warn</span> · {t("Gebäudeflur an Außenwand")}: {flurCheck.detail}
                  </div>
                )}
                {(ergebnis.hinweise || []).map((h) => (
                  <div key={h} className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="wt-hinweis">{h}</div>
                ))}
                {/* 89-02: the result as BIM components of the shown storey (walls/doors/rooms,
                    classified, stable GUIDs). D-BW-02 (decided 13.11.2026): the footprint is the outer edge, the walls lie
                    inside — the living area is the zone area minus the walls (woflvRaeume.js). */}
                {bauteileLevel && (
                  <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700" data-testid="wt-bauteile"
                    data-waende={bauteileLevel.waende} data-tueren={bauteileLevel.tueren} data-raeume={bauteileLevel.raeume} data-rohbau={bauteileLevel.rohbau?.rohbau_m2 ?? ""}>
                    <span className="font-semibold">{t("Bauteile")}</span> · {bauteileLevel.aussen} {t("Außenwand-Abschnitte (Hülle)")}, {bauteileLevel.tragend} {t("tragende Innen-/Trennwände (KS 24)")}, {bauteileLevel.leicht} {t("leichte Innenwände (KS 11,5)")}, {bauteileLevel.tueren} {t("Türen")}, {bauteileLevel.raeume} {t("Räume")}
                    {bauteileLevel.rohbau && (
                      <span data-testid="wt-bauteile-dbw02"> · {t("Grundriss")} {bauteileLevel.rohbau.licht_m2.toLocaleString("de-DE", { maximumFractionDigits: 0 })} m² {t("= Außenkante, Wände liegen innen; Wohnfläche nach Wandabzug (D-BW-02)")}</span>
                    )}
                  </div>
                )}
                {/* 75-11 Task 3 (MSB-13): rooms without a RULE window while the
                    rule is on — one line per room in the existing hint box,
                    shape like the 75-07 hints (room, reason, suggestion). */}
                {raeumeOhneFenster.map((r) => (
                  <div key={`rf-${r.name}`} className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    data-testid="wt-hinweis" data-fenster-hinweis={r.name}>
                    <span className="font-semibold">{r.name}</span>: {r.grund} — {t("Fenster von Hand setzen oder Raumtausch prüfen")}
                  </div>
                ))}
                {toteCheck && toteCheck.status === "offen" && (
                  <div className="mt-2 rounded border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700">
                    {t("Tote Zwischenräume")}: {de1(toteCheck.rest_m2)} m² — {t("Knautschzonen freigeben/anpassen")}
                  </div>
                )}
                {/* Überbelegung prominent unter dem Plan (Plan 61-05 Task 2 (4)):
                    restNachfrage_m2 is ONLY the target area of units that did not
                    fit (M-03), summed over all bands and storeys. */}
                {ueberbelegung && (
                  <div className="mt-2 flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                    data-testid="wt-ueberbelegung">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                    <span>
                      <span className="font-semibold">{t("Überbelegung")}:</span>{" "}
                      {de1(ergebnis.restNachfrage_m2)} m² {t("Zielfläche nicht platzierbar")}
                      {anzahlCheck && <span className="text-amber-800"> · {anzahlCheck.detail}</span>}
                      {" — "}{t("min-Werte senken, Einheiten entfernen oder Typologie wechseln.")}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* 75-14 Task 5: room-quality list per unit — counts in the header, one
              row per unit with its fail/warn/ok counts and a jump into the focus.
              Only with the rule on (the list would be empty otherwise). */}
          {/* Plain divs on purpose: every new shadcn Card instance adds a tsc legacy error
              in this file (75-11 pattern). */}
          {wohnungsgrundrissAktiv && (
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm" data-testid="wt-qualitaet" data-ok={qualitaetZaehler.ok} data-warn={qualitaetZaehler.warn} data-fail={qualitaetZaehler.fail}>
              <div className="px-6 pt-5 pb-2">
                <div className="text-base font-semibold flex flex-wrap items-center gap-2">
                  {t("Raumqualität je WE")}
                  <span className="text-xs font-normal text-slate-500" data-testid="wt-qualitaet-zaehler">
                    {qualitaetZaehler.ok} ok · {qualitaetZaehler.warn} warn · {qualitaetZaehler.fail} fail
                  </span>
                  {/* run-B review round 3: the residential rule set, named as such (was the fixed "Büro-Vorgabe") */}
                  <span className="text-[10px] font-normal text-muted-foreground" data-testid="wt-qualitaet-vorgabe" data-vorgabe={qualitaetVorgabe.key}>[ASSUMED {t(qualitaetVorgabe.label)}]</span>
                </div>
              </div>
              <div className="px-6 pb-5 space-y-1">
                {qualitaetJeWe.length === 0 && <div className="text-xs text-slate-500">{t("Keine WEs platziert — Tesselierung anwenden.")}</div>}
                {qualitaetJeWe.map((q) => (
                  <div key={q.we} className="rounded border border-slate-200 px-2 py-1.5 text-xs" data-testid="wt-qualitaet-we" data-we={q.we}
                    data-ok={q.zaehler.ok} data-warn={q.zaehler.warn} data-fail={q.zaehler.fail}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{q.we}</span>
                      <span className="flex items-center gap-2">
                        <span className={q.zaehler.fail ? "text-red-600" : q.zaehler.warn ? "text-amber-600" : "text-erfolg"}>
                          {q.zaehler.fail} fail · {q.zaehler.warn} warn · {q.zaehler.ok} ok
                        </span>
                        <button type="button" className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
                          onClick={() => fokusOeffnen(q.we)} data-testid="wt-qualitaet-fokus">{t("Fokus")}</button>
                      </span>
                    </div>
                    {q.eintraege.filter((e) => e.stufe !== "ok").slice(0, 4).map((e, i) => (
                      <div key={i} className="mt-0.5 flex items-start gap-1.5 text-[11px] text-slate-600" data-regel={e.regel} data-stufe={e.stufe}>
                        <span className={`mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full ${e.stufe === "fail" ? "bg-red-500" : "bg-amber-500"}`} />
                        <span><span className="font-medium">{e.raum === "WE" ? q.we : kurzRaumname(e.raum)}</span> — {e.text}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Check-Cards je WE */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div ref={checkCardRef} data-testid="wt-check-card">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex flex-wrap items-center gap-2">
                  {t("Bewohnbarkeit je WE")}
                  {/* 75-11 Task 3 (MSB-13, honesty): while the per-room window
                      rule is OFF the window positions are an approximation —
                      the daylight check is a guide value, not a proof. Plain
                      span on purpose: a new shadcn <Badge> instance would add
                      a tsc legacy error in this file. */}
                  {!fensterJeRaumAktiv && (
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800"
                      data-testid="wt-fenster-naeherung">
                      {t("Fensterlage genähert (je 3,5 m) — Belichtung ist ein Richtwert")}
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {checksJeWe.length === 0 && <div className="text-xs text-slate-500">{t("Keine WEs platziert — Tesselierung anwenden.")}</div>}
                {checksJeWe.map((c, i) => {
                  const st = WT_STATUS[c.status] || WT_STATUS.offen;
                  return (
                    <div key={c.we} className="rounded border border-slate-200">
                      <button
                        type="button"
                        className="w-full flex items-center justify-between px-2 py-1.5 text-left text-xs hover:bg-slate-50 hover:text-slate-800"
                        onClick={() => setOffenIdx(offenIdx === i ? null : i)}
                      >
                        <span className="font-medium">{c.we}</span>
                        <Badge className={st.color}>{st.label}</Badge>
                      </button>
                      {offenIdx === i && (
                        <div className="border-t border-slate-200 px-2 py-1 space-y-1">
                          {c.checks.map((ck) => {
                            const cks = WT_STATUS[ck.status] || WT_STATUS.offen;
                            return (
                              <div key={ck.key} className="flex items-start gap-2 text-[11px]">
                                <span className={`mt-0.5 inline-block h-2 w-2 rounded-full ${cks.dot}`} />
                                <span>
                                  <span className="font-medium">{ck.label}</span>
                                  <span className="text-slate-500"> — {ck.detail}</span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
            </div>

            {/* WoFlV/MF-G-Card: je WE Zonenfläche brutto (bisherige Pauschale)
                → WoFlV bzw. MF/G; Summenzeile beides nebeneinander. */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{t("Wohnfläche (WoFlV) / Gewerbefläche (MF/G)")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>{t("WE")}</span>
                  <span>{woflvMethode === "pauschale" ? t("Zonenfläche (Pauschale)") : t("Zonenfläche")} → {t("angerechnet")}</span>
                </div>
                {woflvJeWe.map((w) => (
                  <div key={w.we} className="text-xs" data-testid="wt-woflv-zeile" data-methode={w.methode}
                    data-wohnflaeche-m2={w.wohnflaeche_m2 != null ? Math.round(w.wohnflaeche_m2 * 10) / 10 : undefined}
                    data-brutto-m2={Math.round(w.brutto_m2 * 10) / 10} data-wand-m2={w.netto ? Math.round(w.netto.wand_m2 * 10) / 10 : undefined}
                    data-treppe-m2={w.netto ? Math.round(w.netto.treppe_m2 * 10) / 10 : undefined} data-hoehe-m2={w.netto ? Math.round(w.netto.hoehe_m2 * 10) / 10 : undefined}>
                  <div className="flex items-center justify-between">
                    <span>{w.we}{w.nutzung === "gewerbe" ? ` (${t("Gewerbe")})` : ""}
                      <span className="ml-1 text-[10px] text-muted-foreground" data-testid="wt-woflv-methode">{w.methode === "raeume" ? t("aus Räumen (WoFlV)") : t("Pauschale")}</span></span>
                    <span>
                      <span className="text-slate-400">{de1(w.brutto_m2)} m² → </span>
                      <span className="font-medium" data-balkon-m2={w.balkon_m2 ? Math.round(w.balkon_m2 * 100) / 100 : undefined} data-balkon-geometrie={w.balkonGeometrie ? "1" : "0"}>
                        {w.nutzung === "gewerbe"
                          ? `${de1(w.mfg_m2)} m² MF/G`
                          : `${de1(w.wohnflaeche_m2)} m² WoFlV`}
                      </span>
                      {/* 75-13: balcony share — from geometry when a balcony zone exists, else the flat value. */}
                      {w.nutzung !== "gewerbe" && w.balkon_m2 > 0 && (
                        <span className="text-slate-400"> · {t("Balkon")} {de1(w.balkon_m2)} m²{w.balkonGeometrie ? "" : ` (${t("Pauschale")})`}</span>
                      )}
                    </span>
                  </div>
                  {w.netto && (
                    <div className="text-[10px] text-muted-foreground" data-testid="wt-woflv-herleitung">
                      {t("Zonen")} {de1(w.netto.brutto_m2)} m² − {t("Wandanteile")} {de1(w.netto.wand_m2)} m² − {t("Treppe")} {de1(w.netto.treppe_m2)} m² ({t("über 3 Steigungen inkl. Podest, § 3 Abs. 3 Nr. 2 WoFlV")})
                      {" "}− {t("Höhe < 2 m (§ 4 Nr. 1/2)")} {de1(w.netto.hoehe_m2)} m² = {de1(w.netto.wohnflaeche_m2)} m²{w.balkon_m2 > 0 ? ` + ${t("Balkon")}` : ""}
                    </div>
                  )}
                  </div>
                ))}
                {woflvJeWe.length > 0 && (
                  <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-xs font-semibold" data-testid="wt-woflv-gesamt" data-methode={woflvMethode}
                    data-m2={Math.round(wohnflaecheGesamt * 10) / 10}>
                    <span>{t("Gesamt")} ({woflvJeWe.length} {t("WE")}) · <span className="font-normal text-muted-foreground">{woflvMethode === "raeume" ? t("aus Räumen (WoFlV)") : woflvMethode === "gemischt" ? t("teils aus Räumen, teils Pauschale") : t("Pauschale")}</span></span>
                    <span>
                      <span className="text-slate-400 font-normal">{de1(bruttoGesamt)} m² {woflvMethode === "pauschale" ? t("Pauschale") : t("Zonen")} → </span>
                      {wohnflaecheGesamt > 0 && `${de1(wohnflaecheGesamt)} m² ${t("Wohnfläche")}`}
                      {wohnflaecheGesamt > 0 && mfgGesamt > 0 && " · "}
                      {mfgGesamt > 0 && `${de1(mfgGesamt)} m² MF/G`}
                    </span>
                  </div>
                )}
                <div className="text-[10px] text-slate-400">
                  {t("Balkon 25 % (max. 50 %), Dachschrägen 0/50/100 % — CITED WoFlV §4; MF/G [ASSUMED]. Dachschrägen-Eingabe je Typ nur fürs oberste Geschoss (v1).")}
                  {woflvMethode !== "pauschale" && <> {t("Aus Räumen: lichte Maße (§ 3 Abs. 1) — Außenwand ganz, Innenwand zur Hälfte abgezogen, der Grundriss ist die Außenkante (D-BW-02); lichte Höhe = Geschosshöhe − 0,35 m [ASSUMED].")}</>}
                </div>
              </CardContent>
            </Card>
          </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
