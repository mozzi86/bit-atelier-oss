// PreissteigerungKarte — cost control card "Preissteigerung bis Ausführung" (plan 23.12.2026, part A): price level, start on site,
// completion and scenario of the project, the extra amount in the three scenarios with its shares, dates and factor per trade, the
// source of the index series, and everything that is not escalated with count and amount.
//
// Counted into cost estimate, savings packages and prints only after "Einrechnen" (Project.preissteigerung.aktiv); until then the card
// shows a preview, so no project changes its totals silently.
//
// In:  kette (ketteRechnen() with the open drafts; its escalation is calculated also when not counted in), entwuerfe (useKettenEntwuerfe.js,
//      draft "steigerung"), laedt (records still loading). Stores Project.preissteigerung {aktiv, szenario, preisstand}, .start_date,
//      .completion_date.
// Out: the card; data-testids ps-karte (data-aktiv), ps-stand, ps-aktiv, ps-preisstand, ps-beginn, ps-fertig, ps-szenario, ps-speichern,
//      ps-betrag (data-szenario, data-brutto), ps-anteile, ps-gewerk (data-gewerk), ps-ohne, ps-offen, ps-hinweis, ps-quelle, ps-fehler.
import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { SZENARIEN, szenarioVon } from "@core/lib/baupreisindex";
import { GRUND } from "@core/lib/rules/preissteigerung";
import EntwurfHinweis from "./EntwurfHinweis";
import { monatText, preissteigerungJeGewerk, spanneText, steigerungOhne, steigerungText, szenarioHerkunft } from "@ava/lib/kette";

