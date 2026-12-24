// Plan 2030 D5 — card "Mehrfamilienhaus aus dem Baukörper" in the massing studio: computes a proposal (mfhModell.js), shows what it would
// create, writes it only on "Übernehmen", and then offers the furnished variants per flat.
//
// In:  projectId, nordwinkel (north angle of the project, degrees), moeblierung (complexData.moeblierung), onMoeblierungChange(next), speicherbar (project can be saved).
// Out: the card; data-testids mfh-karte, mfh-rechnen, mfh-uebernehmen, mfh-fehler, mfh-variante, mfh-moeblieren. Side effects: one
//      saveBimModel per takeover plus the rooms of the building programme, one furnishing change per "Möblierung übernehmen".
import React, { useState } from "react";
import { toast } from "sonner";
import { Button } from "@core/components/ui/button";
import { Card, CardContent } from "@core/components/ui/card";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js";
import { buildingProgram, useBuildingProgram } from "@core/lib/useBuildingProgram";
import { loadBimModel, saveBimModel, storeGehoertZu } from "@core/lib/useBimModelSync";
import { mfhMitMoebel, moeblierungMitVarianten, programmStand, zonenNachUebernahme, MOEBEL_VARIANTEN } from "@designer/lib/mfhModell";

englischErgaenzen(EN_PLAN_2030_D);

const DACHFORMEN = [["flach", "Flachdach"], ["sattel", "Satteldach"], ["walm", "Walmdach"], ["pult", "Pultdach"]];
const VARIANTEN_NAMEN = { standard: "Standard", B: "Barrierefrei (B)", R: "Rollstuhl (R)" };

