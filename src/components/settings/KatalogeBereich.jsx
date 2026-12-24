// Settings area "Kataloge & Bürostandards" (key `catalogs`, 80-01, D-P80-13).
//
// Only a way to the one existing editor: quantity rules and catalogues live in
// AVA › Mengenregeln (KatalogEditor). A second editor here would drift from it
// (CLAUDE.md: "kein zweiter Editor neben einem bestehenden").
//
// 12.12.2026: below the link, the component types as a READ-ONLY list (base stock and office library, bauteil/katalog). Types are
// made and changed in the harness (bauteilkatalog_bearbeiten, office library by default) — the list shows what exists, so nobody
// describes a build-up again that is already there. No editor here (see above).
//
// 22.12.2026: walls, slabs and roofs of that list take the office's own rates (€/m², kg reinforcement/m³; entity AufbauKennwert,
// bauteil/aufbauKennwerte.js). The build-up itself stays read-only. Concrete, formwork and reinforcement steel have one office price each.
//
// In:  props {kontext} (unused). Out: BEREIT = true, the area.

import React, { useEffect, useMemo, useState } from "react";
import { ladeKatalog, katalogTypen, katalogHerkunft } from "@core/lib/bauteil/katalog/index.js";
import { objektVorlagen, neueBueroVorlage, vorlageSpeichern, vorlageSvg } from "@core/lib/bauteil/objektVorlagen.js";
import { kennwertFuer, kennwertDatensatz, hatBetonkern, hatPreisschichten, rohbauPreise, rohbauDatensatz, epLesen, ROHBAU_PREISE, ROHBAU_TYP } from "@core/lib/bauteil/aufbauKennwerte.js";
import { bitApi } from "@core/api/bitApi";
import { Link } from "react-router-dom";
import TextBausteineListe from "./TextBausteineListe.jsx";
import { ArrowRight, Library } from "lucide-react";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_BIBLIOTHEK } from "@core/lib/i18nTeile/bibliothek-1223.js"; // lazy part

englischErgaenzen(EN_BIBLIOTHEK);

/** Ready since 80-01. */
export const BEREIT = true;

/** Target of the link: the quantity rules tab of the AVA (a TabsTrigger value in AVA.jsx). */
export const KATALOG_ZIEL = "/AVA?tab=mengenregeln";

/**
 * @returns {React.ReactElement}
 */
export default function KatalogeBereich() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="bereich-kataloge" data-testid="bereich-catalogs"
      className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 dark:border-slate-700 dark:bg-slate-900">
      <h2 id="bereich-kataloge" className="flex items-center gap-2 text-lg font-semibold text-slate-800 dark:text-slate-100">
        <Library className="h-5 w-5 text-muted-foreground" aria-hidden="true" /> {t("Kataloge & Bürostandards")}
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t("Mengenregeln und Kataloge pflegen Sie an einer Stelle: in der Ausschreibung (AVA) im Reiter Mengenregeln. Sie gelten dort für alle Leistungsverzeichnisse des Büros.")}
      </p>
      <Link to={KATALOG_ZIEL} data-testid="kataloge-link"
        className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {t("Zu den Mengenregeln der AVA")} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <BauteilTypen />
      <ObjektVorlagen />
      <TextBausteineListe />
    </section>
  );
}

/** Classes whose types the sketch → LV chain prices. */
const MIT_KENNWERT = ["IfcWall", "IfcSlab", "IfcRoof"];

/** Display order and German names of the IFC classes in the list. */
const KLASSEN = [["IfcWall", "Wände"], ["IfcSlab", "Decken und Bodenplatten"], ["IfcCovering", "Beläge und Bekleidungen"], ["IfcRoof", "Dächer"], ["IfcDoor", "Türen"], ["IfcWindow", "Fenster"]];

/**
 * Read-only list of the catalogue's component types, grouped by class, each marked base stock or office.
 * @returns {React.ReactElement}
 */
