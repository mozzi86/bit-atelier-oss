import React, { useMemo, useRef } from "react";
import { bitApi } from "@core/api/bitApi";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Stat } from "@core/components/Field";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, Cell, PieChart, Pie,
} from "recharts";
import { TrendingDown, TrendingUp } from "lucide-react";
import { eur0, gp, bidUnitPrice, istBedarfsposition, DIN276 } from "./avaUtils";
import { useBuildingProgram } from "@core/lib/useBuildingProgram";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_KOSTEN_PAUSCHAL } from "@core/lib/i18nTeile/kosten-pauschal-kd09.js";
import { benchmarkFor, korridorText } from "@ava/lib/priceReference";
// 90-10: per-KG cost control with Excel export template and budget-increase request.
import KostenJeKgKarte from "./KostenJeKgKarte";
// 88-03: change order review path (demanded / checked / released, VOB/B § 2 Abs. 5/6).
import NachtragPruefpfadKarte from "./NachtragPruefpfadKarte";
// 88-08: the six stages of cost determination (DIN 276:2018-12 3.4) + ceiling traffic light.
// Musterhaus 07.12.2026: the cost estimate from the LV (reserve, GU surcharge, VAT per position) as a card; once the project has its own
// rates (Project.kosten_zuschlaege) or a building task, the live stage "Kostenvoranschlag" carries the same reserve as the estimate, so stages and
// ceiling compare on one basis (before: LV without reserve 94,6 % green vs. estimate with reserve 102,5 % red for the same project).
import KostenstaendeKarte from "./KostenstaendeKarte";
import KostenschaetzungLvKarte from "./KostenschaetzungLvKarte";
import SkizzeLvKarte from "./SkizzeLvKarte";
import SparpaketeKarte from "./SparpaketeKarte";
import PreissteigerungKarte from "./PreissteigerungKarte";
import KettenstandKarte from "./KettenstandKarte";
import { kettenDatenLesen, useKettenDaten } from "./useKettenDaten";
import { useKettenEntwuerfe } from "./useKettenEntwuerfe";
import { ketteRechnen } from "@ava/lib/kette";
import { gliedErzeugen } from "@ava/lib/kettenErzeugen";
import { kettenStand, stempelSatz, stempelSchreiben } from "@core/lib/kettenStand";
import { abgleichSchreiben, modellAbgleich } from "@core/lib/modellAbgleich";
import { druckFensterVorbereiten } from "@core/lib/druck/druckSeite";
import { ungueltigeEingabe } from "@core/lib/zahlEingabe";
import { EN as EN_KETTENSTAND } from "@core/lib/i18nTeile/kettenstand.js";
import { EN as EN_PREISSTEIGERUNG } from "@core/lib/i18nTeile/preissteigerung.js";
import { EN as EN_KOSTEN_BRILLE } from "@core/lib/i18nTeile/kosten-brille.js";
import { EN as EN_EFH_108 } from "@core/lib/i18nTeile/efh-108.js";
import BauaufgabeKarte from "./BauaufgabeKarte";
import UnterlagenKarte from "./UnterlagenKarte";
import { useProject } from "@core/lib/ProjectContext";
import { kostenJeKg } from "@ava/lib/kostenJeKg";
import { nachtragsSummen } from "@core/lib/nachtraege";

englischErgaenzen(EN_PREISSTEIGERUNG); // lazy part: price escalation
englischErgaenzen(EN_KETTENSTAND); // lazy part: state of the document chain, drafts, comparison of model and BoQ
// two names of model groups (MODELL_GRUPPEN) live in lazy parts of the studio; a key must not be defined twice
englischErgaenzen(EN_KOSTEN_BRILLE); // "Außenwände"
englischErgaenzen(EN_EFH_108); // "Gauben"
englischErgaenzen(EN_KOSTEN_PAUSCHAL); // lazy part (KD-09): the assumption note of the model budget

const DIN_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#ec4899", "#84cc16"];

// Quelle-Label + Datum für den Marktkontext (Attribution je Zahl, 2011/833/EU).
const SOURCE_LABELS = { ted: "TED (© EU)", doee: "DÖE (CC0)", demo: "Demo" };
const deDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("de-DE");
};

// Korridor bzw. graues „Kein Referenzpreis“-Badge — nie 0,00 €, nie €/Einheit.
const BenchmarkCell = ({ bm }) => {
  const text = bm.cell ? korridorText(bm.cell) : null;
  if (!text) {
    return (
      <span className="inline-block bg-slate-100 text-slate-500 rounded px-2 py-0.5 text-xs">
        Kein Referenzpreis (n=0) — Grund: {bm.reason || "zu wenige Zuschläge (n < 5)"}
      </span>
    );
  }
  return (
    <span className="italic text-muted-foreground text-xs">
      {text} · Quelle {SOURCE_LABELS[bm.cell.source] || bm.cell.source}, {deDate(bm.cell.fetched_at)}
    </span>
  );
};

