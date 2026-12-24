// Plaene — page "Pläne" (/Plaene, 23.12.2026): all plans of the active project in one place, with their formats. Users asked for one
// menu entry instead of three places: the sheets the BIM studio derives from the model (plus saved views), the component sheets and the
// plan list of the Werkplanung. The page only lists and links; it draws nothing, creates nothing and changes no status.
//
// How output works: a format button leads into the BIM studio with a plan wish (planWunsch.js); the studio opens its plan preview and
// writes the file there. "Alle Formate (ZIP)" is the package of planPaket.js. DWG is named as not available (phase 128).
//
// In:  active project; reads BimModel, BuildingComplex, Plan, AenderungsSchritt (model state) and, on click, Document (only documents the
//      role may see), whether the browser holds an unsaved draft of the model (then said: the studio draws the draft). Out: the page. Each source has its own error line; a failed load is never shown as "empty".
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { toast } from "sonner";
import { bitApi } from "@core/api/bitApi";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { seitenWurzel } from "@core/lib/utils";
import { useProject } from "@core/lib/ProjectContext";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { sichtbareDokumente } from "@core/lib/rechte.js";
import { inhaltLaden } from "@core/lib/speicherOrt";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN } from "@core/lib/i18nTeile/plaene-reiter.js";
import { aktuellenModellStandLaden } from "@core/lib/zeigen/planStandLaden.js";
import { planWunschSuche } from "@designer/lib/planWunsch.js";
import { DXF_GRUND_KANTEN, DXF_GRUND_TEXTBLATT } from "@designer/lib/modellBlaetter.js";
import { inhaltImFensterZeigen } from "@/lib/dokumentAnzeige.js";
import { planUebersicht } from "@/lib/plaene/planUebersicht.js";
import Leistungsphasen from "../components/plaene/Leistungsphasen";
import PlanTabelle from "../components/plaene/PlanTabelle";

englischErgaenzen(EN); // lazy i18n part: the start bundle is near its size budget

/** @typedef {{laedt: boolean, fehler: string|null, wert: any}} Quelle */
/** @type {{modell: Quelle, plaene: Quelle}} */
const LEER = { modell: { laedt: true, fehler: null, wert: null }, plaene: { laedt: true, fehler: null, wert: null } };

const STUDIO = "/ComplexDesigner?";
const ZIEL_PAKET = STUDIO + planWunschSuche({ art: "paket", format: "zip" });
const ZIEL_PLANSATZ = STUDIO + planWunschSuche({ art: "plansatz", format: "pdf" });
const ZIEL_IFC = STUDIO + planWunschSuche({ art: "modell", format: "ifc" });

