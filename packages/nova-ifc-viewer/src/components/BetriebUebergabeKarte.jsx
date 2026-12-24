// Plan 2030 B2 — card "Übergabe an den Betrieb" of the check suite: product types of the loaded IFC with manufacturer, warranty and
// maintenance, and the COBie workbook. Logic: @ifc/lib/betriebUebergabe.js.
//
// In:  projekt, parsed ({elements, storeys} of ifcImport), briefkopf (letterhead). Reads BimModel.betrieb_layer / lieferung_layer and the
//      acceptances (Abnahme) of the project; writes betrieb_layer through saveBimModel, only on "Speichern".
// Out: the card and a file download; data-testids bu-karte, bu-typ, bu-abnahme, bu-dauer, bu-vorschlag, bu-speichern, bu-cobie, bu-hinweise.
import React, { useEffect, useMemo, useState } from "react";
import { Wrench } from "lucide-react";
import { toast } from "sonner";
import { bitApi } from "@core/api/bitApi";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Input } from "@core/components/ui/input";
import { useI18n } from "@core/lib/i18n";
import { downloadXlsx } from "@core/lib/novaXlsx";
import { loadBimModel, saveBimModel } from "@core/lib/useBimModelSync";
import { betriebHinweise, betriebsTypen, cobieBlaetter, cobieXlsx, emailAus, wartungVorschlagen } from "@ifc/lib/betriebUebergabe";

const zahlOderNull = (/** @type {string} */ v) => (v === "" ? null : Number(v));

