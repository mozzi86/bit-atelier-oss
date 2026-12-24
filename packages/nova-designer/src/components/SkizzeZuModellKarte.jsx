// Plan 2030 A6 — "Skizzenfoto → Modell": a photo or scan of a hand sketch goes to the configured vision model, the answer becomes a
// proposal with preview, notes and questions, and only "Übernehmen" writes it into the building model.
//
// The image takes the one checked road of the app (InvokeLLM `bilder` + `bild_projekt_id`): the server refuses NDA projects, asks once per
// project for the consent before an image leaves this computer, and refuses models that cannot read images. Its sentence is shown as it is.
//
// In:  projekt (record: id, nda). Out: the card; data-testids skm-karte, skm-datei, skm-lesen, skm-zustimmen, skm-vorschau, skm-uebernehmen,
//      skm-fehler, skm-frage. Side effects: one model request per "lesen", one saveBimModel per takeover.
import React, { useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@core/components/ui/button";
import { Card, CardContent } from "@core/components/ui/card";
import { Input } from "@core/components/ui/input";
import { apiFetch } from "@core/api/bitApi";
import { InvokeLLM } from "@core/integrations/Core";
import { useI18n } from "@core/lib/i18n";
import { loadBimModel, saveBimModel } from "@core/lib/useBimModelSync";
import { wandGeometrie } from "@core/lib/bauteil/referenz.js";
import { BILD_GRUENDE, BILD_KANTE_MAX } from "@core/lib/zeigen/bildKontext.js";
import { naechsteNummer, skizzePatch, skizzePrompt, skizzeZuModell, SKIZZE_SCHEMA } from "@designer/lib/skizzeZuModell";

/**
 * Photo or scan → PNG within the image limits of the app, upright (EXIF), on white.
 * @param {Blob} datei @returns {Promise<string>} base64 without data: prefix
 */
async function alsPng(datei) {
  const bild = await window.createImageBitmap(datei, { imageOrientation: "from-image" });
  const f = Math.min(1, BILD_KANTE_MAX / Math.max(bild.width, bild.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bild.width * f)); c.height = Math.max(1, Math.round(bild.height * f));
  const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bild, 0, 0, c.width, c.height);
  bild.close();
  return c.toDataURL("image/png").split(",")[1];
}

