// Tick list of the clash check structure ↔ building services (10x plan V8, 13.12.2026), sub-tab "Kollisionen" of the HVAC tab.
// The findings are derived live from the TGA network (netz_layer), the beams (statik_layer), the drawn columns and the
// load-bearing walls (@designer/lib/kollisionTragwerkTga.js); this card only stores what the planner decided per finding
// (kollision_layer, @designer/lib/kollisionStatus.js): offen / erledigt / akzeptiert plus a note. The plan set reads the same
// layer and draws done findings dashed with a tick.
//
// "Lösungen" (Plan 2030 D6, kollisionLoesung.js) shows the proposals of an open finding; taking one over changes netz_layer and
// records the decision. statik_layer is only read. The network editor and the structure plan sit in other tabs and are never
// mounted at the same time.
// Exports: BCF 2.1 (@ifc/lib/bcf.js), CSV (@core/lib/tabellenExport), a new minutes record (entity MeetingMinutes, Reports ›
// Minutes) with the open findings as tasks.

import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Badge } from "@core/components/ui/badge";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { AlertTriangle, FileDown, ClipboardList } from "lucide-react";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js";
import { loesungenFuer } from "@designer/lib/kollisionLoesung";
import { useProject } from "@core/lib/ProjectContext";
import { useBuildingProgram } from "@core/lib/useBuildingProgram";
import { ebenenLevels, geschossLabel } from "@core/lib/bauteil/ebenen.js";
import { tabelleAlsCsv, dateiAnbieten } from "@core/lib/tabellenExport";
import { buildBcfZip } from "@ifc/lib/bcf";
import { useFachlayer } from "@designer/lib/useFachlayer";
import { usePlanModel } from "@designer/lib/usePlanModel";
import { NETZ_DEFAULT } from "@designer/lib/tgaNetz";
import { STATIK_LAYER_DEFAULT } from "@designer/lib/tragwerkPlan";
import { kollisionenTragwerkTga, kollisionSatz, kollisionsQuelle } from "@designer/lib/kollisionTragwerkTga";
import {
  KOLLISION_LAYER_DEFAULT, KOLLISION_PROTOKOLL_TITEL, kollisionLayerNormal, statusSetzen, kollisionZaehlung,
  kollisionenAlsBcfTopics, kollisionenAlsProtokoll, kollisionenTabelle, durchbruchMoeglich, durchbruchAusKollision, durchbruchVermerken, loesungVermerken,
} from "@designer/lib/kollisionStatus";

englischErgaenzen(EN_PLAN_2030_D);

const STAND_STIL = {
  offen: "border-fehler-rand bg-fehler-flaeche text-fehler",
  erledigt: "border-erfolg-rand bg-erfolg-flaeche text-erfolg",
  akzeptiert: "border-hinweis-rand bg-hinweis-flaeche text-hinweis",
};
const STAENDE = /** @type {const} */ (["offen", "erledigt", "akzeptiert"]);

/** File name part from the project name (no path characters). */
const dateiName = (/** @type {string} */ s) => String(s || "projekt").replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40);