const eur = (/** @type {number} */ v) => v.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const faktorText = (/** @type {number} */ f) => f.toLocaleString("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const AUSWAHL = "h-8 w-full rounded border border-input bg-background px-2 text-sm";
/** Source of the dates of a trade (i18n keys). */
const QUELLE = { position: "Bauzeitenplan (Position)", gewerk: "Bauzeitenplan (Gewerk)", projekt: "Mitte der Bauzeit des Projekts [Annahme]" };

/** @param {{kette: ReturnType<typeof import("@ava/lib/kette").ketteRechnen>, entwuerfe: ReturnType<typeof import("./useKettenEntwuerfe").useKettenEntwuerfe>, laedt?: boolean}} props */
export default function PreissteigerungKarte({ kette: k, entwuerfe, laedt = false }) {
  const { t } = useI18n();
  const { project } = /** @type {any} */ (useProject());
  const { entwurf: form, setEntwurf: setForm, offen } = entwuerfe.steigerung;
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));
  const eingerechnet = project?.preissteigerung?.aktiv === true;
  const gewerke = useMemo(() => preissteigerungJeGewerk({ positionen: k.entwurf.positionen, preissteigerung: k.preissteigerung }), [k]);
  const ps = k.schaetzung.preissteigerung;
  if (!project?.id || !ps) return null;

  const speichern = async () => {
    setFehler(null);
    try { await entwuerfe.speichern(["steigerung"]); } catch (e) { setFehler(t(e instanceof Error ? e.message : String(e))); }
  };
  const feld = (/** @type {string} */ label, /** @type {React.ReactNode} */ kind) => <label className="space-y-1 text-xs text-muted-foreground"><span>{t(label)}</span>{kind}</label>;
  const eingabe = (/** @type {"preisstand"|"beginn"|"fertig"} */ key, /** @type {string} */ typ, /** @type {string} */ testid, /** @type {string} */ label) => (
    <Input aria-label={t(label)} type={typ} data-testid={testid} className="h-8" value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
  );
  const r = ps.reihe || {};
  const herkunft = szenarioHerkunft(ps);

  return (
    <Card data-testid="ps-karte" data-aktiv={eingerechnet ? "ja" : "nein"}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Preissteigerung bis Ausführung")}</CardTitle>
        <p className="text-xs text-muted-foreground">
          {t("Je LV-Position vom Preisstand bis zur Ausführung ihres Gewerks, mit dem amtlichen Baupreisindex. Beauftragte und abgerechnete Preise bleiben fest.")}
        </p>
        <p className={`text-xs ${eingerechnet ? "text-erfolg" : "text-warnung"}`} data-testid="ps-stand">
          {eingerechnet ? t("In Kostenschätzung, Sparpaketen und Ausdrucken eingerechnet.") : t("Vorschau – noch nicht eingerechnet. Kostenschätzung und Sparpakete zeigen die Preise zum Preisstand.")}
          {offen && !eingerechnet && <> {t("Eingaben noch nicht gespeichert.")}</>}
        </p>
        <EntwurfHinweis entwuerfe={entwuerfe} testid="ps-offen" />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {feld("Preisstand der Einheitspreise", eingabe("preisstand", "month", "ps-preisstand", "Preisstand der Einheitspreise"))}
          {feld("Baubeginn", eingabe("beginn", "date", "ps-beginn", "Baubeginn"))}
          {feld("Fertigstellung", eingabe("fertig", "date", "ps-fertig", "Fertigstellung"))}
          {feld("Szenario", (
            <select className={AUSWAHL} data-testid="ps-szenario" value={form.szenario} onChange={(e) => setForm((f) => ({ ...f, szenario: szenarioVon(e.target.value) }))}>
              {SZENARIEN.map((s) => <option key={s} value={s}>{t(s)}</option>)}
            </select>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" data-testid="ps-aktiv" checked={form.aktiv} onChange={(e) => setForm((f) => ({ ...f, aktiv: e.target.checked }))} /> {t("in die Kosten einrechnen")}
          </label>
          <Button size="sm" variant="outline" data-testid="ps-speichern" onClick={speichern}>{form.aktiv && !eingerechnet ? t("Einrechnen") : t("Speichern")}</Button>
          {fehler && <span className="text-xs text-fehler" data-testid="ps-fehler">{fehler}</span>}
        </div>

        {laedt ? <p className="text-xs text-muted-foreground">{t("Termine werden geladen …")}</p> : (
          <>
            <table className="w-full">
              <thead><tr className="text-left text-xs text-muted-foreground"><th>{t("Szenario")}</th><th className="text-right">{t("Preissteigerung netto")}</th><th className="text-right">{t("Gesamtkosten brutto")}</th></tr></thead>
              <tbody>
                {SZENARIEN.map((s) => {
                  const brutto = Math.round((k.schaetzung.brutto + ps.je[s].brutto) * 100) / 100;
                  return (
                    <tr key={s} className={`border-t border-border ${s === ps.szenario ? "font-semibold" : "text-muted-foreground"}`} data-testid="ps-betrag" data-szenario={s} data-brutto={brutto}>
                      <td>{t(s)}</td><td className="text-right tabular-nums">{eur(ps.je[s].netto)}</td><td className="text-right tabular-nums">{eur(brutto)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {ps.fortgeschrieben > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="ps-anteile">
                {steigerungText(ps, t)} · {t("davon Positionen {p}, Anteil Reserve {r}, Anteil GU-Zuschlag {g}").replace("{p}", eur(ps.je[ps.szenario].positionen)).replace("{r}", eur(ps.je[ps.szenario].reserve)).replace("{g}", eur(ps.je[ps.szenario].gu))}
              </p>
            )}
            {(steigerungOhne(ps, t).length > 0) && (
              <ul className="text-xs text-warnung" data-testid="ps-ohne">
                {steigerungOhne(ps, t).map((x) => <li key={x}>{t("ohne Preissteigerung")} – {x}</li>)}
              </ul>
            )}
            {gewerke.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">{t("Zeitraum und Faktor je Gewerk")} ({gewerke.length})</summary>
                <table className="mt-1 w-full text-xs">
                  <thead><tr className="text-left text-muted-foreground"><th>{t("Gewerk")}</th><th>{t("Preisstand")}</th><th>{t("Ausführung")}</th><th>{t("Termin aus")}</th><th className="text-right">{t("Faktor")}</th></tr></thead>
                  <tbody>
                    {gewerke.map((g) => (
                      <tr key={g.gewerk} className="border-t border-border" data-testid="ps-gewerk" data-gewerk={g.gewerk}>
                        <td>{g.gewerk || t("ohne Gewerk")}</td>
                        <td>{g.preisstaende.map(monatText).join(", ") || "—"}</td>
                        <td>{g.von ? spanneText(g) : "—"}</td>
                        <td>{g.quellen.map((q) => t(QUELLE[q])).join(", ") || "—"}</td>
                        <td className="text-right tabular-nums" title={g.gruende.map((x) => t(GRUND[x])).join("; ") || undefined}>{faktorText(g.faktor[ps.szenario])}{g.gruende.length > 0 ? " *" : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </>
        )}
        {ps.hinweise.map((h) => <p key={h} className="text-xs text-warnung" data-testid="ps-hinweis">{t(h)}</p>)}
        <p className="text-xs text-muted-foreground" data-testid="ps-quelle">
          {t("Indexreihe")}: {r.reihe || "—"}{r.basis ? ` (${r.basis})` : ""}{r.quelle ? ` · ${r.quelle}` : ""}{r.abruf ? ` · ${t("Abruf")} ${r.abruf.split("-").reverse().join(".")}` : ""}{r.lizenz ? ` · ${r.lizenz}` : ""}
          {herkunft && <> · {t("Prognose, keine Zusage")}: {herkunft}</>}
        </p>
      </CardContent>
    </Card>
  );
}
