import React, { useRef, useState, useMemo, useEffect } from "react";

import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js"; // lazy part
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Sun, Building2, Maximize2, Ruler, Layers, Car, Home, Info, Users, Euro } from "lucide-react";
import BimModelViewer from "@ifc/components/BimModelViewer";
import MassingView3D from "@designer/components/MassingView3D";
import { naechsteNr, neuesterVerlauf } from "@core/lib/komplexHistorie.js";
import { useModellierer, ModellWerkzeugleiste, ModellEbene, ErsteSchritte, ModellBefehlszeile, modellKontext } from "@designer/components/MassingModellierer";
import { useKontextmenue, KontextmenueAnzeige } from "@core/components/Kontextmenue";
import KnotenEditor from "@designer/components/KnotenEditor";
import { useBuildingProgram, rectFootprint, polygonAreaM } from "@core/lib/useBuildingProgram";
import { geschosseAus, okfObersterGeschoss } from "@core/lib/bauteil/hoehen.js"; // 107-02: one derivation of the top-storey level and one writer of the storey height
import { createBuildingModel } from "@core/lib/buildingModel"; // 107-10: basement walls and fusshoehe_m of 107-13 for the terrain subtraction
import { useProject } from "@core/lib/ProjectContext";
import { useOsmBuildings } from "@designer/lib/useOsmBuildings";
import { metersPerPixel } from "@core/lib/geo";
import { kennzahlenJeTyp, nufFuerKennzahlen, handZahl } from "@designer/lib/kennzahlen";
import { flaechenKennzahlen, geschossHoehenUebersicht, reglerGeschosshoehe, koerperHoehe_m } from "@core/lib/massing/flaechenKennzahlen.js";
import { BGF_BEZEICHNUNG, GFZ_BASIS_HINWEIS } from "@core/lib/massing/bgfKennzahlen.js"; // run-B review: one BGF wording // 108-12: BGF (DIN 277) vs. GFZ area, heights per storey
import { grobkostenAusBgf } from "@core/lib/massing/grobkosten.js"; // PLAN-10X V5: rough cost live while dragging
import { kantenMasse } from "@core/lib/massing/kantenMasse.js"; // PLAN-10X V6: dimensions on every edge
import { fassadenBesonnung, STICHTAGE } from "@designer/lib/fassadenBesonnung"; // PLAN-10X V7: sun/shade hours per facade
import { vollgeschossAusDach } from "@core/lib/bauteil/vollgeschoss.js"; // 108-12 review: full-storey rule of the attic for the GF of the GFZ
import { dachEbenen } from "@core/lib/bauteil/dachGeometrie.js";
import { geschossLabel } from "@core/lib/bauteil/ebenen.js";
import { werkstattBauteile } from "@core/lib/werkstattBauteile";
import { usePlanViewport } from "@core/lib/usePlanViewport";
import { useSvgDrag } from "@core/lib/useSvgDrag";
import { FADENKREUZ_CURSOR, ECKE_CURSOR, PLUS_CURSOR, kantenCursor } from "@core/lib/planCursor";
import { phiSnap, proportionHinweis, istAchsparallelesRechteck } from "@core/lib/proportion";
import { kantenNormale, projektionAufNormale, verschiebeKante, kantenLaenge, kantenWinkelGrad, himmelsrichtung } from "@core/lib/polygonKante";
import { abstandsStreifen } from "@core/lib/massing/baurecht";
import { hauptkoerperDach, abstandsHoehenJeKante, GIEBEL_ANRECHNUNG, dachZuschlagAnteil } from "@core/lib/massing/hauptdach.js"; // 108-11: main body with the roof of the building model
import { useModellDach, modellDachAus } from "@designer/lib/useModellDach.js"; // 108-11: roof form/slope of the BimModel record, live
// 108-08 (D-EFH-09, finding 12): drawing field, px <-> site metres, start position and stored position of the body, write rule
import { siteAusParzelle, pxZuSite, siteZuPx, baukoerperLageSite, startLageSite, lageAusPoly, lageGeaendert, massingSchreibPatch, echoSchluessel, echoMerken, echoPruefen } from "@core/lib/massing/lage.js";
import { snapKette, grenzSnap, abstandSnap, rasterSnap } from "@core/lib/snapKette";
import LehrlingPalette from "@designer/components/LehrlingPalette";
import { leererStack, merke, zurueck, vor } from "@core/lib/undoStack";
import { editorKuerzel } from "@designer/lib/zeichnenModell.js";
import { EN as EN_ZEICHNEN } from "@core/lib/i18nTeile/zeichnen-agent.js";
import { useNavigate } from "react-router-dom";
import { ScaleBar } from "@designer/components/BimPlan2D";
import { MASSING_MASSSTAEBE, autoMassstab, detailgradFuer, roemisch, weGruppen, labelKollision, weLabelText, weLabelZeilen } from "@core/lib/plan/massstab.js";
// 75-06 Task 3/5 (MS-06): convex hull approximates the parcel union for the
// Grundstueck level; containment geometry for the envelope checks.
import { konvexeHuelle, flaecheAusserhalb, istKonvex, clipSutherlandHodgman, laengsteKante } from "@core/lib/polygonInnen";
// 75-06 Task 6 (D-P75-05): ONE north angle — layer wins when set. The layer
// is READ ONLY here (WohnungsWerkstatt owns the writer).
import { useFachlayer } from "@designer/lib/useFachlayer";
import { useElevationGrid } from "@designer/lib/useElevationGrid"; // 108-10: start of the existing ground from the elevation model
import { sandkastenAusHoehenmodell } from "@core/lib/massing/gelaendeEbenen.js";
import { loadBimModel } from "@core/lib/useBimModelSync";
import { WERKSTATT_DEFAULT, einheitenAnreichern, zerlegungsArt } from "@designer/lib/werkstattDefaults";
// 75-13: escape-route paths (red line) come from the SAME solver as the workshop.
import { tesseliere, RETTUNGSWEG_INNEN_NAEHERUNG } from "@designer/lib/tesselierung";
import { belegung3d } from "@designer/lib/belegung3d";
import ZonenTueren from "./ZonenTueren";
import { nordwinkelFuer } from "@designer/lib/nordwinkel";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";
import { baukoerperAbgleich } from "@designer/lib/baukoerperAbgleich";
import { massgeblichQuelleText } from "@designer/lib/grundstuecksFlaeche";
import { EN as EN_EFH_108 } from "@core/lib/i18nTeile/efh-108.js"; // 108-08: lazy part of phase 108 (key figure "außerhalb")

const AussenraumKarte = React.lazy(() => import("@designer/components/AussenraumKarte.jsx")); // Plan 2030 D4
englischErgaenzen(EN_PLAN_2030_D);
englischErgaenzen(EN_ZEICHNEN);
// 75-08 Task 5 (MSB-1): the app's ONE solar formula — the local copy lived
// here since Phase 3 and was removed. Additive exports: presets, plan azimuth
// conversion (geographic = plan + north angle) for shadow and north arrow.
import { sunPosition, SONNEN_PRESETS, planAzimut } from "@designer/lib/sonnenstand";

// 75-16: compact tile (p-2, text-base) for the fixed 280–320 px key-figure column.
/** @param {{icon: any, label: string, value: any, sub?: any, tint?: string, testid?: string, title?: string}} props title = tooltip of the whole tile */
const KPI = ({ icon: Icon, label, value, sub, tint, testid, title = undefined }) => (
  <div className="rounded-lg bg-slate-50 px-2 py-1.5 min-w-0" data-testid={testid} title={title}>
    <div className="flex items-center gap-1.5 text-slate-500 text-[11px] mb-0.5"><Icon className={`w-3 h-3 shrink-0 ${tint}`} /> <span className="truncate" title={label}>{label}</span></div>
    <div className="text-base font-bold text-slate-800 leading-tight break-words">{value}</div>
    {sub && <div className="text-[10px] leading-snug text-slate-400">{sub}</div>}
  </div>
);

const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

// 75-08 Task 5 I: ONE referentially-stable empty list. Without it a bare `[]`
// at a render site is a NEW reference every render → MassingView3D would
// rebuild the setbacks/neighbours meshes on every drag frame (silent rebuild
// storm under render-on-demand). NOT Object.freeze: a frozen array is typed
// `readonly any[]`, which would NOT satisfy MassingView3D's `nachbarn: any[]`
// prop (3 new tsc errors). Stability here comes from module identity — the
// list is never reassigned or mutated — not from immutability.
const KEINE = [];

englischErgaenzen(EN_EFH_108); // 108-08: lazy i18n part of phase 108
englischErgaenzen(EN_DATEN_SYNC); // fix/projekt-daten-sync: comparison with the blocks of the site planning

