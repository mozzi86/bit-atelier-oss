import React, { useEffect, useMemo, useRef, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { Badge } from "@core/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@core/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash2, Save, Layers, Building2, Maximize2, Ruler, Boxes } from "lucide-react";
import { nutzungWechseln, USES, usageInfo, itemArea, autoStack, floorLabel, programmAusModell, programmStartwerte, flaechenNachDin277 } from "@designer/lib/spaceProgram";
import { useProject } from "@core/lib/ProjectContext";
import { programmAusBestand } from "@designer/lib/bestandsProgramm";
import { snapshotElemente } from "@core/lib/snapshotElemente";
import { useBuildingProgram, programMetrics } from "@core/lib/useBuildingProgram";
// 88-05: room book per room type (items[i].raumbuch), saved with the programme.
import RaumbuchTabelle from "./RaumbuchTabelle";
import { useI18n } from "@core/lib/i18n";

const m2 = (n) => `${Math.round(n).toLocaleString("de-DE")} m²`;

// Musterhaus review 15.12.2026, item 10: no example programme any more (it was a city quarter: 40 parking spaces, shops, 60 desks,
// 48 flats, 900 m² floor, 3500 m² site — shown for a single-family house too). Without a stored programme the tab starts empty
// and offers the rooms of the building model; floor area and site come from the model and the site plan, or stay empty.
const DEFAULT_ITEMS = [];

/** @param {{icon: any, label: string, value: any, sub?: any, tint?: string}} props */
const Stat = ({ icon: Icon, label, value, sub, tint }) => (
  <div className="rounded-lg bg-slate-50 p-3">
    <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1"><Icon className={`w-3.5 h-3.5 ${tint}`} /> {label}</div>
    <div className="text-xl font-bold text-slate-800">{value}</div>
    {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
  </div>
);

// Raumprogramm / area brief → BGF, required storeys and a vertical stacking diagram.

/**
 * @param {{siteArea?: number|null, modellGeladen?: boolean}} props siteArea = plot area of the OPEN project in m², null = not known or not
 *   loaded yet; modellGeladen = the shared store holds the building model of the open project (useBimModelSync). Until then the model
 *   figures belong to the previous project and are not used (finding A-4).
 */
export default function SpaceProgram({ siteArea: siteAreaProp = null, modellGeladen = false }) {
  const { t } = useI18n();
  const { projectId, project } = useProject();
  const store = useBuildingProgram();
  const pm = programMetrics(modellGeladen ? store : { footprintM: null });
  const [recId, setRecId] = useState(null);
  // the project whose stored programme is on screen; "Speichern" waits for it
  const [geladenFuer, setGeladenFuer] = useState(/** @type {string|null} */ (null));
  const [items, setItems] = useState(DEFAULT_ITEMS);
  // 0 / null = not known yet (no model footprint, no site drawn) — shown as missing, never as an example value
  const [footprint, setFootprint] = useState(pm.footArea > 0 ? Math.round(pm.footArea) : 0);
  const [siteArea, setSiteArea] = useState(/** @type {number|null} */ (siteAreaProp > 0 ? siteAreaProp : null));

  // Gezeichnete Grundstücksfläche aus der Baufeld-Planung übernehmen.
  useEffect(() => {
    if (siteAreaProp > 0) setSiteArea(siteAreaProp);
  }, [siteAreaProp]);
  const [efficiency, setEfficiency] = useState(0.8);

  // the values when the record arrives, not those of the render in which the project changed
  const quellen = useRef({ modellGeladen, footArea: pm.footArea, siteArea: siteAreaProp });
  quellen.current = { modellGeladen, footArea: pm.footArea, siteArea: siteAreaProp };
  useEffect(() => {
    setRecId(null); setGeladenFuer(null);
    if (!projectId) return undefined;
    let weg = false;
    bitApi.entities.SpaceProgram.filter({ project_id: projectId }).then((rows) => {
      if (weg) return;
      const r = rows[0] || null;
      const start = programmStartwerte(r, quellen.current);
      setRecId(r?.id ?? null);
      setItems(start.items.length ? start.items : DEFAULT_ITEMS);
      setFootprint(start.footprint); setSiteArea(start.siteArea); setEfficiency(start.efficiency);
      setGeladenFuer(projectId);
    }).catch((e) => {
      if (weg) return;
      console.error("[SpaceProgram]", e);
      toast.error(t("Das gespeicherte Raumprogramm konnte nicht geladen werden. Speichern ist gesperrt; bitte die Seite neu laden."));
    });
    return () => { weg = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Geschossfläche je Geschoss aus dem Gebäudemodell übernehmen (eine Quelle),
  // sofern dort ein Footprint gesetzt ist. Aktualisiert bei Änderung des Modells.
  useEffect(() => {
    if (pm.footArea > 0) setFootprint(Math.round(pm.footArea));
  }, [pm.footArea]);

  // ---- Brücke zum IFC-Bestand (26.08.2026) ---------------------------------------
  // Bis hierher war SpaceProgram vom echten Gebäude entkoppelt: ohne eigenen Datensatz
  // fiel der Reiter auf DEFAULT_ITEMS (Wohn-Vorgaben) zurück — auch bei einem Bürobau.
  // Der Bestand wird NICHT still übernommen: er wird angeboten, mit Herkunft und Zahlen,
  // und erst auf Klick eingesetzt.
  const [bestand, setBestand] = useState(null);
  useEffect(() => {
    if (!projectId) { setBestand(null); return; }
    let weg = false;
    Promise.all([
      bitApi.entities.BimSnapshot.filter({ project_id: projectId }).catch(() => []),
      bitApi.entities.AsrRaum.filter({ project_id: projectId }).catch(() => []),
    ]).then(async ([snaps, asr]) => {
      if (weg) return;
      const snap = (snaps || [])[0];
      if (!snap) { setBestand(null); return; }
      // 73-03: imported snapshots keep their elements in a blob (elemente_blob) — read them through the
      // one access path, otherwise the offer below never fires for an imported project.
      const { elemente, fehler } = await snapshotElemente(snap);
      if (weg) return;
      if (fehler) toast.error(fehler);
      const abgeleitet = programmAusBestand({ ...snap, elemente }, asr || []);
      setBestand(abgeleitet.kennzahlen.raeume > 0 ? abgeleitet : null);
    });
    return () => { weg = true; };
  }, [projectId]);

  const bestandUebernehmen = () => {
    if (!bestand?.items?.length) return;
    setItems(bestand.items);
    toast.success(`${bestand.kennzahlen.raeume} Räume aus dem IFC-Bestand übernommen `
      + `(${Math.round(bestand.kennzahlen.flaeche).toLocaleString("de-DE")} m² NUF) — „Speichern" schreibt sie ins Projekt.`);
  };

  // Musterhaus item 10: the rooms of the building model, summed per kind of room — offered, written only by "Speichern"
  const ausModell = useMemo(() => {
    const p = programmAusModell(modellGeladen ? store.zones : []);
    return p.kennzahlen.raeume > 0 ? p : null;
  }, [store.zones, modellGeladen]);
  const modellUebernehmen = () => {
    if (!ausModell) return;
    setItems(ausModell.items);
    if (pm.footArea > 0) setFootprint(Math.round(pm.footArea));
    toast.success(t("{{n}} Räume aus dem Gebäudemodell übernommen ({{m2}} m²) – „Speichern“ schreibt sie ins Projekt.")
      .replace("{{n}}", String(ausModell.kennzahlen.raeume)).replace("{{m2}}", Math.round(ausModell.kennzahlen.flaeche).toLocaleString("de-DE")));
  };

  // finding A-2: a zone left out of the sum is named, never dropped in silence
  const ausgelassenHinweis = ausModell && ausModell.ausgelassen.length > 0 && (
    <p className="text-[11px] text-muted-foreground" data-testid="sp-ausgelassen">
      {t("Nicht mitgezählt, weil die Zone andere Räume umschließt: {{namen}}").replace("{{namen}}", ausModell.ausgelassen.join(", "))}
    </p>
  );

  const setItem = (i, patch) => setItems((arr) => arr.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  const addItem = () => setItems((arr) => [...arr, { use: "wohnen", area: 70, count: 1 }]);
  const delItem = (i) => setItems((arr) => arr.filter((_, idx) => idx !== i));

  // DIN 277: TF and VF rows are shown but stay out of the NUF (Musterhaus review of item 10)
  const din277 = flaechenNachDin277(items);
  const totalNUF = din277.nuf;
  const ug = pm.untergeschosse || 0;
  // without a floor area there is nothing to stack (autoStack would fill 1-m² floors); the BGF total is still shown
  const stack = useMemo(() => (footprint > 0 ? autoStack(items, footprint, efficiency, ug)
    : { ...autoStack(items, 1e9, efficiency, ug), floors: [], floorsNeeded: 0 }), [items, footprint, efficiency, ug]);
  // finding A-7: without the basements of the model; still a programme value, which storeys count as full storeys (BauNVO § 20) is state law
  const gfz = siteArea > 0 ? stack.bgfOberirdisch / siteArea : null;
  const grz = siteArea > 0 && footprint > 0 ? footprint / siteArea : null;

  const save = async () => {
    if (!projectId || geladenFuer !== projectId) return; // recId is not known yet: the save would hit another record or make a second one
    const payload = { project_id: projectId, items, footprint: Number(footprint) || 0, site_area: siteArea > 0 ? Number(siteArea) : null, efficiency: Number(efficiency) };
    if (recId) await bitApi.entities.SpaceProgram.update(recId, payload);
    else { const r = await bitApi.entities.SpaceProgram.create(payload); setRecId(r.id); }
    toast.success("Raumprogramm gespeichert");
  };

  return (
    <div className="space-y-4">
      {pm.footArea > 0 && (
        <div className="text-xs text-muted-foreground bg-muted border border-border rounded px-2 py-1 inline-flex">
          {/* Musterhaus review of item 10: with basements the DIN 277 BGF and the storey count include them (pm.bgf stays above ground) */}
          Aus Gebäudemodell: BGF {Math.round(ug ? pm.bgfGesamt : pm.bgf).toLocaleString("de-DE")} m²{ug ? ` (${t("davon oberirdisch")} ${Math.round(pm.bgf).toLocaleString("de-DE")} m²)` : ""} · {pm.storeys + ug} Geschosse{ug ? ` (${ug} UG)` : ""} · Höhe {Math.round(pm.height).toLocaleString("de-DE")} m · Grundfläche {Math.round(pm.footArea).toLocaleString("de-DE")} m²/Geschoss
        </div>
      )}
      <div className="grid lg:grid-cols-2 gap-4">
      {/* Brief */}
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2"><Building2 className="w-4 h-4" /> Raumprogramm</span>
              <Button size="sm" data-testid="sp-speichern" onClick={save} disabled={!projectId || geladenFuer !== projectId} className="bg-primary hover:bg-primary/90"><Save className="w-3.5 h-3.5 mr-1" /> Speichern</Button>
            </CardTitle>
            {project && <p className="text-xs text-slate-400">{project.name}</p>}
          </CardHeader>
          <CardContent className="space-y-2">
            {/* Angebot aus dem IFC-Bestand — mit Zahlen und Herkunft, damit die
                Übernahme eine Entscheidung ist und keine stille Datenänderung. */}
            {bestand && (
              <div className="rounded-lg border border-border bg-muted p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-foreground">
                    <div className="font-semibold flex items-center gap-1.5">
                      <Boxes className="w-3.5 h-3.5" /> Bestand im IFC-Modell erfasst
                    </div>
                    <div className="mt-0.5 text-foreground">
                      {bestand.kennzahlen.raeume} Räume ·{" "}
                      {Math.round(bestand.kennzahlen.flaeche).toLocaleString("de-DE")} m² NUF ·{" "}
                      {bestand.kennzahlen.geschosse.join(", ")}
                    </div>
                    <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                      {bestand.gruppen.map((g) => (
                        <div key={g.gruppe}>
                          {g.label}: {g.anzahl} Räume, {Math.round(g.flaeche).toLocaleString("de-DE")} m²
                          {g.beispiele.length > 0 && (
                            <span className="text-muted-foreground/70"> — z. B. {g.beispiele.slice(0, 3).join(", ")}</span>
                          )}
                        </div>
                      ))}
                      {bestand.unklassifiziert.anzahl > 0 && (
                        <div className="text-warnung">
                          {bestand.unklassifiziert.anzahl} Räume ohne DIN-277-Gruppe
                          ({Math.round(bestand.unklassifiziert.flaeche).toLocaleString("de-DE")} m²) —
                          nicht zugeordnet, im Modell nachklassifizieren
                        </div>
                      )}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0 border-border text-foreground"
                    onClick={bestandUebernehmen}>
                    übernehmen
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground">{bestand.herkunft}</p>
              </div>
            )}
            {items.length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-3 space-y-2 text-xs text-muted-foreground" data-testid="sp-leer">
                <p>{t("Noch kein Raumprogramm. Die Räume des Gebäudemodells übernehmen oder Nutzungen von Hand anlegen.")}</p>
                {ausModell ? (
                  <div className="space-y-1">
                    <div className="text-foreground">
                      {ausModell.kennzahlen.raeume} {t("Räume")} · {Math.round(ausModell.kennzahlen.flaeche).toLocaleString("de-DE")} m²
                    </div>
                    {ausModell.gruppen.map((g) => (
                      <div key={`${g.use}${g.ug ? "-ug" : ""}`} data-testid="sp-modell-gruppe">
                        {t(g.label)}{g.ug ? ` (${t("UG")})` : ""}: {g.anzahl} · {Math.round(g.flaeche).toLocaleString("de-DE")} m²
                        {g.beispiele.length > 0 && <span className="text-muted-foreground/70"> — {g.beispiele.join(", ")}</span>}
                      </div>
                    ))}
                    {ausgelassenHinweis}
                    <Button size="sm" variant="outline" data-testid="sp-aus-modell" onClick={modellUebernehmen}>{t("Aus Gebäudemodell übernehmen")}</Button>
                  </div>
                ) : (
                  <p data-testid="sp-modell-leer">{t("Im Gebäudemodell sind noch keine Räume gezeichnet.")}</p>
                )}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground" data-testid="sp-flaechenart">
              {t("Flächen als Netto-Raumfläche nach DIN 277 (aus dem Gebäudemodell: Grundfläche der Räume), nicht Wohnfläche nach WoFlV. Technik (TF) und Verkehrsflächen (VF) zählen nicht zur NUF.")}
            </p>
            <div className="grid grid-cols-[1fr_70px_60px_90px_28px] gap-2 text-[11px] text-slate-400 px-1">
              <span>Nutzung</span><span className="text-right">m²/Einh.</span><span className="text-right">Anz.</span><span className="text-right">NUF</span><span />
            </div>
            {items.map((it, i) => (
              <div key={i} className="grid grid-cols-[1fr_70px_60px_90px_28px] gap-2 items-center">
                <Select value={it.use} onValueChange={(v) => setItem(i, nutzungWechseln(it, v))}>
                  <SelectTrigger aria-label={t("Nutzung")} className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(USES).map(([k, u]) => <SelectItem key={k} value={k}>{t(u.label)}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input className="h-9 text-right" type="number" value={it.area} onChange={(e) => setItem(i, { area: Number(e.target.value) })} />
                <Input className="h-9 text-right" type="number" value={it.count} onChange={(e) => setItem(i, { count: Number(e.target.value) })} />
                <div className="text-right text-sm tabular-nums text-slate-600" data-testid="sp-zeile-flaeche">
                  {it.ug ? <span className="mr-1 text-[10px] text-muted-foreground" data-testid="sp-zeile-ug" title={t("Liegt im Gebäudemodell im Untergeschoss")}>{t("UG")}</span> : null}{m2(itemArea(it))}{usageInfo(it.use).din277 ? <span className="ml-1 text-[10px] text-muted-foreground" title={t("nicht Teil der NUF (DIN 277)")}>{usageInfo(it.use).din277}</span> : null}
                </div>
                <Button aria-label={t("Nutzung entfernen")} size="icon" variant="ghost" className="h-8 w-8 text-fehler" onClick={() => delItem(i)}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addItem} className="w-full mt-1"><Plus className="w-3.5 h-3.5 mr-1" /> Nutzung hinzufügen</Button>
            {items.length > 0 && ausModell && (
              <>
                <Button variant="ghost" size="sm" data-testid="sp-aus-modell-neu" onClick={modellUebernehmen} className="w-full text-xs text-muted-foreground">
                  {t("Aus Gebäudemodell neu übernehmen (ersetzt die Liste)")}
                </Button>
                {ausgelassenHinweis}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><Ruler className="w-4 h-4" /> Rahmenwerte</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-3 gap-3">
            <div><label className="text-xs text-slate-500">Geschossfläche m²</label><Input aria-label={t("Geschossfläche m²")} type="number" value={footprint || ""} placeholder="—" data-testid="sp-geschossflaeche" onChange={(e) => setFootprint(Number(e.target.value) || 0)} /></div>
            <div>
              <label className="text-xs text-slate-500">Grundstück m²</label>
              <Input aria-label={t("Grundstück m²")} type="number" value={siteArea ?? ""} placeholder="—" data-testid="sp-grundstueck" onChange={(e) => setSiteArea(Number(e.target.value) > 0 ? Number(e.target.value) : null)} />
            </div>
            <div><label className="text-xs text-slate-500">Effizienz (NUF/BGF)</label><Input aria-label={t("Effizienz (NUF/BGF)")} type="number" step="0.05" value={efficiency} onChange={(e) => setEfficiency(Number(e.target.value))} /></div>
          </CardContent>
        </Card>
      </div>

      {/* Result: KPIs + stacking */}
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat icon={Maximize2} label="NUF gesamt" value={m2(totalNUF)} sub={din277.tf || din277.vf ? `+ TF ${m2(din277.tf)} · VF ${m2(din277.vf)}` : undefined} tint="text-muted-foreground" />
          <Stat icon={Building2} label="BGF gesamt" value={m2(stack.totalBGF)} tint="text-muted-foreground" />
          <Stat icon={Layers} label="Geschosse nötig" value={footprint > 0 ? stack.floorsNeeded : "—"} sub={footprint > 0 ? `${m2(footprint)}/Geschoss` : undefined} tint="text-muted-foreground" />
          <Stat icon={Layers} label="GFZ / GRZ" value={`${gfz != null ? gfz.toFixed(2) : "—"} / ${grz != null ? grz.toFixed(2) : "—"}`} sub={ug ? t("Programmwert ohne UG") : t("Programmwert")} tint="text-muted-foreground" />
        </div>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Layers className="w-4 h-4" /> Stacking (unterstes Geschoss unten)</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-col-reverse gap-1">
              {stack.floors.map((f, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-[11px] text-slate-400 text-right">{floorLabel(i, ug)}</span>
                  <div className="flex-1 h-7 rounded overflow-hidden flex bg-slate-100 border">
                    {f.segments.map((s, j) => (
                      <div key={j} title={`${s.label}: ${m2(s.area)}`} style={{ width: `${(s.area / footprint) * 100}%`, background: s.color }}
                        className="h-full flex items-center justify-center text-[9px] text-white/90 overflow-hidden whitespace-nowrap">
                        {(s.area / footprint) > 0.16 ? s.label : ""}
                      </div>
                    ))}
                    {f.free > 1 && <div style={{ width: `${(f.free / footprint) * 100}%` }} className="h-full" />}
                  </div>
                </div>
              ))}
              {stack.floors.length === 0 && (
                <p className="text-sm text-slate-400" data-testid="sp-stack-leer">
                  {items.length && !(footprint > 0) ? t("Geschossfläche fehlt – aus dem Gebäudemodell oder von Hand eintragen.") : "Programm leer."}
                </p>
              )}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap gap-3 mt-4">
              {[...new Set(items.map((it) => it.use))].map((k) => (
                <span key={k} className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="w-3 h-3 rounded-sm" style={{ background: usageInfo(k).color }} /> {usageInfo(k).label}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
      </div>
      <RaumbuchTabelle items={items} onChange={(i, raumbuch) => setItem(i, { raumbuch })} projektName={project?.name || ""} />
    </div>
  );
}
