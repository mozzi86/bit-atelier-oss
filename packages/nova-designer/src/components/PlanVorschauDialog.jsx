// 115-10 (D-115-42): preview before every plan output of the BIM studio (single sheet PDF, DXF, plan set). The user sees the sheet
// AS IT WILL BE PRINTED — the very PDF the sheet writer (vektorPlan.js vektorPlanPdf / plansatzPdf) produces for the chosen
// options, rasterised by pdf.js only for the screen; there is no second drawing routine here (PLAN-02: one plan graphic, one
// sheet writer). For the DXF the preview shows the sheet of the same plan graphic (the DXF carries the drawing and the title-block
// text, without the sheet frame). Options: scale, layers on/off (for this output only), plan type with its title-block fields and
// the discipline (specialist plans). The studio stores the plan type per plan when the output is made.
//
// 23.12.2026: "paket" = package "Alle Formate" (ZIP with plan set PDF, DXF and IFC, planPaket.js); its preview is the plan set.
//
// In:  props — art ("pdf" | "dxf" | "plansatz" | "paket"), titel (what is printed, e.g. "Grundriss EG"), start options {massstab, ebenen,
//      planart}, the layer list, the scales on offer, vorschau(options) → {bytes, format, seiten, startSeite} (PDF bytes of the sheet(s);
//      startSeite = page the preview shows until the user turns a page, 1-based; page "Pläne" asks for isometry and exposé),
//      ausgeben(options) → Promise (the studio writes the file and stores the plan type), onSchliessen();
//      quelle = any value that changes when the drawn data changed (data that loads after the model): the sheet is then built again.
// Out: a modal dialog; no state outside it. pdf.js is loaded lazily on the first preview (it is not part of the studio chunk).
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { bueroName, bueroTitel } from "@core/lib/bueroProfil.js";
import { EN } from "@core/lib/i18nTeile/eingabeAusgabe.js";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { PLANARTEN, PLANART_SCHLUESSEL, FACHRICHTUNGEN, planartKopf, planartNormalisieren } from "@core/lib/plan/planart.js";

englischErgaenzen(EN);

/**
 * @typedef {{freigabe?: Record<string, string>, massstab: number, ebenen: Record<string, boolean>, planart: import("@core/lib/plan/planart.js").PlanartEintrag}} VorschauOptionen
 */

/** Width of the rendered sheet image in CSS pixels at its largest (the dialog scales it down to fit) [ASSUMED: readable on a laptop]. */
const BILD_BREITE_PX = 900;
/** Wait after the last change before the sheet is built again, ms (typing into a field must not build a PDF per key). */
const NEU_MS = 350;

/** Render task running on a canvas — a new page cancels it first (pdf.js refuses two renders on one canvas; Musterhaus check 14.12.). */
const laufend = new WeakMap();
/** Number of the latest request per canvas: an older request that wakes up after a newer one gives up instead of drawing. */
const zaehler = new WeakMap();

/**
 * Render page `seite` (1-based) of a PDF onto a canvas with pdf.js (lazy import; the worker URL comes from Vite like in nova-pdf).
 * @param {Uint8Array} bytes
 * @param {number} seite
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<number>} page count
 */
