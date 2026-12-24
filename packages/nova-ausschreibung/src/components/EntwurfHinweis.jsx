// EntwurfHinweis — one line under the title of every cost card of the document chain: the totals contain unsaved input, which form it is in,
// and whether the same field was changed elsewhere meanwhile (plan 23.12.2026, part B1).
//
// In:  entwuerfe (useKettenEntwuerfe.js), testid. Out: the line, or nothing while all input is stored.
import React from "react";
import { useI18n } from "@core/lib/i18n";

/** Names of the forms (i18n keys). */
export const FORM_NAME = Object.freeze({ saetze: "Zuschläge", plan: "Sparpakete", steigerung: "Preissteigerung", unterlagen: "Unterlagen" });

/** @param {{entwuerfe: ReturnType<typeof import("./useKettenEntwuerfe").useKettenEntwuerfe>, testid: string, nur?: Array<keyof typeof FORM_NAME>}} props
 *   nur = the forms that change what this card shows (default: those with costs) */
export default function EntwurfHinweis({ entwuerfe, testid, nur = ["saetze", "plan", "steigerung"] }) {
  const { t } = useI18n();
  const offen = entwuerfe.wirksam.filter((n) => nur.includes(n));
  if (!offen.length) return null;
  const fremd = offen.filter((n) => entwuerfe[n].fremdGeaendert);
  return (
    <p className="text-xs text-warnung" data-testid={testid} data-offen={offen.join(" ")}>
      {t("Entwurf, nicht gespeichert")}: {offen.map((n) => t(FORM_NAME[n])).join(", ")}.
      {fremd.length > 0 && <> {t("Inzwischen anderswo geändert; Speichern überschreibt es")}: {fremd.map((n) => t(FORM_NAME[n])).join(", ")}.</>}
      {" "}<button type="button" className="text-link hover:underline" onClick={() => offen.forEach((n) => entwuerfe[n].verwerfen())}>{t("Eingaben verwerfen")}</button>
    </p>
  );
}
