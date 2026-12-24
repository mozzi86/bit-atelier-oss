// Plan 2030 D6 — card "Ständerwerk" below the component drawings: studs and quantities of every framed wall (drawn walls and hull
// walls) from its wall type, as a table with CSV download.
//
// In:  the open project (building model). Out: the card; data-testids stw-karte, stw-zeile, stw-leer, stw-csv. Reads only.
import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js";
import { useProject } from "@core/lib/ProjectContext";
import { ladeKatalog } from "@core/lib/bauteil/katalog/index.js";
import { staenderwerkAusPlan } from "@core/lib/bauteil/staenderwerk.js";
import { tabelleAlsCsv, dateiAnbieten } from "@core/lib/tabellenExport";
import { usePlanModel } from "@designer/lib/usePlanModel";

englischErgaenzen(EN_PLAN_2030_D);

const SPALTEN = [
  ["typ", "Wandtyp", "text"], ["profil", "Profil", "text"], ["achsabstand_m", "Achsabstand m", "zahl"], ["waende", "Wände", "zahl"],
  ["flaeche_m2", "Wandfläche m²", "zahl"], ["staender", "Ständer", "zahl"], ["staender_lfm", "Ständer m", "zahl"], ["gurt_lfm", "Schwelle und Rähm m", "zahl"],
  ["sturz_lfm", "Sturz und Riegel m", "zahl"], ["platten_m2", "Platten m²", "zahl"], ["daemmung_m3", "Dämmung m³", "zahl"],
];

export default function StaenderKarte() {
  const { t } = useI18n();
  const { project } = useProject();
  const plan = usePlanModel(project?.id || null, { ausDatensatz: true });
  const [bereit, setBereit] = useState(false);
  useEffect(() => { let weg = false; ladeKatalog().finally(() => { if (!weg) setBereit(true); }); return () => { weg = true; }; }, []);

  const { model, customWalls, customWindows, storeyHeight, geschosse } = plan;
  const zeilen = useMemo(() => (bereit ? staenderwerkAusPlan({ model, customWalls, customWindows, storeyHeight, geschosse }) : []),
    [bereit, model, customWalls, customWindows, storeyHeight, geschosse]);

  const csv = () => dateiAnbieten("﻿" + tabelleAlsCsv({
    titel: t("Ständerwerk"),
    spalten: SPALTEN.map(([key, label, typ]) => ({ key, label: t(label), typ, breite: 14 })),
    zeilen,
  }), "Staenderwerk.csv", "text/csv;charset=utf-8");

  return (
    <Card data-testid="stw-karte" className="mt-3">
      <CardContent className="space-y-2 p-3 text-sm">
        <h3 className="font-medium">{t("Ständerwerk")}</h3>
        <p className="text-xs text-muted-foreground">{t("Ständer und Mengen aus dem Wandtyp, ohne Verschnitt. Öffnungen in Außenwänden der Gebäudehülle sind nicht abgezogen. Konzeptmengen, keine Statik.")}</p>
        {!zeilen.length ? <p className="text-xs" data-testid="stw-leer">{t("Keine Wand mit Ständerwerk — im BIM-Studio einer Wand den Aufbau „Holzrahmen“ geben.")}</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr>{SPALTEN.map(([key, label]) => <th key={key} className="px-1 py-1 text-left font-medium">{t(label)}</th>)}</tr></thead>
                <tbody>{zeilen.map((z) => (
                  <tr key={`${z.typ}|${z.profil}|${z.daemmung_m3}`} data-testid="stw-zeile" className="border-t border-border">
                    {SPALTEN.map(([key]) => <td key={key} className="px-1 py-1">{typeof z[key] === "number" ? z[key].toLocaleString("de-DE") : z[key]}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <Button size="sm" variant="outline" data-testid="stw-csv" onClick={csv}>{t("CSV")}</Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
