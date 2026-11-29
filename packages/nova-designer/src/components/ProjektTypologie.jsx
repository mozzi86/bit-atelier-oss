// Project typology + dwellings editor (PROPOSAL, fix/projekt-daten-sync open questions 4/5; see lib/projektTypologie.js).
// Writes Project.typologie / Project.wohneinheiten and reloads the project list, so the workshop and the variant
// generator read the new values. Shown in the Wohnungs-Werkstatt (where the mismatch becomes visible).
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { bitApi } from "@core/api/bitApi";
import { useProject } from "@core/lib/ProjectContext";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";
import { TYPOLOGIEN, typologiePatch } from "@designer/lib/projektTypologie";

englischErgaenzen(EN_DATEN_SYNC);

/** @param {{wert: {typologie: string|null, wohneinheiten: number|null, quelle: string|null}}} props the resolved value (projektTypologie) */
export default function ProjektTypologie({ wert }) {
  const { t } = useI18n();
  const { project, reloadProjects } = useProject();
  const [typologie, setTypologie] = useState(project?.typologie ?? "");
  const [we, setWe] = useState(project?.wohneinheiten != null ? String(project.wohneinheiten) : "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTypologie(project?.typologie ?? ""); setWe(project?.wohneinheiten != null ? String(project.wohneinheiten) : ""); }, [project?.id, project?.typologie, project?.wohneinheiten]);
  const speichern = async () => {
    if (!project?.id) return;
    setBusy(true);
    try {
      await bitApi.entities.Project.update(project.id, typologiePatch({ typologie, wohneinheiten: we }));
      await reloadProjects?.();
      toast.success(t("Projekt-Typologie gespeichert"));
    } catch {
      toast.error(t("Speichern fehlgeschlagen"));
    }
    setBusy(false);
  };
  return (
    <div className="space-y-1 rounded border border-border p-2 text-xs" data-testid="pt-editor"
      data-typologie={wert.typologie ?? ""} data-we={wert.wohneinheiten ?? ""} data-quelle={wert.quelle ?? ""}>
      <div className="font-medium text-foreground">{t("Projekt-Typologie")} <span className="text-muted-foreground">[{t("Vorschlag")}]</span></div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t("Projekt-Typologie")} data-testid="pt-typologie" value={typologie} onChange={(e) => setTypologie(e.target.value)}
          className="rounded border bg-background px-1 py-0.5">
          <option value="">{t("nicht festgelegt")}</option>
          {Object.entries(TYPOLOGIEN).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
        </select>
        <label className="flex items-center gap-1">{t("WE")}
          <input type="number" min={1} step={1} aria-label={t("Wohneinheiten des Projekts")} data-testid="pt-we" value={we} onChange={(e) => setWe(e.target.value)}
            className="w-14 rounded border bg-background px-1 py-0.5" />
        </label>
        <button type="button" className="rounded border border-border px-2 py-0.5 hover:bg-muted" data-testid="pt-speichern" disabled={busy || !project?.id} onClick={speichern}>
          {t("Speichern")}
        </button>
      </div>
      <div className="text-[11px] text-muted-foreground">
        {wert.wohneinheiten != null
          ? <>{t("Gilt")}: {wert.typologie ? t(TYPOLOGIEN[wert.typologie]) : t("Typologie offen")} · {wert.wohneinheiten} {t("WE")} ({t(wert.quelle === "projekt" ? "aus dem Projekt" : wert.quelle === "kennzahlen_hand" ? "aus den Massing-Kennzahlen" : "aus der Typologie")})</>
          : t("Keine Wohneinheiten im Projekt festgelegt.")}
      </div>
    </div>
  );
}