const LEER = /** @type {any[]} */ ([]);

// Kostenkontrolle: estimate (Kostenanschlag) vs award (Vergabe) vs billed (Abrechnung).
// 23.12.2026: the records of the document chain (KettenDaten) come together here — LV, tenders, price layers and catalogues from AVA.jsx,
// cost stages and schedule from useKettenDaten() — and are calculated once with ketteRechnen(), including the open drafts of all cards;
// the cards get the result. Documents are made from stored records only, read again at that moment (dokument()), and stamped, so the card
// "Kettenstand" knows which of them are still true. ladeFehler = records AVA.jsx could not load: shown, never treated as "there are none".
/** @param {{positions: any[], tenders: any[], bids: any[], measurements: any[], changeOrders: any[], priceRefs?: any[], onNeuLaden?: () => Promise<any>,
 *   onSzenario?: (szenario: string) => Promise<any>, kataloge?: Record<string, any[]>|null, preisSchichten?: any[], ladeFehler?: string[], listenDa?: boolean,
 *   modell?: any, ifcAktiv?: boolean, onLvOeffnen?: () => void}} props
 *   onNeuLaden = loads the lists of AVA.jsx again; onSzenario = the prices of index layers follow a new scenario; listenDa = the lists (and modell) belong to the
 *   current project; modell = stored BimModel record, null = the project has none, undefined = not known; ifcAktiv = AVA takes its quantities from an IFC file that is
 *   only loaded, not stored; onLvOeffnen = switches to the BoQ tab */