function BauteilTypen() {
  const { t } = useI18n();
  const [stand, setStand] = useState(/** @type {"laedt"|"bereit"|"fehler"} */ ("laedt"));
  const [suche, setSuche] = useState("");
  useEffect(() => {
    let aktiv = true;
    ladeKatalog().then((ok) => { if (aktiv) setStand(ok ? "bereit" : "fehler"); });
    return () => { aktiv = false; };
  }, []);
  const [werte, setWerte] = useState(/** @type {any[]} */ ([]));
  const [fehler, setFehler] = useState("");
  const [form, setForm] = useState(/** @type {{ref: string, ep_m2: string, bewehrung_kg_m3: string}|null} */ (null));
  const werteLaden = React.useCallback(async () => { setWerte(await bitApi.entities.AufbauKennwert.list()); }, []);
  useEffect(() => { werteLaden().catch((e) => setFehler(String(e?.message || e))); }, [werteLaden]);
  /** Builds the record (throws on a wrong entry) and stores it; true when stored. @param {() => {typ: string}} bauen */
  const ablegen = async (bauen) => {
    try {
      const rec = bauen();
      const da = werte.find((w) => w?.typ === rec.typ && w?.scope === "buero");
      if (da) await bitApi.entities.AufbauKennwert.update(da.id, rec);
      else await bitApi.entities.AufbauKennwert.create(rec);
      await werteLaden(); setFehler("");
      return true;
    } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); return false; }
  };
  const speichern = async () => { if (form && await ablegen(() => kennwertDatensatz(form.ref, form))) setForm(null); };
  const typen = useMemo(() => (stand === "bereit" ? katalogTypen() : []), [stand]);
  const q = suche.trim().toLowerCase();
  const gefiltert = typen.filter((x) => !q || `${x.kurzname} ${x.langname} ${x.schluessel}`.toLowerCase().includes(q));
  const buero = typen.filter((x) => katalogHerkunft(x) === "buero").length;
  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="bauteiltypen">
      <h3 className="text-sm font-semibold text-foreground">{t("Bauteiltypen")}</h3>
      <p className="text-xs text-muted-foreground">
        {t("Grundbestand und Bürobibliothek. Neue Aufbauten legt der Agent in der Bürobibliothek an; sie stehen dann in jedem Projekt zur Verfügung.")}
      </p>
      <p className="text-xs text-muted-foreground">{t("Eigene Preise und Bewehrungsgrade gelten für alle Projekte in „Skizze → Mengen → LV“. Ohne eigenen Wert rechnet die App mit Annahmen.")}</p>
      {fehler && <p data-testid="kennwert-fehler" className="text-xs text-warnung">{fehler}</p>}
      <RohbauPreise werte={werte} ablegen={ablegen} />
      {stand === "laedt" && <p className="text-xs text-muted-foreground">{t("Katalog wird geladen …")}</p>}
      {stand === "fehler" && <p className="text-xs text-warnung">{t("Katalog konnte nicht geladen werden.")}</p>}
      {stand === "bereit" && (
        <>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span data-testid="bauteiltypen-zahl">{t("{{n}} Typen, davon {{b}} aus der Bürobibliothek").replace("{{n}}", String(typen.length)).replace("{{b}}", String(buero))}</span>
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("Suchen …")} aria-label={t("Bauteiltypen suchen")}
              className="ml-auto w-48 rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground" />
          </div>
          {KLASSEN.map(([k, name]) => {
            const zeilen = gefiltert.filter((x) => x.klasse === k);
            if (!zeilen.length) return null;
            return (
              <div key={k}>
                <div className="text-xs font-semibold text-muted-foreground">{t(name)}</div>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {zeilen.map((x) => { const ref = `${x.schluessel}@${x.version}`; const kw = kennwertFuer(werte, ref); return (
                    <li key={ref} className="px-2 py-1 text-xs" data-testid="bauteiltyp" data-key={ref}>
                      <div className="flex items-baseline gap-2">
                      <span className="shrink-0 whitespace-nowrap font-medium text-foreground">{x.kurzname}</span>
                      <span className="min-w-0 truncate text-muted-foreground" title={x.langname}>{x.langname}</span>
                      <span className={`ml-auto shrink-0 rounded border px-1 ${katalogHerkunft(x) === "buero" ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
                        {katalogHerkunft(x) === "buero" ? t("Büro") : t("Grundbestand")}
                      </span>
                      {MIT_KENNWERT.includes(x.klasse) && (hatPreisschichten(x) || hatBetonkern(x)) && (
                        <button type="button" data-testid="kennwert-oeffnen" className="shrink-0 whitespace-nowrap rounded border border-border px-1 hover:bg-muted"
                          onClick={() => { setFehler(""); setForm(form?.ref === ref ? null : { ref, ep_m2: zahlText(kw?.ep_m2), bewehrung_kg_m3: zahlText(kw?.bewehrung_kg_m3) }); }}>
                          {kw ? [kw.ep_m2 && `${zahlText(kw.ep_m2)} €/m²`, kw.bewehrung_kg_m3 && `${zahlText(kw.bewehrung_kg_m3)} kg/m³`].filter(Boolean).join(" · ") : t("Bürowert")}
                        </button>
                      )}
                      </div>
                      {form?.ref === ref && (
                        <div className="mt-1 flex flex-wrap items-end gap-2 rounded border border-border p-2">
                          {hatPreisschichten(x) && (
                            <label className="flex flex-col gap-0.5">{hatBetonkern(x) ? t("€/m² netto, ohne Beton") : t("€/m² netto")}
                              <input data-testid="kennwert-ep" value={form.ep_m2} inputMode="decimal" onChange={(e) => setForm({ ...form, ep_m2: e.target.value })}
                                className="w-28 rounded border border-input bg-background px-1 py-0.5" /></label>
                          )}
                          {hatBetonkern(x) && (
                            <label className="flex flex-col gap-0.5">{t("Bewehrung kg/m³")}
                              <input data-testid="kennwert-kg" value={form.bewehrung_kg_m3} inputMode="decimal" onChange={(e) => setForm({ ...form, bewehrung_kg_m3: e.target.value })}
                                className="w-28 rounded border border-input bg-background px-1 py-0.5" /></label>
                          )}
                          <button type="button" onClick={speichern} data-testid="kennwert-speichern" className="rounded-md border border-border px-2 py-1 hover:bg-muted">{t("Speichern")}</button>
                          <button type="button" onClick={() => { setForm(null); setFehler(""); }} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted">{t("Abbrechen")}</button>
                          <span className="text-muted-foreground">{t("Leeres Feld = angenommener Wert")}</span>
                        </div>
                      )}
                    </li>
                  ); })}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

/** Fields of the office prices: key, label. */
const ROHBAU_FELDER = /** @type {Array<[keyof typeof ROHBAU_PREISE, string]>} */ ([["beton_m3", "Beton €/m³"], ["schalung_m2", "Schalung €/m²"], ["bewehrung_kg", "Betonstahl €/kg"]]);

/**
 * Office prices for concrete, formwork and reinforcement steel; the placeholder is the assumed price that applies while a field is empty.
 * @param {{werte: any[], ablegen: (bauen: () => {typ: string}) => Promise<boolean>}} props
 * @returns {React.ReactElement}
 */
function RohbauPreise({ werte, ablegen }) {
  const { t } = useI18n();
  const [form, setForm] = useState(/** @type {Record<keyof typeof ROHBAU_PREISE, string>|null} */ (null)); // null = as stored
  const gespeichert = useMemo(() => {
    const p = rohbauPreise(werte);
    return { beton_m3: zahlText(p.beton_m3), schalung_m2: zahlText(p.schalung_m2), bewehrung_kg: zahlText(p.bewehrung_kg) };
  }, [werte]);
  const stand = form || gespeichert;
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md border border-border p-2 text-xs" data-testid={`kennwert-${ROHBAU_TYP}`}>
      {ROHBAU_FELDER.map(([k, name]) => (
        <label key={k} className="flex flex-col gap-0.5">{t(name)}
          <input data-testid={`rohbau-${k}`} value={stand[k]} placeholder={zahlText(ROHBAU_PREISE[k])} inputMode="decimal"
            onChange={(e) => setForm({ ...stand, [k]: e.target.value })} className="w-28 rounded border border-input bg-background px-1 py-0.5" /></label>
      ))}
      <button type="button" data-testid="rohbau-speichern" disabled={!form} onClick={async () => { if (await ablegen(() => rohbauDatensatz(stand))) setForm(null); }}
        className="rounded-md border border-border px-2 py-1 hover:bg-muted disabled:opacity-50">{t("Speichern")}</button>
      <span className="text-muted-foreground">{t("netto; graue Zahl = angenommener Wert")}</span>
    </div>
  );
}

/** The dimensions a derivation may change, per art (metres; stellplaetze a count). */
const MASSE = { schrank: ["breite", "tiefe", "hoehe"], carport: ["stellplaetze", "breite", "tiefe", "hoehe"], zaun: ["laenge", "hoehe", "torBreite"], ofen: ["breite", "tiefe", "hoehe"] };
/** Labels of the dimension fields. */
const MASS_NAMEN = { breite: "Breite (m)", tiefe: "Tiefe (m)", hoehe: "Höhe (m)", laenge: "Länge (m)", stellplaetze: "Stellplätze", torBreite: "Torbreite (m)" };
/** 1234.5 → "1234,5" (editable), nothing → "" */
const zahlText = (/** @type {number|undefined} */ v) => (v == null ? "" : String(v).replace(".", ","));
const eur = (/** @type {number} */ v) => `${Math.round(v).toLocaleString("de-DE")} €`;
/** With cents, for a question that compares two prices. */
const eurGenau = (/** @type {number} */ v) => `${Number(v || 0).toLocaleString("de-DE", { maximumFractionDigits: 2 })} €`;

/**
 * Object templates (bauteil/objektVorlagen): base stock and office, with the iso sheet as preview and "Ableiten" — a copy with own
 * dimensions and price stored as office template (entity ObjektVorlage, scope "buero"), so the next project finds it.
 * @returns {React.ReactElement}
 */
function ObjektVorlagen() {
  const { t } = useI18n();
  const [zeilen, setZeilen] = useState(/** @type {any[]|null} */ (null));
  const [fehler, setFehler] = useState("");
  const [offen, setOffen] = useState(/** @type {string|null} */ (null));
  const [ableiten, setAbleiten] = useState(/** @type {{von: any, titel: string, werte: Record<string, string>, ep: string}|null} */ (null));
  const laden = React.useCallback(async () => {
    try { setZeilen(await bitApi.entities.ObjektVorlage.list()); setFehler(""); }
    catch (e) { setZeilen([]); setFehler(String(/** @type {any} */ (e)?.message || e)); }
  }, []);
  useEffect(() => { void laden(); }, [laden]);
  const buero = useMemo(() => (zeilen || []).filter((r) => r?.scope === "buero"), [zeilen]);
  const { vorlagen, verworfen } = useMemo(() => objektVorlagen(buero), [buero]);
  /** Deletes a stored record the list cannot use (nothing refers to it). @param {{id?: string, schluessel: string}} v */
  const loeschen = async (v) => {
    if (!v.id || !window.confirm(t("Nicht übernommene Vorlage „{s}“ löschen?").replace("{s}", v.schluessel))) return;
    try { await bitApi.entities.ObjektVorlage.delete(v.id); await laden(); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); }
  };
  const speichern = async () => {
    if (!ableiten) return;
    /** @type {Record<string, number>} */
    const parameter = {};
    for (const [k, v] of Object.entries(ableiten.werte)) { const n = Number(String(v).replace(",", ".")); if (Number.isFinite(n) && n >= 0) parameter[k] = n; }
    try {
      const titel = ableiten.titel.trim();
      const { id, rec, vorhanden } = vorlageSpeichern(buero, neueBueroVorlage(ableiten.von, { titel: titel && titel !== t(ableiten.von.titel) ? titel : undefined, parameter, ep_netto: epLesen(ableiten.ep) }));
      if (vorhanden && !window.confirm(t("Die Bürovorlage „{alt}“ ({ep_alt}) hat schon diese Maße. Durch „{neu}“ ({ep_neu}) ersetzen?")
        .replace("{alt}", () => t(vorhanden.titel)).replace("{ep_alt}", () => eurGenau(vorhanden.ep_netto))
        .replace("{neu}", () => t(rec.titel)).replace("{ep_neu}", () => eurGenau(rec.lv.ep_netto)))) return;
      if (id) await bitApi.entities.ObjektVorlage.update(id, rec); else await bitApi.entities.ObjektVorlage.create(rec); setAbleiten(null); await laden();
    } catch (e) { setFehler(t(String(/** @type {any} */ (e)?.message || e))); }
  };
  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="objektvorlagen">
      <h3 className="text-sm font-semibold text-foreground">{t("Objekte")}</h3>
      <p className="text-xs text-muted-foreground">{t("Schrank, Regal, Carport, Zaun und Ofen mit Maßen und Richtpreis. Abgeleitete Vorlagen gelten für alle Projekte und stehen als Blatt für Sparbausteine bereit.")}</p>
      {fehler && <p className="text-xs text-warnung" data-testid="objekt-fehler">{fehler}</p>}
      {verworfen.length > 0 && (
        <ul className="space-y-1 text-xs text-warnung" data-testid="objekt-verworfen">
          {verworfen.map((v, i) => (
            <li key={v.id || i} className="flex items-baseline gap-2">{t("Nicht übernommen")}: {v.schluessel} ({t(v.grund)})
              {v.id && <button type="button" onClick={() => loeschen(v)} className="shrink-0 rounded border border-border px-1 text-foreground hover:bg-muted">{t("Löschen")}</button>}
            </li>
          ))}
        </ul>
      )}
      <ul className="divide-y divide-border rounded-md border border-border">
        {vorlagen.map((v) => (
          <li key={v.schluessel} className="px-2 py-1 text-xs" data-testid="objektvorlage">
            <div className="flex items-baseline gap-2">
              <span className="shrink-0 whitespace-nowrap font-medium text-foreground">{t(v.titel)}</span>
              <span className="min-w-0 truncate text-muted-foreground">{v.lv.kurztext} · {eur(v.lv.ep_netto)}/{v.lv.einheit} {t("netto")}</span>
              <span className={`ml-auto shrink-0 rounded border px-1 ${v.herkunft === "buero" ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>
                {v.herkunft === "buero" ? t("Büro") : t("Grundbestand")}
              </span>
              <button type="button" className="shrink-0 rounded border border-border px-1 hover:bg-muted" onClick={() => setOffen(offen === v.schluessel ? null : v.schluessel)}>{t("Blatt")}</button>
              <button type="button" className="shrink-0 rounded border border-border px-1 hover:bg-muted" data-testid="objekt-ableiten"
                onClick={() => setAbleiten({ von: v, titel: t(v.titel), ep: zahlText(v.lv.ep_netto), werte: Object.fromEntries((MASSE[v.art] || []).map((k) => [k, String(v.parameter[k] ?? "")])) })}>
                {t("Ableiten")}
              </button>
            </div>
            {offen === v.schluessel && <div className="mt-1 rounded bg-background p-1 text-foreground [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: vorlageSvg(v) }} />}
            {ableiten?.von.schluessel === v.schluessel && (
              <div className="mt-1 flex flex-wrap items-end gap-2 rounded border border-border p-2">
                <label className="flex flex-col gap-0.5">{t("Titel")}
                  <input value={ableiten.titel} onChange={(e) => setAbleiten({ ...ableiten, titel: e.target.value })} className="w-44 rounded border border-input bg-background px-1 py-0.5" /></label>
                {Object.keys(ableiten.werte).map((k) => (
                  <label key={k} className="flex flex-col gap-0.5">{t(MASS_NAMEN[k] || k)}
                    <input value={ableiten.werte[k]} inputMode="decimal" onChange={(e) => setAbleiten({ ...ableiten, werte: { ...ableiten.werte, [k]: e.target.value } })}
                      className="w-20 rounded border border-input bg-background px-1 py-0.5" /></label>
                ))}
                <label className="flex flex-col gap-0.5">{t("EP netto (€)")}
                  <input value={ableiten.ep} inputMode="decimal" onChange={(e) => setAbleiten({ ...ableiten, ep: e.target.value })} className="w-24 rounded border border-input bg-background px-1 py-0.5" /></label>
                <button type="button" onClick={speichern} data-testid="objekt-speichern" className="rounded-md border border-border px-2 py-1 hover:bg-muted">{t("Als Bürovorlage speichern")}</button>
                <button type="button" onClick={() => setAbleiten(null)} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted">{t("Abbrechen")}</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