// Massing studio: drag the footprint on the site, tune storeys,
// see GRZ/GFZ/BGF and the shadow update live, plus a 3D massing preview.
// `parcel` (optional): site_parcel aus der Baufeld-Planung (Canvas-Pixel) —
// wird als gestrichelte blaue read-only Referenzlinie im 2D-Plan gezeigt.
// 75-06 Task 3 (MSB-3): `baufelder` (designated_areas), `grundstueck`
// ({ flurstuecke }) and `nordwinkel` (degrees) arrive additively — every
// default keeps an existing caller rendering exactly as before.
// `onBaufeldChange`/`onGrundstueckChange` receive canvas-px polygons back.
// 108-08 (D-EFH-09): `buildings` (BuildingComplex.buildings[], canvas px + metre mirror) is the fallback source of the start
// position after the footprint area of `baufelder`; default empty, existing callers render as before.
// 108-12 (finding 15a): `wohnungsmix` (BuildingComplex.unit_types), `stellplatzPlanung` (BuildingComplex.parking) and `kennzahlenHand`
// ({wohneinheiten, stellplaetze} typed in by hand, BuildingComplex.kennzahlen_hand) feed the dwelling and parking figures;
// `onKennzahlenHandChange` receives the new hand values (null = automatic). All default to null: existing callers render as before.
export default function MassingStudio({
  lat = 50.1,
  projectName = "",
  parcel = null,
  baufelder = [],
  grundstueck = null,
  nordwinkel = 0,
  onBaufeldChange = null,
  onGrundstueckChange = null,
  verlauf = null, // 115-05d: the page's history of the site data ({rueckgaengig, wiederholen, kannZurueck, kannVor, nummern})
  onNordwinkelChange = null,
  buildings = KEINE,
  wohnungsmix = null,
  stellplatzPlanung = null,
  kennzahlenHand = null,
  onKennzahlenHandChange = null,
  // fix/projekt-daten-sync: authoritative plot area {m2, quelle, dokument, seite} (massgeblicheFlaeche) — wins over parcels/polygon
  grundstueckMassgeblich = null,
}) {
  // --- Gemeinsamer Store (eine Quelle der Wahrheit) ---
  const store = useBuildingProgram();
  const { project } = useProject();
  const { t, lang } = useI18n();

  // --- Freier Polygon-Footprint (Gestaltungsfreiheit) ------------------------
  // Der Store hält das Polygon ZENTRIERT um den Ursprung ({x,z}); lokal liegt es
  // in Grundstücks-Koordinaten ({x,y}, Meter). Rechteck ist nur der Startfall —
  // Ecken sind frei ziehbar, auf Kantenmitten lassen sich neue Ecken einfügen.
  const polyBBox = (pts) => {
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  const fromStore = (fp, center) =>
    (fp && fp.length >= 3 ? fp : rectFootprint(40, 26)).map((p) => ({ x: +(center.x + p.x).toFixed(2), y: +(center.y + p.z).toFixed(2) }));
  const toStore = (pts) => {
    const b = polyBBox(pts); const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    return pts.map((p) => ({ x: +(p.x - cx).toFixed(2), z: +(p.y - cy).toFixed(2) }));
  };
  const shoelace = (pts) => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + (p.x * q.y - q.x * p.y); }, 0) / 2);

  // 108-08 (finding 12): display value only — the studio never writes it (massingSchreibPatch writes storeys only from the slider)
  const initFloors = store.storeys || 6;
  // 72-01 A-4 (Befund N-04): one parcel source — the drawing field is the bbox of the site_parcel of the site planning (metres);
  // without a parcel 70 × 50 m [ASSUMED] tool size, marked as an assumption in the key figures.
  // 108-08: the rule lives in @core/lib/massing/lage.js (siteAusParzelle, unchanged numbers).
  const site = useMemo(() => siteAusParzelle(parcel), [parcel]);
  // 108-08 (D-EFH-09): where the site planning puts the body (footprint area, else first block, else parcel centre; without parcel
  // the stand-in centre (35, 25) m as before) — origin of footprintM in site metres. The stored position (store.footprintLageM) wins.
  const footprintFlaechePx = useMemo(() => {
    const f = (Array.isArray(baufelder) ? baufelder : []).find((a) => a?.type === "footprint" && Array.isArray(a?.points) && a.points.length >= 3);
    return f ? f.points : null;
  }, [baufelder]);
  const planLage = useMemo(() => baukoerperLageSite({ footprintFlaechePx, buildings, parcel }), [footprintFlaechePx, buildings, parcel]);
  const startLage = () => startLageSite({ footprintLageM: store.footprintLageM, footprintFlaechePx, buildings, parcel });
  // 108-08: the polygon set automatically (first render, load, change of another tab or device). It is never written back — only a
  // change by the person is (finding 12: opening the studio wrote footprintM and storeys).
  // A set, not one reference: React StrictMode runs initialisers and updaters twice in development, both results must count as automatic.
  // Identity marks ONLY the polygon object the placement produced: undo/redo and the undo snapshots always work on copies (108-08
  // review: a snapshot that was the automatic object itself made Ctrl+Z to the opened state count as automatic, so it was not saved).
  const autoPolys = useRef(/** @type {WeakSet<object>} */ (new WeakSet()));
  // 108-08 review: the last automatic placement - its position (m, lageAusPoly) and the stored footprintLageM at that moment. A body
  // back at that place writes the record value of that moment (massingSchreibPatch `auto`), so Esc, a drag back or undo to the
  // opened state leave an old record without the field.
  const autoStandRef = useRef(/** @type {{lage: {x:number,z:number}|null, gespeichert: {x:number,z:number}|null}|null} */ (null));
  /** @param {Array<{x:number,y:number}>} p @returns {Array<{x:number,y:number}>} */
  const alsAuto = (p) => {
    autoPolys.current.add(p);
    autoStandRef.current = { lage: lageAusPoly(p, parcel), gespeichert: store.footprintLageM ?? null };
    return p;
  };
  const [poly, setPoly] = useState(() => alsAuto(fromStore(store.footprintM, startLage())));
  const [floors, setFloors] = useState(initFloors);
  const [floorH, setFloorH] = useState(store.storeyHeight || 3.2);
  const [month, setMonth] = useState(6);
  const [hour, setHour] = useState(15);
  // 75-08 Task 5 B: explicit day-of-year override for the sun presets
  // (21.03./21.06./21.12.) — UI state only, no store field. null = the month
  // approximation path (byte-identical to before, sunPosition pinned tests).
  const [tagImJahr, setTagImJahr] = useState(null);
  const [showShadow, setShowShadow] = useState(true);
  // PLAN-10X V6: length (and a non-right inner angle) on every edge of the body, live while drawing; UI state only
  const [showKantenMasse, setShowKantenMasse] = useState(true);
  // PLAN-10X V7: facade table only computed while it is open (neighbours × 15-min steps × 3 days, not on every drag frame)
  const [besonnungOffen, setBesonnungOffen] = useState(false);
  const [aussenOffen, setAussenOffen] = useState(false); // Plan 2030 D4
  const [aussenKarte, setAussenKarte] = useState(/** @type {{zelle: number, zellen: Array<{x: number, y: number, k: number}>, farben: string[]}|null} */ (null));

  // --- Abstandsflächen (LBO): Tiefe = Faktor x H, mindestens Mindesttiefe ----
  const [abstandFaktor, setAbstandFaktor] = useState(0.4); // 0,4 H (z.B. BayBO) … 1,0 H
  const [abstandMin, setAbstandMin] = useState(3);         // Mindesttiefe in m
  const [showAbstand, setShowAbstand] = useState(true);

  // --- Viewport: 2D-Plan oder großes 3D — beide auf demselben Polygon-State --
  const [viewMode, setViewMode] = useState("2d");

  // 75-06 Task 3 (MSB-3): which of the three site levels is editable —
  // UI state only (like the working scale, D-P75-D), NOT a store or layer
  // field. "baukoerper" = the existing behaviour. (The derived polygons below
  // live AFTER the baufeld/grundstueck memos — JS TDZ.)
  const [ebene, setEbene] = useState("baukoerper");
  // 86-07: centre-line tool ("Achse zeichnen") — the axis lives in the building programme
  // (store.achseM, footprint-centred metres, persisted by useBimModelSync); locally it is kept in
  // SITE metres like `poly`, so moving the footprint does not drag the axis along.
  const [achsModus, setAchsModus] = useState(false);
  const [entwurf, setEntwurf] = useState(/** @type {Array<{x:number,y:number}>} */ ([]));

  // 75-06 Task 6 (D-P75-05): grid reference — "nord" is today's behaviour
  // (axis-parallel 10-m grid), "grundstueck" rotates the GRID GROUP ONLY to
  // the longest parcel/plot edge. UI state, no store field.
  const [rasterBezug, setRasterBezug] = useState("nord");

  // 75-05 (MS-05): working scale = level of detail, NOT zoom. UI state only (no store field):
  // it changes nothing in the model. Auto from the site diagonal until the user picks one.
  const [massstab, setMassstab] = useState(/** @returns {number} */ () => autoMassstab(Math.hypot(site.w, site.d)));
  const massstabManuell = useRef(false);
  useEffect(() => {
    if (!massstabManuell.current) setMassstab((m) => { const a = autoMassstab(Math.hypot(site.w, site.d)); return MASSING_MASSSTAEBE.includes(a) ? a : (a === 1000 ? 500 : m); });
  }, [site.w, site.d]);
  const lod = detailgradFuer(massstab); // 107-12: the one level-of-detail function (same flags as lodFuer at 1:500 / 1:200)
  const navigate = useNavigate();

  // --- OSM-Nachbargebäude (read-only Kontext im 2D-Plan) ---------------------
  const [showNeighbors, setShowNeighbors] = useState(true);
  const { buildings: osmBuildings } = useOsmBuildings(project?.location, 300);
  const neighbors = useMemo(() => (osmBuildings || []).slice(0, 80), [osmBuildings]);

  // --- Baufeld (site_parcel) → Site-Koordinaten (Meter) ----------------------
  // 72-01 A-4: site.w/site.d SIND die Parzellen-Bbox — die blaue Referenzlinie
  // fällt daher mit dem Grundstücksrand zusammen (eine Quelle, eine Wahrheit).
  const parcelPts = useMemo(() => {
    const pts = parcel?.points;
    if (!Array.isArray(pts) || pts.length < 3) return null;
    const mpp = metersPerPixel(parcel);
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    return pts.map((p) => ({ x: site.w / 2 + (p.x - cx) * mpp, y: site.d / 2 + (p.y - cy) * mpp }));
  }, [parcel, site.w, site.d]);

  // 75-06 Task 3 (MSB-3): canvas-px <-> site-metre conversions. ONE common
  // reference: the PARCEL centroid maps to the site centre (site.w/2, site.d/2)
  // — the same convention parcelPts uses for the parcel itself, so
  // envelope/parcel levels keep their true OFFSET inside the drawing field.
  // (Referencing each polygon's own centroid instead would silently centre
  // every level — an off-centre envelope would look "inside" forever.)
  // 108-08: the conversions moved to @core/lib/massing/lage.js (same reference: parcel vertex mean, without parcel 600/400 px).
  const mppPx = site.mpp;
  /** Canvas px {x,y} -> site metres {x,y} (parcel-centroid reference). @param {any} pts */
  const pxZuSiteM = (pts) => pxZuSite(pts, site);
  /** Site metres {x,y} -> canvas px {x,y}, rounded like the drawing tools. @param {any} pts */
  const siteMzuPx = (pts) => siteZuPx(pts, site);

  // Baufeld (MSB-3): the FIRST designated_areas polygon with type "baufeld" is
  // the check reference. Several envelopes are drawn, but only the first is
  // used for containment/snap — a documented limit (75-06 Task 3).
  const baufeldPolyPx = useMemo(() => {
    const liste = Array.isArray(baufelder) ? baufelder : [];
    const bf = liste.find((a) => a?.type === "baufeld" && Array.isArray(a?.points) && a.points.length >= 3);
    return bf || null;
  }, [baufelder]);
  const baufeldPts = useMemo(() => (baufeldPolyPx ? pxZuSiteM(baufeldPolyPx.points) : null), [baufeldPolyPx, site.w, site.d, mppPx]);
  const baufeldBekannt = Array.isArray(baufeldPts) && baufeldPts.length >= 3;

  // Grundstueck (MS-06): each parcel (Flurstueck) drawn individually; for area
  // and containment the CONVEX HULL of all parcel points approximates the union
  // ([ASSUMED] — a true polygon union needs a boolean library = new dependency).
  const flurstuecke = useMemo(() => (Array.isArray(grundstueck?.flurstuecke) ? grundstueck.flurstuecke : []), [grundstueck]);
  const grundstueckPolygons = useMemo(
    () => flurstuecke.map((f) => pxZuSiteM(f?.polygon)).filter((p) => Array.isArray(p)),
    [flurstuecke, site.w, site.d, mppPx]
  );
  const grundstueckHuellePx = useMemo(() => {
    const alle = flurstuecke.flatMap((f) => (Array.isArray(f?.polygon) ? f.polygon : []));
    return alle.length >= 3 ? konvexeHuelle(alle) : null;
  }, [flurstuecke]);
  const grundstueckPts = useMemo(() => (grundstueckHuellePx ? pxZuSiteM(grundstueckHuellePx) : null), [grundstueckHuellePx, site.w, site.d, mppPx]);

  // The level polygons in site metres. grundstueck level: the SINGLE parcel is
  // editable as itself (editing the hull of a concave parcel would silently
  // rewrite the parcel); with several parcels the hull is display-only
  // (documented limit, 75-06 SUMMARY).
  const grundstueckEditPts = useMemo(
    () => (flurstuecke.length === 1 ? pxZuSiteM(flurstuecke[0]?.polygon) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flurstuecke, site.w, site.d, mppPx]
  );
  /** @type {{x:number,y:number}[]|null} polygon of the ACTIVE level (site metres) */
  const aktivePoly = ebene === "baukoerper" ? poly : ebene === "baufeld" ? baufeldPts : grundstueckEditPts;
  const aktivEditierbar = Array.isArray(aktivePoly) && aktivePoly.length >= 3;
  // ONE handle render path (75-06 Task 3): edges/corners/midpoints render for
  // the ACTIVE level only — the others are dimmed and pointer-events none.
  // No polygon data on the chosen level → no handles (nothing to edit yet).
  /** @type {{x:number,y:number}[]|null} */
  const griffPoly = aktivEditierbar ? aktivePoly : null;

  // ONE write path per level (75-06 Task 3): the massing body writes the store
  // (unchanged effect below), baufeld/grundstueck write complexData back
  // through the callbacks — site metres to canvas px with the SAME
  // metersPerPixel scale so px↔m round-trips stay clean.
  const setAktivePoly = (next) => {
    if (ebene === "baukoerper") { setPoly(next); return; }
    const pxPts = siteMzuPx(next);
    if (!pxPts) return;
    if (ebene === "baufeld") onBaufeldChange?.(pxPts);
    else onGrundstueckChange?.(pxPts);
  };

  // 75-06 Task 6 (D-P75-05): effective north angle — the workshop layer value
  // wins when SET (0 counts as set), else the project value, else 0. The
  // raumklima/schallschutz layers keep their own northAngle fields untouched
  // in their planners; in the Massing the werkstatt_layer is the layer source
  // (it is the layer that generates the rooms shown here). READ-ONLY.
  const [wtLayer] = useFachlayer(project?.id, "werkstatt_layer", WERKSTATT_DEFAULT, { folgen: true }); // the multi-family card above writes it
  const { winkel: nordWinkel, quelle: nordQuelle } = nordwinkelFuer({ projekt: nordwinkel, layer: wtLayer?.nordwinkel ?? null });

  // Grid rotation from the LONGEST EDGE of the plot (parcels) or, without
  // parcels, the drawn parcel polygon (laengsteKante, 75-06 Task 1). The
  // rotated grid spans the site diagonal around the site centre so no corner
  // stays empty after the turn.
  const laengste = useMemo(() => laengsteKante(grundstueckPts ?? parcelPts), [grundstueckPts, parcelPts]);
  const rasterDrehung = rasterBezug === "grundstueck" && laengste !== null;
  const rasterWinkel = laengste ? laengste.winkelGrad : 0; // degrees against +x, [0,180)
  const rasterDiag = Math.ceil(Math.hypot(site.w, site.d) / 10) * 10; // m
  const rasterStartX = site.w / 2 - rasterDiag / 2; // m
  const rasterStartY = site.d / 2 - rasterDiag / 2; // m

  // Abgeleitete BBox (für Label, Skalier-Griffe, Zonen-Offset)
  const bb = polyBBox(poly);
  const foot = { x: bb.minX, y: bb.minY, w: +(bb.maxX - bb.minX).toFixed(1), d: +(bb.maxY - bb.minY).toFixed(1) };

  // --- Store → Lokalen State synchronisieren (externe Änderungen, z.B. aus Gebäudemodell) ---
  // 108-08: the echo of an own write is recognised by its VALUES (eigenesEchoRef: the last own writes), not by a tick flag — the old
  // flag could swallow the load when that arrived in the same tick, and without a guard a fast edit (arrow keys) was replaced by the
  // echo of the previous step. Several writes are kept: a store render of step n can arrive after step n + 1 was already written. Where a changed shape goes: the stored position (footprintLageM) first; a body the person placed in this session keeps its
  // place; else the position of the site planning (which also follows a parcel or design record that arrives after the studio opened).
  // 108-08 review: an echo consumes its entry (echoPruefen), a foreign state clears the buffer — before, the last 20 own values
  // counted as own forever and a foreign state equal to an earlier own value was ignored (screen and store drifted apart).
  const eigenesEchoRef = useRef(/** @type {string[]} */ ([]));
  const letzterStandRef = useRef(/** @type {string|null} */ (null));
  /**
   * Where the polygon goes after a change of the store, or null when it stays (pure; `cur` = the polygon of this render).
   * @param {Array<{x:number,y:number}>} cur @returns {Array<{x:number,y:number}>|null}
   */
  const abgleichZiel = (cur) => {
    if (!(store.footprintM && store.footprintM.length >= 3)) {
      // no stored outline yet (new project): the stand-in rectangle follows the start position while nobody moved it
      if (!autoPolys.current.has(cur)) return null;
      const next = fromStore(null, startLage());
      return JSON.stringify(next) === JSON.stringify(cur) ? null : next;
    }
    const vonHand = !autoPolys.current.has(cur);
    const gespeichert = store.footprintLageM || null;
    const formGleich = JSON.stringify(toStore(cur)) === JSON.stringify(store.footprintM.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) })));
    const b = polyBBox(cur);
    const mitte = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    let ziel;
    if (gespeichert) {
      if (formGleich && !lageGeaendert(gespeichert, lageAusPoly(cur, parcel))) return null;
      ziel = startLage();
    } else if (vonHand) {
      if (formGleich) return null;
      ziel = mitte;
    } else {
      ziel = planLage;
    }
    const next = fromStore(store.footprintM, ziel);
    return JSON.stringify(next) === JSON.stringify(cur) ? null : next;
  };
  // State is set only when something really changes: a no-op updater per own write counted as a nested update and, after ~25 fast
  // steps (arrow keys), hit React's limit of 50 nested updates ("Maximum update depth exceeded"), which dropped a key press.
  useEffect(() => {
    if (store.storeys !== floors) setFloors(store.storeys);
    const schluessel = echoSchluessel(store.footprintM, store.footprintLageM);
    const echo = echoPruefen(eigenesEchoRef.current, schluessel, letzterStandRef.current);
    eigenesEchoRef.current = echo.puffer;
    letzterStandRef.current = schluessel;
    if (echo.eigen) return; // own write (or own writes still in flight)
    const next = abgleichZiel(poly);
    if (next) setPoly(alsAuto(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.footprintM, store.storeys, store.footprintLageM, planLage.x, planLage.y, site.w, site.d]);

  // 108-11 review: the storey-height slider follows the store (a deep link mounts the studio before the record is loaded — the slider
  // kept the store default 3.0 m while the roofed body, the focus zones and the bars of another source used the loaded 2.90 m). The
  // slider itself writes the store (setAlleGeschosshoehen), so its own echo is a no-op here.
  // 108-12 review: with a storey table whose rows share one height the slider shows THAT height, also when storeyHeight is stale (per-storey
  // edits in the BIM studio do not write storeyHeight) - the slider never shows a value the body is not computed with.
  const reglerSoll = reglerGeschosshoehe({ storeys: floors, storeyHeight: store.storeyHeight, geschosse: store.geschosse, untergeschosse: store.untergeschosse }, floors);
  useEffect(() => {
    const h = reglerSoll;
    if (h > 0) setFloorH((alt) => (Math.abs(alt - h) > 1e-9 ? h : alt));
  }, [reglerSoll]);

  // 86-07: axis frame = footprint bbox centre (the same centring as footprintM).
  const polyMitte = (pts) => { const b = polyBBox(pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };
  const vorherPoly = useRef(poly);

  // --- Lokale Änderungen → Store schreiben (Polygon bleibt Polygon!) ---------
  // 108-08 (finding 12): only a change by the person is written, and only the fields that changed (massingSchreibPatch) — an
  // automatic placement (open, load, another tab) writes nothing; the storey count comes from the slider (setFloorsVonHand).
  useEffect(() => {
    const alt = vorherPoly.current;
    vorherPoly.current = poly;
    if (autoPolys.current.has(poly)) return;
    /** @type {any} */
    const patch = massingSchreibPatch({ footprintM: toStore(poly), footprintLageM: lageAusPoly(poly, parcel) }, store, { form: true }, autoStandRef.current);
    // 86-07: a corner/edge edit moves the bbox centre — shift the stored axis by the opposite
    // amount so it stays where it was drawn. A rigid move of the whole body takes the axis along
    // (pure translation → nothing to do); a reload keeps the site centre (fromStore) → no shift.
    if (Array.isArray(store.achseM) && store.achseM.length >= 2 && alt && alt !== poly) {
      const ca = polyMitte(alt), cn = polyMitte(poly);
      const dx = cn.x - ca.x, dy = cn.y - ca.y;
      const verschoben = alt.length === poly.length && poly.every((p, i) => Math.abs(p.x - alt[i].x - dx) < 1e-6 && Math.abs(p.y - alt[i].y - dy) < 1e-6);
      if (!verschoben && (Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9)) {
        patch.achseM = store.achseM.map((q) => ({ x: +(q.x - dx).toFixed(2), z: +(q.z - dy).toFixed(2) }));
      }
    }
    if (Object.keys(patch).length) {
      // the own writes until their echo arrives (buffer size ECHO_PUFFER_MAX in massing/lage.js, marked as an assumption there)
      eigenesEchoRef.current = echoMerken(eigenesEchoRef.current, patch, store);
      store.set(patch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poly]);
  /** 108-08: the storey slider — the one place the studio writes `storeys` (a change by the person). @param {number} v */
  const setFloorsVonHand = (v) => {
    setFloors(v);
    const patch = massingSchreibPatch({ storeys: v }, store, { geschosse: true });
    if (Object.keys(patch).length) store.set(patch);
  };

  // 86-07: the axis in SITE metres for drawing — the store is the only truth outside the draw
  // mode (no second copy that could drift on load); while drawing, the draft is local.
  const achseGespeichert = Array.isArray(store.achseM) && store.achseM.length >= 2 ? store.achseM : null;
  const achse = useMemo(() => {
    if (achsModus) return entwurf;
    if (!achseGespeichert) return [];
    const c = polyMitte(poly);
    return achseGespeichert.map((p) => ({ x: c.x + p.x, y: c.y + p.z }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [achsModus, entwurf, achseGespeichert, poly]);
  const achseFertig = () => {
    setAchsModus(false);
    if (entwurf.length < 2) return; // nothing drawn: keep the stored axis
    const c = polyMitte(poly);
    store.set({ achseM: entwurf.map((p) => ({ x: +(p.x - c.x).toFixed(2), z: +(p.y - c.y).toFixed(2) })) });
  };

  const CANVAS_W = 560, CANVAS_H = 430, PAD = 26;
  const scale = Math.min((CANVAS_W - 2 * PAD) / site.w, (CANVAS_H - 2 * PAD) / site.d);
  const offX = (CANVAS_W - site.w * scale) / 2;
  const offY = (CANVAS_H - site.d * scale) / 2;
  const mx = (x) => offX + x * scale;
  const my = (y) => offY + y * scale;

  const svgRef = useRef(null);

  // Zoom/Pan über den gemeinsamen Plan-Werkstatt-Viewport (Phase 34, PW-02b) —
  // vorher hatte der Lageplan gar kein Zoom. attachKey: der 2D/3D-Umschalter
  // remountet das <svg>, sonst hinge der Wheel-Listener am alten Element.
  // 75-16: fill mode outside split view — the plan fills the column at a
  // window-high height; the viewBox follows the box aspect (no side bands).
  const fuellen = viewMode !== "split";
  // 95-03: minZoom 0.1 (was 1) — zoom out beyond the plot (the "stuck at 100 %" ticket).
  const vp = usePlanViewport({ svgRef, W: CANVAS_W, H: CANVAS_H, minZoom: 0.1, maxZoom: 8, attachKey: viewMode, fuellen });
  // 75-01 (MS-01): screen pixels → viewBox units. Handles, hit areas, strokes
  // and labels use px() so they measure the same on screen at every zoom.
  const px = vp.px;
  // Hover target ({ art: "ecke"|"mitte"|"kante", idx }) and keyboard focus (corner index).
  const [hover, setHover] = useState(null);
  const [fokus, setFokus] = useState(null);
  // 75-06 Task 3: hover highlights run over the ACTIVE level's edges.
  const hoverKanten = !hover ? [] : hover.art === "kante" ? [hover.idx] : hover.art === "ecke" ? [(hover.idx - 1 + (griffPoly?.length || 0)) % (griffPoly?.length || 1), hover.idx] : [];

  const clampPt = (p) => ({ x: +Math.max(0, Math.min(site.w, p.x)).toFixed(1), y: +Math.max(0, Math.min(site.d, p.y)).toFixed(1) });
  // 98-02: SketchUp-like modelling tools (line → face, push/pull, move/copy with *n and /n, groups).
  const bezugMitte = useMemo(() => { const b = polyBBox(poly); return { x: +((b.minX + b.maxX) / 2).toFixed(2), y: +((b.minY + b.maxY) / 2).toFixed(2) }; }, [poly]);
  const kontext = useKontextmenue(); // 101-07: own right-click menu on the plan
  // 108-10: the existing ground can start from the public elevation model (same 200-m patch as the building studio). ±0,00 = the surveyed
  // level of the ground floor from the building survey (read once, read only), else the highest point under the body. Never from the
  // invented offline heights.
  const { grid: hoehenGrid, offline: hoehenOffline } = useElevationGrid(project?.location, 10, 0.2);
  const [okffNHN, setOkffNHN] = useState(/** @type {number|null} */ (null));
  const [drehungGeo, setDrehungGeo] = useState(/** @type {number|null} */ (null)); // rotation of the georeference, degrees (the elevation model lies north-up)
  useEffect(() => {
    let ab = false;
    setOkffNHN(null); setDrehungGeo(null);
    if (!project?.id) return undefined;
    loadBimModel(project.id).then((r) => {
      const geo = /** @type {any} */ (r)?.bauaufnahme_layer?.georeferenz, v = geo?.okff_eg_nhn;
      if (!ab) { setOkffNHN(v != null && Number.isFinite(Number(v)) ? Number(v) : null); setDrehungGeo(geo?.drehung_grad ?? null); }
    }).catch(() => { /* no record yet: the rule applies */ });
    return () => { ab = true; };
  }, [project?.id]);
  const bestandVorschlag = useMemo(() => (hoehenOffline || !hoehenGrid?.length ? null
    : sandkastenAusHoehenmodell({ feld: site, demGrid: hoehenGrid, patch_m: 200, umrissSite: poly, okffNHN_m: okffNHN, drehung_grad: drehungGeo })), [hoehenOffline, hoehenGrid, site, poly, okffNHN, drehungGeo]);
  const modell = useModellierer({ projectId: project?.id || null, geschossHoehe: floorH, flaeche: { w: site.w, d: site.d }, bezug: bezugMitte, bestandVorschlag, tasten: false }); // 115-05d: Strg+Z / Strg+Y in one order here (schritt)
  /** Pointer event → site metres (same transform as the axis tool), not clamped: bodies may sit anywhere. */
  const zuSite = (e) => {
    const svg = svgRef.current, ctm = svg?.getScreenCTM?.();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const u = pt.matrixTransform(ctm.inverse());
    return { x: (u.x - offX) / scale, y: (u.y - offY) / scale };
  };

  // Client-Pixel-Delta → Meter. Der alte Code teilte nur durch `scale` und
  // ignorierte gerenderte Breite (w-full!) und Zoom — der Griff lief dem
  // Cursor davon bzw. hinterher. Faktor: px → viewBox-Einheiten → Meter.
  const deltaToMeters = (dxPx, dyPx) => {
    // 75-16: vp.px(1) = viewBox units per screen px (fill-mode aware; outside
    // fill mode identical to the old CANVAS_W / zoom / renderedW).
    const f = vp.px(1) / scale;
    return { dxm: dxPx * f, dym: dyPx * f };
  };

  // 75-02 (MS-02): φ-Magnet. Only for axis-parallel rectangles (free polygons
  // stay free — the KPI then says "Bbox-Näherung"). Alt bypasses. The moved
  // side snaps so the bbox reaches other·φ or other/φ when within ±3 %.
  const [phiLinie, setPhiLinie] = useState(null); // { achse: "w"|"d", wert: m } while snapped
  const EPS = 1e-6;
  const phiMagnet = (next, start, alt) => {
    if (alt || !istAchsparallelesRechteck(next)) { setPhiLinie(null); return next; }
    const b0 = polyBBox(start);
    let out = next;
    let linie = null;
    for (const achse of /** @type {("w"|"d")[]} */ (["w", "d"])) {
      const b = polyBBox(out);
      const ist = achse === "w" ? b.maxX - b.minX : b.maxY - b.minY;
      const war = achse === "w" ? b0.maxX - b0.minX : b0.maxY - b0.minY;
      if (Math.abs(ist - war) < EPS) continue; // this dimension did not change
      const ziel = phiSnap({ w: b.maxX - b.minX, d: b.maxY - b.minY }, achse);
      if (ziel === null) continue;
      if (achse === "w") {
        const maxBewegt = Math.abs(b.maxX - b0.maxX) > EPS; // which side did the user move?
        const neu = maxBewegt ? b.minX + ziel : b.maxX - ziel;
        out = out.map((p) => (Math.abs(p.x - (maxBewegt ? b.maxX : b.minX)) < EPS ? { ...p, x: +neu.toFixed(2) } : p));
        linie = { achse, wert: neu };
      } else {
        const maxBewegt = Math.abs(b.maxY - b0.maxY) > EPS;
        const neu = maxBewegt ? b.minY + ziel : b.maxY - ziel;
        out = out.map((p) => (Math.abs(p.y - (maxBewegt ? b.maxY : b.minY)) < EPS ? { ...p, y: +neu.toFixed(2) } : p));
        linie = { achse, wert: neu };
      }
    }
    setPhiLinie(linie);
    return out;
  };

  // 75-03 (MS-03): edge drag state — shown as measure text and, from 75-04, in the palette.
  // { art:"kante", idx, d (m, + = outward), ziel, laenge (m), quer (m), richtung N/O/S/W }
  const [dragInfo, setDragInfo] = useState(null);
  const dragStartRef = useRef(null);       // polygon at pointerdown (Esc restores it)
  const [tabEingabe, setTabEingabe] = useState(null); // { idx, wert } while the Tab input is open
  const clampRaw = (p) => ({ x: +Math.max(0, Math.min(site.w, p.x)).toFixed(2), y: +Math.max(0, Math.min(site.d, p.y)).toFixed(2) });
  // Snap chain for an edge: phi -> parcel boundary -> setback depth -> 0.5 m grid (first hit wins).
  // 75-06 Task 3: the phi/grenze/abstand targets belong to the MASSING BODY
  // (setback law judges the building, not the parcel or the envelope) — when
  // another level is being edited only the 0.5 m grid remains.
  const kantenZiele = (start, idx, n) => {
    const a = start[idx], b = start[(idx + 1) % start.length];
    const mitte = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // 108-11: with a roof the edge's own wall height (eaves / gable side)
    const tiefe = Math.max(abstandMin, abstandFaktor * (abstandHoehen?.[idx]?.hoehe_m ?? height));
    const raster = Object.assign((dd) => rasterSnap(dd, 0.5), { zielName: "raster" });
    if (ebene !== "baukoerper") return [raster];
    const phi = Object.assign((dd) => {
      if (!istAchsparallelesRechteck(start)) return null;
      const bx = polyBBox(verschiebeKante(start, idx, dd));
      const achse = Math.abs(n.nx) > Math.abs(n.ny) ? "w" : "d";
      const ist = achse === "w" ? bx.maxX - bx.minX : bx.maxY - bx.minY;
      const ziel = phiSnap({ w: bx.maxX - bx.minX, d: bx.maxY - bx.minY }, achse);
      return ziel === null ? null : +(dd + (ziel - ist)).toFixed(2);
    }, { zielName: "phi" });
    // MSB-4 (75-06 Task 4): the envelope is the TIGHTER boundary — who knows it
    // wants to snap there, not at the parcel border. Chain order: phi → baufeld
    // → grenze → abstand → raster.
    const baufeld = Object.assign((dd) => (baufeldBekannt ? grenzSnap(mitte, n, dd, baufeldPts) : null), { zielName: "baufeld" });
    const grenze = Object.assign((dd) => (boundaryKnown ? grenzSnap(mitte, n, dd, parcelPts) : null), { zielName: "grenze" });
    const abstand = Object.assign((dd) => (boundaryKnown ? abstandSnap(mitte, n, dd, parcelPts, tiefe) : null), { zielName: "abstand" });
    return [phi, baufeld, grenze, abstand, raster];
  };
  const kanteAnwenden = (start, idx, dd) => {
    const next = verschiebeKante(start, idx, dd).map(clampRaw);
    const n = kantenNormale(start, idx);
    const bx = polyBBox(next);
    const quer = Math.abs(n.nx) > Math.abs(n.ny) ? bx.maxX - bx.minX : bx.maxY - bx.minY;
    setAktivePoly(next);
    setDragInfo({ art: "kante", idx, d: dd, ziel: null, laenge: kantenLaenge(next, idx), quer, richtung: himmelsrichtung(n) });
    return next;
  };

  // Drag über den gemeinsamen Hook (Pointer-Capture, rAF, pointercancel).
  const { startDrag, cancelDrag, isDragging } = useSvgDrag({
    onDrag: (d, e, { dx, dy }) => {
      const { dxm, dym } = deltaToMeters(dx, dy);
      const start = d.poly;
      if (d.mode === "edge") {
        // 75-03: push/pull the side along its outward normal, snap chain, Alt = free.
        const n = kantenNormale(start, d.idx);
        const dRoh = projektionAufNormale({ x: dxm, y: dym }, n);
        const res = snapKette(dRoh, kantenZiele(start, d.idx, n), { alt: !!e?.altKey });
        kanteAnwenden(start, d.idx, res.d);
        setDragInfo((info) => (info ? { ...info, ziel: res.ziel } : info));
        setPhiLinie(null);
      } else if (d.mode === "vert") {
        const next = start.map((p, k) => (k === d.idx ? clampPt({ x: p.x + dxm, y: p.y + dym }) : p));
        // φ is a massing-body design rule (75-02) — parcel/envelope vertices stay free.
        setAktivePoly(ebene === "baukoerper" ? phiMagnet(next, start, e?.altKey) : next);
      } else if (d.mode === "move") {
        // Move the whole polygon, keep its bbox inside the drawing field.
        // MSB-4 (75-06 Task 4): the hard bbox clamp stays the LAST STOP of the
        // drawing area — the boundary itself is handled by the snap chain, and
        // the moved body additionally MAGNETS onto an envelope edge when the
        // shifted bbox comes within FANG_M of it (per axis; Alt releases like
        // everywhere else).
        const b0 = polyBBox(start);
        let ox = Math.max(-b0.minX, Math.min(site.w - b0.maxX, dxm));
        let oy = Math.max(-b0.minY, Math.min(site.d - b0.maxY, dym));
        if (ebene === "baukoerper" && baufeldBekannt && !e?.altKey) {
          const FANG_M = 0.5; // capture distance in metres, same as the snap chain
          // Candidate positions of the moved bbox edges (site metres).
          const kanten = { x: [b0.minX + ox, b0.maxX + ox], y: [b0.minY + oy, b0.maxY + oy] };
          // Envelope edge lines: axis-parallel candidates only (orthogonal plans
          // per the user drawing rule); each within FANG_M pulls the body onto it.
          const bfB = polyBBox(baufeldPts);
          const achsen = { x: [bfB.minX, bfB.maxX], y: [bfB.minY, bfB.maxY] };
          for (const achse of /** @type {("x"|"y")[]} */ (["x", "y"])) {
            for (const ziel of achsen[achse]) {
              let best = null;
              for (const k of kanten[achse]) {
                const dist = Math.abs(k - ziel);
                if (dist <= FANG_M && (best === null || dist < best.dist)) best = { dist, delta: ziel - k };
              }
              if (best) {
                if (achse === "x") ox = Math.max(-b0.minX, Math.min(site.w - b0.maxX, ox + best.delta));
                else oy = Math.max(-b0.minY, Math.min(site.d - b0.maxY, oy + best.delta));
              }
            }
          }
        }
        setAktivePoly(start.map((p) => ({ x: +(p.x + ox).toFixed(1), y: +(p.y + oy).toFixed(1) })));
      } else if (d.mode === "se" || d.mode === "nw") {
        // Scale around the opposite bbox corner (shape preserved) — massing-body
        // only: the bbox handles belong to the body, never to parcel/envelope.
        const b0 = polyBBox(start);
        const w0 = b0.maxX - b0.minX || 1, d0 = b0.maxY - b0.minY || 1;
        const fx = d.mode === "se" ? Math.max(5, w0 + dxm) / w0 : Math.max(5, w0 - dxm) / w0;
        const fy = d.mode === "se" ? Math.max(5, d0 + dym) / d0 : Math.max(5, d0 - dym) / d0;
        const fixX = d.mode === "se" ? b0.minX : b0.maxX; // fix point
        const fixY = d.mode === "se" ? b0.minY : b0.maxY;
        const next = start.map((p) => clampPt({ x: fixX + (p.x - fixX) * fx, y: fixY + (p.y - fixY) * fy }));
        setAktivePoly(ebene === "baukoerper" ? phiMagnet(next, start, e?.altKey) : next);
      }
    },
    onDragEnd: () => { setPhiLinie(null); setDragInfo(null); merkeDragEnde(); },
    // A drag below the 10-px tap tolerance still runs onDrag (rAF flushes) but ends as a tap —
    // transient drag state must be cleared on both paths (MSB-7).
    onTap: () => { setPhiLinie(null); setDragInfo(null); merkeDragEnde(); },
  });
  // Keyboard during a drag: Alt alone would focus the browser menu bar on keyup (Windows) —
  // swallow it; Esc restores the polygon from pointerdown; Tab opens the number input (75-03).
  const dragInfoRef = useRef(null);
  dragInfoRef.current = dragInfo;
  useEffect(() => {
    const onKey = (e) => {
      // Ctrl+Z / Ctrl+Y (also Ctrl+Shift+Z): not while typing in a field, not during a drag.
      const inFeld = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "");
      if (!inFeld && !isDragging()) {
        const kuerzel = editorKuerzel(e);
        // An empty polygon history must not swallow the key: the modeller's own undo listens too.
        // 115-05d: body outline and site data (plot, envelope) in ONE order — the newer step goes first (schrittRef)
        if (kuerzel === "undo" && schrittRef.current("zurueck")) { e.preventDefault(); return; }
        if (kuerzel === "redo" && schrittRef.current("vor")) { e.preventDefault(); return; }
      }
      if (!isDragging()) return;
      if (e.key === "Alt") { e.preventDefault(); return; }
      if (e.key === "Escape") {
        e.preventDefault();
        // 75-06 Task 3: Esc restores the ACTIVE level's polygon from pointerdown.
        if (dragStartRef.current) setAktivePoly(dragStartRef.current);
        cancelDrag();
      } else if (e.key === "Tab" && dragInfoRef.current?.art === "kante") {
        e.preventDefault();
        const info = dragInfoRef.current;
        cancelDrag();
        setTabEingabe({ idx: info.idx, wert: +info.d.toFixed(2) });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Tab input: Enter applies the exact displacement (no snap) to the polygon from pointerdown.
  const tabBestaetigen = () => {
    if (!tabEingabe || !dragStartRef.current) { setTabEingabe(null); return; }
    const wert = Number(tabEingabe.wert);
    if (Number.isFinite(wert)) { merkePoly(dragStartRef.current); kanteAnwenden(dragStartRef.current, tabEingabe.idx, wert); }
    setDragInfo(null);
    setTabEingabe(null);
  };
  const tabAbbrechen = () => {
    // 75-06 Task 3: restores the active level (Esc path of the Tab input).
    if (dragStartRef.current) setAktivePoly(dragStartRef.current);
    setDragInfo(null);
    setTabEingabe(null);
  };

  // Undo/redo over polygon snapshots (MSB-11, quick task 260921). Snapshots are taken BEFORE a
  // change; a drag is remembered at its end only if it changed something.
  const undoRef = useRef(leererStack());
  const polyNow = useRef(poly);
  polyNow.current = poly;
  const [undoStand, setUndoStand] = useState({ p: 0, f: 0 });
  const undoSync = () => setUndoStand({ p: undoRef.current.past.length, f: undoRef.current.future.length });
  // 108-08 review: snapshots are copies and a restored snapshot is a fresh copy — undo/redo is a change by the person and must be
  // written (a reference to the automatically placed polygon was skipped by the write effect).
  /** @param {Array<{x:number,y:number}>} pts @returns {Array<{x:number,y:number}>} */
  const kopie = (pts) => pts.map((p) => ({ ...p }));
  // 115-05d (C-4): every stored outline carries the page-wide step number, so this stack and the page's history of the site data
  // (plot, envelope, blocks) are undone in the order the steps were made
  const polyNrRef = useRef({ past: /** @type {number[]} */ ([]), future: /** @type {number[]} */ ([]) });
  const merkePoly = (snap) => {
    const vorher = undoRef.current.past;
    undoRef.current = merke(undoRef.current, kopie(snap));
    if (undoRef.current.past !== vorher) polyNrRef.current = { past: [...polyNrRef.current.past, naechsteNr()].slice(-undoRef.current.past.length), future: [] };
    undoSync();
  };
  const undo = () => {
    const r = zurueck(undoRef.current, polyNow.current); if (!r) return;
    undoRef.current = r.stack; setPoly(kopie(r.snapshot));
    const n = polyNrRef.current; polyNrRef.current = { past: n.past.slice(0, -1), future: [...n.future, n.past[n.past.length - 1]] };
    undoSync();
  };
  // F1 (102): a project switch starts a fresh history (no undo into the previous project's outline).
  useEffect(() => { undoRef.current = leererStack(); polyNrRef.current = { past: [], future: [] }; undoSync(); }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const redo = () => {
    const r = vor(undoRef.current, polyNow.current); if (!r) return;
    undoRef.current = r.stack; setPoly(kopie(r.snapshot));
    const n = polyNrRef.current; polyNrRef.current = { past: [...n.past, n.future[n.future.length - 1]], future: n.future.slice(0, -1) };
    undoSync();
  };
  // 115-05d: a drag of the plot or the envelope is NOT an outline of the body — before, its start polygon went into this stack and
  // Strg+Z replaced the body by the old plot outline. Those levels are recorded by the page's history (it observes the site data).
  const ebeneRef = useRef(ebene);
  ebeneRef.current = ebene;
  const merkeDragEnde = () => {
    if (ebeneRef.current !== "baukoerper") return;
    const start = dragStartRef.current;
    if (start && JSON.stringify(start) !== JSON.stringify(polyNow.current)) merkePoly(start);
  };
  const verlaufRef = useRef(verlauf);
  verlaufRef.current = verlauf;
  /** One step back or forward: the newest one of body outline, site data and modelled bodies. @returns {boolean} false when neither has a step */
  const schritt = (/** @type {"zurueck"|"vor"} */ richtung) => {
    const n = polyNrRef.current, seite = verlaufRef.current?.nummern?.() || {};
    const wahl = neuesterVerlauf([{ name: "koerper", zurueckNr: n.past[n.past.length - 1] ?? null, vorNr: n.future[n.future.length - 1] ?? null }, { name: "seite", ...seite },
      { name: "modell", ...modell.verlaufNummern() }], richtung);
    if (wahl === "modell") { if (richtung === "vor") modell.redo(); else modell.undo(); return true; }
    if (wahl === "koerper") { if (richtung === "vor") redo(); else undo(); return true; }
    if (wahl === "seite") { if (richtung === "vor") verlaufRef.current.wiederholen(); else verlaufRef.current.rueckgaengig(); return true; }
    return false;
  };
  const schrittRef = useRef(schritt);
  schrittRef.current = schritt;

  const onDown = (mode, idx) => (e) => {
    if (e.button !== 0) return; // Mitteltaste gehört dem Pan
    // 75-06 Task 3: drags always start from the ACTIVE level's polygon.
    const quelle = griffPoly || [];
    dragStartRef.current = quelle.map((p) => ({ ...p }));
    startDrag(e, { mode, idx, poly: quelle.map((p) => ({ ...p })) });
  };

  // 75-04 (MS-04): Lehrling-Palette — pointer position and the polygon bbox in container px.
  const containerRef = useRef(null);
  const polyRef = useRef(null);
  const [cursorPx, setCursorPx] = useState(null);
  const [meideBox, setMeideBox] = useState(null);
  const [viewportPx, setViewportPx] = useState(null);
  const onContainerMove = (e) => {
    const c = containerRef.current?.getBoundingClientRect();
    if (!c) return;
    setCursorPx({ x: e.clientX - c.left, y: e.clientY - c.top });
    setViewportPx({ w: c.width, h: c.height });
    const pb = polyRef.current?.getBoundingClientRect();
    setMeideBox(pb ? { x0: pb.left - c.left, y0: pb.top - c.top, x1: pb.right - c.left, y1: pb.bottom - c.top } : null);
  };
  const fmt2 = (v) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt1 = (v) => Number(v).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // 75-06 Task 3: hover/insert/delete work on the ACTIVE level's polygon.
  const griff = () => griffPoly || [];
  const innenwinkel = (i) => {
    const g = griff();
    const p = g[i], a = g[(i - 1 + g.length) % g.length], b = g[(i + 1) % g.length];
    if (!p || !a || !b) return null;
    const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / ((Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)) || 1);
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };
  const einfuegen = (i) => {
    const g = griff();
    const a = g[i], b = g[(i + 1) % g.length];
    if (!a || !b) return;
    const mid = { x: +((a.x + b.x) / 2).toFixed(1), y: +((a.y + b.y) / 2).toFixed(1) };
    setHover(null);
    // Undo covers the massing body only (documented limit, UNDO-01 is its own line).
    if (ebene === "baukoerper") merkePoly(poly);
    setAktivePoly([...g.slice(0, i + 1), mid, ...g.slice(i + 1)]);
  };
  const zielText = (z) => ({ phi: "φ", baufeld: t("Baufeldgrenze"), grenze: t("Grenze"), abstand: t("Abstandsfläche"), raster: t("Raster 0,5 m") }[z] || t("frei"));
  // Content per target — never more than four lines (Blatt 04). Called right before render,
  // after footArea/proportion exist (they are declared further down).
  const paletteZeilenBerechnen = () => {
    if (dragInfo?.art === "kante") {
      const nordSued = dragInfo.richtung === "N" || dragInfo.richtung === "S";
      return [
        { text: `${dragInfo.richtung}-${t("Kante")} · ${dragInfo.d >= 0 ? "+" : "−"}${fmt2(Math.abs(dragInfo.d))} m · ${nordSued ? t("Tiefe") : t("Breite")} ${fmt2(dragInfo.quer)} m` },
        { text: `${t("Einrasten")}: ${zielText(dragInfo.ziel)}`, ton: dragInfo.ziel === "phi" ? "gold" : undefined },
        { text: t("Alt = frei · Tab = Zahl · Esc = zurück"), ton: "muted" },
      ];
    }
    if (hover?.art === "kante") {
      const i = hover.idx;
      const g = griff();
      if (!g[i]) return [];
      const n = kantenNormale(g, i);
      return [
        { text: `${himmelsrichtung(n)}-${t("Kante")} · ${t("Länge")} ${fmt2(kantenLaenge(g, i))} m` },
        { text: t("Ziehen: Seite senkrecht schieben"), ton: "muted" },
      ];
    }
    if (hover?.art === "ecke") {
      const g = griff();
      const p = g[hover.idx];
      if (!p) return [];
      const w = innenwinkel(hover.idx);
      return [
        { text: `${t("Ecke")} ${hover.idx + 1} · ${fmt1(p.x)} / ${fmt1(p.y)} m` },
        { text: `${t("Winkel")} ${w === null ? "—" : Math.round(w)}°` },
        ...(g.length > 3 ? [{ knopf: t("Ecke löschen"), onClick: () => deleteVert(hover.idx) }] : []),
      ];
    }
    if (hover?.art === "mitte") {
      return [{ knopf: t("Ecke einfügen"), onClick: () => einfuegen(hover.idx) }];
    }
    if (hover?.art === "flaeche") {
      // The area/proportion line belongs to the massing body — on the other
      // levels show the level's own polygon area instead (one source: shoelace).
      if (ebene !== "baukoerper") {
        const g = griff();
        return [{ text: `${Math.round(shoelace(g)).toLocaleString("de-DE")} m² · ${ebene === "baufeld" ? t("Baufeld") : t("Grundstück")}` }];
      }
      return [
        { text: `${Math.round(footArea).toLocaleString("de-DE")} m² · ${floors} OG` },
        { text: `${t("Proportion")} ${proportion.status === "offen" ? "—" : proportion.text}`, ton: proportion.status === "gruen" ? "gold" : undefined },
      ];
    }
    return [];
  };
  // Neue Ecke auf Kantenmitte einfügen und sofort ziehen (Gestaltungsfreiheit).
  const onInsertDown = (i) => (e) => {
    if (e.button !== 0) return;
    const g = griff();
    const a = g[i], b = g[(i + 1) % g.length];
    const mid = { x: +((a.x + b.x) / 2).toFixed(1), y: +((a.y + b.y) / 2).toFixed(1) };
    const next = [...g.slice(0, i + 1), mid, ...g.slice(i + 1)];
    if (ebene === "baukoerper") merkePoly(poly); // undo: massing body only
    setAktivePoly(next);
    startDrag(e, { mode: "vert", idx: i + 1, poly: next.map((p) => ({ ...p })) });
  };
  // Doppelklick auf Eckgriff entfernt die Ecke (min. 3 bleiben).
  const deleteVert = (i) => {
    // The removed handle never fires pointerleave — clear hover/focus, or the hover lines index past the end.
    setHover(null);
    setFokus(null);
    const g = griff();
    if (g.length <= 3) return;
    if (ebene === "baukoerper") merkePoly(polyNow.current); // undo: massing body only
    setAktivePoly(g.filter((_, k) => k !== i));
  };
  const onDeleteVert = (i) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    deleteVert(i);
  };
  // Exact corner coordinates in site metres (1 cm). One undo step for the whole polygon.
  const eckenUebernehmen = (/** @type {Array<{x: number, y: number}>} */ naechste) => {
    if (ebene !== "baukoerper" || naechste.length !== poly.length) return;
    merkePoly(polyNow.current);
    setPoly(naechste.map((p) => ({ x: +Number(p.x).toFixed(2), y: +Number(p.y).toFixed(2) })));
  };
  // 75-01: keyboard on a focused corner — arrows 0.10 m, Shift 1.00 m, Delete removes.
  // 75-06 Task 3: moves the ACTIVE level's corner.
  const KEY_STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const onVertKey = (i) => (e) => {
    const dir = KEY_STEP[e.key];
    if (dir) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 0.1; // metres
      if (ebene === "baukoerper") merkePoly(polyNow.current);
      setAktivePoly(griff().map((p, k) => (k === i ? clampPt({ x: p.x + dir[0] * step, y: p.y + dir[1] * step }) : p)));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      deleteVert(i);
    } else if (e.key === "Escape") {
      e.currentTarget.blur();
    }
  };

  // --- KPIs ---
  // MSB-2 (75-06 Task 5): GRZ/GFZ compute on the POLYGON area of the plot,
  // not on the parcel bbox. Precedence: 1. parcels (Grundstueck, union
  // approximation = convex hull [ASSUMED]), 2. drawn parcel polygon,
  // 3. drawing field site.w * site.d (as before). Every KPI names its source.
  const grundstueckFlaecheM2 = grundstueckPts ? shoelace(grundstueckPts) : 0;
  const parzellenFlaecheM2 = parcelPts ? shoelace(parcelPts) : 0;
  /** @type {"massgeblich"|"flurstuecke"|"parzelle"|"zeichenfeld"} */
  const flaechenQuelle = grundstueckMassgeblich ? "massgeblich" : grundstueckFlaecheM2 > 0 ? "flurstuecke" : parzellenFlaecheM2 > 0 ? "parzelle" : "zeichenfeld";
  const gezeichnetM2 = grundstueckFlaecheM2 > 0 ? grundstueckFlaecheM2 : parzellenFlaecheM2;
  const siteArea = flaechenQuelle === "massgeblich"
    ? grundstueckMassgeblich.m2
    : flaechenQuelle === "flurstuecke"
      ? grundstueckFlaecheM2
      : flaechenQuelle === "parzelle"
        ? parzellenFlaecheM2
        : site.w * site.d;
  // ONE wording source for the KPI subtitle AND the sentence above the plan
  // (no second text block, 75-06 Task 5).
  const flaechenQuelleText = flaechenQuelle === "massgeblich"
    ? `${t("maßgeblich")}: ${massgeblichQuelleText(grundstueckMassgeblich)}`
    : flaechenQuelle === "flurstuecke"
    ? t("Flurstücke")
    : flaechenQuelle === "parzelle"
      ? t("gezeichnete Parzelle")
      : t("Zeichenfeld [ASSUMED]");
  const footArea = shoelace(poly); // echte Polygonfläche (freie Form)
  const grz = footArea / siteArea;
  // 108-12 (finding 15c): `bgf` stays the floor area of the storeys above ground (base of NUF and of the commercial parking estimate as
  // before, = programMetrics.bgf); `bgfDin277` is the BGF after DIN 277 with the basements (the BGF tile). Without basements both are
  // footprint × storeys. The GF of the GFZ (full storeys, BauNVO § 20 Abs. 3) follows below the roof (108-12 review: full-storey check).
  const flaechen = flaechenKennzahlen({ grundflaeche_m2: footArea, geschosse: floors, untergeschosse: store.untergeschosse });
  const bgf = flaechen.oberirdisch_m2;
  const bgfDin277 = flaechen.bgf_m2;
  // PLAN-10X V5: rough cost of the variant from the BGF (DIN 277, basements included), recomputed on every drag like the BGF tile
  const grob = useMemo(() => grobkostenAusBgf({ bgf_m2: bgfDin277, projekt: project }), [bgfDin277, project]);
  // 75-08 Task 5 H/I: camera state survives the 2D ↔ Iso ↔ Split remounts
  // (the iso mounts at different tree positions per mode). isoInfo feeds the
  // hover tooltip: `bgfDin277` is EXACTLY the BGF tile value (DIN 277, basements included; one computation path,
  // MS-03) — NOT programMetrics, which lags during a drag (Objective note 6).
  const isoKameraRef = useRef(null);
  const isoInfo = useMemo(
    () => ({ name: projectName || t("Baukörper"), geschosse: floors, bgfM2: bgfDin277 }),
    [projectName, floors, bgfDin277, t]
  );
  // 75-06 Task 5 (MS-06): part of the body OUTSIDE the envelope — visible
  // (red hatch / dashed border) and quantified (KPI), never silently corrected.
  // Convex envelope: real m² via Sutherland-Hodgman difference; concave:
  // "Anteil außerhalb" WITHOUT a number (honest limit, [ASSUMED]).
  const ausserhalb = useMemo(
    () => (baufeldBekannt ? flaecheAusserhalb(poly, baufeldPts) : null),
    [poly, baufeldPts, baufeldBekannt]
  );
  // 108-08: without a drawn envelope the body is checked against the PARCEL (same function, own label) — an EFH that starts or is
  // moved outside its plot shows it, before only an envelope was a reference.
  const ausserhalbParzelle = useMemo(
    () => (!baufeldBekannt && Array.isArray(parcelPts) && parcelPts.length >= 3 ? flaecheAusserhalb(poly, parcelPts) : null),
    [poly, parcelPts, baufeldBekannt]
  );
  // 108-12 (finding 15b): storey heights per storey from the storey table (basements first, knee wall of the top storey). With a table the
  // box height is the sum of the table heights (koerperHoehe_m = elevationOf, as the building model and programMetrics.height) instead of
  // storeys × one value - 108-12 review: also for a uniform table that differs from storeyHeight; without a table exactly the old product.
  const hoehenUebersicht = useMemo(
    () => geschossHoehenUebersicht({ storeys: floors, storeyHeight: store.storeyHeight, geschosse: store.geschosse, untergeschosse: store.untergeschosse }, floors),
    [floors, store.storeyHeight, store.geschosse, store.untergeschosse]
  );
  const height = koerperHoehe_m(store, floors, floorH);
  // 108-12: with differing heights the slider is locked until the person unlocks it on purpose ("Alle Geschosse gleich setzen"); the
  // unlock belongs to one project (review: reset on a project switch)
  const [hoehenFrei, setHoehenFrei] = useState(false);
  useEffect(() => { if (!hoehenUebersicht.ungleich) setHoehenFrei(false); }, [hoehenUebersicht.ungleich]);
  useEffect(() => { setHoehenFrei(false); }, [project?.id]);
  // numbers in the format of the active language; storey names without a table name translated (geschossLabel)
  const zahlFmt = (/** @type {number} */ v) => v.toLocaleString(lang === "en" ? "en-GB" : "de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const hoehenText = hoehenUebersicht.zeilen
    .map((z) => `${z.ausTabelle ? z.name : geschossLabel(z.level, t)} ${zahlFmt(z.hoehe_m)}${z.kniestock_m != null ? ` + ${t("Kniestock {{wert}}").replace("{{wert}}", zahlFmt(z.kniestock_m))}` : ""}`)
    .join(" · ");
  // 108-11: the main body WITH the global roof of the building model (roof form/slope of the record, knee wall of the storey table):
  // eaves, ridge and roof faces from massing/hauptdach.js — the same createBuildingModel + globalesDach call as the BIM studio. The
  // live polygon goes in as site metres {x, z: y}, so the faces come back in the frame of the 3D view. Flat roof / no roof form → null:
  // iso, key figures and setbacks stay exactly as before (box of storeys × storey height).
  const modellDachFelder = useModellDach(project?.id || null);
  const hauptdach = useMemo(() => hauptkoerperDach({
    footprintM: poly.map((p) => ({ x: p.x, z: p.y })), storeys: floors, storeyHeight: store.storeyHeight || floorH,
    geschosse: store.geschosse, untergeschosse: store.untergeschosse, ...modellDachAus(modellDachFelder),
  }), [modellDachFelder, poly, floors, store.storeyHeight, floorH, store.geschosse, store.untergeschosse]);
  // height of the body for camera, shadow and the key figure: the ridge with a roof, else the box height
  const hoeheKoerper = hauptdach ? hauptdach.firsthoehe_m : height;
  // 108-12 review: full-storey rule of the attic storey (top storey with a knee wall under the pitched roof) from the same roof, as the BIM
  // studio does it (BitBimStudio vollgeschossDg): floor = eaves − knee wall [ASSUMED: no floor build-up], area = the live footprint. A
  // storey that fails the 2/3 rule is left out of the GF of the GFZ; null (no attic, no roof) keeps the assumption "all full".
  const vollgeschossDg = useMemo(() => {
    if (!hauptdach || hauptdach.kniestock_m == null) return null;
    return vollgeschossAusDach({ grundriss: poly.map((p) => ({ x: p.x, z: p.y })), dachEbenen: dachEbenen(hauptdach.dach), boden_m: hauptdach.traufhoehe_m - hauptdach.kniestock_m });
  }, [hauptdach, poly]);
  const gf = flaechenKennzahlen({ grundflaeche_m2: footArea, geschosse: floors, untergeschosse: store.untergeschosse, obersterVoll: vollgeschossDg?.voll ?? null });
  const gfz = gf.gfzFlaeche_m2 / siteArea;
  // 108-11: the small 3D massing model (BimModelViewer) — without a roof exactly the old object {floors, area_net} (schematic stack);
  // with a roof it draws THIS body to scale: outline, storey planes, eaves and the faces of hauptkoerperDach (review: no own roof
  // computation in the viewer any more). Outline and faces in site metres, the viewer centres them.
  const bimViewerGebaeude = useMemo(() => (hauptdach
    ? {
      floors, area_net: footArea,
      dach: {
        form: hauptdach.form, traufhoehe_m: hauptdach.traufhoehe_m, firsthoehe_m: hauptdach.firsthoehe_m,
        geschossEbenen_m: hauptdach.geschossEbenen_m, umriss: poly.map((p) => ({ x: p.x, z: p.y })),
        flaechen: hauptdach.dach.flaechen, wandFlaechen: hauptdach.wandFlaechen,
      },
    }
    : { floors, area_net: footArea }), [floors, footArea, hauptdach, poly]);
  // 108-11: wall height H of the setback rule per edge — eaves sides with the eaves height, gable sides with the gable share [ASSUMED]
  const abstandHoehen = useMemo(() => abstandsHoehenJeKante(poly, hauptdach), [poly, hauptdach]);
  const hauptdach3d = useMemo(() => (hauptdach ? {
    form: hauptdach.form, traufhoehe_m: hauptdach.traufhoehe_m, firsthoehe_m: hauptdach.firsthoehe_m,
    flaechen: hauptdach.dach.flaechen, wandFlaechen: hauptdach.wandFlaechen, geschossEbenen_m: hauptdach.geschossEbenen_m,
  } : null), [hauptdach]);
  // 107-11 (BK-54): NUF per storey — storeys with zones after DIN 277 (KGF from the workshop shell, D-BW-02, or else from the hull
  // walls of the building model), storeys without zones the old 80 % of their BGF (nufFuerKennzahlen in kennzahlen.js). The footprint
  // is the LIVE polygon `poly` (centred like footprintM, m) — the same one the BGF tile comes from (one computation path, MS-03), so
  // NUF follows a drag and never exceeds the BGF shown. Hull walls: createBuildingModel default thickness 0.3 m [ASSUMED]: the
  // massing studio has no hull build-up of its own (that lives in the BIM studio's model data).
  const nuf = useMemo(() => {
    const zonen = Array.isArray(store.zones) ? store.zones : [];
    if (!zonen.length || poly.length < 3) return nufFuerKennzahlen({ bgf }).nuf;
    const footprint = toStore(poly);
    const rohbau = werkstattBauteile(zonen, { storeyHeight: store.storeyHeight, geschosse: store.geschosse }).rohbau;
    const huelle = createBuildingModel({ footprintM: footprint, storeys: floors, storeyHeight: store.storeyHeight, geschosse: store.geschosse }).walls
      .filter((w) => !(/** @type {any} */ (w)).unterirdisch)
      .map((w) => ({ schluessel: `env:${w.level}:${w.edge}`, wand: w }));
    return nufFuerKennzahlen({ bgf, zonen, footprint, storeys: floors, rohbau, waende: huelle }).nuf;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toStore is a pure helper re-created each render; `poly` is its input
  }, [bgf, store.zones, poly, store.storeyHeight, store.geschosse, floors]);
  // 72-01 A-5 (Befund N-05): Kennzahlen je Projekttyp — Gewerbe zeigt
  // Arbeitsplätze + BGF-Stellplätze, Wohnen zeigt WE + Schlüssel 1,0.
  // 108-12 (finding 15a): the use of the project first (hand value, unit mix + parking key of the site planning, workshop typology "efh"),
  // the NUF estimate only when nothing is known; `dichteAuto` = the same without the hand values (placeholder of the inputs).
  const nutzung = { wohnungsmix, stellplatzPlanung, werkstattTyp: wtLayer?.typ ?? null, hand: kennzahlenHand };
  const dichteKpis = kennzahlenJeTyp(project?.type ?? null, { nuf, bgf }, nutzung);
  const dichteAuto = kennzahlenJeTyp(project?.type ?? null, { nuf, bgf }, { ...nutzung, hand: null });
  const autoWert = (/** @type {string} */ key) => dichteAuto.find((k) => k.key === key)?.value;
  /** @param {"wohneinheiten"|"stellplaetze"} feld @param {string} roh input text */
  const handSetzen = (feld, roh) => {
    if (!onKennzahlenHandChange) return;
    const neu = { wohneinheiten: handZahl(kennzahlenHand?.wohneinheiten), stellplaetze: handZahl(kennzahlenHand?.stellplaetze), [feld]: handZahl(roh) };
    onKennzahlenHandChange(neu.wohneinheiten == null && neu.stellplaetze == null ? null : neu);
  };
  // 108-12 review: the inputs keep the typed text as a draft; only a whole number ≥ 0 or a truly empty field is saved. A half-typed
  // value ("2," gives an empty value with badInput), a decimal (stepMismatch) or a negative number stays in the field, is marked and
  // NOT saved (before it cleared the field and saved "automatic", or rounded 2.4 to 2 silently). Leaving the field drops the draft.
  const [handEntwurf, setHandEntwurf] = useState(/** @type {Partial<Record<"wohneinheiten"|"stellplaetze", {text: string, ungueltig: boolean}>>} */ ({}));
  useEffect(() => { setHandEntwurf({}); }, [project?.id]);
  /** @param {"wohneinheiten"|"stellplaetze"} feld @param {HTMLInputElement} el */
  const handEingabe = (feld, el) => {
    const v = el.validity;
    const ungueltig = v.badInput || v.stepMismatch || v.rangeUnderflow || (el.value !== "" && !/^\d+$/.test(el.value.trim()));
    setHandEntwurf((d) => ({ ...d, [feld]: { text: el.value, ungueltig } }));
    if (!ungueltig) handSetzen(feld, el.value);
  };
  /** @param {"wohneinheiten"|"stellplaetze"} feld */
  const handEntwurfWeg = (feld) => setHandEntwurf((d) => { const rest = { ...d }; delete rest[feld]; return rest; });
  /** @param {"wohneinheiten"|"stellplaetze"} feld @returns {string|number} */
  const handWert = (feld) => handEntwurf[feld]?.text ?? handZahl(kennzahlenHand?.[feld]) ?? "";
  /** Subtitle of a density tile by the source of its value (108-12); the [ASSUMED] estimate keeps its old text. @param {any} kpi */
  const dichteSub = (kpi) => {
    const schluessel = Number(kpi.schluessel ?? 0).toLocaleString("de-DE", { maximumFractionDigits: 2 });
    const basis = kpi.quelle === "hand" ? t("von Hand eingegeben")
      : kpi.quelle === "wohnungsmix" ? t("Wohnungsmix der Baufeld-Planung")
        : kpi.quelle === "efh" && kpi.key === "wohneinheiten" ? t("Einfamilienhaus (Werkstatt-Typ)")
          : kpi.quelle === "efh" ? t("Schlüssel {{s}} je Einfamilienhaus [ASSUMED]").replace("{{s}}", schluessel)
            : kpi.quelle === "planung" ? t("Schlüssel {{s}} je WE (Baufeld-Planung)").replace("{{s}}", schluessel)
              : kpi.sub;
    // 108-12 review: the planned spaces only next to a value of the use (the [ASSUMED] estimate keeps its old subtitle)
    return kpi.geplant != null && kpi.quelle !== "schaetzung" ? `${basis} · ${t("geplant {{n}}").replace("{{n}}", String(kpi.geplant))}` : basis;
  };
  // 108-12 (finding 15c, review): the GF of the GFZ is named when it differs from the BGF tile (basement) or the attic was checked by the
  // roof geometry; the subtitle says which way the check went. [ASSUMED]: 2/3 and 2.30 m of the rule, 1.40-m terrain rule unchecked.
  const gfText = Math.round(gf.gfzFlaeche_m2).toLocaleString("de-DE");
  const gfUntertitel = vollgeschossDg?.voll === false
    ? t("GF {{gf}} m² (Vollgeschosse, BauNVO § 20; oberstes Geschoss kein Vollgeschoss nach Dachgeometrie) [ASSUMED]").replace("{{gf}}", gfText)
    : vollgeschossDg?.voll === true
      ? t("GF {{gf}} m² (Vollgeschosse, BauNVO § 20; oberstes Geschoss Vollgeschoss nach Dachgeometrie) [ASSUMED]").replace("{{gf}}", gfText)
      : flaechen.untergeschosse > 0 ? t("GF {{gf}} m² (Vollgeschosse, BauNVO § 20) [ASSUMED]").replace("{{gf}}", gfText) : "";
  // 75-02: proportion KPI (Bürostandard φ [ASSUMED]); free polygons are judged by their bbox.
  const istRechteck = istAchsparallelesRechteck(poly);
  // Unrounded bbox — `foot` rounds to 0.1 m for labels, which would turn an exact phi snap into "1 : 1,61".
  const proportion = proportionHinweis({ w: bb.maxX - bb.minX, d: bb.maxY - bb.minY }, { istRechteck });

  // --- Räume/Zonen aus der gemeinsamen Quelle (Gebäudemodell) ---
  const zones = Array.isArray(store.zones) ? store.zones : [];
  // 75-13: balconies are outside the envelope — not part of the room area KPI.
  const zonesArea = zones.reduce((sum, z) => sum + (Array.isArray(z?.points) && z?.raumart !== "balkon" ? polygonAreaM(z.points) : 0), 0);
  // 75-13: "Rettungsweg zeigen" — UI state; the paths are recomputed from the
  // workshop layer (same inputs as useWerkstattRehydrate) ONLY while the toggle
  // and the layer's rettungsweg rule are on. Red thin lines per unit, storey 0.
  const [showRettungsweg, setShowRettungsweg] = useState(false);
  const rettungswegAktiv = showRettungsweg && wtLayer?.regeln?.rettungsweg === true;
  const rettungswege = useMemo(() => {
    if (!rettungswegAktiv) return [];
    const layer = wtLayer || {};
    const r = tesseliere({
      footprintM: store.footprintM, storeys: store.storeys, typ: layer.typ || WERKSTATT_DEFAULT.typ,
      einheiten: einheitenAnreichern(layer.einheiten), gesperrteGrenzen: layer.gesperrteGrenzen || [], raumzonen: true,
      anordnung: layer.anordnung && typeof layer.anordnung === "object" ? layer.anordnung : {},
      grenzenPositionen: layer.grenzenPositionen && typeof layer.grenzenPositionen === "object" ? layer.grenzenPositionen : {},
      regeln: layer.regeln && typeof layer.regeln === "object" ? layer.regeln : {},
      nordwinkel: nordWinkel,
      tuerAufschlaege: layer.tuerAufschlaege && typeof layer.tuerAufschlaege === "object" ? layer.tuerAufschlaege : {},
      // 84-10: level switch per unit (same guard as the workshop — R units are wider).
      stufeJeWe: layer.stufeJeWe && typeof layer.stufeJeWe === "object" ? layer.stufeJeWe : {},
      // 75-12: interior walls moved in the focus (same guard as the workshop).
      raumGrenzen: layer.raumGrenzen && typeof layer.raumGrenzen === "object" ? layer.raumGrenzen : {},
      // 115-12: rooms sized / moved by hand (same guard as the workshop).
      raumHand: layer.raumHand && typeof layer.raumHand === "object" ? layer.raumHand : {},
      // 86-04: building form + storeys per bar (same guard as the workshop).
      zerlegung: zerlegungsArt(layer.zerlegung),
      achse: store.achseM ?? null,
      geschosseJeRiegel: layer.geschosseJeRiegel && typeof layer.geschosseJeRiegel === "object" ? layer.geschosseJeRiegel : {},
      okf_m: okfObersterGeschoss(store.storeys || 1, geschosseAus(store)), // 107-02: elevation of the top storey, with the storey table if there is one
      // 86-05b: bar minimum of the applied proposal (same guard as the workshop; default 120).
      riegelMinFlaeche_m2: Number(layer.riegelMinFlaeche_m2) > 0 ? Number(layer.riegelMinFlaeche_m2) : WERKSTATT_DEFAULT.riegelMinFlaeche_m2,
    });
    const warnJeWe = new Map((r.rettungswegWarnungen || []).map((w) => [w.we, w]));
    // any: the escape-route fields (rettungsweg_*) are only present while the rule is on.
    return /** @type {Array<any>} */ (r.weListe)
      .filter((w) => w.level === 0 && Array.isArray(w.rettungsweg_pfad) && w.rettungsweg_pfad.length >= 2)
      .map((w) => ({
        we: w.we, laenge_m: w.rettungsweg_m, pfad: w.rettungsweg_pfad, warn: warnJeWe.has(w.we), naeherung: w.rettungsweg_naeherung === true,
        // 75-17: door sequence of the inner leg + why it is an approximation (if it is).
        tuerpunkte: Array.isArray(w.rettungsweg_tuerpunkte) ? w.rettungsweg_tuerpunkte : [],
        innenArt: w.rettungsweg_innen_art, innenNaeherung: w.rettungsweg_innen_naeherung === true,
      }));
  }, [rettungswegAktiv, wtLayer, nordWinkel, store.footprintM, store.storeys, store.storeyHeight, store.geschosse, store.achseM]);
  // Footprint-Mittelpunkt im Lageplan (Site-Meter) — Zonenpunkte sind um den Ursprung zentriert.
  const cxM = foot.x + foot.w / 2;
  const cyM = foot.y + foot.d / 2;

  // --- Shadow ---
  // 75-08 Task 5 B: the day-of-year override feeds the app's ONE sunPosition
  // (MSB-1 — the local formula copy is gone; month path byte-identical).
  const sun = useMemo(
    () => sunPosition(lat, month, hour, tagImJahr ? { tagImJahr } : undefined),
    [lat, month, hour, tagImJahr]
  );
  const shadow = useMemo(() => {
    if (sun.elevation <= 3) return null;
    const rad = Math.PI / 180;
    // 75-08 Task 5 D: the 2D shadow honours the project north angle via the
    // same convention as the 3D light (geographic = plan + north angle). At
    // north angle 0 planAzimut returns the input UNCHANGED → byte-identical
    // shadow polygon (plan acceptance).
    const shadowAz = (planAzimut(sun.azimuth, nordWinkel) + 180) % 360;
    const Lm = Math.min(hoeheKoerper / Math.tan(sun.elevation * rad), site.w + site.d); // cap (108-11: ridge height with a roof)
    const dx = Math.sin(shadowAz * rad) * Lm;
    const dy = -Math.cos(shadowAz * rad) * Lm;
    // Freie Form: das versetzte Polygon als Schattenfläche (Näherung)
    return poly.map((p) => `${mx(p.x + dx)},${my(p.y + dy)}`).join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sun, hoeheKoerper, poly, site, scale, offX, offY, nordWinkel]);

  const fassaden = useMemo(() => (besonnungOffen
    ? fassadenBesonnung({ poly, hoehe_m: hoeheKoerper, lat, nordwinkel: nordWinkel,
      nachbarn: showNeighbors ? neighbors.map((b) => ({ points: b.points.map((q) => ({ x: site.w / 2 + q.x, y: site.d / 2 + q.z })), height: b.height })) : [] })
    : []), [besonnungOffen, poly, hoeheKoerper, lat, nordWinkel, showNeighbors, neighbors, site]);

  // --- Abstandsflächen je Fassade: Streifen mit Tiefe max(Faktor x H, Min) ---
  // Außenseite per Punkt-in-Polygon-Test (robust auch für konkave Formen).
  //
  // Grenzbezug (KD-05): Geprüft wird ausschließlich gegen die ECHTE Parzelle
  // (`site_parcel` aus der Baufeld-Planung, hier als `parcelPts` in Meter).
  // 72-01 A-4: das Zeichenfeld IST die Parzellen-Bbox (eine Quelle); ohne
  // Parzelle ist es ein [ASSUMED]-Werkzeugmaß ohne Grenzbezug. Ohne Parzelle
  // bleibt `conflict === null` („nicht prüfbar"); es darf dann kein grünes
  // „ok" erscheinen.
  const boundaryPts = parcelPts;          // echte Parzelle in Site-Metern oder null
  const boundaryKnown = Array.isArray(boundaryPts) && boundaryPts.length >= 3;
  // 95-06: the strip logic lives in @core/lib/massing/baurecht.js — the site plan checks its
  // blocks with the same function (one rule set, no second editor).
  const setbacks = useMemo(
    () => abstandsStreifen(poly, height, { faktor: abstandFaktor, min: abstandMin, grenze: boundaryKnown ? boundaryPts : null, hoehen: abstandHoehen ? abstandHoehen.map((k) => k.hoehe_m) : null }),
    [poly, height, abstandFaktor, abstandMin, boundaryPts, boundaryKnown, abstandHoehen],
  );
  const conflictCount = boundaryKnown ? setbacks.filter((s) => s.conflict).length : 0;
  // 108-11: with a roof the strips have one depth per side kind — text "Traufe H 3.90 → 3.0 m · Giebel H 5.43 → 3.0 m" for the key figure,
  // the depth range for the slider label, and the gable rule as a visible assumption (GIEBEL_ANRECHNUNG, state law)
  const abstandsTiefenText = (() => {
    if (!abstandHoehen) return null;
    const namen = { traufe: t("Traufe"), giebel: t("Giebel"), hochseite: t("Hochseite") };
    /** @type {Map<string, number>} */
    const je = new Map();
    for (const k of abstandHoehen) if (!je.has(k.art)) je.set(k.art, k.hoehe_m);
    return [...je].map(([art, h]) => `${namen[art]} H ${h.toFixed(2)} → ${Math.max(abstandMin, abstandFaktor * h).toFixed(1)} m`).join(" · ");
  })();
  const giebelAnnahmeText = t("Giebel: Wandhöhe + {{anteil}} des Giebeldreiecks [ASSUMED], Regel nach Landesrecht").replace("{{anteil}}", `1/${Math.round(1 / GIEBEL_ANRECHNUNG)}`);
  // 108-11 review: roofs steeper than 45° add a share of the rise on the eaves sides too (DACH_ZUSCHLAG [ASSUMED]) — visible when it applies
  const zuschlagAnteil = hauptdach ? dachZuschlagAnteil(hauptdach.neigung_grad) : 0;
  const zuschlagText = zuschlagAnteil >= 1
    ? t("Dach über 70°: ganzer Anstieg zur Wandhöhe [ASSUMED]")
    : zuschlagAnteil > 0 ? t("Dach über 45°: 1/3 des Anstiegs zur Wandhöhe [ASSUMED]") : null;
  const tiefen = setbacks.map((sb) => sb.depth);
  const tiefeLabel = abstandHoehen && tiefen.length && Math.max(...tiefen) - Math.min(...tiefen) > 0.05
    ? `${Math.min(...tiefen).toFixed(1)}–${Math.max(...tiefen).toFixed(1)}`
    : Math.max(abstandMin, abstandFaktor * (abstandHoehen ? abstandHoehen[0].hoehe_m : height)).toFixed(1);

  // 108-12: `gesperrt` locks the slider (greyed), `anzeige` replaces the value text (e.g. "je Geschoss")
  const Slider = ({ label, value, min, max, step, set, unit, gesperrt = false, anzeige = undefined }) => (
    <div>
      <div className="flex justify-between text-xs text-slate-500 mb-1"><span>{label}</span><span className="font-medium text-slate-700">{anzeige ?? `${value}${unit}`}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={gesperrt} onChange={(e) => set(Number(e.target.value))} className={`w-full${gesperrt ? " opacity-50 cursor-not-allowed" : ""}`} />
    </div>
  );

  const paletteZeilen = paletteZeilenBerechnen();

  // 75-05: unit labels — one per group, collision-checked in SCREEN pixels (not world units).
  // Screen px per viewBox unit = 1 / vp.px(1) (75-16: fill-mode aware); label box ≈ 0.6 · font · chars × font.
  const weLabels = (() => {
    if (!lod.weLabel) return [];
    const gruppen = [...weGruppen(zones).entries()].filter(([k]) => k !== null);
    const pxProU = 1 / vp.px(1);
    const fontPx = 11;
    const kandidaten = gruppen.map(([we, g]) => {
      // Two short lines ("WE 3" / "78 m²") instead of one long one: eight units on a
      // 30 × 20 m body leave ~80 px per unit — a 130-px single line would hide most labels.
      const zeilen = weLabelZeilen(g, t);
      const text = weLabelText(g, t);
      const x = mx(cxM + g.mitte.x), y = my(cyM + g.mitte.z);
      const sx = (x - vp.sicht.x) * pxProU, sy = (y - vp.sicht.y) * pxProU;
      const w = 0.6 * fontPx * Math.max(...zeilen.map((z) => z.length)), h = fontPx * zeilen.length;
      return { we, typ: g.typ, text, zeilen, x, y, rect: { x0: sx - w / 2, y0: sy - h / 2, x1: sx + w / 2, y1: sy + h / 2 } };
    }); // input order = priority for the collision check
    const sichtbar = labelKollision(kandidaten.map((k) => k.rect));
    return sichtbar.map((i) => kandidaten[i]);
  })();

  // 75-08 Task 5 I: ONE props object for every MassingView3D render site
  // (large iso, split iso). Identical across sites; the referentially-stable
  // KEINE list keeps the setback/neighbour mesh effects quiet while idle.
  // 98-02/09: lists for the 3D view built ONLY when the model changes. A new array on every render
  // (the studio re-renders on each mouse move) made the 3D effects rebuild hundreds of meshes per
  // frame — the 3D view froze with a large bar.
  const modellKoerper3d = useMemo(() => (modell.vorschau.length ? [...modell.aufgeloest, ...modell.vorschau] : modell.aufgeloest), [modell.aufgeloest, modell.vorschau]);
  const riegel3d = useMemo(() => modell.riegelAbgeleitet.flatMap((r) => Array.from({ length: r.kennzahlen.geschosse }, (_, g) =>
    r.einheiten.map((e) => ({ profil: e.profil, basis: g * (r.opt.geschossHoehe || floorH), hoehe: (r.opt.geschossHoehe || floorH) - 0.15, farbe: e.typ }))).flat()), [modell.riegelAbgeleitet, floorH]);
  // Plan 2030 A5: dwellings of the main body (workshop rooms of every storey) coloured by type, next to the bar units.
  const belegung3dListe = useMemo(() => belegung3d(zones, { bezug: bezugMitte, geschosshoehe_m: floorH }), [zones, bezugMitte, floorH]);
  const riegelUndBelegung3d = useMemo(() => (belegung3dListe.length ? [...riegel3d, ...belegung3dListe] : riegel3d), [riegel3d, belegung3dListe]);
  // 107-10 (D-BK-20): the basement of the building model (107-13: programme field `untergeschosse`, fusshoehe_m, basement hull walls) for the
  // 3D body with the terrain subtraction; the main body `poly` is its footprint in site metres, `bezugMitte` the model origin (model = site − bezug)
  const untergeschoss3d = useMemo(() => {
    if (!(Number(store.untergeschosse) > 0) || !Array.isArray(store.footprintM) || store.footprintM.length < 3) return null;
    const m = createBuildingModel({ footprintM: store.footprintM, storeys: store.storeys, storeyHeight: store.storeyHeight, geschosse: store.geschosse, untergeschosse: store.untergeschosse });
    if (!(Number(m.fusshoehe_m) < 0)) return null;
    return { profil: poly, fusshoehe_m: m.fusshoehe_m, waende: m.walls.filter((w) => /** @type {any} */ (w).unterirdisch), bezug: bezugMitte, geschosse: geschosseAus(store) };
  }, [store.untergeschosse, store.footprintM, store.storeys, store.storeyHeight, store.geschosse, poly, bezugMitte]);
  // Plan 2030 D4: area and bodies of the outdoor maps; a modelled body counts from the ground to its top
  const aussenFlaeche = useMemo(() => parcelPts || [{ x: 0, y: 0 }, { x: site.w, y: 0 }, { x: site.w, y: site.d }, { x: 0, y: site.d }], [parcelPts, site.w, site.d]);
  const aussenKoerper = useMemo(() => [{ profil: poly, hoehe: hoeheKoerper }, ...modell.aufgeloest.map((/** @type {any} */ k) => ({ profil: k.profil, hoehe: (Number(k.basis) || 0) + k.hoehe }))], [poly, hoeheKoerper, modell.aufgeloest]);
  const isoProps = {
    poly,
    siteW: site.w,
    siteD: site.d,
    height: hoeheKoerper, // 108-11: ridge with a roof (camera fit), else the box height as before
    hauptdach: hauptdach3d, // 108-11: global roof of the building model on the main body (null = box as before)
    setbacks: showAbstand ? setbacks : KEINE,
    sonne: sun,
    schatten: showShadow,
    nordwinkel: nordWinkel,
    nachbarn: showNeighbors ? neighbors : KEINE,
    karte: aussenKarte, // Plan 2030 D4
    massstab,
    info: isoInfo,
    kameraRef: isoKameraRef,
    weitereKoerper: modellKoerper3d, // 98-02/07: bodies + parametric preview (memoised — the 3D effects key on identity)
    gelaende: modell.gelaende, // 98-06: sandbox terrain
    untergeschoss: untergeschoss3d, // 107-10: basement body + terrain after the excavation (null without basement = as before)
    // 98-09: residential bars — one coloured box per unit and storey
    riegel3d: riegelUndBelegung3d,
    // 98-03: push/pull by dragging a body in 3D while the tool is active
    // 107-06: the hit picks a face (waehlen), the drag pushes that face along its normal (anwenden with the face)
    pushPull: { aktiv: modell.werkzeug === "pushpull", tippziel: modell.auswahl.length > 0 || !!modell.eingabe, waehlen: modell.flaecheTreffen, anwenden: (id, delta, strg, wahl) => modell.pushPullAnwenden([id], delta, strg, wahl) },
    flaecheMarke: modell.werkzeug === "pushpull" ? modell.flaecheMarke : null, // 107-06: outline + normal arrow of the picked face
  };

  return (
    // 75-16: plan column flexible, key-figure column fixed 280/320 px
    // (was 2/3 : 1/3 — the figures took a third of every wide screen).
    // 101-05: on the work surface (lg up) both columns scroll by themselves — never the page.
    <div className="grid lg:grid-cols-[minmax(0,1fr)_17.5rem] 2xl:grid-cols-[minmax(0,1fr)_20rem] gap-4 ws:h-full ws:min-h-0 ws:grid-rows-[minmax(0,1fr)]">
      {/* Plan + sun */}
      <div className="min-w-0 space-y-4 ws:min-h-0 ws:overflow-y-auto ws:pr-1">
        <Card className="border-0 shadow-none bg-transparent">
          <CardHeader className="p-0 pb-2">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <Maximize2 className="w-4 h-4" /> {t("Lageplan & Baukörper")}
              {viewMode !== "3d" && (
                <span className="text-sm font-normal text-slate-500">— {t("Fläche ziehen · Ecken formen · Kante schieben · + fügt Ecken ein · Doppelklick löscht · Tab = Zahl · Alt = frei · Esc = zurück")}</span>
              )}
              {/* Wraps (flex-wrap, min-w-0): on a 1280 px laptop the row was 892 px wide in a 632 px column and
                  pushed the 2D/Iso/Split switch UNDER the key-figure column — the 3D view could not be clicked. */}
              <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
                {/* 75-08 Task 5 F: neighbours AND scale stay visible in every
                    mode — both also drive the iso (grey bodies, zoom ladder). */}
                <label className="flex items-center gap-1.5 text-xs font-normal text-slate-600 cursor-pointer" title={t("OSM-Nachbargebäude als graue Referenz einblenden")}>
                  <input type="checkbox" checked={showNeighbors} onChange={(e) => setShowNeighbors(e.target.checked)} className="accent-slate-500" />
                  {t("Nachbarn")}
                </label>
                <label className="flex items-center gap-1.5 text-xs font-normal text-slate-600 cursor-pointer" title={t("Länge jeder Kante und schiefe Winkel am Umriss zeigen")}>
                  <input type="checkbox" checked={showKantenMasse} onChange={(e) => setShowKantenMasse(e.target.checked)} className="accent-slate-500" data-testid="ms-kantenmasse-schalter" />
                  {t("Kantenmaße")}
                </label>
                {/* 75-06 Task 3 (MSB-3): Ebene waehlen — UI-Zustand, kein Store-Feld.
                    75-08 Task 5 F: visible in 2D AND split (both edit the 2D plan). */}
                {viewMode !== "3d" && (
                  <span className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-medium" role="group" aria-label={t("Ebene")}>
                    {/** @type {const} */ ([["grundstueck", "Grundstück"], ["baufeld", "Baufeld"], ["baukoerper", "Baukörper"]]).map(([key, label], ki) => (
                      <button
                        key={key}
                        type="button"
                        data-ebene={key}
                        onClick={() => setEbene(key)}
                        className={`px-2.5 py-1 transition-colors ${ki > 0 ? "border-l border-slate-200" : ""} ${ebene === key ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                      >
                        {t(label)}
                      </button>
                    ))}
                  </span>
                )}
                {/* 86-07: centre-line tool — click sets points on the plan, double click or
                    the button again finishes; the workshop builds bars along it ("Bebauung:
                    entlang der Achse"). Plain buttons (E2E-stable). */}
                {viewMode !== "3d" && ebene === "baukoerper" && (
                  <span className="inline-flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => { if (achsModus) achseFertig(); else { setEntwurf([]); setAchsModus(true); } }}
                      className={`rounded-lg border px-2 py-1 font-medium ${achsModus ? "border-red-600 bg-red-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                      data-testid="ms-achse" data-aktiv={achsModus ? "1" : "0"} data-punkte={achse.length}
                      title={t("Mittellinie des Gebäudes zeichnen: Klick setzt Punkte, Doppelklick beendet")}
                    >
                      {achsModus ? t("Achse fertig") : t("Achse zeichnen")}
                    </button>
                    {!achsModus && achse.length >= 2 && (
                      <button type="button" onClick={() => store.set({ achseM: null })} data-testid="ms-achse-loeschen"
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-slate-50">{t("Achse löschen")}</button>
                    )}
                  </span>
                )}
                {/* 75-06 Task 6: Raster-Chip — "Nord" = heutiges achsparalleles
                    10-m-Raster; "Grundstueck" dreht NUR die Rastergruppe auf die
                    laengste Grundstueckskante (Darstellung, nie Geometrie). */}
                {viewMode !== "3d" && (
                  <select
                    aria-label={t("Raster-Bezug")}
                    title={t("Raster am Grundstück ausrichten — dreht nur die Darstellung, nie die Geometrie")}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                    value={rasterBezug}
                    onChange={(e) => setRasterBezug(e.target.value)}
                    data-testid="ms-raster"
                  >
                    <option value="nord">{t("Raster: Nord")}</option>
                    <option value="grundstueck">{t("Raster: Grundstück")}</option>
                  </select>
                )}
                {/* 75-06 Task 6 (D-P75-05): project north angle — the layer value
                    wins when set, which is shown as a hint, never overwritten. */}
                {viewMode !== "3d" && (
                  <label className="flex items-center gap-1 text-xs font-normal text-slate-600" title={nordQuelle === "layer" ? t("Werkstatt-Layer-Wert gewinnt (D-P75-05)") : t("Nordwinkel des Projekts, Grad im Uhrzeigersinn")}>
                    {t("Nord")}
                    <input
                      type="number" min={0} max={359} step={1}
                      value={nordWinkel}
                      disabled={nordQuelle === "layer"}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v)) onNordwinkelChange?.(((Math.round(v) % 360) + 360) % 360);
                      }}
                      data-testid="ms-nordwinkel"
                      className="w-14 rounded border border-slate-300 px-1 py-0.5 text-xs tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
                    />
                    °
                  </label>
                )}
                {/* 75-05: Arbeitsmaßstab (Detailgrad) — 1:1000 gehört dem Standort, 1:50 dem WohnungsFokus.
                    75-08 Task 5 F: visible in ALL modes — the chip also zooms the iso
                    (massstab prop, tween to the ladder level; zoom stays free). */}
                <select
                    aria-label={t("Arbeitsmaßstab")}
                    title={t("Detailgrad je Maßstab — der Zoom bleibt frei")}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                    value={massstab}
                    onChange={(e) => { massstabManuell.current = true; setMassstab(Number(e.target.value)); }}
                    data-massstab
                  >
                    <option value={1000} disabled>1:1000 → {t("Standort")}</option>
                    <option value={500}>1:500</option>
                    <option value={200}>1:200</option>
                    <option value={50} disabled>1:50 → {t("Wohnung")}</option>
                </select>
                {/* 75-08 Task 5 F: THREE modes — 2D, Iso and Split (2D | Iso)
                    on the SAME polygon state. data-ansicht carries the state
                    value ("3d" stays; only the label reads "Iso"). */}
                <span className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs font-medium" role="group" aria-label={t("Ansicht umschalten")}>
                  <button
                    type="button"
                    data-ansicht="2d"
                    aria-pressed={viewMode === "2d"}
                    onClick={() => setViewMode("2d")}
                    className={`px-3 py-1 transition-colors ${viewMode === "2d" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    2D
                  </button>
                  <button
                    type="button"
                    data-ansicht="3d"
                    aria-pressed={viewMode === "3d"}
                    onClick={() => setViewMode("3d")}
                    className={`px-3 py-1 border-l border-slate-200 transition-colors ${viewMode === "3d" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    Iso
                  </button>
                  <button
                    type="button"
                    data-ansicht="split"
                    aria-pressed={viewMode === "split"}
                    onClick={() => setViewMode("split")}
                    className={`px-3 py-1 border-l border-slate-200 transition-colors ${viewMode === "split" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    {t("2D | Iso")}
                  </button>
                </span>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {viewMode === "3d" ? (
              /* Großer 3D-Viewport — gleicher Polygon-State wie der 2D-Plan */
              <div className="space-y-1">
                <div className="w-full rounded-lg overflow-hidden border bg-slate-50" style={{ height: 520 }}>
                  <MassingView3D {...isoProps} />
                </div>
                {showAbstand && !boundaryKnown && (
                  <p className="text-[11px] text-amber-700">
                    {t("Abstandsflächen ohne Grenzbezug — kein Grundstück gezeichnet. Die grüne Einfärbung im 3D bedeutet hier")} <strong>{t("nicht")}</strong> {t("„eingehalten\".")}
                  </p>
                )}
              </div>
            ) : (
            /* 75-08 Task 5 G: outer wrapper ALWAYS rendered (2D and split) so
               the mode switch 2D ↔ split does NOT remount the SVG — the split
               class only changes the layout; usePlanViewport keeps its px()
               via its own ResizeObserver (75-01). The inner 2D block below is
               unchanged; nothing between the anchors moved. */
            <div className={viewMode === "split" ? "grid grid-cols-2 gap-2 items-start" : undefined}>
            {/* 98-02: modelling toolbar with typed input above the plan */}
            <div className={viewMode === "split" ? "col-span-2 space-y-2" : "mb-2 space-y-2"}><ModellWerkzeugleiste m={modell} t={t} /><ErsteSchritte m={modell} t={t} /></div>
            {ebene === "baukoerper" && viewMode !== "3d" && (
              <form data-testid="ms-ecken" className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-foreground"
                onSubmit={(e) => {
                  e.preventDefault();
                  const daten = new FormData(e.currentTarget);
                  eckenUebernehmen(poly.map((p, i) => ({
                    x: Number(String(daten.get(`x${i}`) ?? p.x).replace(",", ".")),
                    y: Number(String(daten.get(`y${i}`) ?? p.y).replace(",", ".")),
                  })));
                }}>
                <span className="font-medium text-foreground">{t("Ecken (m)")}</span>
                {poly.map((p, i) => (
                  <span key={`${i}-${p.x}-${p.y}`} className="flex items-center gap-1">
                    <span className="text-muted-foreground">{i + 1}</span>
                    <input name={`x${i}`} type="number" step="0.01" defaultValue={+p.x.toFixed(2)} data-testid={`ms-ecke-x-${i}`} aria-label={`${t("Ecke x (m)")} ${i + 1}`} className="w-16 rounded border border-border bg-card px-1 py-0.5 text-right" />
                    <input name={`y${i}`} type="number" step="0.01" defaultValue={+p.y.toFixed(2)} data-testid={`ms-ecke-y-${i}`} aria-label={`${t("Ecke y (m)")} ${i + 1}`} className="w-16 rounded border border-border bg-card px-1 py-0.5 text-right" />
                  </span>
                ))}
                <button type="submit" data-testid="ms-ecken-uebernehmen" className="rounded border border-border bg-card px-2 py-0.5 text-foreground hover:bg-muted">{t("Ecken übernehmen")}</button>
              </form>
            )}
            <div className="relative" ref={containerRef} onPointerMove={onContainerMove} onPointerLeave={() => setHover(null)}>
            {lod.zonen && zones.length === 0 && wtLayer?.angewendet !== true && (
              <div className="absolute top-2 left-2 z-10 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50/95 px-2 py-1 text-[11px] text-amber-800" role="status" data-msb9-hinweis data-testid="ms-keine-raeume">
                <span>{t("Keine Raeume im Modell: Wohnungs-Werkstatt einmal oeffnen, dann erscheinen die WEs hier.")}</span>
                <button type="button" onClick={() => navigate("/ComplexDesigner?tab=werkstatt")} className="rounded bg-amber-700 px-2 py-0.5 text-white">{t("Werkstatt oeffnen")}</button>
              </div>
            )}
            {/* 75-16: fill mode — full column width; height from the content aspect
                CANVAS_W : CANVAS_H, capped by the window (min. the old 430 px). On a
                flat window the cap bites and the viewBox widens (no side bands); on
                a tall one the plan never grows taller than the content needs. */}
            <svg ref={svgRef} onContextMenu={(e) => kontext.oeffnen(e, modellKontext(modell, t, vp.resetView))} viewBox={vp.viewBox} className={`w-full ${fuellen ? "" : "h-auto "}bg-slate-50 rounded-lg border select-none`}
              style={fuellen ? { touchAction: "none", aspectRatio: `${CANVAS_W} / ${CANVAS_H}`, minHeight: CANVAS_H, maxHeight: `max(${CANVAS_H}px, calc(100vh - 160px))` } : { touchAction: "none" }}
              onPointerDown={(e) => { if (e.button === 1 || (e.button === 0 && vp.leertaste())) { e.preventDefault(); vp.beginPan(e); } }}
              onPointerMove={(e) => vp.panMove(e)}
              onPointerUp={vp.endPan}
              onPointerLeave={vp.endPan}>
              {/* 75-13: hatch for balcony zones (thin diagonal lines, screen-constant). */}
              <defs>
                <pattern id="ms-balkon-schraffur" width={px(6)} height={px(6)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2={px(6)} stroke="#0369a1" strokeWidth={px(0.7)} />
                </pattern>
              </defs>
              {/* grid — 75-06 Task 6 (D-P75-05 + HANDOFF §10): wrapped in one
                  <g data-raster> so the "Raster: Grundstueck" chip can rotate
                  the GRID ONLY. Polygon, zones, handles, setbacks and the
                  store are NEVER rotated — rotation is display, never geometry
                  (user drawing rule, binding). Unrotated the grid spans
                  exactly 0..w / 0..d as before (the e2e fixtures read the
                  first grid line as the site origin); rotated it is drawn on
                  the full diagonal around the site centre so no corner stays
                  empty after the turn. */}
              <g data-raster transform={rasterDrehung ? `rotate(${rasterWinkel} ${mx(site.w / 2)} ${my(site.d / 2)})` : undefined}>
                {rasterDrehung ? (
                  <>
                    {Array.from({ length: Math.floor(rasterDiag / 10) + 1 }).map((_, i) => (
                      <line key={`gx${i}`} x1={mx(rasterStartX + i * 10)} y1={my(rasterStartY)} x2={mx(rasterStartX + i * 10)} y2={my(rasterStartY + rasterDiag)} stroke="#e2e8f0" strokeWidth="0.5" />
                    ))}
                    {Array.from({ length: Math.floor(rasterDiag / 10) + 1 }).map((_, i) => (
                      <line key={`gy${i}`} x1={mx(rasterStartX)} y1={my(rasterStartY + i * 10)} x2={mx(rasterStartX + rasterDiag)} y2={my(rasterStartY + i * 10)} stroke="#e2e8f0" strokeWidth="0.5" />
                    ))}
                  </>
                ) : (
                  <>
                    {Array.from({ length: Math.floor(site.w / 10) + 1 }).map((_, i) => (
                      <line key={`gx${i}`} x1={mx(i * 10)} y1={my(0)} x2={mx(i * 10)} y2={my(site.d)} stroke="#e2e8f0" strokeWidth="0.5" />
                    ))}
                    {Array.from({ length: Math.floor(site.d / 10) + 1 }).map((_, i) => (
                      <line key={`gy${i}`} x1={mx(0)} y1={my(i * 10)} x2={mx(site.w)} y2={my(i * 10)} stroke="#e2e8f0" strokeWidth="0.5" />
                    ))}
                  </>
                )}
              </g>
              {/* OSM-Nachbargebäude (read-only) — HINTER dem Grundstück gerendert */}
              {showNeighbors && neighbors.map((b, i) => (
                <polygon
                  key={`nb${i}`}
                  points={b.points.map((p) => `${mx(site.w / 2 + p.x)},${my(site.d / 2 + p.z)}`).join(" ")}
                  fill="#94a3b8" opacity="0.35" pointerEvents="none"
                />
              ))}
              {/* Plan 2030 D4: outdoor map under the bodies; legend and shares are in the panel */}
              {aussenKarte && (
                <g data-testid="ms-aussenkarte" opacity="0.85" shapeRendering="crispEdges" pointerEvents="none">
                  {aussenKarte.zellen.map((c, i) => <rect key={i} x={mx(c.x - aussenKarte.zelle / 2)} y={my(c.y - aussenKarte.zelle / 2)} width={aussenKarte.zelle * scale} height={aussenKarte.zelle * scale} fill={aussenKarte.farben[c.k]} />)}
                </g>
              )}
              {/* Grundstücksgrenze (site_parcel) — gestrichelte blaue read-only Referenzlinie.
                  75-06 Task 3: labelled — the line is the PARCEL reference; the
                  envelope (designated_areas type "baufeld") is its own polygon. */}
              {parcelPts && (
                <g pointerEvents="none">
                  <polygon
                    points={parcelPts.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                    fill="none" stroke="#2563eb" strokeWidth="1.5" strokeDasharray="7 4" vectorEffect="non-scaling-stroke"
                    opacity="0.8"
                  />
                  <text x={mx(parcelPts[0].x)} y={my(parcelPts[0].y) - px(4)} fontSize={px(9)} fill="#2563eb">
                    {/* 101 (user 18.10.2026): it is the plot boundary, never the "Baufeld" (building envelope) —
                        labelled with the parcel numbers when imported, else boundary / estimated plot. */}
                    {flurstuecke.length
                      ? `${t("Flst.")} ${flurstuecke.map((f) => f.nummer).filter(Boolean).join(", ")}`
                      : parcel?.assumed ? t("Grundstück (geschätzt)") : t("Grundstücksgrenze")}
                  </text>
                </g>
              )}
              {/* 75-06 Task 3 (MSB-3/MS-06): the THREE site levels. Grundstueck =
                  dark solid line per parcel + numbers at the centroids (visible
                  from 1:500); Baufeld = blue dashed envelope polygon; Baukoerper
                  = the interactive footprint below. The level NOT being edited
                  stays visible; only the active one carries handles. */}
              {grundstueckPolygons.map((gpts, gi) => (
                <g key={`flst${gi}`} pointerEvents="none" data-grundstueck>
                  <polygon
                    points={gpts.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                    fill="#0f172a" fillOpacity="0.03" stroke="#0f172a" strokeWidth="1.8" vectorEffect="non-scaling-stroke"
                  />
                  {massstab <= 500 && flurstuecke[gi]?.nummer && (() => {
                    const c = gpts.reduce((s, p) => ({ x: s.x + p.x / gpts.length, y: s.y + p.y / gpts.length }), { x: 0, y: 0 });
                    return (
                      <text x={mx(c.x)} y={my(c.y)} fontSize={px(10)} fill="#0f172a" textAnchor="middle" fontWeight="600">
                        {flurstuecke[gi].nummer}
                      </text>
                    );
                  })()}
                </g>
              ))}
              {baufeldPts && (
                <polygon
                  data-baufeld
                  points={baufeldPts.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                  fill="#2563eb" fillOpacity="0.04" stroke="#2563eb" strokeWidth="1.6" strokeDasharray="9 5" vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              )}
              {/* site boundary */}
              <rect x={mx(0)} y={my(0)} width={site.w * scale} height={site.d * scale} fill="none" stroke="#0f172a" strokeWidth="1.5" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
              {/* shadow */}
              {showShadow && shadow && <polygon points={shadow} fill="#1e293b" opacity="0.14" />}
              {/* Abstandsflächen (Studie): grün = innerhalb der Parzelle, rot = ragt
                  über die Parzellengrenze, grau = ohne Parzelle nicht prüfbar */}
              {showAbstand && setbacks.map((sb, i) => (
                <polygon key={`sb${i}`} points={sb.pts.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                  fill={sb.conflict === null ? "#94a3b8" : sb.conflict ? "#ef4444" : "#10b981"}
                  fillOpacity={sb.conflict ? 0.28 : 0.16}
                  stroke={sb.conflict === null ? "#64748b" : sb.conflict ? "#dc2626" : "#059669"}
                  strokeWidth={sb.conflict ? 1.5 : 0.8} vectorEffect="non-scaling-stroke"
                  strokeDasharray="4 3" pointerEvents="none" />
              ))}
              {/* footprint — freies Polygon: Fläche verschieben, Ecken ziehen.
                  75-01: Fadenkreuz-Cursor (Hotspot auf dem Punkt), Strich in Bildschirm-px.
                  75-06 Task 3: when another level is active the body is dimmed and
                  inert — the interactive polygon is the active level's (below). */}
              <polygon ref={polyRef} points={poly.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                fill="#3b82f6" fillOpacity={ebene === "baukoerper" ? 0.5 : 0.18} stroke="#1d4ed8" strokeWidth="2" vectorEffect="non-scaling-stroke"
                data-griff={ebene === "baukoerper" ? "flaeche" : undefined} style={{ cursor: ebene === "baukoerper" ? FADENKREUZ_CURSOR : "default" }}
                onPointerDown={ebene === "baukoerper" ? onDown("move") : undefined}
                onPointerEnter={() => { if (ebene === "baukoerper") setHover({ art: "flaeche", idx: -1 }); }} onPointerLeave={() => setHover(null)} />
              {showKantenMasse && kantenMasse(poly, { abstand_m: 14 / scale }).map((k) => (
                <text key={`km${k.idx}`} data-testid="ms-kantenmass" x={mx(k.pos.x)} y={my(k.pos.y)} fontSize="11" fill="#1e3a8a"
                  textAnchor="middle" dominantBaseline="middle" pointerEvents="none" transform={`rotate(${k.drehung_grad} ${mx(k.pos.x)} ${my(k.pos.y)})`}
                  stroke="#fff" strokeWidth="3" paintOrder="stroke">
                  {k.laenge_m.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m{k.innenwinkel_grad != null ? ` · ${k.innenwinkel_grad}°` : ""}
                </text>
              ))}
              {/* 75-06 Task 5 (MS-06): body outside the envelope — visible, never
                  silently corrected. Convex envelope: true hatch via an SVG mask
                  (body white, clipped inside black → only the outside part shows
                  the 45° red pattern). Concave: honest fallback — red dashed
                  border + markers at the border crossings, NO fabricated area. */}
              {ausserhalb?.hatAnteilAusserhalb && (
                <g data-ausserhalb pointerEvents="none">
                  {baufeldBekannt && istKonvex(baufeldPts) ? (
                    <>
                      <defs>
                        <pattern id="ausserhalb-muster" width={px(8)} height={px(8)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <line x1="0" y1="0" x2="0" y2={px(8)} stroke="#dc2626" strokeWidth={px(2)} vectorEffect="non-scaling-stroke" />
                        </pattern>
                        <mask id="ausserhalb-maske">
                          <polygon points={poly.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")} fill="#fff" />
                          <polygon points={clipSutherlandHodgman(poly, baufeldPts).map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")} fill="#000" />
                        </mask>
                      </defs>
                      <rect x={mx(0)} y={my(0)} width={site.w * scale} height={site.d * scale} fill="url(#ausserhalb-muster)" mask="url(#ausserhalb-maske)" />
                    </>
                  ) : (
                    <>
                      <polygon points={poly.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                        fill="none" stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
                      {ausserhalb.punkte.map((s, si) => (
                        <circle key={`xs${si}`} cx={mx(s.x)} cy={my(s.y)} r={px(3.5)} fill="#dc2626" />
                      ))}
                    </>
                  )}
                </g>
              )}
              {/* 75-06 Task 3: interactive polygon of the ACTIVE level (baufeld/
                  grundstueck) — same drag modes, ONE render path for the handles. */}
              {ebene !== "baukoerper" && griffPoly && (
                <polygon data-griff="flaeche" data-ebene-aktiv={ebene}
                  points={griffPoly.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")}
                  fill={ebene === "baufeld" ? "#2563eb" : "#0f172a"} fillOpacity="0.10"
                  stroke={ebene === "baufeld" ? "#2563eb" : "#0f172a"} strokeWidth="2" strokeDasharray={ebene === "baufeld" ? "9 5" : undefined}
                  vectorEffect="non-scaling-stroke" style={{ cursor: FADENKREUZ_CURSOR }}
                  onPointerDown={onDown("move")}
                  onPointerEnter={() => setHover({ art: "flaeche", idx: -1 })} onPointerLeave={() => setHover(null)} />
              )}
              {/* Baukörper-Label: bei 1:500 Name · Geschosse (römisch), sonst Fläche · OG */}
              <text data-baukoerper-label x={mx(foot.x + foot.w / 2)} y={my(foot.y + foot.d / 2)} fontSize={px(11)} fill="#1e3a8a" textAnchor="middle" pointerEvents="none">
                {lod.zonen
                  ? `${Math.round(footArea).toLocaleString("de-DE")} m² · ${floors} OG`
                  : `${projectName || "A"} · ${roemisch(floors)}`}
              </text>
              {/* 75-05: Zonen nur ab 1:200; nie Raumnamen im Massing (die gehören dem WohnungsFokus, 1:50) */}
              {lod.zonen && zones.map((z, zi) => {
                const pts = Array.isArray(z?.points) ? z.points : [];
                if (pts.length < 3) return null;
                const zp = pts.map((p) => `${mx(cxM + p.x)},${my(cyM + p.z)}`).join(" ");
                // Circulation (core, corridor, gallery, 75-13: stair enclosure + lift) is what
                // the architect looks for first — grey and named; units stay blue
                // (Nutzer 21.09.: "wo ist das Treppenhaus").
                const erschliessung = z?.raumart === "flur" || z?.raumart === "treppenraum" || z?.raumart === "aufzug";
                // 75-13: balcony = thin outline + hatch in front of the facade.
                if (z?.raumart === "balkon") {
                  return (
                    <polygon key={`zone${zi}`} points={zp} fill="url(#ms-balkon-schraffur)" stroke="#0369a1" strokeWidth="0.8" vectorEffect="non-scaling-stroke" pointerEvents="none" data-balkon={z.we || ""} />
                  );
                }
                if (!erschliessung) return <polygon key={`zone${zi}`} points={zp} fill="#0ea5e9" fillOpacity="0.25" stroke="#0284c7" strokeWidth="1" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
                const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
                const name = String(z?.name || "").replace(/ ·WT?$/, "");
                // 75-13: extension ends of the stair enclosure are fire walls (thick line).
                const brandwaende = Array.isArray(z?.brandwaende) ? z.brandwaende : [];
                return (
                  <g key={`zone${zi}`} pointerEvents="none" data-erschliessung data-raumart={z?.raumart || "flur"}>
                    <polygon points={zp} fill={z?.raumart === "aufzug" ? "#94a3b8" : "#64748b"} fillOpacity="0.45" stroke="#334155" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    {brandwaende.map((bi) => {
                      const a = pts[bi], b = pts[(bi + 1) % pts.length];
                      if (!a || !b) return null;
                      return <line key={`bw${bi}`} x1={mx(cxM + a.x)} y1={my(cyM + a.z)} x2={mx(cxM + b.x)} y2={my(cyM + b.z)} stroke="#b91c1c" strokeWidth="3" vectorEffect="non-scaling-stroke" data-brandwand />;
                    })}
                    <text x={mx(cxM + cx)} y={my(cyM + cz)} fontSize={px(9)} fill="#0f172a" textAnchor="middle" fontWeight="600">{name}</text>
                  </g>
                );
              })}
              {/* 84-05: door openings of the ground floor at 1:200 (opening only, like the
                  workshop; leaf and swing belong to the 1:50 focus). The zones of all storeys
                  lie on top of each other here, so only level 0 is drawn. */}
              {lod.zonen && (
                <ZonenTueren zonen={zones.filter((z) => Math.round(Number(z?.level) || 0) === 0)}
                  X={(x) => mx(cxM + x)} Z={(z) => my(cyM + z)} SCALE={scale} px={px} detailgrad={lod} prefix="ms" />
              )}
              {/* 75-13: escape routes as thin red lines (toggle "Rettungsweg zeigen"), warn = dashed + label. */}
              {lod.zonen && rettungswegAktiv && (
                <g data-rettungswege={rettungswege.length} pointerEvents="none">
                  {rettungswege.map((r) => {
                    const d = r.pfad.map((p, i) => `${i ? "L" : "M"}${mx(cxM + p.x)},${my(cyM + p.z)}`).join(" ");
                    const e = r.pfad[r.pfad.length - 1];
                    return (
                      <g key={`rw-${r.we}`} data-rettungsweg={r.we} data-laenge={r.laenge_m} data-warn={r.warn ? "1" : "0"}>
                        <path d={d} fill="none" stroke="#dc2626" strokeWidth={r.warn ? 1.6 : 1} strokeDasharray={r.naeherung || r.innenNaeherung ? "3 2" : undefined} vectorEffect="non-scaling-stroke" />
                        <circle cx={mx(cxM + r.pfad[0].x)} cy={my(cyM + r.pfad[0].z)} r={px(2)} fill="#dc2626" />
                        {/* 75-17: the doors the line passes (room door … apartment door) as open rings. */}
                        {r.tuerpunkte.map((q, qi) => (
                          <circle key={qi} data-rettungsweg-tuer cx={mx(cxM + q.x)} cy={my(cyM + q.z)} r={px(2.5)} fill="#fff" stroke="#dc2626" strokeWidth={px(1)} />
                        ))}
                        {r.warn && <text x={mx(cxM + e.x)} y={my(cyM + e.z) - px(3)} fontSize={px(8)} fill="#b91c1c" textAnchor="middle" fontWeight="600">{`${r.we} ${String(r.laenge_m).replace(".", ",")} m`}</text>}
                      </g>
                    );
                  })}
                </g>
              )}
              {/* 75-05: ein Label je Wohneinheit, Kollision in Bildschirm-Pixeln; Doppelklick → WohnungsFokus */}
              {lod.weLabel && weLabels.map((l) => (
                <text key={`wl${l.we}`} data-we-label={l.we} x={l.x} y={l.y} fontSize={px(11)} fontWeight="600" fill="#075985" textAnchor="middle"
                  style={{ cursor: l.typ === "wt" ? "pointer" : "default" }}
                  onDoubleClick={l.typ === "wt" ? () => navigate(`/ComplexDesigner?tab=werkstatt&we=${encodeURIComponent(l.we)}`) : undefined}>
                  {l.zeilen.map((z, zi) => (
                    <tspan key={zi} x={l.x} dy={zi === 0 ? -px(1.5) : px(12)} fontWeight={zi === 0 ? "600" : "400"} fontSize={zi === 0 ? px(11) : px(9.5)}>{z}</tspan>
                  ))}
                  <title>{l.typ === "wt" ? `${l.text} — ${t("Doppelklick: Wohnung im Fokus (1:50) öffnen")}` : l.text}</title>
                </text>
              ))}
              {/* 75-01: Kanten-Trefferlinien (Hover + Cursor senkrecht zur Kante; Drag folgt in 75-03).
                  Liegen im DOM VOR den Griffen, damit Ecke und Mitte gewinnen.
                  75-06 Task 3: rendern für die AKTIVE Ebene — ein Pfad, keine Kopie. */}
              {(griffPoly || []).map((p, i) => {
                const q = griffPoly[(i + 1) % griffPoly.length];
                const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
                return (
                  <line key={`k${i}`} x1={mx(p.x)} y1={my(p.y)} x2={mx(q.x)} y2={my(q.y)} stroke="transparent" strokeWidth={px(12)}
                    data-griff="kante" data-idx={i} style={{ cursor: kantenCursor(ang) }}
                    onPointerDown={onDown("edge", i)}
                    onPointerEnter={() => setHover({ art: "kante", idx: i })} onPointerLeave={() => setHover(null)} />
                );
              })}
              {/* 75-02: φ-Hilfslinie, solange die gezogene Kante im Goldenen Schnitt rastet */}
              {phiLinie && (
                <g data-phi-linie pointerEvents="none">
                  {phiLinie.achse === "w"
                    ? <line x1={mx(phiLinie.wert)} y1={my(0)} x2={mx(phiLinie.wert)} y2={my(site.d)} stroke="#A8701B" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    : <line x1={mx(0)} y1={my(phiLinie.wert)} x2={mx(site.w)} y2={my(phiLinie.wert)} stroke="#A8701B" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
                  <text x={phiLinie.achse === "w" ? mx(phiLinie.wert) + px(4) : mx(site.w) - px(12)} y={phiLinie.achse === "w" ? my(0) + px(12) : my(phiLinie.wert) - px(4)} fontSize={px(10)} fill="#A8701B">φ</text>
                </g>
              )}
              {/* 75-03: Maßtext an der gezogenen Kante — immer waagerecht lesbar (Gegendrehung) */}
              {dragInfo?.art === "kante" && (() => {
                const i = dragInfo.idx, a = griffPoly?.[i], b = griffPoly?.[(i + 1) % griffPoly.length];
                if (!a || !b) return null;
                const cx = mx((a.x + b.x) / 2), cy = my((a.y + b.y) / 2);
                let rot = kantenWinkelGrad(griffPoly, i);
                if (rot > 90) rot -= 180;
                const nordSued = dragInfo.richtung === "N" || dragInfo.richtung === "S";
                const txt = `${dragInfo.d >= 0 ? "+" : "−"}${Math.abs(dragInfo.d).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m · ${nordSued ? t("Tiefe") : t("Breite")} ${dragInfo.quer.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
                const w = px(6.5) * txt.length, h = px(16);
                return (
                  <g data-masstext transform={`rotate(${rot} ${cx} ${cy})`} pointerEvents="none">
                    <rect x={cx - w / 2} y={cy - h - px(6)} width={w} height={h} rx={px(3)} fill="#fff" stroke="#1d4ed8" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                    <text x={cx} y={cy - px(10)} fontSize={px(12)} fill="#1e3a8a" textAnchor="middle" className="tabular-nums">{txt}</text>
                  </g>
                );
              })()}
              {/* Hover-Hervorhebung: betroffene Kante(n) 2 px blau — aktive Ebene */}
              {hoverKanten.map((i) => {
                const p = griffPoly?.[i], q = griffPoly?.[(i + 1) % griffPoly.length];
                if (!p || !q) return null; // stale hover index after a vertex was removed
                return <line key={`hk${i}`} x1={mx(p.x)} y1={my(p.y)} x2={mx(q.x)} y2={my(q.y)} stroke="#1d4ed8" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
              })}
              {/* Ecken-Griffe: sichtbar 10 px (Hover 12 px, gefüllt), Trefferfläche 16 px,
                  fokussierbar (Tab), Pfeile 0,1 m / Shift 1 m, Entf löscht, Doppelklick löscht.
                  75-06 Task 3: rendern für die AKTIVE Ebene (ein Pfad). */}
              {(griffPoly || []).map((p, i) => {
                const aktiv = hover?.art === "ecke" && hover.idx === i;
                return (
                  <g key={`v${i}`}>
                    {fokus === i && (
                      <circle cx={mx(p.x)} cy={my(p.y)} r={px(9)} fill="none" stroke="#1d4ed8" strokeWidth={px(1.5)} strokeDasharray={`${px(2)} ${px(2)}`} pointerEvents="none" />
                    )}
                    <circle data-sicht="ecke" cx={mx(p.x)} cy={my(p.y)} r={px(aktiv ? 6 : 5)} fill={aktiv ? "#1d4ed8" : "#fff"} stroke="#1d4ed8" strokeWidth={px(1.5)}
                      pointerEvents="none" className="transition-colors duration-100 motion-reduce:transition-none" />
                    <circle data-griff="ecke" data-idx={i} cx={mx(p.x)} cy={my(p.y)} r={px(8)} fill="transparent" stroke="none"
                      tabIndex={0} role="button" aria-label={`${t("Ecke")} ${i + 1}`} style={{ cursor: ECKE_CURSOR, outline: "none" }}
                      onPointerDown={onDown("vert", i)} onDoubleClick={onDeleteVert(i)}
                      onPointerEnter={() => setHover({ art: "ecke", idx: i })} onPointerLeave={() => setHover(null)}
                      onFocus={() => setFokus(i)} onBlur={() => setFokus(null)} onKeyDown={onVertKey(i)}>
                      <title>{t("Ziehen: Ecke verschieben · Doppelklick/Entf: Ecke löschen · Pfeile: 0,1 m, Shift 1 m")}</title>
                    </circle>
                  </g>
                );
              })}
              {/* Einfüge-Griffe auf Kantenmitten (+ neue Ecke, sofort ziehbar): sichtbar 8 px, Treffer 16 px */}
              {(griffPoly || []).map((p, i) => {
                const q = griffPoly[(i + 1) % griffPoly.length];
                const cxm = mx((p.x + q.x) / 2), cym = my((p.y + q.y) / 2);
                const aktiv = hover?.art === "mitte" && hover.idx === i;
                return (
                  <g key={`e${i}`}>
                    <circle data-sicht="mitte" cx={cxm} cy={cym} r={px(aktiv ? 5 : 4)} fill={aktiv ? "#1d4ed8" : "#dbeafe"} stroke="#1d4ed8" strokeWidth={px(1)} pointerEvents="none" className="transition-colors duration-100 motion-reduce:transition-none" />
                    <text x={cxm} y={cym + px(2.5)} fontSize={px(8)} fill={aktiv ? "#fff" : "#1d4ed8"} textAnchor="middle" pointerEvents="none">+</text>
                    <circle data-griff="mitte" data-idx={i} cx={cxm} cy={cym} r={px(8)} fill="transparent" stroke="none" style={{ cursor: PLUS_CURSOR }}
                      onPointerDown={onInsertDown(i)}
                      onPointerEnter={() => setHover({ art: "mitte", idx: i })} onPointerLeave={() => setHover(null)}>
                      <title>{t("Klicken: neue Ecke einfügen")}</title>
                    </circle>
                  </g>
                );
              })}
              {/* BBox-Skalier-Griffe (Form proportional skalieren) — 9 px auf dem
                  Bildschirm. 75-06 Task 3: massing body only. */}
              {ebene === "baukoerper" && (
                <>
                  <rect data-griff="skala" x={mx(foot.x) - px(11)} y={my(foot.y) - px(11)} width={px(9)} height={px(9)} fill="#fff" stroke="#64748b" strokeWidth={px(1.5)} style={{ cursor: "nwse-resize" }} onPointerDown={onDown("nw")} />
                  <rect data-griff="skala" x={mx(foot.x + foot.w) + px(2)} y={my(foot.y + foot.d) + px(2)} width={px(9)} height={px(9)} fill="#fff" stroke="#64748b" strokeWidth={px(1.5)} style={{ cursor: "nwse-resize" }} onPointerDown={onDown("se")} />
                </>
              )}
              {/* 86-07: the drawn centre line (red, dashed) and, while drawing, a click catcher
                  over the whole plan — screen point → viewBox (getScreenCTM) → site metres,
                  snapped to 0,1 m like the corners (clampPt). */}
              {achse.length >= 1 && (
                <g pointerEvents="none" data-achse>
                  {achse.length >= 2 && (
                    <polyline points={achse.map((p) => `${mx(p.x)},${my(p.y)}`).join(" ")} fill="none" stroke="#dc2626" strokeWidth={px(2)} strokeDasharray={`${px(8)} ${px(4)}`} />
                  )}
                  {achse.map((p, i) => (
                    <circle key={`ap-${i}`} cx={mx(p.x)} cy={my(p.y)} r={px(4)} fill="#dc2626" data-testid="ms-achse-punkt" />
                  ))}
                </g>
              )}
              {achsModus && (
                <rect x={0} y={0} width={CANVAS_W} height={CANVAS_H} fill="transparent" style={{ cursor: "crosshair" }} data-testid="ms-achse-flaeche"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    const svg = svgRef.current;
                    const ctm = svg?.getScreenCTM?.();
                    if (!svg || !ctm) return;
                    const pt = svg.createSVGPoint();
                    pt.x = e.clientX; pt.y = e.clientY;
                    const u = pt.matrixTransform(ctm.inverse());
                    const p = clampPt({ x: (u.x - offX) / scale, y: (u.y - offY) / scale });
                    setEntwurf((a) => (a.length && Math.hypot(a[a.length - 1].x - p.x, a[a.length - 1].y - p.y) < 0.5 ? a : [...a, p]));
                  }}
                  onDoubleClick={achseFertig} />
              )}
              {/* 98-02: modelled bodies + drawing input (above the axis layer, below the scale bar) */}
              <ModellEbene m={modell} mx={mx} my={my} px={px} toSite={zuSite} breite={CANVAS_W} hoehe={CANVAS_H} leertaste={vp.leertaste} />
              {/* 75-05: Maßstabsbalken (geteilt mit BimPlan2D), Länge je Maßstab */}
              <ScaleBar x={12} y={CANVAS_H - 14} scale={scale} laengeM={lod.balkenM} />
              {/* north arrow — 75-06 Task 6 (D-P75-05), sign CORRECTED by 75-08
                  Task 5: project convention geographic = plan + north angle
                  (raumklima.azimutFromNormal, tesselierung.orientierungFuerBand)
                  ⇒ geographic north lies at PLAN azimuth −northAngle. 75-06
                  rotated +northAngle, which would contradict light/shadow in
                  the split view. Display only, like every rotation here. */}
              <g transform={`translate(${CANVAS_W - 26} 26)`} data-nordpfeil>
                <g transform={`rotate(${-nordWinkel})`}>
                  <line x1="0" y1="10" x2="0" y2="-10" stroke="#0f172a" strokeWidth="1.3" />
                  <path d="M0 -10 L3.5 -3 L-3.5 -3 Z" fill="#0f172a" />
                </g>
                <text x="0" y="22" fontSize="9" textAnchor="middle" fill="#0f172a">N</text>
              </g>
            </svg>
            {/* 75-04: Lehrling-Palette — folgt dem Zeiger mit Abstand, meidet Polygon und Rand */}
            <LehrlingPalette
              anker={cursorPx}
              meide={meideBox}
              viewport={viewportPx}
              zeilen={paletteZeilen}
              sichtbar={!!(hover || dragInfo) && !tabEingabe && paletteZeilen.length > 0}
            />
            {/* 75-03: Tab-Eingabe — exakte Verschiebung der Kante in Metern (Enter setzt, Esc stellt zurück) */}
            {tabEingabe && (
              <form
                className="absolute top-2 left-2 flex items-center gap-2 rounded-md border border-blue-300 bg-white/95 px-2 py-1 text-xs shadow"
                onSubmit={(e) => { e.preventDefault(); tabBestaetigen(); }}
              >
                <label className="text-slate-600" htmlFor="kante-eingabe">{t("Kante")} {tabEingabe.idx + 1} · {t("Verschiebung in Metern")}</label>
                <input
                  id="kante-eingabe" data-kante-eingabe type="number" step="0.01" autoFocus
                  className="w-24 rounded border border-slate-300 px-1.5 py-0.5 tabular-nums"
                  value={tabEingabe.wert}
                  onChange={(e) => setTabEingabe((v) => ({ ...v, wert: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); tabAbbrechen(); } }}
                />
                <button type="submit" className="rounded bg-slate-800 px-2 py-0.5 text-white">{t("Setzen")}</button>
                <button type="button" onClick={tabAbbrechen} className="rounded border border-slate-300 px-2 py-0.5">{t("Zurück")}</button>
              </form>
            )}
            {/* Zoom-Steuerung (Plan-Werkstatt-Viewport) — Chrome wie BimPlan2D */}
            <div className="absolute bottom-2 right-2 flex items-center gap-1 text-[11px]">
              <button onClick={() => vp.zoomBy(1 / 1.2)} className="w-6 h-6 rounded border border-slate-300 bg-white/90 text-slate-600 hover:bg-slate-100" aria-label="Verkleinern" title="Verkleinern">−</button>
              <span className="px-1 tabular-nums text-slate-500 select-none" title="Zoom-Stufe">{Math.round(vp.viewT.zoom * 100)}%</span>
              <button onClick={() => vp.zoomBy(1.2)} className="w-6 h-6 rounded border border-slate-300 bg-white/90 text-slate-600 hover:bg-slate-100" aria-label="Vergrößern" title="Vergrößern">+</button>
              <button onClick={vp.resetView} className="h-6 px-1.5 rounded border border-slate-300 bg-white/90 text-slate-600 hover:bg-slate-100" aria-label="Ansicht zurücksetzen" title="Zoom/Verschiebung zurücksetzen">⌖</button>
              <span className="w-2" />
              <button type="button" onClick={() => schritt("zurueck")} disabled={!undoStand.p && !verlauf?.kannZurueck} data-undo data-testid="ms-undo" className="w-6 h-6 rounded border border-slate-300 bg-white/90 text-slate-600 hover:bg-slate-100 disabled:opacity-40" aria-label={t("Rueckgaengig")} title={t("Rueckgaengig (Strg+Z)")}>↶</button>
              <button type="button" onClick={() => schritt("vor")} disabled={!undoStand.f && !verlauf?.kannVor} data-redo data-testid="ms-redo" className="w-6 h-6 rounded border border-slate-300 bg-white/90 text-slate-600 hover:bg-slate-100 disabled:opacity-40" aria-label={t("Wiederholen")} title={t("Wiederholen (Strg+Y)")}>↷</button>
            </div>
            </div>
            {/* 75-08 Task 5 G: split shows the iso RIGHT NEXT to the plan on
                the same state — dragging a corner updates the iso live. Same
                frame classes as the large 3D branch; aspectRatio keeps the
                height proportional in the narrow column. */}
            {viewMode === "split" && (
              <div className="w-full rounded-lg overflow-hidden border bg-slate-50" style={{ aspectRatio: "560 / 430" }}>
                <MassingView3D {...isoProps} />
              </div>
            )}
            </div>
            )}
            {/* 101-06: command line — which command runs and what the next input expects */}
            <ModellBefehlszeile m={modell} t={t} />
            <KontextmenueAnzeige menue={kontext.menue} schliessen={kontext.schliessen} testid="mm-kontextmenue" />
          </CardContent>
        </Card>

        {/* 98-07: parametric design with nodes (Grasshopper-like) — collapsed by default. */}
        <Card>
          <details data-testid="parametrik">
            <summary className="cursor-pointer select-none px-6 py-3 text-sm font-semibold">{t("Parametrik — Knoten verbinden")}</summary>
            <CardContent>
              <KnotenEditor graph={modell.graph} setGraph={modell.setGraph} ergebnis={modell.ergebnis} onBacken={modell.backen}
                onBeispiel={() => modell.beispiel({ x: site.w / 2, y: site.d / 2 })} t={t} />
            </CardContent>
          </details>
        </Card>

        <div className="grid sm:grid-cols-2 gap-4">
          <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Ruler className="w-4 h-4" /> Baukörper</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {/* 72-01 A-4: Zeichenfeld-Slider entfallen — die Fläche kommt aus
                  dem site_parcel (eine Quelle). Hinweis, woher sie stammt. */}
              <div className="text-xs text-slate-500 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
                {flaechenQuelle === "zeichenfeld"
                  ? <>Kein Grundstück übernommen — Zeichenfeld {site.w} × {site.d} m [ASSUMED]. Standort im Baufeld-Reiter übernehmen.</>
                  : <>Grundstücksfläche ({flaechenQuelleText}): <b>{Math.round(siteArea).toLocaleString("de-DE")} m²</b> — GRZ/GFZ rechnen auf dieser Fläche.</>}
                {flaechenQuelle === "massgeblich" && gezeichnetM2 > 0 && Math.abs(gezeichnetM2 - siteArea) >= 1 && (
                  <div className="mt-1 text-warnung" data-testid="ms-flaeche-abweichung" data-gezeichnet-m2={Math.round(gezeichnetM2)}>
                    {t("Gezeichnete Parzelle")}: {Math.round(gezeichnetM2).toLocaleString("de-DE")} m² ({t("Abweichung")} {Math.round(gezeichnetM2 - siteArea).toLocaleString("de-DE", { signDisplay: "always" })} m²)
                  </div>
                )}
              </div>
              {/* fix/projekt-daten-sync (issue 2): the same comparison Baufeld-Planung shows — its blocks are a separate store */}
              {(() => {
                const a = baukoerperAbgleich({ buildings, parcel, hauptFootprintM2: footArea, hauptGeschosse: floors });
                if (!a.abweichend) return null;
                return (
                  <div className="text-xs rounded-md border border-warnung-rand bg-warnung-flaeche px-2 py-1.5 text-warnung" data-testid="ms-baukoerper-abgleich"
                    data-baufeld-bgf={a.baufeld.bgfM2} data-massing-bgf={a.massing.bgfM2} data-weitere={a.weitere.length}>
                    {t("Baufeld-Planung")}: {a.baufeld.anzahl} {t("Baukörper")} = {a.baufeld.bgfM2.toLocaleString("de-DE")} m² BGF · {t("hier (Hauptbaukörper)")}: {a.massing.bgfM2.toLocaleString("de-DE")} m² BGF.
                    {a.weitere.length > 0 && <> {t("Nicht im Massing")}: {a.weitere.map((w) => `${w.grundM2.toLocaleString("de-DE")} m² × ${w.geschosse}`).join(", ")}.</>}
                  </div>
                );
              })()}
              <Slider label="Geschosse" value={floors} min={1} max={25} step={1} unit=" OG" set={setFloorsVonHand} />
              {/* 107-02: the slider sets ALL storeys (also the rows of an existing storey table), like the height input of the BIM studio */}
              {/* 108-12 (finding 15b): differing storey heights are listed per storey; the slider then sets ALL storeys only after the
                  person unlocked it on purpose - no single value next to a table that says otherwise */}
              {hoehenUebersicht.jeGeschoss && (
                <div className="text-xs text-muted-foreground rounded-md border border-border bg-muted px-2 py-1.5" data-testid="ms-geschosshoehen">
                  <div className="font-medium text-foreground">{t("Geschosshöhen je Geschoss")}</div>
                  <div>{hoehenText} m</div>
                </div>
              )}
              <Slider label="Geschosshöhe" value={floorH} min={2.5} max={4.5} step={0.1} unit=" m" set={(v) => { setFloorH(v); store.setAlleGeschosshoehen(v); }}
                gesperrt={hoehenUebersicht.ungleich && !hoehenFrei} anzeige={hoehenUebersicht.ungleich && !hoehenFrei ? t("je Geschoss") : undefined} />
              {hoehenUebersicht.ungleich && (
                <div className="text-[11px] leading-snug text-muted-foreground" data-testid="ms-geschosshoehe-hinweis">
                  {hoehenFrei
                    ? t("Der Regler setzt alle Geschosse auf einen Wert (auch das Untergeschoss); der Kniestock bleibt.")
                    : <>
                      {t("Einzelne Geschosshöhen ändern im Gebäudemodell (Geschosstabelle).")}{" "}
                      <button type="button" className="underline text-foreground" onClick={() => setHoehenFrei(true)} data-testid="ms-geschosshoehe-frei">{t("Alle Geschosse gleich setzen")}</button>
                    </>}
                </div>
              )}
              {/* 108-12 (finding 15a): dwellings / parking spaces by hand per project (empty = automatic, placeholder = automatic value) */}
              {onKennzahlenHandChange && (
                <div className="grid grid-cols-2 gap-2" data-testid="ms-kennzahlen-hand">
                  {dichteKpis.some((k) => k.key === "wohneinheiten") && (
                    <label className="text-xs text-muted-foreground space-y-0.5">
                      <span className="block">{t("Wohneinheiten von Hand")}</span>
                      <input type="number" min={0} step={1} inputMode="numeric" data-testid="ms-we-hand"
                        className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
                        value={handWert("wohneinheiten")} placeholder={`${t("automatisch")} ${autoWert("wohneinheiten") ?? ""}`}
                        aria-invalid={handEntwurf.wohneinheiten?.ungueltig || undefined}
                        onChange={(e) => handEingabe("wohneinheiten", e.target)} onBlur={() => handEntwurfWeg("wohneinheiten")} />
                    </label>
                  )}
                  <label className="text-xs text-muted-foreground space-y-0.5">
                    <span className="block">{t("Stellplätze von Hand")}</span>
                    <input type="number" min={0} step={1} inputMode="numeric" data-testid="ms-stpl-hand"
                      className="w-full rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
                      value={handWert("stellplaetze")} placeholder={`${t("automatisch")} ${autoWert("stellplaetze") ?? ""}`}
                      aria-invalid={handEntwurf.stellplaetze?.ungueltig || undefined}
                      onChange={(e) => handEingabe("stellplaetze", e.target)} onBlur={() => handEntwurfWeg("stellplaetze")} />
                  </label>
                  {(handEntwurf.wohneinheiten?.ungueltig || handEntwurf.stellplaetze?.ungueltig) && (
                    <div className="col-span-2 text-[11px] text-destructive" data-testid="ms-hand-ungueltig">{t("Nur ganze Zahlen ab 0 — nicht gespeichert")}</div>
                  )}
                </div>
              )}
              <div className="border-t pt-2 mt-1 space-y-3">
                {/* 75-13: escape-route paths from the workshop solver — only meaningful
                    while the workshop rule "Rettungsweg" is on (the label says so). */}
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600" title={t("Lauflinie vom tiefsten Punkt jeder WE durch Zimmertür und Diele bis zur Treppenraum-Tür (MBO §35 Abs. 2); Ringe = Türen; rot gestrichelt = Näherung")}>
                  <input type="checkbox" checked={showRettungsweg} onChange={(e) => setShowRettungsweg(e.target.checked)} className="accent-red-600" data-testid="ms-rettungsweg" />
                  {t("Rettungsweg zeigen")}
                  {showRettungsweg && wtLayer?.regeln?.rettungsweg !== true && (
                    <span className="text-[11px] font-normal text-amber-700">— {t("Werkstatt-Regel „Rettungsweg“ ist aus")}</span>
                  )}
                  {rettungswegAktiv && rettungswege.some((r) => r.warn) && (
                    <span className="text-[11px] font-normal text-red-700" data-testid="ms-rettungsweg-warn">{rettungswege.filter((r) => r.warn).length} × &gt; 35 m</span>
                  )}
                </label>
                {/* 75-17: plain-text reason when the inner leg is not walked through real doors. */}
                {rettungswegAktiv && (() => {
                  const art = rettungswege.find((r) => r.innenNaeherung)?.innenArt;
                  return art && RETTUNGSWEG_INNEN_NAEHERUNG[art] ? (
                    <div className="text-[11px] text-amber-800" data-testid="ms-rettungsweg-naeherung">
                      {t("Näherung innen")}: {t(RETTUNGSWEG_INNEN_NAEHERUNG[art])}
                    </div>
                  ) : null;
                })()}
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <input type="checkbox" checked={showAbstand} onChange={(e) => setShowAbstand(e.target.checked)} className="accent-primary" />
                    Abstandsflächen (Studie)
                  </label>
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-full border ${
                      !boundaryKnown
                        ? "text-amber-700 border-amber-200 bg-amber-50"
                        : conflictCount
                        ? "text-rose-600 border-rose-200 bg-rose-50"
                        : "text-erfolg border-erfolg-rand bg-erfolg-flaeche"
                    }`}
                  >
                    {!boundaryKnown
                      ? "nicht prüfbar: kein Grundstück gezeichnet"
                      : conflictCount
                      ? `${conflictCount} Konflikt(e) mit Parzellengrenze`
                      : "innerhalb der Parzelle"}
                  </span>
                </div>
                <Slider label={`Faktor (x H) — Tiefe ${tiefeLabel} m`} value={abstandFaktor} min={0.2} max={1} step={0.05} unit=" H" set={setAbstandFaktor} />
                <Slider label="Mindesttiefe" value={abstandMin} min={2.5} max={6} step={0.5} unit=" m" set={setAbstandMin} />
                {/* Persistenter Hinweis: Studie, kein bauordnungsrechtlicher Nachweis (KD-05) */}
                <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] leading-snug text-amber-800">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    <strong>Studie, kein Abstandsflächen-Nachweis.</strong> Dargestellt wird ein frei
                    gewählter Streifen der Tiefe max({abstandFaktor.toFixed(2)}&nbsp;H; {abstandMin.toLocaleString("de-DE")}&nbsp;m)
                    vor jeder Fassade. Nicht berücksichtigt sind unter anderem das Schmalseitenprivileg,
                    die 16-m-Regel, die landesspezifischen Faktoren und Mindesttiefen der jeweiligen LBO,
                    Überdeckungsverbote, Grenzbebauung nach Planrecht sowie untergeordnete Bauteile.
                    Maßgeblich sind die Landesbauordnung und der Bebauungsplan.
                    {boundaryKnown
                      ? " Der Grenzbezug wird gegen die Parzelle aus der Baufeld-Planung geprüft; deren Katasterrichtigkeit ist Voraussetzung."
                      : " Ohne gezeichnete Parzelle gibt es keinen Grenzbezug — die Streifen sind grau und ohne Aussage zur Grenze."}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card><CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Sun className="w-4 h-4 text-amber-500" /> {t("Sonne & Verschattung")}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <input type="checkbox" checked={showShadow} onChange={(e) => setShowShadow(e.target.checked)} className="accent-slate-700" />
                {t("Schatten anzeigen")}
              </label>
              <Slider label={`${t("Monat")} (${MONTHS[month - 1]})`} value={month} min={1} max={12} step={1} unit="" set={(v) => { setMonth(v); setTagImJahr(null); }} />
              <Slider label={t("Uhrzeit")} value={hour} min={4} max={21} step={0.5} unit=":00" set={setHour} />
              <details data-testid="ms-besonnung" onToggle={(e) => setBesonnungOffen(/** @type {HTMLDetailsElement} */ (e.currentTarget).open)}>
                <summary className="cursor-pointer text-xs font-medium text-slate-600">{t("Sonnenstunden je Fassade")}</summary>
                {besonnungOffen && (
                  <table className="mt-1 w-full text-[11px] tabular-nums" data-testid="ms-besonnung-tabelle">
                    <thead><tr className="text-slate-500"><th className="text-left">{t("Fassade")}</th>{STICHTAGE.map((d) => <th key={d.key} className="text-right">{d.label}</th>)}</tr></thead>
                    <tbody>
                      {fassaden.map((f) => (
                        <tr key={f.idx} data-testid="ms-besonnung-zeile" data-richtung={f.richtung}>
                          <td>{f.richtung} · {f.laenge_m.toLocaleString("de-DE", { maximumFractionDigits: 1 })} m</td>
                          {STICHTAGE.map((d) => (
                            <td key={d.key} className="text-right" title={t("{s} h Sonne, {v} h verschattet von {d} h Tag").replace("{s}", String(f.tage[d.key].sonne_h)).replace("{v}", String(f.tage[d.key].schatten_h)).replace("{d}", String(f.tage[d.key].tag_h))}>
                              {f.tage[d.key].sonne_h.toLocaleString("de-DE")} / <span className="text-slate-400">{f.tage[d.key].schatten_h.toLocaleString("de-DE")}</span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-1 text-[10px] text-slate-400">{t("Stunden Sonne / verschattet, wahre Ortszeit, Sonne ab 5° Höhe; Nachbarn nur bei eingeblendeten Nachbarn")}</p>
              </details>
              <details data-testid="ms-aussenraum" onToggle={(e) => setAussenOffen(/** @type {HTMLDetailsElement} */ (e.currentTarget).open)}>
                <summary className="cursor-pointer text-xs font-medium text-foreground">{t("Außenraum: Lärm, Sonne, Wind")}</summary>
                {aussenOffen && (
                  <React.Suspense fallback={null}>
                    <AussenraumKarte projektId={project?.id} standort={project?.location} lat={lat} nordwinkel={nordWinkel} siteW={site.w} siteD={site.d} flaeche={aussenFlaeche}
                      koerper={aussenKoerper} nachbarn={showNeighbors ? neighbors : KEINE} onKarte={setAussenKarte} />
                  </React.Suspense>
                )}
              </details>
              {/* 75-08 Task 5 C: reference-day + hour presets (Blatt 08). The
                  day buttons set month AND tagImJahr (the explicit day-of-year
                  path); the hour buttons set the true-local-solar-time hour.
                  Native buttons (each new shadcn instance counts as tsc debt). */}
              <div className="pt-1">
                <div className="text-[10px] font-medium text-slate-500 mb-1">{t("Stichtage")}</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Stichtage")}>
                  {SONNEN_PRESETS.tage.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      data-testid="ms-sonne-preset"
                      data-tag={p.tagImJahr}
                      aria-pressed={tagImJahr === p.tagImJahr}
                      onClick={() => { setMonth(p.monat); setTagImJahr(p.tagImJahr); }}
                      className={`rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors ${tagImJahr === p.tagImJahr ? "border-amber-500 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pt-1">
                <div className="text-[10px] font-medium text-slate-500 mb-1">{t("Uhrzeit (wahre Ortszeit)")}</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Uhrzeit (wahre Ortszeit)")}>
                  {SONNEN_PRESETS.stunden.map((h) => (
                    <button
                      key={h}
                      type="button"
                      data-testid="ms-sonne-preset"
                      data-stunde={h}
                      aria-pressed={hour === h}
                      onClick={() => setHour(h)}
                      className={`rounded-md border px-2 py-0.5 text-xs tabular-nums transition-colors ${hour === h ? "border-amber-500 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                    >
                      {String(h).padStart(2, "0")}:00
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded bg-amber-50 p-2 text-center" data-testid="ms-sonne-hoehe"><div className="text-sm font-bold text-amber-700">{sun.elevation.toFixed(0)}°</div><div className="text-[10px] text-slate-500">{t("Sonnenhöhe")}</div></div>
                <div className="rounded bg-amber-50 p-2 text-center" data-testid="ms-sonne-azimut"><div className="text-sm font-bold text-amber-700">{sun.azimuth.toFixed(0)}°</div><div className="text-[10px] text-slate-500">{t("Azimut (v. N)")}</div></div>
              </div>
              <p className="text-[11px] text-slate-400">{sun.elevation <= 3 ? t("Sonne unter dem Horizont — kein Schattenwurf.") : `${t("Schattenlänge")} ≈ ${(hoeheKoerper / Math.tan(sun.elevation * Math.PI / 180)).toFixed(0)} m`}</p>
            </CardContent>
          </Card>
        </div>

        {/* Drittes Fenster: echtes 3D des freien Baukörpers + Abstandsflächen */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="w-4 h-4" /> Massing 3D & Abstandsflächen
              <span className="text-sm font-normal text-slate-500">— freie Form extrudiert, Abstandsflächen am Boden (Studie)</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {/* 75-08 Task 5 H: ONE iso instance in every mode. The lower card
                renders the iso ONLY in 2D mode; in Iso/split the large window
                above already shows it — a second WebGL context here would be
                the pre-existing double-instance bug. A hint sentence (i18n)
                replaces it. Kamera state travels via isoKameraRef. */}
            {viewMode === "2d" ? (
              <div className="h-80 rounded-lg overflow-hidden">
                <MassingView3D {...isoProps} />
              </div>
            ) : (
              <p className="px-4 py-6 text-sm text-slate-500" data-testid="ms-iso-hinweis">
                {t("Die Iso-Ansicht läuft oben im großen Fenster.")}
              </p>
            )}
            {showAbstand && !boundaryKnown && (
              <p className="px-4 py-2 text-[11px] text-amber-700 border-t">
                {t("Abstandsflächen ohne Grenzbezug — kein Grundstück gezeichnet. Die grüne Einfärbung im 3D bedeutet hier")} <strong>{t("nicht")}</strong> {t("„eingehalten\".")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* KPIs + 3D */}
      <div className="space-y-4 ws:min-h-0 ws:overflow-y-auto ws:pr-1">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Building2 className="w-4 h-4" /> Kennzahlen <span className="text-xs font-normal text-slate-400 ml-auto">[{store.unit}]</span></CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-1.5">
            <KPI icon={Maximize2} label="Grundstück" value={`${Math.round(siteArea).toLocaleString("de-DE")} m²`} sub={flaechenQuelleText} tint="text-slate-500" testid="ms-kpi-grundstueck" />
            <KPI icon={Building2} label="Bebaut (BF)" value={`${Math.round(footArea).toLocaleString("de-DE")} m²`} tint="text-muted-foreground" />
            <KPI icon={Layers} label="GRZ" value={grz.toFixed(2)} sub={`${grz > 0.4 ? "über Regelwert 0,4" : "≤ 0,4 ok"} · auf ${flaechenQuelleText}`} tint="text-muted-foreground" />
            {/* 108-12 (finding 15c): the GFZ counts the full storeys only (BauNVO § 20 Abs. 3) - with a basement its area is named, it differs from the BGF */}
            <KPI icon={Layers} label={t("GFZ (Vollgeschosse)")} value={gfz.toFixed(2)} testid="ms-kpi-gfz" title={t(GFZ_BASIS_HINWEIS)}
              sub={`${gfz > 1.2 ? "hoch" : "moderat"} · auf ${flaechenQuelleText}${gfUntertitel ? ` · ${gfUntertitel}` : ""}`} tint="text-muted-foreground" />
            {/* 75-06 Task 5 (MS-06): envelope violation as a number — only when
                an envelope exists; concave envelopes honestly without m². */}
            {baufeldBekannt && (
              <KPI
                icon={Maximize2}
                label={t("außerhalb des Baufelds")}
                testid="ms-kpi-ausserhalb"
                value={ausserhalb?.m2 == null ? t("Anteil außerhalb") : `${Math.round(ausserhalb.m2).toLocaleString("de-DE")} m²`}
                sub={ausserhalb?.m2 == null
                  ? t("Baufeld nicht konvex — Fläche nicht berechenbar [ASSUMED]")
                  : ausserhalb?.hatAnteilAusserhalb ? t("Baukörper ragt über das Baufeld") : t("innerhalb des Baufelds")}
                tint={ausserhalb?.hatAnteilAusserhalb ? "text-rose-500" : "text-erfolg"}
              />
            )}
            {/* 108-08: no envelope drawn → the same figure against the parcel */}
            {ausserhalbParzelle && (
              <KPI
                icon={Maximize2}
                label={t("außerhalb der Parzelle")}
                testid="ms-kpi-ausserhalb-parzelle"
                value={ausserhalbParzelle.m2 == null ? t("Anteil außerhalb") : `${Math.round(ausserhalbParzelle.m2).toLocaleString("de-DE")} m²`}
                sub={ausserhalbParzelle.m2 == null
                  ? t("Parzelle nicht konvex — Fläche nicht berechenbar [ASSUMED]")
                  : ausserhalbParzelle.hatAnteilAusserhalb ? t("Baukörper ragt über die Parzelle") : t("innerhalb der Parzelle")}
                tint={ausserhalbParzelle.hatAnteilAusserhalb ? "text-destructive" : "text-erfolg"}
              />
            )}
            {/* 75-02 (MS-02): Proportion nach der φ-Hausregel — Bürostandard, kein Normbezug */}
            <KPI
              icon={Ruler}
              label={t("Proportion")}
              value={proportion.status === "offen" ? "—" : proportion.status === "gruen" ? `${proportion.text} ✓` : `1 : ${proportion.verhaeltnis.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              sub={`${proportion.status === "gelb" ? proportion.text : t("Bürostandard φ [ASSUMED]")}${proportion.naeherung ? ` · ${t("Bbox-Näherung")}` : ""}`}
              tint={proportion.status === "gruen" ? "text-erfolg" : "text-amber-500"}
            />
            {/* 108-12 (finding 15c): BGF after DIN 277 over ALL storeys, basements included; without a basement the old value and no subtitle */}
            {/* run-B review (finding 1): both BGF figures, named the same way in every view (massing/bgfKennzahlen.js BGF_BEZEICHNUNG) */}
            <KPI icon={Building2} label={t(BGF_BEZEICHNUNG.gesamt)} title={t(BGF_BEZEICHNUNG.gesamt)} value={`${Math.round(bgfDin277).toLocaleString("de-DE")} m²`} tint="text-muted-foreground" testid="ms-kpi-bgf"
              sub={flaechen.untergeschosse > 0
                ? t("DIN 277, alle Geschosse · davon Untergeschoss {{ug}} m²").replace("{{ug}}", Math.round(flaechen.untergeschossFlaeche_m2).toLocaleString("de-DE"))
                : t("DIN 277, alle Geschosse · kein Untergeschoss")} />
            <KPI icon={Building2} label={t(BGF_BEZEICHNUNG.oberirdisch)} title={t(BGF_BEZEICHNUNG.oberirdisch)} value={`${Math.round(bgf).toLocaleString("de-DE")} m²`} tint="text-muted-foreground" testid="ms-kpi-bgf-oberirdisch"
              sub={t("Geschosse über Gelände · {{n}} Geschosse").replace("{{n}}", String(flaechen.geschosse))} />
            {grob.netto != null && (
              <KPI icon={Euro} label={t("Grobkosten KG 300 + 400 (Annahme)")} testid="ms-kpi-grobkosten"
                value={grob.netto.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}
                title={t("BGF × Kennwert der Gebäudeart × Faktor des Standards, netto — Orientierung, kein Angebot")}
                sub={`${grob.titel} · ${(grob.eur_m2 ?? 0).toLocaleString("de-DE")} €/m² BGF${grob.bestand ? ` · ${t("Kennwert für Neubau")}` : ""}${grob.angenommen ? ` · ${t("Bauaufgabe angenommen")}` : ""}`} />
            )}
            {/* 108-11: with the roof of the building model the ridge height, the eaves as second value */}
            <KPI
              icon={Ruler}
              label="Höhe"
              value={`${hoeheKoerper.toFixed(1)} m`}
              sub={hauptdach
                ? t("First · Traufe {{traufe}} m").replace("{{traufe}}", hauptdach.traufhoehe_m.toFixed(2))
                : modellDachFelder?.ladeFehler ? t("Dach des Gebäudemodells nicht geladen") : undefined}
              tint="text-slate-500"
              testid="ms-kpi-hoehe"
            />
            {/* 108-11: gross volume of the body with its roof (only with a pitched roof; the BGF above stays per storey) */}
            {hauptdach && (
              <KPI
                icon={Building2}
                label={t("BRI (Studie)")}
                value={`${Math.round(hauptdach.bri_m3).toLocaleString("de-DE")} m³`}
                sub={(hauptdach.fusshoehe_m < 0 ? t("davon Dach {{dach}} m³, ab Unterkante Untergeschoss") : t("davon Dach {{dach}} m³, ab ±0,00"))
                  .replace("{{dach}}", Math.round(hauptdach.dachVolumen_m3).toLocaleString("de-DE"))
                  + (hauptdach.dachUeberRahmen ? ` · ${t("Näherung (Dach über Rahmen)")}` : "")}
                tint="text-muted-foreground"
                testid="ms-kpi-bri"
              />
            )}
            {/* 72-01 A-5: Dichte-Kennzahlen je Projekttyp — bei Gewerbe stehen
                hier Arbeitsplätze statt „Wohneinheiten" (Befund N-05). */}
            {dichteKpis.map((kpi) => (
              <KPI
                key={kpi.key}
                icon={kpi.icon === "home" ? Home : kpi.icon === "car" ? Car : Users}
                label={kpi.label}
                value={kpi.quelle === "schaetzung" ? `~${kpi.value}` : `${kpi.value}`}
                sub={dichteSub(kpi)}
                testid={`ms-kpi-${kpi.key}`}
                tint={kpi.icon === "car" ? "text-slate-500" : "text-amber-500"}
              />
            ))}
            <KPI icon={Home} label="Räume" value={zones.length} sub={`Σ ${Math.round(zonesArea).toLocaleString("de-DE")} m²`} tint="text-muted-foreground" testid="ms-kpi-raeume" />
            <KPI
              icon={Maximize2}
              label="Abstandsflächen (Studie)"
              value={!boundaryKnown ? "nicht prüfbar" : conflictCount ? `${conflictCount} ⚠` : "in Parzelle"}
              sub={
                abstandsTiefenText
                  ? [
                    !boundaryKnown ? t("kein Grundstück gezeichnet") : null,
                    `${abstandsTiefenText} (${abstandFaktor.toFixed(2)} H)`,
                    abstandHoehen?.some((k) => k.art === "giebel") ? giebelAnnahmeText : null,
                    zuschlagText,
                  ].filter(Boolean).join(" · ")
                  : !boundaryKnown
                  ? t("kein Grundstück gezeichnet")
                  : `Tiefe ${Math.max(abstandMin, abstandFaktor * height).toFixed(1)} m (${abstandFaktor.toFixed(2)} H)`
              }
              testid="ms-kpi-abstand"
              tint={!boundaryKnown ? "text-amber-500" : conflictCount ? "text-rose-500" : "text-erfolg"}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Building2 className="w-4 h-4" /> 3D-Massenmodell</CardTitle></CardHeader>
          {/* 108-11: with a roof the main body to scale with the roof of the building model; data-modelldach = load state of the record */}
          <CardContent className="h-72 p-0 rounded-lg overflow-hidden" data-modelldach={modellDachFelder?.ladeFehler ? "fehler" : modellDachFelder ? "geladen" : ""}>
            <BimModelViewer building={bimViewerGebaeude} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
