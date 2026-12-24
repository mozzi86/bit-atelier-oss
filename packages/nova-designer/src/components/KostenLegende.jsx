// <KostenLegende> — legend, switches and inspector block of the cost lens in the BIM studio's 3D view (user 23.12.2026).
//
// Shows what the colours mean in euros, the sums that add up to the cost estimate (classes shown + hidden / not drawn + "nicht
// zuordenbar" = total), every switch of the lens (principle G3: everything can be toggled), the amount, cost group and BoQ positions
// of the selected element, a plain hint instead of empty colours when the project has no priced BoQ, and a note when the model was
// changed after the BoQ was last checked against it (kosten.modellNeuer; the amounts are still those of the BoQ).
//
// In:  result of useKostenBrille(), the entry of the selected element, translator. Out: a panel (token classes only; the swatch
//      colours are data of @core/lib/plan/kostenDarstellung.js, set as inline style). UI strings via t() / i18nTeile/kosten-brille.js.

import React, { useState } from "react";
import { englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_KOSTEN_BRILLE } from "@core/lib/i18nTeile/kosten-brille.js";
import { EN as EN_KETTENSTAND } from "@core/lib/i18nTeile/kettenstand.js";
import { KOSTEN_SKALEN, KOSTEN_ZAHLEN, kostenText } from "@core/lib/plan/kostenDarstellung.js";

englischErgaenzen(EN_KOSTEN_BRILLE);
englischErgaenzen(EN_KETTENSTAND); // lazy part: "Modell geändert, LV prüfen" is the sentence of the card "Kettenstand"

/** How a position found its element, as text (i18n keys). */
const HERKUNFT = Object.freeze({ verknuepft: "am Bauteil verknüpft", filter: "über Modellfilter", kostengruppe: "über die Kostengruppe" });

/**
 * Limits of a class row as text: "weniger als 2.000 €", "2.000 € bis 5.000 €", "ab 20.000 €".
 * @param {{von: number|null, bis: number|null}} z limits in euros (or euros per m²)
 * @param {boolean} jeM2 @param {(s: string) => string} t
 */
function grenzenText(z, jeM2, t) {
  if (z.von === null && z.bis === null) return t("alle Beträge");
  if (z.von === null) return `${t("weniger als")} ${kostenText(z.bis, { jeM2 })}`;
  if (z.bis === null) return `${t("ab")} ${kostenText(z.von, { jeM2 })}`;
  return `${kostenText(z.von, { jeM2 })} ${t("bis")} ${kostenText(z.bis, { jeM2 })}`;
}

/**
 * @param {object} p
 * @param {ReturnType<typeof import("@designer/lib/useKostenBrille.js").useKostenBrille>} p.kosten
 * @param {boolean} p.gewaehlt an element is selected
 * @param {import("@designer/lib/kostenBrille.js").NetzKosten|null} p.auswahl amount of the selected element, null = it carries none
 * @param {(s: string) => string} p.t translator
 */