/** Plan preview of the proposal; walls without a readable dimension are dashed. @param {{v: import("@designer/lib/skizzeZuModell").Vorschlag, titel: string}} props */
function Vorschau({ v, titel }) {
  const { breite_m: b, tiefe_m: h } = v.masse, rand = 1;
  const kante = (/** @type {any} */ o) => { const p = /** @type {any[]} */ (v.footprintM); return { a: p[o.edge], b: p[(o.edge + 1) % p.length] }; };
  // the wall body, off the drawn line by its reference line (the outer face of an outer wall is what was measured)
  const koerper = (/** @type {any} */ w) => { const g = wandGeometrie(w), dx = g.normale.x * g.versatz_m, dz = g.normale.z * g.versatz_m;
    return { ...w, a: { x: w.a.x + dx, z: w.a.z + dz }, b: { x: w.b.x + dx, z: w.b.z + dz } }; };
  const waende = v.modell.customWalls.map(koerper);
  const strich = (/** @type {{a: any, b: any}} */ w, /** @type {any} */ o) => {
    const l = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1, ex = (w.b.x - w.a.x) / l, ez = (w.b.z - w.a.z) / l, r = o.width / 2;
    return { x1: w.a.x + ex * (o.u - r), y1: w.a.z + ez * (o.u - r), x2: w.a.x + ex * (o.u + r), y2: w.a.z + ez * (o.u + r) };
  };
  return (
    <svg data-testid="skm-vorschau" role="img" aria-label={titel} viewBox={`${-b / 2 - rand} ${-h / 2 - rand} ${b + 2 * rand} ${h + 2 * rand}`} className="max-h-80 w-full rounded border border-border bg-background text-foreground">
      {v.modell.customZones.map((z) => {
        const m = z.points.reduce((/** @type {any} */ s, /** @type {any} */ p) => ({ x: s.x + p.x / z.points.length, z: s.z + p.z / z.points.length }), { x: 0, z: 0 });
        return <g key={z._idx}><polygon points={z.points.map((/** @type {any} */ p) => `${p.x},${p.z}`).join(" ")} fill="currentColor" fillOpacity={0.05} />
          <text x={m.x} y={m.z} fontSize={0.4} textAnchor="middle" fill="currentColor">{z.name}</text></g>;
      })}
      {v.footprintM && <polygon points={v.footprintM.map((p) => `${p.x},${p.z}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={0.3} />}
      {waende.map((w) => <line key={w._idx} x1={w.a.x} y1={w.a.z} x2={w.b.x} y2={w.b.z} stroke="currentColor" strokeWidth={w.thickness} strokeDasharray={v.unsicher.includes(w._idx) ? "0.3 0.15" : undefined} />)}
      {[...v.modell.envOpenings.map((o) => ({ o, w: kante(o) })), ...v.modell.customWindows.map((o) => ({ o, w: waende.find((x) => x._idx === o.wallIdx) }))]
        .map(({ o, w }) => (w ? <line key={o._idx} {...strich(w, o)} className="stroke-background" strokeWidth={o.kind === "window" ? 0.12 : 0.4} /> : null))}
    </svg>
  );
}

/** @param {{projekt: any}} props */
export default function SkizzeZuModellKarte({ projekt }) {
  const { t } = useI18n();
  const [png, setPng] = useState(/** @type {string|null} */ (null));
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState(/** @type {{text: string, zustimmung?: boolean}|null} */ (null));
  const [antwort, setAntwort] = useState(/** @type {{roh: any, satz: any}|null} */ (null));
  const [antworten, setAntworten] = useState(/** @type {Record<string, string>} */ ({}));
  const nda = projekt?.nda === true;

  const ergebnis = useMemo(() => (antwort ? skizzeZuModell(antwort.roh, { huelle: !antwort.satz?.footprintM, naechsteIdx: naechsteNummer(antwort.satz), storeyHeight_m: antwort.satz?.storeyHeight }) : null), [antwort]);

  const waehlen = async (/** @type {any} */ e) => {
    const datei = e.target.files?.[0];
    setAntwort(null); setAntworten({}); setFehler(null); setPng(null);
    if (!datei) return;
    try { setPng(await alsPng(datei)); } catch { setFehler({ text: t("Diese Datei ist kein lesbares Bild (JPG, PNG oder WebP).") }); }
  };

  const lesen = async () => {
    if (!png || laeuft) return;
    setLaeuft(true); setFehler(null);
    try {
      const roh = await InvokeLLM({ prompt: skizzePrompt(Object.entries(antworten).map(([frage, a]) => ({ frage, antwort: a }))), response_json_schema: SKIZZE_SCHEMA,
        bilder: [{ png_base64: png }], bild_projekt_id: projekt.id });
      setAntwort({ roh: typeof roh === "string" ? JSON.parse(roh) : roh, satz: await loadBimModel(projekt.id) });
    } catch (e) {
      const f = /** @type {any} */ (e);
      setFehler({ text: f?.text || (f instanceof SyntaxError ? t("Die Antwort des Modells war nicht lesbar — bitte noch einmal versuchen.") : f?.message || String(f)), zustimmung: f?.grund === "zustimmung" });
    } finally { setLaeuft(false); }
  };

  const zustimmen = async () => {
    const r = await apiFetch("/api/llm/bild-zustimmung", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projekt_id: projekt.id }) });
    if (r.ok) await lesen();
    else setFehler({ text: (await r.json().catch(() => null))?.error || `HTTP ${r.status}` });
  };

  const uebernehmen = async () => {
    if (!antwort || !ergebnis?.ok || laeuft) return;
    setLaeuft(true); setFehler(null);
    try {
      // the record may have changed since the reading: number and append against the stored state of now
      const satz = await loadBimModel(projekt.id);
      const r = skizzeZuModell(antwort.roh, { huelle: !satz?.footprintM, naechsteIdx: naechsteNummer(satz), storeyHeight_m: satz?.storeyHeight });
      if (r.ok === false) throw new Error(t(r.error));
      await saveBimModel(projekt.id, { ...skizzePatch(satz, r.vorschlag), ...(r.vorschlag.footprintM ? { footprintQuelle: { art: "skizze", datum: new Date().toISOString().slice(0, 10) } } : {}) }, { streng: true });
      toast.success(t("Skizze in das Gebäudemodell übernommen"));
      setAntwort(null); setPng(null); setAntworten({});
    } catch (e) { setFehler({ text: /** @type {any} */ (e)?.message || String(e) }); } finally { setLaeuft(false); }
  };

  const v = ergebnis?.ok ? ergebnis.vorschlag : null;
  return (
    <Card data-testid="skm-karte">
      <CardContent className="space-y-3 p-3 text-sm">
        <details>
          <summary className="flex cursor-pointer items-center gap-2 font-medium"><Camera className="h-4 w-4" aria-hidden="true" /> {t("Skizzenfoto → Modell")}</summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">{t("Foto oder Scan einer Handskizze mit Maßen: das KI-Modell liest Wände, Öffnungen und Räume. Es entsteht nur ein Vorschlag, geschrieben wird erst mit „Übernehmen“.")}</p>
            {nda ? <p className="text-xs" data-testid="skm-fehler">{t(BILD_GRUENDE.nda)}</p> : (
              <div className="flex flex-wrap items-center gap-2">
                <Input type="file" accept="image/png,image/jpeg,image/webp" data-testid="skm-datei" aria-label={t("Foto der Skizze")} onChange={waehlen} className="max-w-xs" />
                <Button size="sm" data-testid="skm-lesen" disabled={!png || laeuft} onClick={lesen}>{laeuft ? t("lädt …") : antwort ? t("Neu lesen") : t("Skizze lesen")}</Button>
              </div>
            )}
            {fehler && (
              <div role="alert" data-testid="skm-fehler" className="space-y-2 rounded border border-border p-2 text-xs">
                <p>{t(fehler.text)}</p>
                {fehler.zustimmung && <Button size="sm" variant="outline" data-testid="skm-zustimmen" onClick={zustimmen}>{t("Für dieses Projekt zustimmen und senden")}</Button>}
              </div>
            )}
            {ergebnis?.ok === false && <p role="alert" data-testid="skm-fehler" className="text-xs">{t(ergebnis.error)}</p>}
            {ergebnis && ergebnis.fragen.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium">{t("Rückfragen — beantworten und neu lesen")}</p>
                {ergebnis.fragen.map((/** @type {string} */ f) => (
                  <label key={f} className="flex flex-col gap-1 text-xs" data-testid="skm-frage">{f}
                    <Input value={antworten[f] || ""} onChange={(e) => setAntworten((a) => ({ ...a, [f]: e.target.value }))} /></label>
                ))}
              </div>
            )}
            {v && ergebnis?.ok && (
              <>
                <Vorschau v={v} titel={t("Vorschau des Vorschlags")} />
                <p className="text-xs">{t("Außenmaß")} {v.masse.breite_m.toLocaleString("de-DE")} × {v.masse.tiefe_m.toLocaleString("de-DE")} m · {t("Wände")}: {v.modell.customWalls.length + (v.footprintM?.length || 0)} · {t("Öffnungen")}: {v.modell.customWindows.length + v.modell.envOpenings.length} · {t("Räume")}: {v.modell.customZones.length}</p>
                <ul className="list-disc pl-4 text-xs text-muted-foreground">
                  {ergebnis.hinweise.map((h) => <li key={h.text}>{t(h.text).replace(/\{(\w+)\}/g, (m, k) => String(h.werte?.[k] ?? m))}</li>)}
                </ul>
                <div className="flex gap-2">
                  <Button size="sm" data-testid="skm-uebernehmen" disabled={laeuft} onClick={uebernehmen}>{t("Übernehmen")}</Button>
                  <Button size="sm" variant="outline" disabled={laeuft} onClick={() => setAntwort(null)}>{t("Verwerfen")}</Button>
                </div>
              </>
            )}
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
