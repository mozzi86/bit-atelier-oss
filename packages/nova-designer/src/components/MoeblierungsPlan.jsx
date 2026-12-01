// Geschoss-Möblierungsplan (Phase 43, MOEBEL-02) — alle Räume eines Geschosses mit ihren
// Möbeln in EINEM Plan, als Overlay auf BimPlan2D (readOnly; Plan-Werkstatt Phase 34).
//
// In:  plan (usePlanModel: model, envOpenings, customWalls/-Columns/-Windows, storeys, unit),
//      zones (Store-Räume [{points,level,name,…}]), level, moeblierung-Zugriff über
//      keyFuer/itemsFuer/onItemsChange, Katalog, aktiver Raum (aktivKey).
// Out: Rendering + Verdrahtung. Geometrie und Checks kommen aus @designer/lib/moebel:
//      Ziehen (PW-02b-Hook in MoebelSchicht) → verschiebeItem (5-cm-Raster),
//      Doppelklick → drehen, Klick auf einen Raum → aktiver Raum (Katalog fügt
//      dort ein), Warnungen je Raum.
// Kein zweiter Editor: Hülle, Öffnungen, Innenwände zeichnet BimPlan2D (`elements`);
// die Möbel-Ebene selbst ist MoebelSchicht.jsx (75-09 Task 4) — geteilt mit dem
// WohnungsFokus, Drag/Rendering leben dort an EINER Stelle.
// W-1118-11 (work plan 3.2): movement areas PER OBJECT from the core module (@core/lib/bewegungsflaeche.js via
// lib/moebelBewegung.js) instead of the flat 1,00 m ASR band — switchable ("Bewegungsflächen"), level standard / DIN 18040-2
// B / R (stored as complexData.bewegung_stufe, the sheet reads it too); the warnings come from the same check (walls, door
// swings, other bodies, side distances). Warnings only, never a block (see the core module).

import React, { useMemo, useState } from "react";
import { AlertTriangle, RotateCw, Trash2, LayoutGrid } from "lucide-react";
import { Button } from "@core/components/ui/button";
import { useI18n } from "@core/lib/i18n";
import { polygonAreaM } from "@core/lib/useBuildingProgram";
import { werkstattTueren } from "@core/lib/werkstattBauteile";
import {
  moebelById, verschiebeItem,
  katalogFuerRaum, moebelMasseText, variantenVon, varianteTauschen,
} from "@designer/lib/moebel";
import {
  bewegungsPruefung, bewegungsRechtecke, raumTueren, modellTuerFlaechen, innenWaende, BEWEGUNG_STUFEN_PLAN,
} from "@designer/lib/moebelBewegung";
import MoebelSymbolBild from "./MoebelSymbolBild";
import BimPlan2D from "./BimPlan2D";
import { ebenenLevels, levelKlemmen, geschossLabel } from "@core/lib/bauteil/ebenen.js";
import KatalogPanel from "./KatalogPanel";
import MoebelSchicht from "./MoebelSchicht";
import { MoebelLegende } from "./MoebelDraufsicht";

// 107-13: storey names incl. basements ("1. UG") come from @core (bauteil/ebenen.js geschossLabel), imported above

// BBox-Mitte einer Zone (Meter) — Einfügepunkt neuer Möbel.
function zonenMitte(zone) {
  const xs = zone.points.map((p) => p.x), zs = zone.points.map((p) => p.z);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...zs) + Math.max(...zs)) / 2 };
}

/**
 * Geschoss-Möblierungsplan.
 * @param {object} p
 * @param {object} p.plan usePlanModel-Ergebnis
 * @param {Array<object>} p.zones Store-Räume aller Geschosse
 * @param {number} p.level aktives Geschoss (0 = EG)
 * @param {(lvl:number) => void} p.onLevelChange
 * @param {(zone:object) => string} p.keyFuer Schlüssel einer Zone in complexData.moeblierung
 * @param {(zone:object) => Array<object>} p.itemsFuer Möbel einer Zone
 * @param {(zone:object, items:Array<object>) => void} p.onItemsChange
 * @param {Array<object>} p.katalog Möbelkatalog ([{gruppe, typen}])
 * @param {string|null} p.aktivKey Schlüssel des aktiven Raums
 * @param {(key:string|null) => void} p.onAktivChange
 * @param {"standard"|"B"|"R"} [p.bewegungStufe] W-1118-11: level of the movement areas (complexData.bewegung_stufe), default standard
 * @param {(stufe: "standard"|"B"|"R") => void} [p.onBewegungStufeChange] writes the level; without it the choice is local only
 */
