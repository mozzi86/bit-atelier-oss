// Plan 2030 B1 — card "Leistungsprogramm" of the AVA tab "Ausschreibung": the functional tender of the chosen tender (requirements,
// criteria with weights, scoring of the offers, print). Logic and formulas: @ava/lib/leistungsprogramm.js.
//
// In:  tenders of the project, gewaehltId (opened in the Preisspiegel), bids, positions, projekt; onUpdate(id, patch) and onCreate(record) of the AVA page = the only write
//      paths. Reads the space programme and the project's own IDS rules when the person takes the requirements over.
// Out: the card; data-testids lp-karte, lp-anlegen, lp-wahl, lp-aufgabe, lp-holen, lp-anforderung, lp-gewicht-<id>, lp-zeile, lp-speichern,
//      lp-drucken, lp-hinweis. Edits stay local until "Speichern".
import React, { useEffect, useMemo, useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { bitApi } from "@core/api/bitApi";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Input } from "@core/components/ui/input";
import { Textarea } from "@core/components/ui/textarea";
import { druckFensterOeffnen } from "@core/lib/druck/druckSeite";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_BC } from "@core/lib/i18nTeile/plan-2030-bc.js";
import { loadBimModel } from "@core/lib/useBimModelSync";
import { anforderungenAbgleichen, anforderungenAus, BEREICHE, gewichteVon, JAHRE_STANDARD, KRITERIEN, leistungsprogrammHtml, wertungsmatrix } from "@ava/lib/leistungsprogramm";

englischErgaenzen(EN_PLAN_2030_BC);

/** What a person enters per offer (price and life-cycle costs are calculated). */
const EINGABEN = /** @type {const} */ ([
  ["qualitaet_punkte", "Qualität (0–10)"], ["betrieb_eur_a", "Betriebskosten € netto/Jahr"], ["bauzeit_wochen", "Bauzeit (Wochen)"],
  ["gwp_t", "Treibhauspotenzial (t CO₂e)"], ["klima_punkte", "Klimaresilienz (0–10)"]]);
const zahl = (/** @type {number|null} */ v, stellen = 1) => (v === null ? "—" : v.toLocaleString("de-DE", { maximumFractionDigits: stellen }));

