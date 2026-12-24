// "Ansicht als …" in the header (phase 82, 82-02, D-P82-19): picks the active
// user record of this device — the view follows its role. No password and no
// PIN field on purpose: it is no sign-in, it orders what is shown and protects
// no data on this device (the honesty block in Settings › Nutzer & Rechte says
// so). In the cloud only the role chip shows (the server role is the identity).
// A load error of the rights is shown here, not swallowed.
//
// Phase 110: the extra entry "Bauherr (Vorschau)" (BAUHERR_VORSCHAU_ID, local
// data paths only) shows the active project as its client will see it — App.jsx
// then renders the client portal with the released projections only.
//
// In:  nothing (useZugriff). Out: the header element.

import React from "react";
import { UserRound } from "lucide-react";
import { useI18n } from "@core/lib/i18n";
import { ROLLEN_LABELS } from "@core/lib/rechte.js";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { BAUHERR_VORSCHAU_ID } from "@core/lib/zugriffErmitteln.js";

/** @returns {React.ReactElement} */
export default function NutzerUmschalter() {
  const { t } = useI18n();
  const z = useZugriff();
  const rolle = z.bauherrVorschau
    ? t("Bauherr (Vorschau)")
    : t(/** @type {Record<string, string>} */ (ROLLEN_LABELS)[z.rolle || "inhaber"] || String(z.rolle));
  // Role and person lead the tooltip: the narrow select may cut both (below 1024 px even a long role, and then the
  // person does not show at all — two users with the same role would look alike).
  const person = z.bauherrVorschau ? "" : (z.nutzer?.name || z.nutzer?.kuerzel || "");
  const tipp = [rolle, person].filter(Boolean).join(" · ") + "\n" + t("Ansicht als – keine Anmeldung. Ordnet, was angezeigt wird; schützt keine Daten auf diesem Gerät.");
  const liste = z.nutzerListe || [];
  // Without a second user record the switch used to stay hidden; with the client
  // preview it is offered anyway (one office entry + the preview).
  const zeigen = z.kannWechseln || z.kannBauherrVorschau;
  const wert = z.bauherrVorschau ? BAUHERR_VORSCHAU_ID : (z.nutzer?.id || "");
  return (
    <div className="flex items-center gap-1.5" data-testid="nutzer-umschalter">
      {z.ladeFehler && <span role="alert" className="hidden sm:inline text-xs text-rose-700 dark:text-rose-300" title={z.ladeFehler}>{t("Rechte konnten nicht geladen werden")}</span>}
      {zeigen ? (
        <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300" title={tipp}>
          <UserRound className="hidden h-4 w-4 lg:block" aria-hidden="true" />
          {/* Label and role chip only from 1800 px, icon from lg: below that they pushed the select out of the header.
              The select shows the role itself, in front, so its narrow box cuts the code or name first; below 1024 px
              (7.25rem) a long role is cut as well — the tooltip names role and person in full. */}
          <span className="hidden min-[1800px]:inline">{t("Ansicht als …")}</span>
          <select aria-label={t("Ansicht als …")} value={wert} onChange={(e) => z.wechsleNutzer(e.target.value || null)} data-testid="ansicht-als"
            className="h-8 max-w-[7.25rem] text-ellipsis rounded-md lg:max-w-[9rem] border border-slate-200 bg-white px-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
            {liste.length === 0 && <option value="">{t("Inhaber/in")}</option>}
            {liste.map((n) => (
              <option key={n.id} value={n.id}>{[t(/** @type {Record<string, string>} */ (ROLLEN_LABELS)[n.rolle] || n.rolle), n.kuerzel || n.name].filter(Boolean).join(" · ")}</option>
            ))}
            {z.kannBauherrVorschau && <option value={BAUHERR_VORSCHAU_ID}>{t("Bauherr (Vorschau)")}</option>}
          </select>
        </label>
      ) : null}
      <span className={`hidden ${zeigen ? "min-[1800px]:inline-flex" : "sm:inline-flex"} rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200`} title={tipp} data-testid="rollen-chip">{rolle}</span>
    </div>
  );
}
