import React, { useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { useProject } from "@core/lib/ProjectContext";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { useI18n } from "@core/lib/i18n";
import { PHASEN, nachPhasen } from "@/lib/plaene/leistungsphasen.js";
import PlanTabelle from "./PlanTabelle";

/** @param {{gruppen: import("../../lib/plaene/planUebersicht.js").PlanGruppe[], plaene:any[], onDatei:(id:string)=>void, bereit:boolean}} props */
export default function Leistungsphasen({ gruppen, plaene, onDatei, bereit }) {
  const { t } = useI18n();
  const { project, reloadProjects } = useProject();
  const darf = useZugriff().darf("planung", "voll");
  const [speichert, setSpeichert] = useState(false);
  const [fehler, setFehler] = useState(false);
  const listen = nachPhasen(gruppen, plaene);
  const aus = Array.isArray(project?.plan_lph_aus) ? project.plan_lph_aus : [];
  const sichtbar = PHASEN.filter(p => !aus.includes(p.nr));
  const verborgen = PHASEN.filter(p => aus.includes(p.nr)).reduce((n,p) => n + listen[p.nr].length, 0);

  async function speichern(/** @type {number[]} */ neu) {
    if (!project || !darf || speichert) return;
    setSpeichert(true);
    setFehler(false);
    try {
      await bitApi.entities.Project.update(project.id, { plan_lph_aus: neu });
      await reloadProjects();
    } catch { setFehler(true); }
    finally { setSpeichert(false); }
  }

  return <section className="space-y-3" aria-label={t("Leistungsphasen")}>
    <fieldset disabled={!darf || !project || speichert} className="rounded-lg border bg-card p-4">
      <legend className="px-1 text-sm font-semibold">{t("Leistungsphasen im Projekt")}</legend>
      <div className="flex flex-wrap gap-2">
        {PHASEN.map(({nr,name}) => <button key={nr} type="button" title={t(name)} aria-pressed={!aus.includes(nr)}
          data-testid={`lph-schalter-${nr}`} className="rounded-md border px-3 py-1.5 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-70"
          onClick={() => speichern(aus.includes(nr) ? aus.filter((/** @type {number} */ n) => n !== nr) : [...aus,nr])}>LPH {nr}</button>)}
        <button type="button" className="px-2 text-sm underline" onClick={() => speichern([4,5,6,7,8,9])}>{t("Nur LPH 1–3")}</button>
        <button type="button" className="px-2 text-sm underline" onClick={() => speichern([])}>{t("Alle anzeigen")}</button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("Die Auswahl gilt für dieses Projekt. Ausgeblendete Pläne bleiben gespeichert. Der Gesamtexport bleibt vollständig.")}</p>
      {speichert && <p role="status">{t("Speichern …")}</p>}
      {fehler && <p role="alert" className="text-sm text-destructive">{t("Auswahl konnte nicht gespeichert oder neu geladen werden. Bitte erneut laden.")}</p>}
    </fieldset>
    {bereit && <>
      <p className="text-sm text-muted-foreground">{t("Die Leistungsphase aus der Planliste hat Vorrang. Sonst entscheiden Titel und Blattart.")} {verborgen > 0 && <span>{t("Ausgeblendete Einträge")}: {verborgen}</span>}</p>
      {[...sichtbar, ...(listen[0].length ? [{nr:0,name:"Ohne Zuordnung",beispiele:"Leistungsphase in der Planliste prüfen"}] : [])].map(({nr,name,beispiele}) =>
        <details key={nr} open={listen[nr].length > 0} data-testid={`lph-gruppe-${nr}`} className="rounded-lg border bg-card">
          <summary className="cursor-pointer p-4 font-medium">{nr ? `LPH ${nr} · ` : ""}{t(name)} ({listen[nr].length})
            <span className="ml-3 text-xs font-normal text-muted-foreground">{t(beispiele)}</span>
          </summary>
          <div className="px-4 pb-4">{listen[nr].length ? <PlanTabelle zeilen={listen[nr]} onDatei={onDatei} /> : <p className="text-sm text-muted-foreground">{t("Noch keine Pläne in dieser Leistungsphase.")}</p>}</div>
        </details>)}
    </>}
  </section>;
}