/** @param {{projekt: any, parsed: {elements: any[], storeys?: string[]}, briefkopf?: any}} props */
export default function BetriebUebergabeKarte({ projekt, parsed, briefkopf = {} }) {
  const { t } = useI18n();
  const [layer, setLayer] = useState(/** @type {import("@ifc/lib/betriebUebergabe").BetriebLayer} */ ({}));
  const [lieferungen, setLieferungen] = useState(/** @type {any[]} */ ([]));
  const [offen, setOffen] = useState(false);
  const [bereit, setBereit] = useState(false);

  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        const [m, abnahmen] = await Promise.all([loadBimModel(projekt.id), bitApi.entities.Abnahme.filter({ project_id: projekt.id })]);
        if (weg) return;
        const satz = /** @type {any} */ (m), letzte = (abnahmen || []).filter((/** @type {any} */ a) => a.datum && !a.eigene_leistung).map((/** @type {any} */ a) => String(a.datum).slice(0, 10)).sort().at(-1) || null;
        setLayer({ abnahme: letzte, ...(satz?.betrieb_layer || {}) });
        setLieferungen(satz?.lieferung_layer?.lieferungen || []);
        setBereit(true);
      } catch (e) { if (!weg) toast.error(/** @type {any} */ (e)?.message || String(e)); }
    })();
    return () => { weg = true; };
  }, [projekt.id]);

  const typen = useMemo(() => betriebsTypen(parsed.elements, layer), [parsed, layer]);
  const hinweise = useMemo(() => betriebHinweise({ typen, elemente: parsed.elements, layer, lieferungen, email: emailAus(briefkopf) }), [typen, parsed, layer, lieferungen, briefkopf]);
  const aendern = (/** @type {any} */ neu) => { setLayer(neu); setOffen(true); };
  const setzeTyp = (/** @type {string} */ key, /** @type {any} */ patch) => aendern({ ...layer, typen: { ...(layer.typen || {}), [key]: { ...(layer.typen?.[key] || {}), ...patch } } });

  const speichern = async () => {
    try { await saveBimModel(projekt.id, { betrieb_layer: layer }, { streng: true }); setOffen(false); toast.success(t("Übergabedaten gespeichert")); } catch (e) { toast.error(/** @type {any} */ (e)?.message || String(e)); }
  };
  const export_ = () => {
    try {
      const name = String(projekt.name || "Projekt").replace(/[^\p{L}\p{N}_-]+/gu, "_");
      downloadXlsx(`COBie_${name}.xlsx`, cobieXlsx(cobieBlaetter({ elemente: parsed.elements, geschosse: parsed.storeys, layer, projekt, kontakt: briefkopf })));
    } catch (e) { toast.error(/** @type {any} */ (e)?.message || String(e)); }
  };

  return (
    <Card data-testid="bu-karte">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Wrench className="h-4 w-4" aria-hidden="true" />{t("Übergabe an den Betrieb (COBie)")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("Räume, wartungsrelevante Bauteile, Hersteller, Gewährleistung und Wartung als COBie-Arbeitsmappe für das Facility-Management. Tragwerk und Leitungen bleiben außen vor.")}</p>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-xs">{t("Abnahme am")}<Input type="date" className="w-40" data-testid="bu-abnahme" value={layer.abnahme || ""} onChange={(e) => aendern({ ...layer, abnahme: e.target.value || null })} /></label>
          <label className="space-y-1 text-xs">{t("Gewährleistung (Monate, für alle Typen ohne eigene Angabe)")}<Input type="number" min={1} className="w-28" data-testid="bu-dauer" value={layer.gewaehrleistung_monate ?? ""} onChange={(e) => aendern({ ...layer, gewaehrleistung_monate: zahlOderNull(e.target.value) })} /></label>
          <Button size="sm" variant="outline" data-testid="bu-vorschlag" disabled={!bereit || !typen.length} onClick={() => aendern(wartungVorschlagen(typen, layer))}>{t("Wartungsintervalle vorschlagen")}</Button>
        </div>
        {typen.length === 0 ? <p className="text-xs text-muted-foreground">{t("Das Modell enthält keine Bauteile, die im Betrieb gewartet werden.")}</p> : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left text-muted-foreground">
                {["Typ", "Anzahl", "Hersteller", "Modell / Artikel", "Gewährleistung (Monate)", "Wartung alle (Monate)", "Wartungsarbeit"].map((s) => <th key={s} className="p-1">{t(s)}</th>)}</tr></thead>
              <tbody>
                {typen.map((x) => {
                  const feld = (/** @type {"hersteller"|"modell"|"gewaehrleistung_monate"|"wartung_monate"|"wartung"} */ k, /** @type {string} */ l, zahl = false) => (
                    <td className="p-1"><Input className={`h-8 ${zahl ? "w-20" : "min-w-32"}`} type={zahl ? "number" : "text"} min={zahl ? 1 : undefined} aria-label={`${t(l)} – ${x.name}`} value={x.angaben[k] ?? ""} onChange={(e) => setzeTyp(x.key, { [k]: zahl ? zahlOderNull(e.target.value) : e.target.value })} /></td>);
                  return (
                    <tr key={x.key} data-testid="bu-typ" className="border-b">
                      <td className="p-1">{x.name}<div className="text-muted-foreground">{x.klasse}</div></td><td className="p-1 tabular-nums">{x.elemente.length}</td>
                      {feld("hersteller", "Hersteller")}{feld("modell", "Modell / Artikel")}{feld("gewaehrleistung_monate", "Gewährleistung (Monate)", true)}{feld("wartung_monate", "Wartung alle (Monate)", true)}{feld("wartung", "Wartungsarbeit")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <ul data-testid="bu-hinweise" className="list-disc pl-4 text-xs text-muted-foreground">
          {hinweise.map((h) => <li key={h.text}>{t(h.text).replace("{n}", String(h.n ?? ""))}</li>)}
          <li>{t("Vorschläge sind übliche Praxis, keine Normwerte – Herstellerangaben und Betreiberpflichten gehen vor.")}</li>
        </ul>
        <div className="flex gap-2">
          <Button size="sm" data-testid="bu-speichern" disabled={!offen || !bereit} onClick={speichern}>{t("Speichern")}</Button>
          <Button size="sm" variant="outline" data-testid="bu-cobie" disabled={!bereit} onClick={export_}>{t("COBie-Datei (.xlsx)")}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