export default function MoeblierungsPlan({
  plan, zones, level, onLevelChange, keyFuer, itemsFuer, onItemsChange, katalog, aktivKey, onAktivChange,
  bewegungStufe = "standard", onBewegungStufeChange,
}) {
  const { t } = useI18n();
  const storeys = Math.max(1, Math.round(plan?.storeys || 1));
  // 107-13 (D-BK-20): the clamp to ≥ 0 is gone — the levels are the model's storey list (basements −1 … −U included), so a basement
  // room lands on its own level instead of the ground floor; without basements level −1 still clamps to 0 as before
  // (ebenenLevels/levelKlemmen hold the one fallback 0 … storeys − 1 while no model is there)
  const levels = ebenenLevels(plan?.model, storeys);
  const lvl = levelKlemmen(levels, level);
  const zonenImLevel = useMemo(
    () => (zones || []).filter((z) => (z.level ?? 0) === lvl && Array.isArray(z.points) && z.points.length >= 3),
    [zones, lvl],
  );
  const zoneZuKey = (key) => zonenImLevel.find((z) => keyFuer(z) === key) || null;
  const aktiv = aktivKey ? zoneZuKey(aktivKey) : null;
  const [sel, setSel] = useState(null); // { key, id } des gewählten Möbels

  // W-1118-11: level of the movement areas — stored in the project when the host passes a setter, else local
  const [stufeLokal, setStufeLokal] = useState(/** @type {"standard"|"B"|"R"|null} */ (null));
  const stufe = onBewegungStufeChange ? (BEWEGUNG_STUFEN_PLAN.includes(bewegungStufe) ? bewegungStufe : "standard") : stufeLokal || "standard";
  const setzeStufe = (/** @type {"standard"|"B"|"R"} */ s) => (onBewegungStufeChange ? onBewegungStufeChange(s) : setStufeLokal(s));
  const [zeigeBewegung, setZeigeBewegung] = useState(true);
  // door swings and walls of this storey that the movement areas must keep clear of
  const bauteilTueren = useMemo(() => werkstattTueren(zonenImLevel), [zonenImLevel]);
  const modellTueren = useMemo(() => modellTuerFlaechen({ customWalls: plan?.customWalls, customWindows: plan?.customWindows, level: lvl }), [plan?.customWalls, plan?.customWindows, lvl]);
  const waendeImLevel = useMemo(() => (plan?.customWalls || []).filter((/** @type {any} */ w) => (w?.level || 0) === lvl), [plan?.customWalls, lvl]);

  // Warnungen je Raum des Geschosses — W-1118-11: one check per object (movement area vs walls, door swings, bodies; body vs the
  // others' areas; side distances DIN 18022). Nur warn, nie fail (Haftung: Richtwerte zurückgezogener Normen, der Planer entscheidet).
  const warnungen = useMemo(() => {
    const out = [];
    const kollisionIds = new Set();
    zonenImLevel.forEach((z) => {
      const items = itemsFuer(z);
      if (!items.length) return;
      const r = bewegungsPruefung(items, z, { stufe, tueren: raumTueren(z, items, { bauteilTueren, modellTueren }), waende: innenWaende(z, waendeImLevel) });
      r.kollisionIds.forEach((id) => kollisionIds.add(id));
      r.warnungen.forEach((w) => {
        const text = t(w.schluessel).replace("{{name}}", w.werte.name).replace("{{anderes}}", w.werte.anderes).replace("{{quelle}}", t(w.werte.quelle));
        out.push({ ...w, text, raum: z.name || t("Raum"), key: keyFuer(z) });
      });
    });
    return { liste: out, kollisionIds };
  }, [zonenImLevel, itemsFuer, keyFuer, t, stufe, bauteilTueren, modellTueren, waendeImLevel]);

  const patchItems = (zone, fn) => onItemsChange(zone, fn(itemsFuer(zone)));
  const moveTo = (key, id, x, y) => {
    const z = zoneZuKey(key);
    if (z) patchItems(z, (items) => items.map((it) => (it.id === id ? verschiebeItem(it, x, y) : it)));
  };
  const rotate = (key, id) => {
    const z = zoneZuKey(key);
    if (z) patchItems(z, (items) => items.map((it) => (it.id === id ? { ...it, rot: ((it.rot || 0) + 90) % 360 } : it)));
  };
  // 115-11: swap the piece for another size of the same object (lib/moebel varianteTauschen keeps id, rotation, back edge)
  const variante = (key, id, typId) => {
    const z = zoneZuKey(key);
    if (z) patchItems(z, (items) => items.map((it) => (it.id === id ? varianteTauschen(it, typId) || it : it)));
  };
  const remove = (key, id) => {
    const z = zoneZuKey(key);
    if (z) patchItems(z, (items) => items.filter((it) => it.id !== id));
    setSel(null);
  };
  const addTyp = (typId) => {
    if (!aktiv) return;
    const m = zonenMitte(aktiv);
    // Einfügepunkt auf das Drag-Raster (5 cm) legen — sonst trägt das erste Möbel eine
    // ungerundete BBox-Mitte und springt beim ersten Ziehen um bis zu 2,5 cm.
    const item = { ...verschiebeItem({ id: `m${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, typ: typId, x: m.x, y: m.y, rot: 0 }, m.x, m.y) };
    patchItems(aktiv, (items) => [...items, item]);
    setSel({ key: aktivKey, id: item.id });
  };

  // Drag lives in MoebelSchicht (75-09 Task 4 — ONE furniture layer, shared with
  // the apartment focus); this host keeps state, snapping (verschiebeItem) and
  // persistence only.

  const selItem = sel ? (zoneZuKey(sel.key) ? itemsFuer(zoneZuKey(sel.key)).find((it) => it.id === sel.id) : null) : null;
  const gesamtMoebel = zonenImLevel.reduce((s, z) => s + itemsFuer(z).length, 0);

  if (!plan?.model) return null;

  return (
    <div className="space-y-3" data-testid="moeblierungs-plan">
      {/* Geschoss-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <LayoutGrid className="w-4 h-4 text-slate-500" />
        {levels.map((i) => {
          const n = (zones || []).filter((z) => (z.level ?? 0) === i && z.points?.length >= 3).length;
          return (
            <button
              key={i}
              type="button"
              data-testid={`mp-level-${i}`}
              onClick={() => onLevelChange?.(i)}
              className={`rounded border px-2 py-0.5 text-xs transition-colors ${i === lvl ? "border-sky-400 bg-sky-50 text-sky-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
            >
              {geschossLabel(i, t)} <span className="text-slate-400">({n})</span>
            </button>
          );
        })}
        <span className="ml-auto text-xs text-slate-500">
          {zonenImLevel.length} {t("Räume")} · {gesamtMoebel} {t("Möbel")}
          {aktiv ? <> · {t("aktiv")}: <b className="text-slate-700">{aktiv.name}</b></> : <> · {t("Raum anklicken, dann Katalog")}</>}
        </span>
      </div>

      <div className="grid lg:grid-cols-[1fr_190px] gap-3">
        <div className="space-y-2 min-w-0">
          <div className="rounded-lg border bg-white overflow-hidden">
            <BimPlan2D
              model={plan.model}
              mode="grundriss"
              level={lvl}
              storeyHeight={plan.storeyHeight}
              readOnly
              customZones={zones}
              envOpenings={plan.envOpenings}
              elements={{ customWalls: plan.customWalls, customColumns: plan.customColumns, customWindows: plan.customWindows }}
              unit={plan.unit}
              height={480}
              overlay={({ X, Z, SCALE, rawMeters, bounds }) => (
                // 75-09 Task 4: the shared furniture layer renders rooms, movement
                // areas, bodies and door symbols; visible output identical to the
                // Phase-43 inline version (same colours, strokes, texts, testids).
                <MoebelSchicht
                  prefix="mp"
                  X={X} Z={Z} SCALE={SCALE} rawMeters={rawMeters} bounds={bounds}
                  zonen={zonenImLevel}
                  keyFuer={keyFuer}
                  itemsFuer={itemsFuer}
                  aktivKey={aktivKey}
                  onAktivChange={onAktivChange}
                  sel={sel}
                  onSelect={setSel}
                  onMove={moveTo}
                  onRotate={rotate}
                  kollisionIds={warnungen.kollisionIds}
                  bewegungFuer={(item) => (zeigeBewegung ? bewegungsRechtecke(item, stufe) : [])}
                />
              )}
            />
          </div>
          {/* W-1118-11: show / hide the movement areas, level of the norm */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground" data-testid="mp-bewegung-leiste">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={zeigeBewegung} onChange={(e) => setZeigeBewegung(e.target.checked)} data-testid="mp-bewegung-zeigen" />
              {t("Bewegungsflächen")}
            </label>
            <label className="inline-flex items-center gap-1">
              {t("Maßstab der Bewegungsflächen")}
              <select className="h-7 rounded border border-input bg-background px-1 text-xs" value={stufe} data-testid="mp-bewegung-stufe"
                onChange={(e) => setzeStufe(/** @type {"standard"|"B"|"R"} */ (e.target.value))}>
                <option value="standard">{t("Standard (DIN 18022 / DIN 18011)")}</option>
                <option value="B">{t("Barrierefrei (DIN 18040-2, 1,20 m)")}</option>
                <option value="R">{t("Rollstuhlgerecht (DIN 18040-2, 1,50 m)")}</option>
              </select>
            </label>
          </div>
          <MoebelLegende bewegung={zeigeBewegung ? t("Bewegungsfläche je Objekt") : null} kollision={t("Konflikt (Hinweis)")} />
          {selItem && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1.5" data-testid="mp-aktionen">
              <span className="text-xs font-medium text-sky-800 mr-1">
                {moebelById(selItem.typ)?.name || selItem.typ} · {zoneZuKey(sel.key)?.name}
              </span>
              <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => rotate(sel.key, sel.id)} data-testid="mp-drehen">
                <RotateCw className="w-3.5 h-3.5 mr-1" /> 90°
              </Button>
              {/* 115-11: size variants of the same object (washbasin 60/80/100/140 …); the back edge stays at the wall */}
              {variantenVon(selItem.typ).length > 1 && (
                <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  {t("Größe")}
                  <select
                    className="h-7 rounded border border-input bg-background px-1 text-xs"
                    value={selItem.typ}
                    data-testid="mp-variante"
                    onChange={(e) => variante(sel.key, sel.id, e.target.value)}
                  >
                    {variantenVon(selItem.typ).map((v) => <option key={v.id} value={v.id}>{v.name} · {moebelMasseText(v)}</option>)}
                  </select>
                </label>
              )}
              <Button type="button" variant="outline" size="sm" className="h-7 text-red-600" onClick={() => remove(sel.key, sel.id)} data-testid="mp-loeschen">
                <Trash2 className="w-3.5 h-3.5 mr-1" /> {t("Löschen")}
              </Button>
              <span className="text-[10px] text-slate-500 ml-auto">{t("Ziehen verschiebt (5-cm-Raster) · Doppelklick dreht")}</span>
            </div>
          )}
          {warnungen.liste.length > 0 && (
            <div className="space-y-1" data-testid="mp-warnungen">
              {warnungen.liste.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0 text-amber-600" />
                  <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => { onAktivChange?.(w.key); setSel({ key: w.key, id: w.itemId }); }}>
                    {w.raum}
                  </button>
                  <span>{w.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Katalog — fügt in den aktiven Raum ein */}
        <div className="space-y-2 self-start">
          {aktiv ? (
            <div className="text-[11px] text-slate-600">
              {t("Einfügen in")} <b>{aktiv.name}</b> · {Math.round(polygonAreaM(aktiv.points))} m²
            </div>
          ) : (
            <div className="text-[11px] text-amber-700" data-testid="mp-hinweis-raum">{t("Zuerst einen Raum im Plan anklicken.")}</div>
          )}
          {/* 115-11: the group that fits the active room comes first; every tile shows the plan symbol as preview */}
          <KatalogPanel
            titel={t("Möbelkatalog")}
            katalog={katalogFuerRaum(katalog, aktiv?.name)}
            onAdd={aktiv ? addTyp : undefined}
            chipTitle={(ty) => `${ty.name} (${moebelMasseText(ty)})`}
            renderChip={(ty) => (
              <span className="inline-flex items-center gap-1" data-katalog-typ={ty.id}>
                <MoebelSymbolBild typ={ty} groesse={22} />{ty.name}
              </span>
            )}
          />
        </div>
      </div>
    </div>
  );
}