async function seiteZeichnen(bytes, seite, canvas) {
  const nr = (zaehler.get(canvas) || 0) + 1;
  zaehler.set(canvas, nr);
  const ueberholt = () => { const e = new Error("superseded"); e.name = "RenderingCancelledException"; return e; };
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const w = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = w.default;
  }
  // pdf.js transfers the buffer into its worker: hand it a copy, the caller keeps its bytes for the download
  const aufgabe = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await aufgabe.promise;
  try {
    const n = doc.numPages;
    const page = await doc.getPage(Math.min(Math.max(1, seite), n));
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: BILD_BREITE_PX / v1.width });
    // fast paging: cancel and wait for the render still drawing on this canvas before touching it
    const vorher = laufend.get(canvas);
    if (vorher) { vorher.cancel(); await vorher.promise.catch(() => {}); }
    if (zaehler.get(canvas) !== nr) throw ueberholt();
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas nicht verfügbar");
    ctx.fillStyle = "#ffffff"; // paper white in light and dark mode — the sheet is printed on white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const task = page.render({ canvasContext: ctx, viewport: vp, canvas });
    laufend.set(canvas, task);
    try { await task.promise; } finally { if (laufend.get(canvas) === task) laufend.delete(canvas); }
    return n;
  } finally {
    // pdf.js 6: released through the loading task (PDFDocumentProxy has no destroy(), see nova-pdf pdfTools.schliessePdfjs)
    try { await aufgabe.destroy(); } catch { /* release only — the page is drawn already */ }
  }
}

/**
 * The preview dialog.
 * @param {{art: "pdf"|"dxf"|"plansatz"|"paket", titel: string, start: VorschauOptionen, ebenenListe: Array<{id: string, name: string}>,
 *   massstaebe: number[], vorschau: (o: VorschauOptionen) => Promise<{bytes: Uint8Array, format: string, seiten: number, startSeite?: number}>,
 *   ausgeben: (o: VorschauOptionen) => Promise<void>, onSchliessen: () => void, quelle?: any}} props
 */