export default function CostControl({ positions, tenders, bids, measurements, changeOrders, priceRefs = [], onNeuLaden, onSzenario, kataloge = null, preisSchichten = LEER, ladeFehler = LEER, listenDa = true,
  modell, ifcAktiv = false, onLvOeffnen }) {
  const { costEstimate } = useBuildingProgram();
  const { project, reloadProjects } = /** @type {any} */ (useProject());
  const { t } = useI18n();
  const projektId = project?.id || null;
  const laden = useKettenDaten(projektId, { onNeuLaden, reloadProjects });
  const { neuLaden } = laden;
  const kettenDaten = useMemo(() => ({ projekt: project, positionen: positions || LEER, staende: laden.staende, vorgaenge: laden.vorgaenge, schichten: preisSchichten,
    ausschreibungen: tenders, kataloge }), [project, positions, laden.staende, laden.vorgaenge, preisSchichten, tenders, kataloge]);
  const entwuerfe = useKettenEntwuerfe(project, { reloadProjects, nachSzenario: onSzenario });
  const { projektMitEntwurf } = entwuerfe;
  const kette = useMemo(() => ketteRechnen({ ...kettenDaten, projekt: projektMitEntwurf }), [kettenDaten, projektMitEntwurf]);
  const geladen = laden.geladen && listenDa;
  const eingerechnet = project?.preissteigerung?.aktiv === true;
  const fehlerSteigerung = [...ladeFehler, ...(laden.fehler.vorgaenge ? [`${t("Bauzeitenplan")}: ${laden.fehler.vorgaenge}`] : [])];
  const fehlerListen = [laden.fehler.staende && `${t("Kostenstände")}: ${laden.fehler.staende}`, laden.fehler.projekt && `${t("Projekt und LV")}: ${laden.fehler.projekt}`].filter((x) => typeof x === "string");
  // without the escalation the records only it needs do not make the state uncertain
  const vollstaendig = geladen && fehlerListen.length === 0 && (!eingerechnet || fehlerSteigerung.length === 0);
  const stand = useMemo(() => (vollstaendig && project ? kettenStand(kettenDaten) : null), [vollstaendig, project, kettenDaten]);
  // does the BoQ still belong to the model? A model that is not (or no longer reliably) loaded is "not known", never "none"
  const modellBekannt = geladen && !laden.fehler.projekt;
  const abgleich = useMemo(() => (project ? modellAbgleich(project, modellBekannt ? modell : undefined) : null), [project, modellBekannt, modell]);
  /** "LV geprüft": stores the state of the model the person saw in the card. @param {import("@core/lib/modellAbgleich").Gruppen} gruppen */
  const lvGeprueft = async (gruppen) => {
    if (!projektId) return;
    const { Project } = bitApi.entities;
    await abgleichSchreiben(gruppen, { weg: "app", jetzt: new Date().toISOString() },
      { lesen: () => Project.get(projektId), schreiben: (patch, basis) => Project.update(projektId, patch, { stand: basis }) });
    await neuLaden();
  };

  /** Stamps the links a document covers. @param {string[]} ids @param {any} daten the records it was made from @param {Record<string, any>} [kennzahlen] */
  const stempeln = async (ids, daten, kennzahlen = {}) => {
    const { Project } = bitApi.entities;
    const satz = stempelSatz(ids, daten, { weg: "app", jetzt: new Date().toISOString(), kennzahlen });
    if (Object.keys(satz).length) await stempelSchreiben(satz, { lesen: () => Project.get(daten.projekt.id), schreiben: (patch, basis) => Project.update(daten.projekt.id, patch, { stand: basis }) });
  };
  const laeuft = useRef(false);
  const bereich = useRef(/** @type {HTMLDivElement|null} */ (null));
  /**
   * Makes a document: stores open drafts, reads all records again, shows the print window, stamps.
   * @param {string} id link of the chain
   * @returns {Promise<void>} throws an Error with a German sentence (translated) when there is no document or it could not be stamped
   */
  const dokument = async (id) => {
    if (!projektId || laeuft.current) return;
    if (ungueltigeEingabe(bereich.current)) throw new Error(t("Eine Eingabe ist keine gültige Zahl – zuerst korrigieren."));
    laeuft.current = true;
    try {
      const fenster = druckFensterVorbereiten(); // first: browsers allow a window only directly in the click
      if (!fenster) throw new Error(t("Das Druckfenster wurde blockiert – Pop-ups für diese Seite erlauben."));
      let daten, r;
      try {
        await entwuerfe.speichern(entwuerfe.wirksam);
        daten = await kettenDatenLesen(projektId);
        r = gliedErzeugen(id, daten, { datum: new Date().toLocaleDateString("de-DE") });
        if (!("html" in r)) throw new Error(r.offen);
        fenster.zeigen(r.html);
      } catch (e) {
        fenster.schliessen();
        throw new Error(t(e instanceof Error ? e.message : String(e)));
      }
      try { await stempeln(r.stempelt, daten, r.kennzahlen); } catch (e) {
        throw new Error(`${t("Das Dokument ist erzeugt, sein Stand konnte aber nicht gespeichert werden")}: ${e instanceof Error ? e.message : String(e)}`);
      } finally { await neuLaden(); }
    } finally { laeuft.current = false; }
  };
  /** The report bundle was made in the card Unterlagen. @param {any} daten records its title page was made from */
  const berichtStempeln = async (daten) => { await stempeln(["bericht"], daten); await neuLaden(); };
  const awardedTenders = tenders.filter((t) => t.status === "awarded" && t.awarded_bid_id);
  const approvedCOs = (changeOrders || []).filter((c) => c.status === "approved");
  const coSum = approvedCOs.reduce((s, c) => s + (c.cost_impact || 0), 0);

  const contractEP = (tender, posId) => {
    const bid = bids.find((b) => b.id === tender.awarded_bid_id);
    return bid ? (bidUnitPrice(bid, posId) ?? 0) : 0;
  };
  const measuredQty = (posId) =>
    measurements.filter((m) => m.position_id === posId).reduce((s, m) => s + (m.quantity || 0), 0);

  // per-trade aggregation
  const byTrade = useMemo(() => {
    const map = new Map();
    const ensure = (t) => { if (!map.has(t)) map.set(t, { trade: t, estimate: 0, award: 0, billed: 0 }); return map.get(t); };
    for (const p of positions) if (!istBedarfsposition(p)) ensure(p.trade || "Sonstige").estimate += gp(p); // contingency items are in no sum (B2)
    for (const t of awardedTenders) {
      for (const p of positions.filter((x) => t.position_ids?.includes(x.id))) {
        const ep = contractEP(t, p.id);
        const row = ensure(p.trade || "Sonstige");
        if (!istBedarfsposition(p)) row.award += ep * (p.quantity || 0);
        row.billed += ep * measuredQty(p.id);
      }
    }
    return [...map.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, tenders, bids, measurements]);

  // DIN 276 breakdown (by estimate)
  const byDin = useMemo(() => {
    const map = new Map();
    for (const p of positions) {
      if (istBedarfsposition(p)) continue;
      const kg = p.din276 || "390";
      map.set(kg, (map.get(kg) || 0) + gp(p));
    }
    return [...map.entries()].map(([kg, value]) => ({ name: `${kg} ${DIN276[kg]?.split(" ")[0] || ""}`, kg, value }));
  }, [positions]);

  const totEstimate = byTrade.reduce((s, r) => s + r.estimate, 0);
  const totAward = byTrade.reduce((s, r) => s + r.award, 0);
  const totBilled = byTrade.reduce((s, r) => s + r.billed, 0);
  const awardedEstimate = byTrade.reduce((s, r) => s + (r.award > 0 ? r.estimate : 0), 0);
  const savings = awardedEstimate - totAward; // positive = under budget

  // 88-08 live values of the cost stages (euros net), used while no snapshot is recorded:
  // Kostenanschlag = award + not yet awarded estimate (90-10 prognosis); final cost
  // (vorläufig) = billed + approved/completed change orders — only once something is billed.
  const prognose = kostenJeKg({ positions, tenders, bids, measurements }).reduce((s, z) => s + z.prognose, 0);
  const genehmigteNachtraege = nachtragsSummen(changeOrders || []).genehmigt.summe;
  // the reserve with rates of the project's own or a building task (which sets one) — an assumed office default never changes a stage silently.
  // Same basis as the estimate: the BoQ as designed (changes of the savings plan's basis included)
  const mitReserve = !kette.zuschlaege.angenommen || Boolean(project?.bauaufgabe);
  const { lv_netto: lvNetto, reserve } = kette.schaetzung;
  const liveStaende = {
    kostenberechnung: costEstimate?.total > 0 ? costEstimate.total : null,
    kostenvoranschlag: mitReserve ? Math.round((lvNetto + reserve.netto) * 100) / 100 : lvNetto,
    kostenanschlag: totAward > 0 ? prognose : null,
    kostenfeststellung: totBilled > 0 ? totBilled + genehmigteNachtraege : null,
  };
  const savingsPct = awardedEstimate ? (savings / awardedEstimate) * 100 : 0;

  return (
    <div className="space-y-4" ref={bereich}>
      {costEstimate?.total > 0 && (
        <div className="text-xs bg-muted border border-border rounded-lg px-3 py-2 text-muted-foreground">
          Budget aus Kostenberechnung (Gebäudemodell): {eur0(costEstimate.total)} · {(costEstimate.bgf || 0).toLocaleString("de-DE")} m² BGF · {(costEstimate.perM2 || 0).toLocaleString("de-DE")} €/m²
          {" · "}LV-Anschlag {eur0(totEstimate)} →{" "}
          <span className={totEstimate > costEstimate.total ? "text-fehler font-medium" : "text-erfolg font-medium"}>
            {totEstimate > costEstimate.total ? "+" : ""}{(((totEstimate - costEstimate.total) / costEstimate.total) * 100).toFixed(1).replace(".", ",")} %
          </span>
          {/* KD-09: the model budget is a flat estimate on assumed values (designer lib/pauschalKosten.js); older stores lack the field. */}
          {Number(costEstimate.grundstuecksFaktor) > 0 && (
            <span className="block mt-1" data-testid="kosten-annahme-ava">
              {t("Pauschalschätzung mit Annahmen: Infrastruktur auf {f} × Grundfläche als Grundstück, Kostensätze als Richtwerte.").replace("{f}", String(costEstimate.grundstuecksFaktor))}
            </span>
          )}
        </div>
      )}
      <div className={`grid grid-cols-2 gap-3 ${approvedCOs.length > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <Stat label="Kostenanschlag (LV)" value={eur0(totEstimate)} accent="text-slate-700" />
        <Stat label="Vergabesumme" value={eur0(totAward)} accent="text-foreground" />
        {approvedCOs.length > 0 && <Stat label="Nachträge" value={eur0(coSum)} accent="text-foreground" />}
        <Stat label="Abgerechnet" value={eur0(totBilled)} accent="text-foreground" />
        <Stat
          label={savings >= 0 ? "Einsparung ggü. Anschlag" : "Mehrkosten ggü. Anschlag"}
          value={`${eur0(Math.abs(savings))} (${savingsPct.toFixed(1)}%)`}
          accent={savings >= 0 ? "text-erfolg" : "text-fehler"}
        />
      </div>
      {approvedCOs.length > 0 && (
        <p className="text-xs text-slate-500">
          Vergabesumme inkl. genehmigter Nachträge: {eur0(totAward + coSum)}
        </p>
      )}

      {[...fehlerListen, ...fehlerSteigerung].length > 0 && (
        <p className="rounded-md border border-warnung-rand bg-warnung-flaeche px-3 py-2 text-xs text-warnung" role="alert" data-testid="kette-ladefehler">
          {fehlerListen.length > 0 ? t("Nicht geladen, die Zahlen können veraltet sein:") : t("Nicht geladen, die Preissteigerung kann deshalb falsch sein:")} {[...fehlerListen, ...fehlerSteigerung].join(" · ")}
        </p>
      )}
      <KettenstandKarte key={projektId || "ohne"} stand={stand} laedt={!geladen} offen={entwuerfe.wirksam} onErzeugen={dokument}
        abgleich={abgleich} ifcAktiv={ifcAktiv} onLvOeffnen={onLvOeffnen} onLvGeprueft={lvGeprueft} />
      <BauaufgabeKarte />
      <SkizzeLvKarte positions={positions || []} onGeaendert={neuLaden} />
      <PreissteigerungKarte kette={kette} entwuerfe={entwuerfe} laedt={!geladen} />
      <KostenschaetzungLvKarte kette={kette} entwuerfe={entwuerfe} druckbar={vollstaendig && (positions || []).length > 0} onDrucken={() => dokument("lv")} />
      <SparpaketeKarte positions={positions || LEER} kette={kette} entwuerfe={entwuerfe} druckbar={vollstaendig} onDrucken={() => dokument("kostenseite")} />
      <UnterlagenKarte entwuerfe={entwuerfe} onDrucken={dokument} onGebuendelt={berichtStempeln} />

      <KostenstaendeKarte live={liveStaende} staende={laden.staende} onNeuLaden={neuLaden} entwurfOffen={entwuerfe.saetze.offen || entwuerfe.plan.offen}
        quellen={mitReserve ? { kostenvoranschlag: kette.zuschlaege.angenommen ? "Bepreistes LV + Reserve der Bauaufgabe (wie Kostenschätzung)" : "Bepreistes LV + Reserve (wie Kostenschätzung)" } : undefined} />

      <NachtragPruefpfadKarte changeOrders={changeOrders || []} />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {savings >= 0 ? <TrendingDown className="w-4 h-4 text-erfolg" /> : <TrendingUp className="w-4 h-4 text-fehler" />}
            Soll-Ist je Gewerk
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byTrade} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="trade" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => eur0(v)} />
                <Legend />
                <Bar dataKey="estimate" name="Kostenanschlag" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                <Bar dataKey="award" name="Vergabe" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="billed" name="Abgerechnet" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Phase 28: Marktkontext je Gewerk (Losebene) — Plausibilitätskorridor, nie EP */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Marktkontext je Gewerk (Losebene)</CardTitle>
          <p className="text-xs text-slate-400">
            Losvolumen-Vergleich aus öffentlichen Zuschlägen — keine Einheitspreise, keine
            Kalkulationsgrundlage.
          </p>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {byTrade.filter((r) => r.estimate > 0).map((r) => {
            const bm = benchmarkFor(priceRefs, { trade: r.trade, year: new Date().getFullYear() });
            return (
              <div key={r.trade} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm border-b last:border-0 pb-1.5">
                <span className="font-medium min-w-28">{r.trade}</span>
                <span className="tabular-nums text-slate-500">Anschlag {eur0(r.estimate)}</span>
                <BenchmarkCell bm={bm} />
              </div>
            );
          })}
        </CardContent>
      </Card>

      <KostenJeKgKarte positions={positions} tenders={tenders} bids={bids} measurements={measurements} changeOrders={changeOrders || []} />

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Kosten nach DIN 276</CardTitle></CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byDin} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={(e) => e.payload?.kg}>
                    {byDin.map((_, i) => <Cell key={i} fill={DIN_COLORS[i % DIN_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => eur0(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Gewerke-Übersicht</CardTitle></CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b">
                  <th className="py-2 px-3">Gewerk</th>
                  <th className="py-2 px-3 text-right">Anschlag</th>
                  <th className="py-2 px-3 text-right">Vergabe</th>
                  <th className="py-2 px-3 text-right">Δ</th>
                </tr>
              </thead>
              <tbody>
                {byTrade.map((r) => {
                  const delta = r.award > 0 ? r.estimate - r.award : 0;
                  return (
                    <tr key={r.trade} className="border-b last:border-0">
                      <td className="py-2 px-3 font-medium">{r.trade}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">{eur0(r.estimate)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{r.award > 0 ? eur0(r.award) : "—"}</td>
                      <td className={`py-2 px-3 text-right tabular-nums ${delta > 0 ? "text-erfolg" : delta < 0 ? "text-fehler" : "text-slate-400"}`}>
                        {r.award > 0 ? eur0(delta) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
