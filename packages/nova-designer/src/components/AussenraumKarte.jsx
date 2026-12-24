// AussenraumKarte.jsx — panel of the outdoor maps in the massing studio (Plan 2030 D4): choose noise, sun or wind, see the shares of the open
// area per class, enter traffic counts. The map itself is drawn by the plan and the 3D view.
//
// In: bodies, neighbours, plot (site metres {x, y}). Out: onKarte(cells) for the drawing, null when closed.
import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { englischErgaenzen, useI18n } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js"; // lazy part
import { SONNEN_PRESETS } from "@designer/lib/sonnenstand";
import { useOsmEnvironment } from "@designer/lib/useOsmEnvironment";
import { useAussenraumAngaben } from "@designer/lib/useAussenraumAngaben";
import { aussenraum, KARTEN, KARTEN_FARBEN, kennwerteAussen, klasse, raster, STRASSEN_KLASSEN, strassenQuellen, umfeld } from "@designer/lib/aussenraum";

englischErgaenzen(EN_PLAN_2030_D);

const WIND = [["N", 0], ["NO", 45], ["O", 90], ["SO", 135], ["S", 180], ["SW", 225], ["WSW", 240], ["W", 270], ["NW", 315]];
const ARTEN = /** @type {Array<keyof typeof KARTEN>} */ (Object.keys(KARTEN));
const feld = "rounded border border-input bg-background px-1 py-0.5 text-xs";

/** @param {{ projektId?: string|null, standort: any, lat: number, nordwinkel: number, flaeche: Array<{x: number, y: number}>, siteW: number, siteD: number,
 *   koerper: Array<{profil: Array<{x: number, y: number}>, hoehe: number}>, nachbarn: Array<{points: Array<{x: number, z: number}>, height: number}>, onKarte: (k: any) => void }} props */