export default function PlanVorschauDialog({ art, titel, start, ebenenListe, massstaebe, vorschau, ausgeben, onSchliessen, quelle = null }) {
  const { t } = useI18n();
  /** @param {VorschauOptionen["planart"]} plan */
  function mitVerfasser(plan) {
    if (bueroName && plan.fachrichtung === "architektur") {
      const key = plan.planart === "eingabe" ? "entwurfsverfasser" : "planverfasser";
      if (PLANARTEN[plan.planart].felder.some(f => f.key === key) && plan.felder[key] == null) {
        return {...plan, felder:{...plan.felder,[key]:[bueroName, bueroTitel].filter(Boolean).join(" – ")}};
      }
    }
    return plan;
  }
  const [optionen, setOptionen] = useState(/** @type {() => VorschauOptionen} */ (() => ({ ...start, planart: mitVerfasser(planartNormalisieren(start.planart)) })));
  const [seite, setSeite] = useState(1);
  const geblaettertRef = useRef(false); // the user turned a page: a rebuild keeps it, else it follows startSeite
  const [info, setInfo] = useState(/** @type {{format: string, seiten: number}|null} */ (null));
  const [fehler, setFehler] = useState("");
  // drawing error of one page: shown above the sheet and cleared on the next page, so the canvas stays mounted and paging recovers
  const [blattFehler, setBlattFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [gibtAus, setGibtAus] = useState(false);
  const canvasRef = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const bytesRef = useRef(/** @type {Uint8Array|null} */ (null));
  const laufRef = useRef(0);
  // the studio hands a new function on every render: read it through a ref, so only a change of the options builds again
  const vorschauRef = useRef(vorschau);
  vorschauRef.current = vorschau;

  // Build the sheet again after a change of the options or of the drawn data (debounced); a newer run wins, an older result is dropped.
  useEffect(() => {
    const lauf = ++laufRef.current;
    setLaeuft(true);
    const id = setTimeout(async () => {
      try {
        const r = await vorschauRef.current(optionen);
        if (lauf !== laufRef.current) return;
        bytesRef.current = r.bytes;
        setInfo({ format: r.format, seiten: r.seiten });
        setFehler("");
        setSeite((s) => Math.min(geblaettertRef.current ? s : r.startSeite ?? 1, Math.max(1, r.seiten)));
      } catch (e) {
        if (lauf !== laufRef.current) return;
        bytesRef.current = null;
        setInfo(null);
        setFehler(String(/** @type {any} */ (e)?.message || e));
      } finally {
        if (lauf === laufRef.current) setLaeuft(false);
      }
    }, NEU_MS);
    return () => clearTimeout(id);
  }, [optionen, quelle]);

  // Draw the current page whenever the PDF or the page changes.
  useEffect(() => {
    const b = bytesRef.current, c = canvasRef.current;
    if (!b || !c || !info) return;
    let aktiv = true;
    setBlattFehler("");
    seiteZeichnen(b, seite, c).catch((e) => {
      // a render cancelled by the next page is no error
      if (aktiv && e?.name !== "RenderingCancelledException") setBlattFehler(`${t("Vorschau konnte nicht gezeichnet werden")}: ${e?.message || e}`);
    });
    return () => { aktiv = false; };
  }, [info, seite, t]);

  // Esc closes (while no output is running).
  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => { if (e.key === "Escape" && !gibtAus) { e.stopPropagation(); onSchliessen(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [gibtAus, onSchliessen]);

  const blaettern = (/** @type {number} */ d) => { geblaettertRef.current = true; setSeite((s) => s + d); };
  const kopf = planartKopf(optionen.planart);
  const art_ = PLANARTEN[optionen.planart.planart];
  const setzePlanart = (/** @type {Partial<import("@core/lib/plan/planart.js").PlanartEintrag>} */ teil) => setOptionen((o) => ({
    ...o, freigabe: {}, planart: mitVerfasser(planartNormalisieren({ ...o.planart, ...teil })),
  }));
  const setzeFeld = (/** @type {string} */ k, /** @type {string} */ v) => setOptionen((o) => ({ ...o, planart: { ...o.planart, felder: { ...o.planart.felder, [k]: v } } }));
  const ausgabeText = art === "dxf" ? t("DXF ausgeben") : art === "plansatz" ? t("Plansatz ausgeben") : art === "paket" ? t("Paket ausgeben") : t("PDF ausgeben");

  const losGeben = async () => {
    if (gibtAus) return;
    setGibtAus(true);
    try { await ausgeben({ ...optionen, planart: planartNormalisieren(optionen.planart) }); onSchliessen(); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); } finally { setGibtAus(false); }
  };

  // portal to <body>: the studio's folder panel may sit in a transformed box, which would trap a fixed overlay
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3" data-testid="plan-vorschau" role="dialog" aria-modal="true" aria-label={t("Planvorschau")}>
      <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-border bg-card text-foreground shadow-xl md:flex-row">
        {/* the sheet as printed */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col border-b border-border md:border-b-0 md:border-r">
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="font-medium">{t("Planvorschau")} · {titel}</span>
            <span className="text-xs text-muted-foreground" data-testid="plan-vorschau-info" data-format={info?.format || ""} data-seiten={info?.seiten || 0}>
              {laeuft ? t("Blatt wird erstellt …") : info ? `${info.format} · 1:${optionen.massstab}${info.seiten > 1 ? ` · ${t("Blatt")} ${seite}/${info.seiten}` : ""}` : ""}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-muted p-2">
            {fehler
              ? <div className="p-3 text-sm text-destructive" data-testid="plan-vorschau-fehler">{fehler}</div>
              : <>{blattFehler && <div className="p-3 text-sm text-destructive" data-testid="plan-vorschau-blattfehler">{blattFehler}</div>}<canvas ref={canvasRef} className="mx-auto block h-auto max-w-full bg-background shadow" data-testid="plan-vorschau-blatt" aria-label={t("Blatt wie gedruckt")} /></>}
          </div>
          {info && info.seiten > 1 && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 text-xs">
              <button type="button" className="rounded border border-border px-2 py-0.5 hover:bg-muted disabled:opacity-50" disabled={seite <= 1} onClick={() => blaettern(-1)} data-testid="plan-vorschau-zurueck">{t("Vorheriges Blatt")}</button>
              <button type="button" className="rounded border border-border px-2 py-0.5 hover:bg-muted disabled:opacity-50" disabled={seite >= info.seiten} onClick={() => blaettern(1)} data-testid="plan-vorschau-weiter">{t("Nächstes Blatt")}</button>
            </div>
          )}
          {art === "dxf" && <div className="px-3 pb-2 text-[11px] text-muted-foreground">{t("Die DXF enthält die Zeichnung in Metern und den Plankopf als Text, ohne Blattrahmen.")}</div>}
          {art === "paket" && <div className="px-3 pb-2 text-xs text-muted-foreground" data-testid="plan-vorschau-paket">{t("Das Paket enthält diesen Plansatz als PDF, jeden Grundriss und Schnitt als DXF und das Modell als IFC. Ansichten, Isometrie und Exposé gibt es nur im PDF, DWG noch nicht. Gespeicherte Ausschnitte sind nicht dabei. Die Liste steht in LIESMICH.txt.")}</div>}
        </div>

        {/* options */}
        <div className="flex w-full shrink-0 flex-col gap-2 overflow-y-auto p-3 text-xs md:w-80">
          <label className="flex items-center justify-between gap-2">
            {t("Maßstab")}
            <select value={optionen.massstab} onChange={(e) => setOptionen((o) => ({ ...o, massstab: Number(e.target.value) }))} data-testid="plan-vorschau-massstab" aria-label={t("Maßstab")}
              className="h-8 rounded-md border border-border bg-card px-1.5">
              {massstaebe.map((m) => <option key={m} value={m}>1:{m}</option>)}
            </select>
          </label>
          <div className="text-muted-foreground">{t("Format: kleinstes DIN-Blatt, auf das die Zeichnung passt.")}</div>

          <label className="flex items-center justify-between gap-2">
            {t("Planart")}
            <select value={optionen.planart.planart} onChange={(e) => setzePlanart({ planart: e.target.value })} data-testid="plan-vorschau-planart" aria-label={t("Planart")}
              className="h-8 rounded-md border border-border bg-card px-1.5">
              {PLANART_SCHLUESSEL.map((k) => <option key={k} value={k}>{t(PLANARTEN[k].label)}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2">
            {t("Fachrichtung")}
            <select value={optionen.planart.fachrichtung} onChange={(e) => setzePlanart({ fachrichtung: e.target.value })} data-testid="plan-vorschau-fach" aria-label={t("Fachrichtung")}
              className="h-8 rounded-md border border-border bg-card px-1.5">
              {Object.values(FACHRICHTUNGEN).map((f) => <option key={f.key} value={f.key}>{t(f.label)}</option>)}
            </select>
          </label>
          <div className="rounded-md border border-border p-2" data-testid="plan-vorschau-felder">
            <div className="pb-1 font-medium">{t(kopf.titel)}{kopf.untertitel ? ` · ${t(kopf.untertitel)}` : ""}</div>
            {[...art_.felder, ...(optionen.planart.fachrichtung !== "architektur" ? [{ key: "fachplaner", label: "Fachplaner" }] : []), { key: "lph", label: "Leistungsphase" }].map((f) => (
              <label key={f.key} className="mb-1 block">
                <span className="text-muted-foreground">{t(f.label)}</span>
                <input value={optionen.planart.felder[f.key] ?? (f.key === "lph" ? art_.lph : "")} onChange={(e) => setzeFeld(f.key, e.target.value)} data-testid={`plan-vorschau-feld-${f.key}`}
                  className="mt-0.5 h-7 w-full rounded border border-border bg-background px-1.5" />
              </label>
            ))}
            {kopf.planart === "eingabe" && art !== "dxf" && (
              <fieldset disabled={gibtAus} className="space-y-2 py-2" key={kopf.fachrichtung}>
                <legend>{t("Nur für diese PDF-Ausgabe")}</legend>
                {["stempel", "signatur"].map((id) => (
                  <FreigabeBild key={id} id={id} titel={id === "stempel" ? t("Architektenstempel") : t("Unterschrift Entwurfsverfasser")}
                    wert={optionen.freigabe?.[id] || ""}
                    setzen={(wert) => setOptionen((o) => ({ ...o, freigabe: { ...o.freigabe, [id]: wert } }))} />
                ))}
                <p>{t("Grafiken gelten für alle PDF-Blätter dieser Ausgabe. Keine digitale Signatur.")}</p>
              </fieldset>
            )}
            {kopf.unterschriften.length > 0 && <div className="pt-1 text-muted-foreground">{t("Unterschriftsfelder")}: {kopf.unterschriften.map((u) => t(u)).join(" · ")}</div>}
            {kopf.stempel && <div className="pt-1 text-muted-foreground">{t(kopf.stempel)}</div>}
          </div>

          {ebenenListe.length > 0 && (
            <fieldset className="rounded-md border border-border p-2" data-testid="plan-vorschau-ebenen">
              <legend className="px-1">{t("Ebenen in dieser Ausgabe")}</legend>
              {ebenenListe.map((e) => (
                <label key={e.id} className="flex items-center gap-1.5 py-0.5">
                  <input type="checkbox" checked={optionen.ebenen[e.id] !== false} data-testid={`plan-vorschau-ebene-${e.id}`}
                    onChange={(ev) => setOptionen((o) => ({ ...o, ebenen: { ...o.ebenen, [e.id]: ev.target.checked } }))} />
                  {t(e.name)}
                </label>
              ))}
            </fieldset>
          )}

          <div className="mt-auto flex gap-2 pt-2">
            <button type="button" onClick={onSchliessen} disabled={gibtAus} className="flex-1 rounded-md border border-border px-2 py-1.5 hover:bg-muted disabled:opacity-50" data-testid="plan-vorschau-abbrechen">{t("Abbrechen")}</button>
            <button type="button" onClick={losGeben} disabled={gibtAus || laeuft || !!fehler} className="flex-1 rounded-md bg-primary px-2 py-1.5 text-primary-foreground hover:bg-primary/90 disabled:opacity-50" data-testid="plan-vorschau-ausgeben">
              {gibtAus ? t("Plan wird erstellt …") : ausgabeText}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Files remain in this dialog only. Images are never written to the model or settings.
/** @param {{id:string,titel:string,wert:string,setzen:(s:string)=>void}} props */
function FreigabeBild({id,titel,wert,setzen}) {
  const { t } = useI18n();
  const [bild, setBild] = useState("");
  const [fehler, setFehler] = useState(false);
  const nr = useRef(0);
  /** @param {File|undefined} datei */
  async function laden(datei) {
    const lauf = ++nr.current;
    setzen(""); setBild(""); setFehler(false);
    if (!datei) return;
    try {
      if (datei.size > 5000000 || !/^image\/(png|jpeg)$/.test(datei.type)) throw Error();
      const bitmap = await window.createImageBitmap(datei);
      try {
        const c = document.createElement("canvas");
        const faktor = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
        c.width = Math.max(1, Math.round(bitmap.width * faktor));
        c.height = Math.max(1, Math.round(bitmap.height * faktor));
        const ctx = c.getContext("2d");
        if (!ctx) throw Error();
        ctx.drawImage(bitmap, 0, 0, c.width, c.height);
        if (lauf === nr.current) setBild(c.toDataURL("image/png"));
      } finally { bitmap.close(); }
    } catch { if (lauf === nr.current) setFehler(true); }
  }
  return <div>
    <label className="flex items-center gap-2"><input type="checkbox" data-testid={"freigabe-"+id} disabled={!bild} checked={!!wert}
      onChange={e => setzen(e.target.checked ? bild : "")} />{titel}</label>
    <input type="file" className="block w-full" aria-label={titel} data-testid={"datei-"+id} accept="image/png,image/jpeg" onChange={e => laden(e.target.files?.[0])}/>
    {fehler && <p role="alert">{t("Bitte PNG oder JPEG bis 5 MB wählen.")}</p>}
    {bild && <img className="h-10 max-w-full bg-white object-contain" src={bild} alt={titel}/>}
  </div>;
}