export default function KollisionsListeKarte() {
  const { t } = useI18n();
  const { project } = useProject();
  const pid = project?.id || null;
  const store = useBuildingProgram();
  const plan = usePlanModel(pid);
  const [netz, setNetz] = useFachlayer(pid, "netz_layer", NETZ_DEFAULT);
  const [statik] = useFachlayer(pid, "statik_layer", STATIK_LAYER_DEFAULT);
  const [rohLayer, setLayer] = useFachlayer(pid, "kollision_layer", KOLLISION_LAYER_DEFAULT);
  const layer = useMemo(() => kollisionLayerNormal(rohLayer), [rohLayer]);
  const [geschoss, setGeschoss] = useState(/** @type {number|null} */ (null));
  const [meldung, setMeldung] = useState("");

  const quelle = useMemo(
    () => kollisionsQuelle({ netz, statik, customColumns: plan.customColumns, customWalls: plan.customWalls, programm: { geschosse: store?.geschosse, storeyHeight: store?.storeyHeight } }),
    [netz, statik, plan.customColumns, plan.customWalls, store?.geschosse, store?.storeyHeight]
  );
  const alle = useMemo(() => kollisionenTragwerkTga({ ...quelle, level: null }), [quelle]);
  const befunde = useMemo(() => (geschoss == null ? alle : alle.filter((f) => f.level === geschoss)), [alle, geschoss]);
  const zahl = useMemo(() => kollisionZaehlung(alle, layer), [alle, layer]);
  const levels = ebenenLevels(plan?.model, store?.storeys);
  const satz = (/** @type {any} */ f) => kollisionSatz(f, t);

  const setze = (/** @type {string} */ k, /** @type {any} */ aenderung) => setLayer((alt) => statusSetzen(alt, k, aenderung));

  const bcfLaden = () => {
    const bytes = buildBcfZip(kollisionenAlsBcfTopics(alle, layer, { satz, geschosse: quelle.geschosse }),
      { modellName: project?.name || "" });
    dateiAnbieten(bytes, `Kollisionen_${dateiName(project?.name)}.bcf`, "application/octet-stream");
  };
  const csvLaden = () => {
    dateiAnbieten("﻿" + tabelleAlsCsv(kollisionenTabelle(alle, layer, { satz, t })), `Kollisionen_${dateiName(project?.name)}.csv`,
      "text/csv;charset=utf-8");
  };
  // Accepted "durchbruch" finding -> penetration request (Werkplanung › Durchbrüche, status beantragt) for the structural engineer.
  const durchbruchBeantragen = async (/** @type {any} */ f) => {
    setMeldung("");
    try {
      const ent = /** @type {any} */ (bitApi.entities);
      const alleD = await ent.Durchbruch.filter({ project_id: pid });
      const rec = durchbruchAusKollision(f, { projektId: pid, alle: alleD || [], geschosse: quelle.geschosse,
        geschoss: geschossLabel(f.level, t), satz });
      await ent.Durchbruch.create({ ...rec, created_date: new Date().toISOString() });
      setLayer((alt) => durchbruchVermerken(alt, f.schluessel, rec.nr));
      setMeldung(t("Durchbruch {nr} beantragt (Werkplanung › Durchbrüche).").replace("{nr}", rec.nr));
    } catch (e) {
      setMeldung(`${t("Durchbruch nicht angelegt")}: ${String(/** @type {any} */ (e)?.message || e)}`);
    }
  };
  const [offenVon, setOffenVon] = useState("");
  const vorschlaege = useMemo(() => {
    const f = alle.find((x) => x.schluessel === offenVon);
    return f ? loesungenFuer(f, quelle) : [];
  }, [offenVon, alle, quelle]);
  const zahlText = (/** @type {number} */ v) => v.toLocaleString("de-DE", { minimumFractionDigits: 2 });
  const loesungText = (/** @type {any} */ l) => (l.art === "tiefer" ? t("Leitung tiefer führen: Achse auf {h} m").replace("{h}", zahlText(l.hoehe_m))
    : l.art === "umlegen" ? t("Leitung um das Bauteil legen: {m} m länger").replace("{m}", zahlText(l.mehr_m))
      : t("Durchbruch bei der Tragwerksplanung beantragen"));
  const uebernehmen = (/** @type {any} */ f, /** @type {any} */ l) => {
    setOffenVon("");
    if (l.art === "durchbruch") { durchbruchBeantragen(f); return; }
    setNetz(l.netz);
    setLayer((alt) => loesungVermerken(alt, f, { satz: satz(f), loesung: loesungText(l) }));
    setMeldung(t("Lösung übernommen. Sie steht als erledigtes Thema im BCF-Export."));
  };
  const protokollAnlegen = async () => {
    setMeldung("");
    try {
      const ent = /** @type {any} */ (bitApi.entities);
      const vorhanden = await ent.MeetingMinutes.filter({ project_id: pid });
      const entwurf = kollisionenAlsProtokoll(alle, layer, { projektId: pid, satz, protokolle: vorhanden || [], t });
      if (!entwurf) { setMeldung(t("Nichts offen — kein Protokoll angelegt.")); return; }
      await ent.MeetingMinutes.create(entwurf);
      setMeldung(t("Protokoll {n} angelegt (Berichte › Protokolle).").replace("{n}", `${KOLLISION_PROTOKOLL_TITEL} Nr. ${entwurf.nummer}`));
    } catch (e) {
      setMeldung(`${t("Protokoll nicht angelegt")}: ${String(/** @type {any} */ (e)?.message || e)}`);
    }
  };

  return (
    <Card data-testid="kol-karte">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="w-4 h-4 text-fehler" /> {t("Kollisionen Tragwerk / TGA")}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {t("Leitungen des Netzes gegen Träger, Stützen und tragende Wände desselben Geschosses — nur Draufsicht, Höhen nicht geprüft.")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="kol-zaehlung">
          <Badge variant="outline">{t("Befunde")}: {zahl.gesamt}</Badge>
          {STAENDE.map((s) => (
            <span key={s} className={`rounded border px-2 py-0.5 ${STAND_STIL[s]}`}>{t(s)}: {zahl[s]}</span>
          ))}
          <label className="ml-auto flex items-center gap-1">
            {t("Geschoss")}
            <select className="rounded border border-border bg-background px-1 py-0.5" data-testid="kol-geschoss"
              value={geschoss == null ? "" : String(geschoss)} onChange={(e) => setGeschoss(e.target.value === "" ? null : Number(e.target.value))}>
              <option value="">{t("alle")}</option>
              {levels.map((l) => <option key={l} value={l}>{geschossLabel(l, t)}</option>)}
            </select>
          </label>
        </div>

        {befunde.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="kol-leer">
            {alle.length ? t("Keine Kollision in diesem Geschoss.") : t("Keine Kollision gefunden. Leitungen zeichnen Sie im Reiter Netz, Träger im Tragwerk.")}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded border border-border" data-testid="kol-liste">
            {befunde.map((f) => {
              const e = layer.status[f.schluessel];
              const stand = e?.stand || "offen";
              return (
                <li key={f.schluessel} className="flex flex-wrap items-center gap-2 px-2 py-1.5 text-sm" data-testid="kol-zeile" data-stand={stand}>
                  <span className={`min-w-0 flex-1 ${stand === "offen" ? "" : "text-muted-foreground line-through decoration-1"}`}>
                    {satz(f)} <span className="text-xs text-muted-foreground">· {geschossLabel(f.level, t)}</span>
                  </span>
                  <span className="inline-flex overflow-hidden rounded border border-border" role="group" aria-label={t("Status")}>
                    {STAENDE.map((s) => (
                      <button key={s} type="button" aria-pressed={stand === s} data-testid={`kol-${s}`}
                        className={`px-2 py-0.5 text-xs ${stand === s ? STAND_STIL[s] : "bg-background hover:bg-muted"}`}
                        onClick={() => setze(f.schluessel, { stand: s })}>
                        {t(s)}
                      </button>
                    ))}
                  </span>
                  <Input className="h-7 w-48 text-xs" placeholder={t("Notiz")} aria-label={t("Notiz")} data-testid="kol-notiz"
                    defaultValue={e?.notiz || ""} key={`${f.schluessel}|${e?.notiz || ""}`}
                    onBlur={(ev) => { if ((ev.target.value || "") !== (e?.notiz || "")) setze(f.schluessel, { notiz: ev.target.value }); }} />
                  {durchbruchMoeglich(f) && (e?.durchbruch_nr ? (
                    <Badge variant="outline" data-testid="kol-durchbruch-nr">{t("Durchbruch")} {e.durchbruch_nr}</Badge>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!pid} data-testid="kol-durchbruch"
                      onClick={() => durchbruchBeantragen(f)}>
                      {t("Durchbruch beantragen")}
                    </Button>
                  ))}
                  {stand === "offen" && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" data-testid="kol-loesungen" aria-expanded={offenVon === f.schluessel}
                      onClick={() => setOffenVon(offenVon === f.schluessel ? "" : f.schluessel)}>{t("Lösungen")}</Button>
                  )}
                  {offenVon === f.schluessel && (
                    <ul className="w-full space-y-1 rounded border border-border p-2 text-xs" data-testid="kol-vorschlag">
                      {vorschlaege.length === 0 && <li>{t("Kein Vorschlag — Leitung von Hand umlegen.")}</li>}
                      {vorschlaege.map((l) => (
                        <li key={l.art} className="flex flex-wrap items-center gap-2" data-art={l.art}>
                          <span className="min-w-0 flex-1">{loesungText(l)}{l.neu ? ` — ${t("{n} neue Befunde").replace("{n}", String(l.neu))}` : ""}</span>
                          <Button size="sm" variant="outline" className="h-6 text-xs" disabled={l.art === "durchbruch" && !pid} data-testid="kol-uebernehmen"
                            onClick={() => uebernehmen(f, l)}>{t("Übernehmen")}</Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {zahl.verwaist.length > 0 && (
          <p className="text-xs text-muted-foreground" data-testid="kol-verwaist">
            {t("{n} gespeicherte Entscheidungen ohne aktuellen Befund (Leitung umgelegt) — sie bleiben erhalten.").replace("{n}", String(zahl.verwaist.length))}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!alle.length && !zahl.verwaist.length} onClick={bcfLaden} data-testid="kol-bcf">
            <FileDown className="mr-1 h-4 w-4" /> {t("BCF")}
          </Button>
          <Button size="sm" variant="outline" disabled={!alle.length} onClick={csvLaden} data-testid="kol-csv">
            <FileDown className="mr-1 h-4 w-4" /> {t("CSV")}
          </Button>
          <Button size="sm" variant="outline" disabled={!alle.length || !pid} onClick={protokollAnlegen} data-testid="kol-protokoll">
            <ClipboardList className="mr-1 h-4 w-4" /> {t("Als Protokoll anlegen")}
          </Button>
        </div>
        {meldung && <p className="text-xs" role="status" data-testid="kol-meldung">{meldung}</p>}
      </CardContent>
    </Card>
  );
}
