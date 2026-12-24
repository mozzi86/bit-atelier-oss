// SkizzeLvKarte — cost control card "Skizze → Mengen → LV" (12.12.2026, PLAN-10X stage 1): length × width (or the outline of a
// scanned sketch, via script/harness), storeys and building method become the hull walls of createBuildingModel, quantities per
// element and LV positions with assumed unit prices (@ava/lib/skizzeZuLv.js). "Übernehmen" writes the outline + storeys into the
// project's BimModel (saveBimModel, the only write path) and the positions into the LV (quelle "skizze"), all or nothing (@ava/lib/skizzeUebernehmen.js). Per element a build-up of
// the component library may replace the building method (22.12.2026, @ava/lib/aufbauLv.js). In a project without BoQ and model the takeover
// also notes that both belong together (Project.modellabgleich, card "Kettenstand"); when only that fails, a warning says so.
//
// In:  positions (LVPosition records) to refuse a second takeover; onGeaendert() reloads the AVA lists after a takeover, also a failed one.
// Out: the card; data-testids sklv-karte, sklv-laenge, sklv-breite, sklv-geschosse, sklv-hoehe, sklv-innen, sklv-bauart,
//      sklv-aufbau-<aussen|innen|decke|dach>, sklv-menge (data-key), sklv-netto, sklv-uebernehmen, sklv-fehler.
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_BIBLIOTHEK } from "@core/lib/i18nTeile/bibliothek-1223.js"; // lazy part
import { useProject } from "@core/lib/ProjectContext";
import { loadBimModel, saveBimModel } from "@core/lib/useBimModelSync";
import { abgleichSchreiben } from "@core/lib/modellAbgleich";
import { ladeKatalog, katalogHerkunft } from "@core/lib/bauteil/katalog/index.js";
import { skizzeZuLv, BAUARTEN } from "@ava/lib/skizzeZuLv";
import { aufbauTypen } from "@ava/lib/aufbauLv";
import { skizzeUebernehmen } from "@ava/lib/skizzeUebernehmen";

englischErgaenzen(EN_BIBLIOTHEK);