export default function KostenLegende({ kosten, gewaehlt, auswahl, t }) {
  const [offen, setOffen] = useState(true);
  const { zustand, optionen: o, setzen, verteilung: v } = kosten;
  if (zustand === "aus") return null;
  const jeM2 = o.modus === "je_m2";
  const art = o.brutto ? t("brutto") : t("netto");
  const wahl = "rounded border border-border bg-card px-1 py-0.5 text-xs text-foreground";
  const zeile = "flex items-baseline justify-between gap-2";

  return (
    <section data-testid="kosten-legende" aria-label={t("Kosten am Bauteil")}
      className="absolute bottom-12 left-2 z-30 w-72 max-h-[70%] overflow-y-auto rounded-md border border-border bg-card p-2 text-xs text-foreground shadow">
      <div className={zeile}>
        <h3 className="text-xs font-semibold">{t("Kosten am Bauteil")}</h3>
        <button type="button" className="text-muted-foreground underline-offset-2 hover:underline" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          {offen ? t("Einklappen") : t("Ausklappen")}
        </button>
      </div>

      {zustand === "laedt" ? <p className="mt-1 text-muted-foreground" role="status">{t("Kosten werden geladen …")}</p> : null}
      {zustand === "ohne_projekt" ? <p data-testid="kosten-hinweis" className="mt-1 text-muted-foreground">{t("Kein Projekt gewählt – ohne Projekt gibt es keine Kosten.")}</p> : null}
      {zustand === "ohne_quelle" ? <p data-testid="kosten-hinweis" className="mt-1 text-muted-foreground">{t("Die Kosten kommen aus dem Modul Ausschreibung. Es ist in dieser Ausgabe nicht enthalten.")}</p> : null}
      {zustand === "fehler" ? (
        <p data-testid="kosten-hinweis" className="mt-1 text-warnung" role="alert">
          {t("Kosten nicht geladen")}: {kosten.fehler}{" "}
          <button type="button" className="underline" onClick={kosten.neuLaden}>{t("Neu laden")}</button>
        </p>
      ) : null}
      {zustand === "leer" ? (
        <p data-testid="kosten-hinweis" className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche p-1.5 text-warnung">
          {t("Dieses Projekt hat noch kein LV mit Preisen. Die Brille färbt erst, wenn Positionen mit Menge und Einheitspreis vorliegen.")}
        </p>
      ) : null}

      {zustand === "bereit" && v ? (
        <>
          <p className={`${zeile} mt-1`}>
            <span className="text-muted-foreground">{t("Kostenschätzung")} {art}</span>
            <b data-testid="kosten-summe" className="tabular-nums">{kostenText(v.summe.gesamt)}</b>
          </p>
          {/* the amounts are those of the BoQ: after a change of the model they show the old state until the BoQ is checked again
              (same sentence as the card "Kettenstand" in AVA › Kostenkontrolle, where "LV geprüft" removes it) */}
          {kosten.modellNeuer ? (
            <p data-testid="kosten-modell-neuer" role="status" className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche p-1.5 text-warnung">
              <b>{t("Modell geändert, LV prüfen")}</b> — {t("Die Beträge kommen aus dem LV und zeigen noch den geprüften Stand.")}
            </p>
          ) : null}
          {v.summe.bauteile === 0 ? (
            <p data-testid="kosten-hinweis" className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche p-1.5 text-warnung">
              {t("Kein Betrag liegt auf einem Bauteil: Den Positionen fehlt die Kostengruppe nach DIN 276 oder ein Modellfilter.")}
            </p>
          ) : null}

          {offen ? (
            <>
              <ul className="mt-1.5 space-y-0.5" aria-label={t("Legende")}>
                {kosten.zeilen.map((z) => (
                  <li key={z.schluessel} data-testid="kosten-zeile" className={zeile}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span aria-hidden="true" className="inline-block h-3 w-3 shrink-0 rounded-sm border border-border" style={{ backgroundColor: z.farbe || undefined }} />
                      <span className="truncate">{z.label ? t(z.label) : grenzenText(z, jeM2, t)}</span>
                      <span className="shrink-0 text-muted-foreground">({z.anzahl})</span>
                    </span>
                    <span className="shrink-0 tabular-nums">{kostenText(z.betrag)}</span>
                  </li>
                ))}
                {kosten.nichtGezeichnet !== 0 ? (
                  <li data-testid="kosten-nicht-gezeichnet" className={zeile} title={t("Bauteile mit Betrag, die die 3D-Ansicht gerade nicht zeigt: Ebene aus, Erdbau, Bauteile ohne eigenes Netz.")}>
                    <span className="text-muted-foreground">{t("Ausgeblendet oder nicht gezeichnet")}</span>
                    <span className="shrink-0 tabular-nums">{kostenText(kosten.nichtGezeichnet)}</span>
                  </li>
                ) : null}
              </ul>

              {v.nicht_zuordenbar.length ? (
                <div className="mt-1.5 border-t border-border pt-1.5">
                  <p className={zeile}>
                    <span className="font-medium">{t("Nicht zuordenbar")}</span>
                    <span data-testid="kosten-nicht-zuordenbar" className="tabular-nums">{kostenText(v.summe.nicht_zuordenbar)}</span>
                  </p>
                  <ul className="mt-0.5 space-y-0.5 text-muted-foreground">
                    {v.nicht_zuordenbar.map((/** @type {any} */ z) => (
                      <li key={z.schluessel} className={zeile}>
                        <span className="truncate">{z.kg ? `KG ${z.kg} ` : ""}{t(z.label)}{z.anzahl ? ` (${z.anzahl})` : ""}</span>
                        <span className="shrink-0 tabular-nums">{kostenText(z.betrag)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 border-t border-border pt-1.5">
                <label htmlFor="kosten-skala" className="text-muted-foreground">{t("Skala")}</label>
                <select id="kosten-skala" data-testid="kosten-skala" className={wahl} value={o.skala} title={t(KOSTEN_SKALEN[o.skala].zweck)}
                  onChange={(e) => setzen({ skala: /** @type {any} */ (e.target.value) })}>
                  {Object.values(KOSTEN_SKALEN).map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
                </select>
                <label htmlFor="kosten-modus" className="text-muted-foreground">{t("Farbe nach")}</label>
                <select id="kosten-modus" data-testid="kosten-modus" className={wahl} value={o.modus} onChange={(e) => setzen({ modus: /** @type {any} */ (e.target.value) })}>
                  <option value="betrag">{t("Betrag des Bauteils")}</option>
                  <option value="je_m2">{t("Betrag je m²")}</option>
                </select>
                <label htmlFor="kosten-stil" className="text-muted-foreground">{t("Schrift")}</label>
                <select id="kosten-stil" data-testid="kosten-stil" className={wahl} value={o.stil} disabled={!o.zahlen} onChange={(e) => setzen({ stil: /** @type {any} */ (e.target.value) })}>
                  {Object.values(KOSTEN_ZAHLEN.stile).map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
                </select>
              </div>
              <div className="mt-1 space-y-0.5">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" data-testid="kosten-zahlen" className="accent-primary" checked={o.zahlen} onChange={(e) => setzen({ zahlen: e.target.checked })} />
                  {t("Betrag auf der Fläche zeigen")}
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" data-testid="kosten-brutto" className="accent-primary" checked={o.brutto} onChange={(e) => setzen({ brutto: e.target.checked })} />
                  {t("Brutto (mit Umsatzsteuer)")}
                </label>
                {v.steigerung?.verfuegbar ? (
                  <label className="flex items-center gap-1.5" title={v.steigerung.szenario ? `${t("Szenario")}: ${t(v.steigerung.szenario)}` : undefined}>
                    <input type="checkbox" data-testid="kosten-steigerung" className="accent-primary" checked={v.steigerung.eingerechnet} onChange={(e) => setzen({ steigerung: e.target.checked })} />
                    {t("Mit Preissteigerung bis zur Ausführung")}
                    {v.steigerung.eingerechnet && v.steigerung.mehr ? <span className="text-muted-foreground">(+{kostenText(v.steigerung.mehr)})</span> : null}
                  </label>
                ) : null}
              </div>
              {Math.abs(v.abweichung) > 0.05 ? (
                <p className="mt-1 text-warnung">{t("Die Verteilung weicht von der Kostenschätzung ab")}: {kostenText(v.abweichung)}</p>
              ) : null}
            </>
          ) : null}

          {gewaehlt ? (
            <div data-testid="kosten-auswahl" className="mt-1.5 border-t border-border pt-1.5">
              <p className={zeile}>
                <span className="font-medium">{t("Gewähltes Bauteil")}</span>
                <b className="tabular-nums">{auswahl ? kostenText(auswahl.betrag) : "—"}</b>
              </p>
              {auswahl ? (
                <>
                  <p className="text-muted-foreground">
                    {auswahl.kg ? `${t("Kostengruppe")} ${auswahl.kg}` : t("ohne Kostengruppe")}
                    {auswahl.je_m2 !== null ? ` · ${kostenText(auswahl.je_m2, { jeM2: true })}` : ""}
                  </p>
                  <ul className="mt-0.5 space-y-0.5">
                    {auswahl.anteile.map((a) => (
                      <li key={`${a.position_id}|${a.oz}|${a.herkunft}`} className={zeile} title={t(HERKUNFT[/** @type {keyof typeof HERKUNFT} */ (a.herkunft)] || a.herkunft)}>
                        <span className="truncate">{a.oz ? `${a.oz} ` : ""}{a.titel || t("Position ohne Text")}</span>
                        <span className="shrink-0 tabular-nums">{kostenText(a.betrag)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : <p className="text-muted-foreground">{t("Auf diesem Bauteil liegt kein Betrag des LV.")}</p>}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