/** @param {{tenders: any[], gewaehltId: string|null, bids: any[], positions: any[], projekt: any, onUpdate: (id: string, patch: any) => Promise<any>, onCreate: (r: any) => Promise<any>}} props */
export default function LeistungsprogrammKarte({ tenders, gewaehltId, bids, positions, projekt, onUpdate, onCreate }) {
  const { t } = useI18n();
  const [wahl, setWahl] = useState(/** @type {string|null} */ (null));
  // own choice first, then the tender opened in the Preisspiegel, then the newest functional tender
  const tender = tenders.find((x) => x.id === wahl) || tenders.find((x) => x.id === gewaehltId) || tenders.filter((x) => x.leistungsprogramm).at(-1) || null;
  const [lp, setLp] = useState(/** @type {import("@ava/lib/leistungsprogramm").Leistungsprogramm} */ ({}));
  const [offen, setOffen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const stand = JSON.stringify(tender?.leistungsprogramm || {});
  useEffect(() => { setLp(JSON.parse(stand)); setOffen(false); }, [tender?.id, stand]);
  const aendern = (/** @type {any} */ patch) => { setLp((x) => ({ ...x, ...patch })); setOffen(true); };

  const entwurf = useMemo(() => (tender ? { ...tender, leistungsprogramm: lp } : null), [tender, lp]);
  const m = useMemo(() => (entwurf ? wertungsmatrix({ tender: entwurf, bids, positionen: positions }) : null), [entwurf, bids, positions]);
  const gew = gewichteVon(lp), liste = lp.anforderungen || [];

  const mitFehler = async (/** @type {() => Promise<any>} */ f) => {
    if (laeuft) return;
    setLaeuft(true);
    try { await f(); } catch (e) { toast.error(/** @type {any} */ (e)?.message || String(e)); } finally { setLaeuft(false); }
  };
  const anlegen = () => mitFehler(() => onCreate({ name: t("Funktionale Ausschreibung"), trade: "Funktional", status: "draft", deadline: null, position_ids: [],
    invited_contact_ids: [], awarded_bid_id: null, created_date: new Date().toISOString(), leistungsprogramm: { anforderungen: [] } }));
  const holen = () => mitFehler(async () => {
    const [programme, bim] = await Promise.all([bitApi.entities.SpaceProgram.filter({ project_id: projekt.id }), loadBimModel(projekt.id)]);
    const neu = anforderungenAus({ items: programme?.[0]?.items, specs: /** @type {any} */ (bim)?.pruefung_layer?.eigene_specs });
    if (!neu.length) { toast.info(t("Das Projekt hat noch kein Raumprogramm und keine eigenen IDS-Regeln.")); return; }
    aendern({ anforderungen: anforderungenAbgleichen(lp.anforderungen, neu) });
  });
  const speichern = () => mitFehler(async () => { await onUpdate(tender.id, { leistungsprogramm: lp }); setOffen(false); toast.success(t("Leistungsprogramm gespeichert")); });
  const setzeAnf = (/** @type {string} */ id, /** @type {any} */ patch) => aendern({ anforderungen: liste.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const setzeWert = (/** @type {string} */ bid, /** @type {string} */ k, /** @type {string} */ v) =>
    aendern({ werte: { ...(lp.werte || {}), [bid]: { ...(lp.werte?.[bid] || {}), [k]: v === "" ? null : Number(v) } } });

  return (
    <Card data-testid="lp-karte" className="mt-4">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t("Leistungsprogramm (funktionale Ausschreibung)")}
          {tenders.length > 0 && (
            <select data-testid="lp-wahl" aria-label={t("Ausschreibung")} disabled={offen} title={offen ? t("Erst speichern, dann wechseln.") : undefined} className="h-8 rounded border border-input bg-background px-2 text-sm font-normal" value={tender?.id || ""} onChange={(e) => setWahl(e.target.value || null)}>
              <option value="">{t("Ausschreibung wählen …")}</option>
              {tenders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
          <Button size="sm" variant="outline" className="ml-auto" data-testid="lp-anlegen" disabled={laeuft || offen} onClick={anlegen}><Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{t("Funktionale Ausschreibung")}</Button>
        </CardTitle>
        <p className="text-xs text-muted-foreground">{t("Beschreibt, was das Gebäude leisten muss, statt einzelner Positionen (VOB/A § 7c). Die Zulässigkeit im Einzelfall ist zu prüfen.")}</p>
      </CardHeader>
      {!tender || !m ? <CardContent className="text-sm text-muted-foreground">{t("Bitte eine Ausschreibung wählen oder eine funktionale Ausschreibung anlegen.")}</CardContent> : (
        <CardContent className="space-y-4 text-sm">
          <label className="block space-y-1 text-xs">{t("Beschreibung der Bauaufgabe")}
            <Textarea data-testid="lp-aufgabe" rows={3} value={lp.aufgabe || ""} onChange={(e) => aendern({ aufgabe: e.target.value })} /></label>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{t("Anforderungen")} ({liste.length})</span>
              <Button size="sm" variant="outline" data-testid="lp-holen" disabled={laeuft} onClick={holen}>{t("Aus Raumprogramm und IDS-Regeln holen")}</Button>
              <Button size="sm" variant="outline" onClick={() => aendern({ anforderungen: [...liste, { id: `eigen-${Date.now()}`, bereich: "eigen", titel: "", text: "" }] })}><Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{t("Eigene Anforderung")}</Button>
            </div>
            {BEREICHE.map((b) => {
              const teil = liste.filter((a) => a.bereich === b.id);
              return teil.length ? (
                <div key={b.id} className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t(b.titel)}</p>
                  {teil.map((a) => (
                    <div key={a.id} data-testid="lp-anforderung" className="flex items-start gap-2">
                      <Input aria-label={t("Gegenstand")} className="w-48 shrink-0" value={a.titel} onChange={(e) => setzeAnf(a.id, { titel: e.target.value })} />
                      <div className="min-w-0 flex-1">
                        <Textarea aria-label={t("Anforderung")} rows={1} className="min-h-9" value={a.text} onChange={(e) => setzeAnf(a.id, { text: e.target.value })} />
                        {a.ohne_quelle && <p data-testid="lp-ohne-quelle" className="pt-1 text-xs text-warnung">{t("Im Projekt nicht mehr gefunden, Ihr geänderter Text blieb stehen – bitte prüfen oder entfernen.")}</p>}
                      </div>
                      <Button size="icon" variant="ghost" aria-label={t("Anforderung entfernen")} onClick={() => aendern({ anforderungen: liste.filter((x) => x.id !== a.id) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  ))}
                </div>
              ) : null;
            })}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {KRITERIEN.map((k) => (
              <label key={k.id} className="space-y-1 text-xs">{t(k.titel)} (%)
                <Input type="number" min={0} max={100} className="w-28" data-testid={`lp-gewicht-${k.id}`} value={gew[k.id]} onChange={(e) => aendern({ gewichte: { ...gew, [k.id]: Number(e.target.value) } })} /></label>
            ))}
            <label className="space-y-1 text-xs">{t("Betrachtungszeitraum (Jahre)")}
              <Input type="number" min={1} max={100} className="w-28" value={lp.jahre ?? JAHRE_STANDARD} onChange={(e) => aendern({ jahre: Number(e.target.value) })} /></label>
            <span className="pb-2 text-xs">{t("Summe")}: {zahl(m.gewichtSumme)} %</span>
          </div>

          {m.zeilen.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="border-b text-left text-muted-foreground">
                  <th className="p-1">{t("Rang")}</th><th className="p-1">{t("Bieter")}</th>
                  {EINGABEN.map(([k, l]) => <th key={k} className="p-1">{t(l)}</th>)}
                  {KRITERIEN.map((k) => <th key={k.id} className="p-1 text-right">{t(k.titel)}</th>)}
                  <th className="p-1 text-right">{t("Punkte")}</th></tr></thead>
                <tbody>
                  {m.zeilen.map((z) => (
                    <tr key={z.bid_id} data-testid="lp-zeile" className="border-b align-top">
                      <td className="p-1">{z.rang ?? "—"}</td><td className="p-1">{z.name}</td>
                      {EINGABEN.map(([k, l]) => <td key={k} className="p-1"><Input type="number" min={0} step="any" className="h-8 w-24" aria-label={`${t(l)} – ${z.name}`} value={lp.werte?.[z.bid_id]?.[k] ?? ""} onChange={(e) => setzeWert(z.bid_id, k, e.target.value)} /></td>)}
                      {KRITERIEN.map((k) => <td key={k.id} className="p-1 text-right tabular-nums" title={k.art === "kosten" ? `${zahl(z.werte[k.id], 0)} ${t(k.einheit)}` : undefined}>{zahl(z.punkte[k.id])}</td>)}
                      <td className="p-1 text-right font-semibold tabular-nums" title={z.fehlt.length ? `${t("fehlt")}: ${z.fehlt.map((f) => t(f)).join(", ")}` : undefined}>{z.summe === null ? t("offen") : zahl(z.summe, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {m.hinweise.length > 0 && <ul data-testid="lp-hinweis" className="list-disc pl-4 text-xs text-muted-foreground">{m.hinweise.map((h) => <li key={h}>{t(h)}</li>)}</ul>}

          <div className="flex gap-2">
            <Button size="sm" data-testid="lp-speichern" disabled={!offen || laeuft} onClick={speichern}>{t("Speichern")}</Button>
            <Button size="sm" variant="outline" data-testid="lp-drucken" onClick={() => { if (!druckFensterOeffnen(leistungsprogrammHtml({ tender: entwurf, projekt }))) toast.error(t("Das Druckfenster wurde vom Browser blockiert.")); }}>
              <Printer className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{t("Drucken / PDF")}</Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