export default function Plaene() {
  const { t } = useI18n();
  const { project, projectId } = useProject();
  const zugriff = useZugriff();
  const [quellansicht, setQuellansicht] = useState(false);
  const [quellen, setQuellen] = useState(LEER);
  const [aktuell, setAktuell] = useState(/** @type {any} */ (undefined)); // undefined = model state still loading
  const [entwurf, setEntwurf] = useState(false);
  // only answers of the current request count: a slow answer of the previous project is dropped
  const anfrageRef = useRef(0);

  const laden = useCallback(async () => {
    const nr = ++anfrageRef.current;
    setQuellen(LEER);
    setAktuell(undefined);
    setEntwurf(false);
    if (!projectId) return;
    const gilt = () => nr === anfrageRef.current;
    /** @param {"modell"|"plaene"} name @param {() => Promise<any>} lade */
    const lesen = async (name, lade) => {
      /** @type {Quelle} */
      let q;
      try { q = { laedt: false, fehler: null, wert: await lade() }; } catch (e) { q = { laedt: false, fehler: String(/** @type {any} */ (e)?.message || e), wert: null }; }
      if (gilt()) setQuellen((alt) => ({ ...alt, [name]: q }));
    };
    const E = /** @type {any} */ (bitApi.entities);
    await Promise.all([
      lesen("modell", async () => {
        const [m, k] = await Promise.all([E.BimModel.filter({ project_id: projectId }), E.BuildingComplex.filter({ project_id: projectId })]);
        return { modell: m?.[0] ?? null, komplex: k?.[0] ?? null };
      }),
      lesen("plaene", async () => (await E.Plan.filter({ project_id: projectId })) || []),
      // a browser store that cannot be read holds no draft the studio could open either
      import("@core/lib/entwurf/entwurfStand.js").then((m) => m.entwurfVorhanden(projectId)).catch(() => false).then((e) => { if (gilt()) setEntwurf(e); }),
      aktuellenModellStandLaden(projectId).then((st) => { if (gilt()) setAktuell(st); }),
    ]);
  }, [projectId]);
  useEffect(() => { void laden(); return () => { anfrageRef.current += 1; }; }, [laden]);

  const uebersicht = useMemo(() => planUebersicht({ modell: quellen.modell.wert?.modell ?? null, komplex: quellen.modell.wert?.komplex ?? null, plaene: quellen.plaene.wert ?? [], aktuell, entwurf }), [quellen, aktuell, entwurf]);

  const dateiOeffnen = async (/** @type {string} */ id) => {
    const w = window.open(); // opened synchronously (popup blocker), filled after the content is loaded
    if (!w) { toast.error(t("Das Fenster wurde vom Browser blockiert.")); return; }
    const dok = await /** @type {any} */ (bitApi).entities.Document.get(id).catch(() => null);
    const [sichtbar] = sichtbareDokumente(dok ? [dok] : [], zugriff);
    const daten = sichtbar ? await inhaltLaden(sichtbar.data, sichtbar.data_blob).catch(() => null) : null;
    if (daten) inhaltImFensterZeigen(w, daten, { name: sichtbar.name, t, sonstHerunterladen: true });
    else w.document.body.textContent = t("Inhalt nicht gefunden.");
  };

  if (!projectId) {
    return (
      <div className={seitenWurzel}>
        <div className="max-w-7xl mx-auto space-y-6">
          <h1 className="text-3xl font-bold text-foreground">{t("Pläne")}</h1>
          <p className="text-sm text-muted-foreground" data-testid="plaene-ohne-projekt">{t("Kein aktives Projekt – bitte wählen Sie oben in der Kopfzeile ein Projekt.")}</p>
        </div>
      </div>
    );
  }

  const gespeichert = quellen.modell.wert?.modell?.updated_date;
  const ausgabe = (/** @type {string} */ ziel, /** @type {string} */ text, /** @type {string} */ testid, /** @type {"default"|"outline"} */ art, /** @type {React.ReactNode} */ symbol = null) => (
    uebersicht.hatModell
      ? <Button asChild variant={art}><Link to={ziel} data-testid={testid}>{symbol}{text}</Link></Button>
      : <Button variant={art} disabled data-testid={testid}>{symbol}{text}</Button>
  );
  const leerText = /** @type {Record<string, string>} */ ({
    bauteile: t("Noch keine Bauteilzeichnungen in diesem Projekt."),
    planliste: t("Noch keine Pläne in diesem Projekt."),
  });

  return (
    <div className={seitenWurzel}>
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">{t("Pläne")}</h1>
            <p className="text-sm text-muted-foreground">{project?.name}</p>
            {gespeichert && <p className="text-xs text-muted-foreground" data-testid="plaene-stand">{t("Modell zuletzt gespeichert")}: {new Date(gespeichert).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</p>}
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {ausgabe(ZIEL_PAKET, t("Alle Formate (ZIP)"), "plaene-paket", "default", <Package className="mr-2 h-4 w-4" aria-hidden="true" />)}
              {ausgabe(ZIEL_PLANSATZ, t("Plansatz als PDF"), "plaene-plansatz", "outline")}
              {ausgabe(ZIEL_IFC, t("Modell als IFC"), "plaene-ifc", "outline")}
              <Button variant="outline" disabled data-testid="plaene-dwg">DWG</Button>
              <span className="text-xs text-muted-foreground">{t("eigener DWG-Schreiber in Vorbereitung")}</span>
            </div>
            <p className="max-w-xl text-xs text-muted-foreground">{t("Die Ausgabe öffnet zuerst die Vorschau im BIM-Studio, dort wird die Datei erzeugt. Bauteilzeichnungen, gespeicherte Ausschnitte und abgelegte PDFs sind nicht im Paket.")}</p>
          </div>
        </div>
        {entwurf && (
          <p className="rounded-md border border-warnung bg-warnung-flaeche px-3 py-2 text-sm text-warnung" role="status" data-testid="plaene-entwurf">
            {t("Für dieses Projekt liegt ein ungespeicherter Entwurf vor. Die Liste zeigt das gespeicherte Modell, das BIM-Studio zeichnet den Entwurf: Blätter und Inhalt können abweichen.")}{" "}
            <Link to="/ComplexDesigner?tab=bim" className="underline underline-offset-4">{t("Entwurf im BIM-Studio öffnen")}</Link>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button aria-pressed={!quellansicht} variant={quellansicht ? "outline" : "default"} onClick={() => setQuellansicht(false)}>{t("Nach Leistungsphase")}</Button>
          <Button data-testid="nach-quelle" aria-pressed={quellansicht} variant={quellansicht ? "default" : "outline"} onClick={() => setQuellansicht(true)}>{t("Nach Quelle")}</Button>
          {!quellansicht && <Link className="ml-auto text-sm underline" to="/Werkplanung?tab=plaene">{t("In der Planliste bearbeiten")}</Link>}
        </div>
        {!quellansicht && <Leistungsphasen key={projectId} gruppen={uebersicht.gruppen} plaene={quellen.plaene.wert ?? []}
          bereit={!quellen.plaene.laedt && !quellen.modell.laedt && !quellen.plaene.fehler && !quellen.modell.fehler} onDatei={dateiOeffnen} />}
        {uebersicht.gruppen.map((g) => {
          if (!quellansicht && !quellen.modell.fehler && !quellen.plaene.fehler && !quellen.plaene.laedt && !quellen.modell.laedt
              && (g.zeilen.length || (g.id !== "modell" && g.id !== "planliste"))) return null;
          const quelle = g.id === "planliste" ? quellen.plaene : quellen.modell;
          return (
            <Card key={g.id} data-testid={`plaene-gruppe-${g.id}`}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-base">{t(g.titel)}{!quelle.laedt && !quelle.fehler ? ` (${g.zeilen.length})` : ""}</CardTitle>
                {g.id === "planliste" && <Link to="/Werkplanung?tab=plaene" className="text-sm text-primary underline-offset-4 hover:underline" data-testid="plaene-planliste">{t("In der Planliste bearbeiten")}</Link>}
              </CardHeader>
              <CardContent className="space-y-2">
                {quelle.laedt ? <p className="text-sm text-muted-foreground" role="status">{t("Pläne werden geladen …")}</p>
                  : quelle.fehler ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert" data-testid="plaene-fehler">
                      <span>{t("Konnte nicht geladen werden")}: {quelle.fehler}</span>
                      <Button size="sm" variant="outline" onClick={() => void laden()}>{t("Erneut laden")}</Button>
                    </div>
                  ) : g.zeilen.length ? <PlanTabelle zeilen={g.zeilen} onDatei={(id) => void dateiOeffnen(id)} />
                    : g.id === "modell" ? (
                      <div className="space-y-3" data-testid="plaene-leer">
                        <p className="text-sm text-muted-foreground">{t("Noch kein Gebäudemodell. Im Komplex-Designer einen Grundriss aufziehen, dann erscheinen die Pläne hier von selbst.")}</p>
                        <Button asChild size="sm"><Link to="/ComplexDesigner?tab=studio">{t("Massing-Studio öffnen")}</Link></Button>
                      </div>
                    ) : <p className="text-sm text-muted-foreground">{leerText[g.id]}</p>}
                {g.id === "modell" && g.zeilen.length > 0 && (
                  <p className="text-xs text-muted-foreground">{t("Ansichten und Isometrie")}: {t(DXF_GRUND_KANTEN)}. {t("Exposé")}: {t(DXF_GRUND_TEXTBLATT)}.</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