export default function AussenraumKarte({ projektId, standort, lat, nordwinkel, flaeche, siteW, siteD, koerper, nachbarn, onKarte }) {
  const { t } = useI18n();
  const [art, setArt] = useState(/** @type {keyof typeof KARTEN} */ ("sonne"));
  const [zeit, setZeit] = useState(/** @type {"tag"|"nacht"} */ ("tag"));
  const [angaben, setAngaben] = useAussenraumAngaben(projektId);
  const env = useOsmEnvironment(standort, 300);
  const strassen = useMemo(() => env.streets.map((/** @type {any} */ s) => ({ kind: s.kind, pts: s.pts.map((/** @type {any} */ p) => ({ x: p.x + siteW / 2, z: p.z + siteD / 2 })) })), [env.streets, siteW, siteD]);
  const klassen = [...new Set(strassen.map((s) => s.kind))].filter((k) => k in STRASSEN_KLASSEN);
  const netz = useMemo(() => raster(flaeche.map((p) => ({ x: p.x, z: p.y }))), [flaeche]);
  const um = useMemo(() => umfeld({ punkte: netz.punkte, lat, nordwinkel, tagImJahr: angaben.tag,
    quellen: strassenQuellen(strassen, { mitte: { x: siteW / 2, z: siteD / 2 }, dtv: angaben.dtv, zeit }),
    nachbarn: nachbarn.map((b) => ({ h: b.height, fp: b.points.map((p) => ({ x: p.x + siteW / 2, z: p.z + siteD / 2 })) })) }),
  [netz, lat, nordwinkel, angaben.tag, angaben.dtv, zeit, strassen, nachbarn, siteW, siteD]);
  const ruhig = useDeferredValue(koerper); // dragging a body stays smooth, the map follows
  const werte = useMemo(() => aussenraum(um, ruhig.map((k) => ({ h: k.hoehe, fp: k.profil.map((p) => ({ x: p.x, z: p.y })) })), { windAus_grad: angaben.wind }), [um, ruhig, angaben.wind]);
  const zellen = useMemo(() => werte.flatMap((w, i) => (w && w[art] !== null ? [{ x: netz.punkte[i].x, y: netz.punkte[i].z, k: klasse(art, Number(w[art])) }] : [])), [werte, netz, art]);
  useEffect(() => { onKarte({ zelle: netz.zelle, zellen, farben: KARTEN_FARBEN }); }, [onKarte, netz, zellen]);
  useEffect(() => () => onKarte(null), [onKarte]);

  const k = kennwerteAussen(werte), { grenzen, einheit } = KARTEN[art];
  const de = (/** @type {number} */ v) => v.toLocaleString("de-DE");
  const stufe = (/** @type {number} */ i) => `${i === 0 ? `${t("unter")} ${de(grenzen[0])}` : i === grenzen.length ? `${t("ab")} ${de(grenzen[i - 1])}` : `${de(grenzen[i - 1])} – ${de(grenzen[i])}`} ${t(einheit)}`;
  const satz = art === "laerm"
    ? (k.laermAnteil === null ? t("Keine Straßendaten: Lärm nicht prüfbar.") : t("{n} % der Freifläche bis 55 dB(A), Orientierungswert WA tags (DIN 18005).").replace("{n}", String(k.laermAnteil)))
    : art === "sonne" ? t("{n} % der Freifläche mit mindestens 2 h Sonne; Richtwert 50 % am 21.03. (BRE 209).").replace("{n}", String(k.sonneAnteil ?? 0))
      : t("{n} % der Freifläche windiger als das freie Feld.").replace("{n}", String(k.windAnteil ?? 0));
  const warnt = art === "laerm" ? zeit === "tag" && (k.laermAnteil ?? 100) < 50 : art === "sonne" ? angaben.tag === 80 && (k.sonneAnteil ?? 0) < 50 : (k.windAnteil ?? 0) > 25;
  return (
    <div className="space-y-2 pt-1 text-xs" data-testid="aussenraum" data-art={art} data-zellen={zellen.length}>
      <div className="flex flex-wrap gap-1" role="group" aria-label={t("Karte")}>
        {ARTEN.map((a) => <button key={a} type="button" aria-pressed={a === art} data-testid={`aussenraum-${a}`} onClick={() => setArt(a)}
          className={`rounded border px-2 py-0.5 ${a === art ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"}`}>{t(KARTEN[a].label)}</button>)}
      </div>
      {art === "laerm" ? <select className={feld} aria-label={t("Zeitraum")} value={zeit} onChange={(e) => setZeit(e.target.value === "nacht" ? "nacht" : "tag")}><option value="tag">{t("Tag 6–22 Uhr")}</option><option value="nacht">{t("Nacht 22–6 Uhr")}</option></select> : null}
      {art === "sonne" ? <select className={feld} aria-label={t("Stichtag")} value={angaben.tag} onChange={(e) => setAngaben({ tag: Number(e.target.value) })}>{SONNEN_PRESETS.tage.map((d) => <option key={d.key} value={d.tagImJahr}>{d.label}</option>)}</select> : null}
      {art === "wind" ? <label className="flex items-center gap-1">{t("Wind aus")}<select className={feld} value={angaben.wind} onChange={(e) => setAngaben({ wind: Number(e.target.value) })}>{WIND.map(([n, g]) => <option key={n} value={g}>{n}</option>)}</select></label> : null}
      <p data-testid="aussenraum-satz" className={warnt ? "text-warnung" : "text-foreground"}>{satz}</p>
      {zellen.length ? (
        <table className="w-full tabular-nums"><tbody>{KARTEN_FARBEN.map((f, i) => (
          <tr key={f}><td className="w-5"><span className="block h-3 w-3 rounded-sm" style={{ background: f }} /></td><td>{stufe(i)}</td><td className="text-right">{Math.round((zellen.filter((z) => z.k === i).length / zellen.length) * 100)} %</td></tr>
        ))}</tbody></table>
      ) : null}
      {art === "laerm" && klassen.length ? (
        <div className="space-y-1"><div className="text-muted-foreground">{t("Kfz je Tag (Schätzwerte, bitte Verkehrszählung eintragen)")}</div>
          {klassen.map((c) => { const s = /** @type {any} */ (STRASSEN_KLASSEN)[c]; return (
            <label key={c} className="flex items-center justify-between gap-2">{t(s.label)}, {s.v} km/h
              <input type="number" min={0} step={100} data-testid={`dtv-${c}`} className={`${feld} w-24 text-right`} value={angaben.dtv[c] ?? s.dtv} onChange={(e) => setAngaben({ dtv: { ...angaben.dtv, [c]: Math.max(0, Number(e.target.value) || 0) } })} /></label>); })}
        </div>
      ) : null}
      <p className="text-muted-foreground">{t(art === "laerm" ? "Vereinfacht nach RLS-19, 2 m über Gelände, nur Straßen im Umkreis von 300 m, ohne Reflexionen: zwischen Gebäuden eher zu leise. Kein Gutachten."
        : art === "sonne" ? "Wahre Ortszeit, Sonne ab 5° Höhe, ebenes Gelände, ohne Bäume." : "Faustregel für eine Windrichtung: Schutz hinter und Beschleunigung an den Ecken von Gebäuden. Keine Strömungssimulation.")}</p>
    </div>
  );
}