/** @param {{projectId?: string, nordwinkel?: number|null, moeblierung?: any, onMoeblierungChange: (m: any) => void, speicherbar: boolean}} props */
export default function MfhKarte({ projectId, nordwinkel = null, moeblierung, onMoeblierungChange, speicherbar }) {
  const { t } = useI18n();
  const programm = useBuildingProgram();
  const [dach, setDach] = useState({ form: "", neigung: 30 });
  const [berechnet, setBerechnet] = useState(/** @type {any} */ (null));
  // the body was changed since: the proposal (figures, flats, furniture) belongs to a building that no longer exists
  const v = berechnet && berechnet.stand === programmStand(programm) ? berechnet : null;
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [wahl, setWahl] = useState(/** @type {Record<string, string>} */ ({}));
  const [uebernommen, setUebernommen] = useState(false);

  /** The proposal for the body and the stored record of now. */
  const vorschlag = async () => {
    const satz = await loadBimModel(projectId);
    return mfhMitMoebel({ programm: buildingProgram.get(), satz, moeblierung, nordwinkel, dachform: dach.form || null, dachneigung: dach.form ? dach.neigung : null });
  };

  const rechnen = async () => {
    setLaeuft(true); setFehler(""); setUebernommen(false); setWahl({});
    try {
      const r = await vorschlag();
      if (!r.ok) { setBerechnet(null); setFehler(t(r.error)); return; }
      setBerechnet(r);
    } catch (e) { setFehler(/** @type {any} */ (e)?.message || String(e)); } finally { setLaeuft(false); }
  };

  const uebernehmen = async () => {
    setLaeuft(true); setFehler("");
    try {
      // computed again against the stored state of now: hand-placed elements may have changed since the preview
      const r = await vorschlag();
      if (!r.ok) throw new Error(t(r.error));
      await saveBimModel(projectId, r.patch, { streng: true });
      // rooms, inner walls and doors come from the zones of the store: nobody else derives them from an own save (useWerkstattRehydrate
      // only repairs a reload)
      if (storeGehoertZu(projectId)) buildingProgram.set({ zones: zonenNachUebernahme(buildingProgram.get().zones, r.zonen) });
      setBerechnet(r); setWahl({}); // figures and furniture of what was written
      setUebernommen(true);
      toast.success(t("Mehrfamilienhaus in das Gebäudemodell übernommen"));
    } catch (e) { setFehler(/** @type {any} */ (e)?.message || String(e)); } finally { setLaeuft(false); }
  };

  const k = v?.kennzahlen;
  return (
    <Card data-testid="mfh-karte" className="mb-3">
      <CardContent className="p-3 text-sm">
        <details>
          <summary className="cursor-pointer font-medium">{t("Mehrfamilienhaus aus dem Baukörper")}</summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">{t("Wohnungen, Fenster je Raum, Dach und Treppen als Vorschlag. Geschrieben wird erst mit „Übernehmen“. Konzept, kein Nachweis.")}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1">{t("Dachform")}
                <select data-testid="mfh-dach" className="rounded border border-border bg-background px-1 py-1" value={dach.form} onChange={(e) => { setDach({ ...dach, form: e.target.value }); setBerechnet(null); }}>
                  <option value="">{t("wie im Modell")}</option>
                  {DACHFORMEN.map(([wert, name]) => <option key={wert} value={wert}>{t(name)}</option>)}
                </select>
              </label>
              {dach.form && dach.form !== "flach" && (
                <label className="flex items-center gap-1">{t("Neigung (Grad)")}
                  <input type="number" min={5} max={60} className="w-16 rounded border border-border bg-background px-1 py-1" value={dach.neigung} onChange={(e) => { setDach({ ...dach, neigung: Number(e.target.value) }); setBerechnet(null); }} />
                </label>
              )}
              <Button size="sm" data-testid="mfh-rechnen" disabled={!projectId || laeuft} onClick={rechnen}>{t("Vorschlag berechnen")}</Button>
            </div>
            {fehler && <p role="alert" data-testid="mfh-fehler" className="text-xs">{fehler}</p>}
            {k && (
              <>
                <p className="text-xs" data-testid="mfh-kennzahlen">{t("Geschosse")}: {k.geschosse} · {t("Wohnungen")}: {k.wohnungen} · {t("Räume")}: {k.raeume} · {t("Türen")}: {k.tueren} · {t("Neue Fenster")}: {k.fenster} · {t("Neue Treppen")}: {k.treppen}</p>
                {v.hinweise.length > 0 && <ul className="max-h-32 list-disc overflow-y-auto pl-4 text-xs text-muted-foreground">{v.hinweise.map((h) => <li key={h}>{t(h)}</li>)}</ul>}
                <Button size="sm" data-testid="mfh-uebernehmen" disabled={laeuft || uebernommen} onClick={uebernehmen}>{uebernommen ? t("Übernommen") : t("Übernehmen")}</Button>
              </>
            )}
            {v && uebernommen && (
              <div className="space-y-2">
                <p className="text-xs font-medium">{t("Möblierte Varianten je Wohnung")}</p>
                <ul className="max-h-56 space-y-1 overflow-y-auto text-xs">
                  {v.moebel.map((w) => {
                    const key = `${w.level}|${w.we}`, gewaehlt = wahl[key] || "standard";
                    const offen = w.varianten[gewaehlt].hinweise;
                    return (
                      <li key={key} className="flex flex-wrap items-center gap-2" title={offen.join("\n")}>
                        <span className="w-20">{w.we}</span>
                        <select data-testid="mfh-variante" aria-label={w.we} className="rounded border border-border bg-background px-1" value={gewaehlt} onChange={(e) => setWahl({ ...wahl, [key]: e.target.value })}>
                          {MOEBEL_VARIANTEN.map((s) => <option key={s} value={s}>{t(VARIANTEN_NAMEN[s])} — {w.varianten[s].moebel} {t("Möbel")}</option>)}
                        </select>
                        {offen.length > 0 && <span className="text-muted-foreground">{offen.length} {t("Hinweise")}</span>}
                      </li>
                    );
                  })}
                </ul>
                <Button size="sm" data-testid="mfh-moeblieren" disabled={!speicherbar} onClick={() => { onMoeblierungChange(moeblierungMitVarianten(moeblierung, v.moebel, wahl)); toast.success(t("Möblierung übernommen")); }}>{t("Möblierung übernehmen")}</Button>
                {!speicherbar && <p className="text-xs text-muted-foreground">{t("Zum Speichern braucht das Projekt Name und Standort.")}</p>}
              </div>
            )}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
