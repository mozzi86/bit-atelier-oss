// KostenschaetzungLvKarte — cost control card "Kostenschätzung aus dem LV": the office workbook's
// summary in the app — net per cost group DIN 276, contingency reserve on KG 300 + 400 without the listed groups, general
// contractor surcharge (KG 739), further KG 700 not in the LV, VAT per position, gross, and the construction cost ceiling against
// KG 200–600 + reserve (the basis of the cost estimate). The rates are this project's settings (Project.kosten_zuschlaege).
//
// 23.12.2026: line "Preissteigerung bis Ausführung" between the GU surcharge and the total, once the project counts it in
// (PreissteigerungKarte); totals come from ketteRechnen() (@ava/lib/kette.js), the calculation all cards and prints share.
//
// 23.12.2026 (part B): the draft of the rates lives in CostControl (useKettenEntwuerfe.js), so all cards show it; the reserve follows the
// building task until an own rate is typed; the card names what the total leaves out (contingency items, positions without a price) and
// what the design changes against the stored BoQ.
//
// In:  kette (ketteRechnen() with the open drafts), entwuerfe, druckbar = all records loaded and there are positions, onDrucken() from
//      CostControl. Stores Project.kosten_zuschlaege through entwuerfe.speichern().
// Out: the card; data-testids kslv-karte, kslv-zeile (data-kg), kslv-steigerung, kslv-netto, kslv-brutto, kslv-spanne, kslv-obergrenze, kslv-obergrenze-steigerung, kslv-angenommen,
//      kslv-reserve, kslv-vorgabe, kslv-basis, kslv-mengen, kslv-offen, kslv-gu, kslv-ust, kslv-weitere, kslv-ohne, kslv-speichern, kslv-drucken (readable print, lvDruck.js), kslv-fehler.
import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { reserveText } from "@ava/lib/kettenFormulare";
import { mengenHinweis } from "@ava/lib/lvDruck";
import EntwurfHinweis from "./EntwurfHinweis";
import { ozHinweis } from "@ava/lib/sparpakete";
import { steigerungAusgewiesen, steigerungText } from "@ava/lib/kette";
import { ampel } from "@ava/lib/kostenstaende";

const eur = (/** @type {number|null|undefined} */ v) => (v == null ? "—" : Number(v).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }));
const prozentText = (/** @type {number} */ a) => `${(a * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`;
/** Share of the ceiling, rounded exactly like the card "Kostenstände" (kostenstaende.js anteilObergrenze + pct), so both show one number. */
const anteilText = (/** @type {number} */ a) => `${((Math.round(a * 10000) / 10000) * 100).toFixed(1).replace(".", ",")} %`;
/** Names of the cost groups DIN 276:2018-12, first level (i18n keys). */
const KG_NAME = /** @type {Record<string, string>} */ ({
  100: "Grundstück", 200: "Vorbereitende Maßnahmen", 300: "Bauwerk – Baukonstruktionen", 400: "Bauwerk – Technische Anlagen",
  500: "Außenanlagen und Freiflächen", 600: "Ausstattung und Kunstwerke", 700: "Baunebenkosten (im LV)", ohne: "ohne Kostengruppe",
});
const AMPEL_KLASSE = { gruen: "text-erfolg", gelb: "text-warnung", rot: "text-fehler" };

/** @param {{kette: ReturnType<typeof import("@ava/lib/kette").ketteRechnen>, entwuerfe: ReturnType<typeof import("./useKettenEntwuerfe").useKettenEntwuerfe>,
 *   druckbar?: boolean, onDrucken: () => Promise<void>}} props */
