// PlanTabelle — one group of the page "Pläne" as a table: plan, kind, number / revision, status, model state, formats.
//
// In:  the rows of planUebersicht() and the two actions on a filed PDF. Model sheets and saved views link to the BIM studio (plan wish,
//      planWunsch.js): the studio opens its preview, the last click is there. A format a sheet cannot have is written out, not hidden.
// Out: UI; data-testid plan-zeile (data-schluessel), plan-pdf, plan-dxf, plan-datei, plan-ablage, plan-bauteil.
import React from "react";
import { Link } from "react-router-dom";
import { Button } from "@core/components/ui/button";
import { useI18n } from "@core/lib/i18n";
import { planWunschSuche } from "@designer/lib/planWunsch.js";
import { STAND_DARSTELLUNG } from "@/lib/werkplanung/planStandDarstellung";

/** Link into the studio for one wish. @param {import("@designer/lib/planWunsch.js").PlanWunsch} w */
const studio = (w) => `/ComplexDesigner?${planWunschSuche(w)}`;

/**
 * The wish of a row in one format, or null when the row has no such output of its own.
 * @param {import("@/lib/plaene/planUebersicht.js").PlanZeile} z @param {"pdf"|"dxf"} format
 * @returns {import("@designer/lib/planWunsch.js").PlanWunsch|null}
 */
function wunsch(z, format) {
  if (z.ausschnittId) return format === "pdf" || z.wunschTyp === "grundriss" ? { art: "ausschnitt", ausschnitt: z.ausschnittId, format } : null;
  const b = z.blatt;
  if (!b) return null;
  if (format === "pdf" && b.formate.pdf === "plansatz") return { art: "plansatz", blatt: b.art === "iso" ? "iso" : "expose", format };
  if (format === "dxf" && b.formate.dxf !== "blatt") return null;
  if (b.art === "grundriss") return { art: "grundriss", level: b.level, format };
  if (b.art === "schnitt") return { art: "schnitt", achse: b.achse, format };
  return { art: "ansicht", richtung: b.richtung, format };
}

/**
 * @param {{zeilen: import("@/lib/plaene/planUebersicht.js").PlanZeile[], onDatei: (id: string) => void}} props
 *   onDatei opens a filed PDF (Document id) in its own window
 */
export default function PlanTabelle({ zeilen, onDatei }) {
  const { t } = useI18n();

  const formate = (/** @type {import("@/lib/plaene/planUebersicht.js").PlanZeile} */ z) => {
    if (z.blatt || z.ausschnittId) {
      const pdf = wunsch(z, "pdf"), dxf = wunsch(z, "dxf");
      return (
        <>
          {pdf && <Button asChild size="sm" variant="outline"><Link to={studio(pdf)} data-testid="plan-pdf" aria-label={`${z.titel}: PDF`}>PDF</Link></Button>}
          {dxf
            ? <Button asChild size="sm" variant="outline"><Link to={studio(dxf)} data-testid="plan-dxf" aria-label={`${z.titel}: DXF`}>DXF</Link></Button>
            : <span className="self-center text-xs text-muted-foreground">{z.blatt?.formate.dxf === "paket" ? t("DXF im Paket") : t("kein DXF")}</span>}
        </>
      );
    }
    if (z.schluessel.startsWith("bauteil:")) {
      return <Button asChild size="sm" variant="outline"><Link to="/ComplexDesigner?tab=bauteilzeichnungen" data-testid="plan-bauteil">{t("Öffnen")}</Link></Button>;
    }
    const ref = z.dateiRef;
    if (!ref) return <span className="self-center text-xs text-muted-foreground">{t("noch kein PDF abgelegt")}</span>;
    return (
      <>
        <Button size="sm" variant="outline" data-testid="plan-datei" onClick={() => onDatei(ref)}>{t("PDF öffnen")}</Button>
        <Button asChild size="sm" variant="ghost"><Link to={`/BitAegis?dokument=${encodeURIComponent(ref)}`} data-testid="plan-ablage">{t("In PDF & Ablage öffnen")}</Link></Button>
      </>
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-2 py-2 font-medium">{t("Planinhalt")}</th>
            <th className="px-2 py-2 font-medium">{t("Art")}</th>
            <th className="px-2 py-2 font-medium">{t("Nummer")}</th>
            <th className="px-2 py-2 font-medium">{t("Index")}</th>
            <th className="px-2 py-2 font-medium">{t("Status")}</th>
            <th className="px-2 py-2 font-medium">{t("Modellstand")}</th>
            <th className="px-2 py-2 font-medium">{t("Formate")}</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z) => {
            const stand = z.modellstand ? STAND_DARSTELLUNG[z.modellstand] : null;
            return (
              <tr key={z.schluessel} className="border-b border-border last:border-0" data-testid="plan-zeile" data-schluessel={z.schluessel}>
                <td className="px-2 py-1.5 font-medium text-foreground">{z.titel}</td>
                <td className="px-2 py-1.5 text-muted-foreground">{t(z.art)}</td>
                <td className="px-2 py-1.5 font-mono text-xs">{z.nummer || "—"}</td>
                <td className="px-2 py-1.5">{z.index || "—"}</td>
                <td className="px-2 py-1.5">{z.status ? t(z.status) : "—"}</td>
                <td className="px-2 py-1.5 text-xs">
                  {stand ? <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${stand.klasse}`}><span aria-hidden="true">{stand.zeichen}</span>{t(stand.wort)}</span> : "—"}
                </td>
                <td className="px-2 py-1.5"><div className="flex flex-wrap gap-1">{formate(z)}</div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