const BAUART_TEXT = /** @type {Record<string, string>} */ ({ mauerwerk: "Mauerwerk", beton: "Stahlbeton", staenderwerk: "Stahl-Ständerwerk" });
/** Quantity rows of the card: key in SkizzenMengen, label (i18n key), unit. */
const MENGEN = /** @type {Array<[string, string, string]>} */ ([
  ["wandflaeche_m2", "Wandfläche", "m²"],
  ["beton_m3", "Beton", "m³"],
  ["mauerwerk_m2", "Mauerwerk", "m²"],
  ["bewehrung_kg", "Bewehrung", "kg"],
  ["stahl_staender_kg", "Stahl Ständerwerk", "kg"],
]);
/** Elements that may take a library build-up: key, label (i18n key). */
const AUFBAU_FELDER = /** @type {Array<[import("@ava/lib/aufbauLv").BauteilArt, string]>} */ ([
  ["aussen", "Außenwand"], ["innen", "Tragende Innenwand"], ["decke", "Decke"], ["dach", "Dach"],
]);
const zahlText = (/** @type {number} */ v) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const eur = (/** @type {number} */ v) => v.toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** @param {{positions: any[], onGeaendert?: () => void}} props */
export default function SkizzeLvKarte({ positions, onGeaendert }) {
  const { t } = useI18n();
  const { project } = /** @type {any} */ (useProject());
  const projektId = project?.id || null;
  const [form, setForm] = useState({ laenge: "12", breite: "9", geschosse: "2", geschosshoehe: "2,75", innenwaende_m: "", bauart: "mauerwerk",
    aufbau_aussen: "", aufbau_innen: "", aufbau_decke: "", aufbau_dach: "" });
  const [katalog, setKatalog] = useState(/** @type {"laedt"|"bereit"|"fehler"} */ ("laedt"));
  const [buerowerte, setBuerowerte] = useState(/** @type {any[]} */ ([]));
  useEffect(() => {
    let aktiv = true;
    // office rates per type; without them the assumed ones apply and the card says so
    bitApi.entities.AufbauKennwert.list().then((/** @type {any[]} */ z) => { if (aktiv) setBuerowerte(z); },
      (/** @type {any} */ e) => { if (aktiv) toast.error(t("Bürowerte nicht geladen: {f}").replace("{f}", String(e?.message || e))); });
    ladeKatalog().then((ok) => { if (aktiv) setKatalog(ok ? "bereit" : "fehler"); });
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [laeuft, setLaeuft] = useState(false);
  const setze = (/** @type {string} */ k) => (/** @type {any} */ e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const ergebnis = useMemo(() => {
    try { return { r: skizzeZuLv(form, { buerowerte }), fehler: null }; } catch (e) { return { r: null, fehler: /** @type {Error} */ (e).message }; }
  }, [form, buerowerte]);
  const netto = ergebnis.r ? ergebnis.r.positionen.reduce((a, p) => a + p.quantity * p.unit_price, 0) : 0;
  const schonDa = (positions || []).some((p) => p?.quelle === "skizze");

  const uebernehmen = async () => {
    if (!projektId || !ergebnis.r || laeuft) return;
    setLaeuft(true);
    try {
      // all or nothing: a failed takeover leaves no positions a second click would double (finding BIB-4)
      const { Project } = bitApi.entities;
      const { anzahl, hinweis } = await skizzeUebernehmen(projektId, ergebnis.r, {
        positionenLesen: (id) => bitApi.entities.LVPosition.filter({ project_id: id }),
        positionAnlegen: (d) => bitApi.entities.LVPosition.create(d), positionLoeschen: (id) => bitApi.entities.LVPosition.delete(id),
        modellLesen: loadBimModel, modellSpeichern: saveBimModel,
        abgleichSetzen: (id, gruppen) => abgleichSchreiben(gruppen, { weg: "app", jetzt: new Date().toISOString() },
          { lesen: () => Project.get(id), schreiben: (patch, stand) => Project.update(id, patch, { stand }) }),
      }, { datum: new Date().toISOString().slice(0, 10), t });
      toast.success(t("Umriss und {n} LV-Positionen übernommen").replace("{n}", String(anzahl)));
      if (hinweis) toast.warning(hinweis);
    } catch (e) {
      toast.error(t("Übernahme fehlgeschlagen: {f}").replace("{f}", /** @type {Error} */ (e).message));
    } finally {
      setLaeuft(false);
      onGeaendert?.(); // after an error too: the list must show what is really in the LV
    }
  };

  /** @param {string} k @param {string} label */
  const feld = (k, label) => (
    <label className="flex flex-col gap-1 text-xs">
      {t(label)}
      <Input data-testid={`sklv-${k === "geschosshoehe" ? "hoehe" : k === "innenwaende_m" ? "innen" : k}`} value={/** @type {any} */ (form)[k]} onChange={setze(k)} inputMode="decimal" />
    </label>
  );

  return (
    <Card data-testid="sklv-karte">
      <CardHeader><CardTitle>{t("Skizze → Mengen → LV")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-slate-500">{t("Maße eingeben: die Hülle entsteht wie im BIM-Studio, Mengen und LV-Positionen mit angenommenen Kennwerten folgen sofort.")}</p>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          {feld("laenge", "Länge (m)")}
          {feld("breite", "Breite (m)")}
          {feld("geschosse", "Geschosse")}
          {feld("geschosshoehe", "Geschosshöhe (m)")}
          {feld("innenwaende_m", "Innenwände je Geschoss (m)")}
          <label className="flex flex-col gap-1 text-xs">
            {t("Bauart")}
            <select data-testid="sklv-bauart" className="h-9 rounded-md border px-2 text-sm" value={form.bauart} onChange={setze("bauart")}>
              {BAUARTEN.map((b) => <option key={b} value={b}>{t(BAUART_TEXT[b])}</option>)}
            </select>
          </label>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("Aufbau aus der Bürobibliothek (ersetzt die Bauart für dieses Bauteil)")}</p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            {AUFBAU_FELDER.map(([art, label]) => (
              <label key={art} className="flex flex-col gap-1 text-xs">
                {t(label)}
                <select data-testid={`sklv-aufbau-${art}`} className="h-9 min-w-0 rounded-md border border-border bg-background px-2 text-sm"
                  value={/** @type {any} */ (form)[`aufbau_${art}`]} onChange={setze(`aufbau_${art}`)} disabled={katalog !== "bereit"}>
                  <option value="">{t("wie Bauart")}</option>
                  {katalog === "bereit" && aufbauTypen(art).map((x) => (
                    <option key={`${x.schluessel}@${x.version}`} value={`${x.schluessel}@${x.version}`} title={x.langname}>
                      {x.kurzname}{katalogHerkunft(x) === "buero" ? ` (${t("Büro")})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {katalog === "fehler" && <p className="text-xs text-warnung">{t("Katalog konnte nicht geladen werden.")}</p>}
        </div>
        {ergebnis.fehler && <p data-testid="sklv-fehler" className="text-xs text-fehler">{ergebnis.fehler}</p>}
        {ergebnis.r && (() => { const mengen = /** @type {Record<string, any>} */ (ergebnis.r.mengen); return (
          <>
            <table className="w-full text-sm">
              <tbody>
                {MENGEN.filter(([k]) => mengen[k] > 0).map(([k, label, einheit]) => (
                  <tr key={k} data-testid="sklv-menge" data-key={k}>
                    <td>{t(label)}</td>
                    <td className="text-right tabular-nums">{zahlText(mengen[k])} {einheit}</td>
                  </tr>
                ))}
                <tr className="font-medium border-t">
                  <td>{t("{n} LV-Positionen, netto").replace("{n}", String(ergebnis.r.positionen.length))}</td>
                  <td data-testid="sklv-netto" className="text-right tabular-nums">{eur(netto)}</td>
                </tr>
              </tbody>
            </table>
            <p className="text-xs text-slate-500">{t("Angenommen")}: {mengen.annahmen.join(" · ")}</p>
          </>
        ); })()}
        <Button data-testid="sklv-uebernehmen" size="sm" disabled={!projektId || !ergebnis.r || laeuft || schonDa} onClick={uebernehmen}>
          {t("Umriss und LV ins Projekt übernehmen")}
        </Button>
        {schonDa && <p className="text-xs text-warnung">{t("Das LV hat schon Positionen aus einer Skizze — erst löschen, dann neu übernehmen.")}</p>}
      </CardContent>
    </Card>
  );
}