export default function KostenschaetzungLvKarte({ kette, entwuerfe, druckbar = true, onDrucken }) {
  const { t } = useI18n();
  const { project } = /** @type {any} */ (useProject());
  const projektId = project?.id || null;
  const { entwurf: form, setEntwurf: setForm } = entwuerfe.saetze;
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));
  const { schaetzung: k, zuschlaege, preissteigerung, entwurf } = kette, ps = k.preissteigerung, mitSteigerung = steigerungAusgewiesen(ps);
  const obergrenze = Number(/** @type {any} */ (project)?.baukostenobergrenze);
  const hatObergrenze = Number.isFinite(obergrenze) && obergrenze > 0;
  const licht = hatObergrenze ? ampel(k.netto_200_600_mit_reserve, obergrenze) : null;
  const lichtSteigerung = hatObergrenze ? ampel(k.gesamt.netto_200_600_mit_reserve, obergrenze) : null;

  const melden = (/** @type {() => Promise<any>} */ tun) => async () => { setFehler(null); try { await tun(); } catch (e) { setFehler(t(e instanceof Error ? e.message : String(e))); } };
  const speichern = melden(() => entwuerfe.speichern(["saetze"]));

  if (!projektId) return null;
  const feld = (/** @type {"reserve"|"ohne"|"gu"|"ust"|"weitere"} */ key, /** @type {string} */ label, /** @type {string} */ testid) => (
    <label className="space-y-1 text-xs text-muted-foreground">
      <span>{t(label)}</span>
      <Input data-testid={testid} className="h-8" value={key === "reserve" ? reserveText(form, project) : form[key]} onChange={(e) => { const wert = e.target.value; setForm((f) => ({ ...f, [key]: wert })); }} />
    </label>
  );
  return (
    <Card data-testid="kslv-karte">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Kostenschätzung aus dem LV (DIN 276)")}</CardTitle>
        <p className="text-xs text-muted-foreground">
          {t("Summen je Kostengruppe aus den LV-Positionen, Reserve und GU-Zuschlag nach den Sätzen des Projekts, Umsatzsteuer je Position.")}
        </p>
        {zuschlaege.angenommen && !entwuerfe.saetze.offen && (
          <p className="text-xs text-warnung" data-testid="kslv-angenommen">
            {project?.bauaufgabe ? t("Sätze angenommen (Büro-Vorgabe, Reserve nach der Bauaufgabe) — mit „Sätze speichern“ für dieses Projekt festlegen.")
              : t("Sätze angenommen (Büro-Vorgabe) — mit „Sätze speichern“ für dieses Projekt festlegen; erst dann rechnet die Kostenkontrolle den Kostenvoranschlag mit Reserve.")}
          </p>
        )}
        <EntwurfHinweis entwuerfe={entwuerfe} testid="kslv-offen" />
      </CardHeader>
      <CardContent className="space-y-3">
        <table className="w-full text-sm">
          <tbody>
            {k.je_kg.map((z) => (
              <tr key={z.kg} className="border-b border-border" data-testid="kslv-zeile" data-kg={z.kg}>
                <td className="py-1 pr-2 text-muted-foreground">{z.kg === "ohne" ? "" : `KG ${z.kg} · `}{t(KG_NAME[z.kg] || z.kg)}</td>
                <td className="py-1 text-right text-xs text-muted-foreground">{z.anzahl} {t("Pos.")}</td>
                <td className="py-1 text-right tabular-nums">{eur(z.netto)}</td>
              </tr>
            ))}
            <tr className="border-b border-border">
              <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>
                {t("Reserve für Unvorhergesehenes ({p} auf KG 300 + 400 ohne {kg})").replace("{p}", prozentText(k.reserve.satz)).replace("{kg}", k.reserve.ohne_kg.join(", ") || "—")}
              </td>
              <td className="py-1 text-right tabular-nums">{eur(k.reserve.netto)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>{t("GU-Zuschlag KG 739 ({p} auf KG 300 + 400)").replace("{p}", prozentText(k.gu.satz))}</td>
              <td className="py-1 text-right tabular-nums">{eur(k.gu.netto)}</td>
            </tr>
            {k.kg700_weitere_netto > 0 && (
              <tr className="border-b border-border">
                <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>{t("weitere Baunebenkosten KG 700 (nicht im LV)")}</td>
                <td className="py-1 text-right tabular-nums">{eur(k.kg700_weitere_netto)}</td>
              </tr>
            )}
            {mitSteigerung && (
              <tr className="border-b border-border" data-testid="kslv-steigerung" data-betrag={ps.je[ps.szenario].netto}>
                <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>
                  {t("Preissteigerung bis Ausführung")} ({steigerungText(ps, t)}; {t("niedrig {a} bis hoch {b}").replace("{a}", eur(ps.je.niedrig.netto)).replace("{b}", eur(ps.je.hoch.netto))})
                </td>
                <td className="py-1 text-right tabular-nums">{eur(ps.je[ps.szenario].netto)}</td>
              </tr>
            )}
            <tr className="border-b border-border font-semibold" data-testid="kslv-netto" data-betrag={k.gesamt.netto}>
              <td className="py-1 pr-2" colSpan={2}>{t("Gesamtkosten netto")}</td>
              <td className="py-1 text-right tabular-nums">{eur(k.gesamt.netto)}</td>
            </tr>
            <tr className="border-b border-border">
              <td className="py-1 pr-2 text-muted-foreground" colSpan={2}>
                {t("Umsatzsteuer (je Position; ohne USt: {b})").replace("{b}", eur(k.ohne_ust_netto))}
              </td>
              <td className="py-1 text-right tabular-nums">{eur(k.gesamt.ust)}</td>
            </tr>
            <tr className="font-semibold" data-testid="kslv-brutto" data-betrag={k.gesamt.brutto}>
              <td className="py-1 pr-2" colSpan={2}>{t("Gesamtkosten brutto")}</td>
              <td className="py-1 text-right tabular-nums">{eur(k.gesamt.brutto)}</td>
            </tr>
            {mitSteigerung && (
              <tr className="text-xs text-muted-foreground" data-testid="kslv-spanne">
                <td className="py-1 pr-2" colSpan={2}>{t("Spanne brutto, Preissteigerung niedrig bis hoch")}</td>
                <td className="whitespace-nowrap py-1 text-right tabular-nums">{eur(k.gesamt.spanne.niedrig)} – {eur(k.gesamt.spanne.hoch)}</td>
              </tr>
            )}
          </tbody>
        </table>

        {mengenHinweis(k) && <p className="text-xs text-warnung" data-testid="kslv-mengen" data-ohne-preis={k.ohne_preis} data-bedarf={k.bedarf.netto}>{mengenHinweis(k, t)}</p>}
        {(entwurf.geaendert.size > 0 || ozHinweis(entwurf)) && (
          <p className="text-xs text-muted-foreground" data-testid="kslv-basis" data-differenz={entwurf.differenz_brutto}>
            {t("Änderungen am Entwurf sind enthalten (Karte Sparpakete, geänderte Positionen: {n}): {b} brutto gegenüber dem gespeicherten LV.").replace("{n}", String(entwurf.geaendert.size)).replace("{b}", `${entwurf.differenz_brutto > 0 ? "+" : ""}${eur(entwurf.differenz_brutto)}`)}
            {ozHinweis(entwurf) && <span className="text-warnung"> {ozHinweis(entwurf, t)}</span>}
          </p>
        )}
        <p className="text-sm" data-testid="kslv-obergrenze" data-ampel={licht || ""}>
          {t("KG 200–600 + Reserve (Basis der Kostenschätzung)")}: <span className="font-medium">{eur(k.netto_200_600_mit_reserve)}</span>
          {hatObergrenze
            ? <> · {t("Baukostenobergrenze")} {eur(obergrenze)} · <span className={licht ? AMPEL_KLASSE[licht] : ""}>{anteilText(k.netto_200_600_mit_reserve / obergrenze)}</span></>
            : <> · {t("keine Baukostenobergrenze vereinbart (Karte Kostenstände)")}</>}
        </p>
        {mitSteigerung ? (
          <p className="text-sm" data-testid="kslv-obergrenze-steigerung" data-ampel={lichtSteigerung || ""}>
            {t("dasselbe mit Preissteigerung bis Ausführung")}: <span className="font-medium">{eur(k.gesamt.netto_200_600_mit_reserve)}</span>
            {hatObergrenze && <> · <span className={lichtSteigerung ? AMPEL_KLASSE[lichtSteigerung] : ""}>{anteilText(k.gesamt.netto_200_600_mit_reserve / obergrenze)}</span></>}
          </p>
        ) : (
          <p className="text-xs text-warnung" data-testid="kslv-ohne-steigerung">
            {preissteigerung.aktiv ? t("Preissteigerung bis zur Ausführung nicht enthalten: Preisstand oder Termine fehlen (Karte Preissteigerung).") : t("Preissteigerung bis zur Ausführung nicht enthalten (Karte Preissteigerung).")}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {feld("reserve", "Reserve (%)", "kslv-reserve")}
          {feld("ohne", "Reserve ohne KG (Komma)", "kslv-ohne")}
          {feld("gu", "GU-Zuschlag (%)", "kslv-gu")}
          {feld("ust", "USt für Zuschläge (%)", "kslv-ust")}
          {feld("weitere", "weitere KG 700 (€ netto)", "kslv-weitere")}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="kslv-vorgabe" data-quelle={form.reserve === null ? "vorgabe" : "eigen"}>
          {form.reserve === null ? (project?.bauaufgabe ? t("Reserve nach der Bauaufgabe") : t("Reserve nach der Büro-Vorgabe")) : (
            <>{t("eigener Reservesatz")} · <button type="button" className="text-link hover:underline" onClick={() => setForm((f) => ({ ...f, reserve: null }))}>{t("Vorgabe der Bauaufgabe verwenden")} ({reserveText({ ...form, reserve: null }, project)} %)</button></>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" data-testid="kslv-speichern" onClick={speichern}>{t("Sätze speichern")}</Button>
          <Button size="sm" variant="outline" data-testid="kslv-drucken" disabled={!druckbar} onClick={melden(onDrucken)}>
            {entwuerfe.wirksam.length > 0 ? t("Speichern und drucken") : t("Kostenschätzung + LV als PDF")}
          </Button>
          {fehler && <span className="text-xs text-fehler" data-testid="kslv-fehler">{fehler}</span>}
        </div>
        <p className="text-xs text-muted-foreground">
          {t("Reserve und GU-Zuschlag sind Annahmen des Büros; das Festpreisangebot ersetzt den Zuschlag. Nicht enthalten: Grundstück, Grunderwerbsteuer, Notar, Finanzierung.")}
        </p>
      </CardContent>
    </Card>
  );
}
