// BauaufgabeKarte — cost control card "Bauaufgabe" (12.12.2026): building type × measure × fit-out standard of the project
// (@core/lib/bauaufgaben.js). The choice sets the default contingency reserve of the cost estimate (unless the project has its
// own rate), which document links apply, the report chapters and the checks to point out.
//
// In:  project from useProject(). Writes Project.bauaufgabe {gebaeudeart, massnahme, standard}.
// Out: the card; data-testids bau-karte, bau-art, bau-massnahme, bau-standard, bau-speichern, bau-reserve, bau-hinweis, bau-offen, bau-fehler.
import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { bitApi } from "@core/api/bitApi";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { useEntwurf } from "@core/lib/useEntwurf";
import { GEBAEUDEARTEN, MASSNAHMEN, STANDARDS, bauaufgabeAusProjekt, ketteFuer } from "@core/lib/bauaufgaben";
import { ketteNachId } from "@core/lib/dokumentKetten";

const AUSWAHL = "h-8 w-full rounded border border-input bg-background px-2 text-sm";

export default function BauaufgabeKarte() {
  const { t } = useI18n();
  const { project, reloadProjects } = /** @type {any} */ (useProject());
  const projektId = project?.id || null;
  const gespeichert = useMemo(() => bauaufgabeAusProjekt(project), [project]);
  const { entwurf: wahl, setEntwurf: setWahl, offen, verwerfen } = useEntwurf(
    useMemo(() => ({ gebaeudeart: gespeichert.gebaeudeart.id, massnahme: gespeichert.massnahme.id, standard: gespeichert.standard.id }), [gespeichert]), projektId);
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));

  // preview of the chosen task before saving
  const kette = useMemo(() => ketteFuer({ bauaufgabe: wahl }), [wahl]);
  const standardsFuer = (/** @type {string} */ art) => STANDARDS.filter((s) => !s.nur_wohnen || GEBAEUDEARTEN.find((g) => g.id === art)?.bereich === "wohnen");
  const standards = standardsFuer(wahl.gebaeudeart);
  // social housing exists only for residential types: switching to another type shows and keeps "mittel" instead
  const setze = (/** @type {string} */ k, /** @type {string} */ v) => setWahl((w) => {
    const neu = { ...w, [k]: v };
    return standardsFuer(neu.gebaeudeart).some((s) => s.id === neu.standard) ? neu : { ...neu, standard: "mittel" };
  });
  const eigeneReserve = project?.kosten_zuschlaege?.reserve_satz != null;

  const speichern = async () => {
    if (!projektId) return;
    setFehler(null);
    try {
      await bitApi.entities.Project.update(projektId, { bauaufgabe: { ...wahl } });
      await reloadProjects?.();
      verwerfen(wahl);
    } catch (e) {
      setFehler(String(/** @type {any} */ (e)?.message || e));
    }
  };
  const feld = (/** @type {"gebaeudeart"|"massnahme"|"standard"} */ k, /** @type {string} */ label, /** @type {ReadonlyArray<{id: string, titel: string}>} */ liste, /** @type {string} */ testid) => (
    <label className="text-xs text-muted-foreground space-y-1">
      <span>{t(label)}</span>
      <select className={AUSWAHL} data-testid={testid} value={wahl[k]} onChange={(e) => setze(k, e.target.value)}>
        {liste.map((o) => <option key={o.id} value={o.id}>{t(o.titel)}</option>)}
      </select>
    </label>
  );

  return (
    <Card data-testid="bau-karte">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Bauaufgabe")}</CardTitle>
        {gespeichert.angenommen && <p className="text-xs text-warnung">{t("Noch nicht festgelegt – angenommen: Einfamilienhaus, Neubau, mittlerer Standard.")}</p>}
        {offen && <p className="text-xs text-warnung" data-testid="bau-offen">{t("Eingaben noch nicht gespeichert.")}</p>}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-3">
          {feld("gebaeudeart", "Gebäudeart", GEBAEUDEARTEN, "bau-art")}
          {feld("massnahme", "Maßnahme", MASSNAHMEN, "bau-massnahme")}
          {feld("standard", "Standard", standards, "bau-standard")}
        </div>
        <p className="text-xs" data-testid="bau-reserve">
          {t("Reserve-Vorgabe")}: {Math.round(kette.reserve_satz * 100)} %
          {eigeneReserve && <span className="text-muted-foreground"> · {t("das Projekt hat einen eigenen Satz, der gilt")}</span>}
          {" · "}{t("Kostenfaktor")} {kette.kostenfaktor.toLocaleString("de-DE")}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("Unterlagen")}: {kette.glieder.map((id) => t(ketteNachId(id)?.titel || id)).join(" · ")}
        </p>
        {kette.hinweise.length > 0 && (
          <ul className="text-xs list-disc pl-4 space-y-0.5" data-testid="bau-hinweis">
            {kette.hinweise.map((h) => <li key={h}>{h}</li>)}
          </ul>
        )}
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" data-testid="bau-speichern" onClick={speichern} disabled={!projektId}>{t("Bauaufgabe speichern")}</Button>
          {fehler && <span className="text-xs text-fehler" data-testid="bau-fehler">{fehler}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
