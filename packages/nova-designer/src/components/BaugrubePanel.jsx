// Komplex-Designer tab "Baugrube" (Musterhaus 07.12.2026, user: "Erdreich-Berechnung, Aushub, Lagerung, Baugrube — im Komplex-Designer
// darstellbar, zwischen Gelände und Landschaft"). Shows the building pit computed from the building model: plan with the slope top
// line, pit floor (working space), house and footings; two sections with existing ground, topsoil and rock lines; quantities
// (excavation solid / loose, topsoil stockpile, haulage, backfill, footing concrete) and the warnings of DIN 4124.
//
// In:  the active project's building model (footprintM, geschosse, untergeschosse, massing_layer, gelaende_layer — read only) and the
//      model field `baugrube_layer` (the assumptions of this tab, written ONLY here via useFachlayer, KD-17).
// Out: the panel. Computation: @core/lib/massing/baugrube.js. data-testids baugrube-panel, baugrube-plan, baugrube-schnitt-x,
//      baugrube-schnitt-z, baugrube-mengen, baugrube-ohne-gelaende.
import React, { useEffect, useMemo, useState } from "react";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { loadBimModel, aufBimModelAenderung } from "@core/lib/useBimModelSync";
import { baugrubeAusModell, baugrubeParameter, baugrubeSchnitt, BOESCHUNG_WINKEL } from "@core/lib/massing/baugrube.js";
import { useFachlayer } from "@designer/lib/useFachlayer";

/** Stable empty layer for useFachlayer (assumptions not changed yet = defaults of baugrube.js). */
const LEER = Object.freeze({});
const zahl = (/** @type {number} */ v, d = 1) => (Number.isFinite(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–");
const kote = (/** @type {number} */ v) => (Math.abs(v) < 0.005 ? "±0,00" : `${v > 0 ? "+" : "−"}${zahl(Math.abs(v), 2)}`);

/** Number fields of the assumptions: key, label, unit, step. */
const FELDER = /** @type {const} */ ([
  ["arbeitsraum_m", "Arbeitsraum", "m", 0.05],
  ["mutterboden_m", "Mutterboden", "m", 0.05],
  ["fels_ab_m", "Fels ab (unter Gelände)", "m", 0.1],
  ["auflockerung", "Auflockerungsfaktor", "", 0.05],
  ["aufbau_kg_m", "Fußbodenaufbau Keller", "m", 0.01],
  ["platte_m", "Bodenplatte", "m", 0.01],
  ["schotter_m", "Schotter / Sauberkeitsschicht", "m", 0.01],
  ["streifen_b_m", "Streifenfundament Breite", "m", 0.05],
  ["streifen_h_m", "Streifenfundament Höhe", "m", 0.05],
  ["einzel_a_m", "Einzelfundament Kante", "m", 0.05],
  ["einzel_h_m", "Einzelfundament Höhe", "m", 0.05],
  ["miete_h_m", "Höhe Mutterbodenmiete", "m", 0.1],
  ["terr_pfahl_abstand_m", "Terrasse: Pfahlabstand höchstens", "m", 0.1],
  ["terr_frosttiefe_m", "Terrasse: UK Streifen unter Belag", "m", 0.05],
  ["pfahl_einbindung_m", "Pfahl-Einbindung in gewachsenen Boden", "m", 0.1],
]);

const HINWEIS_TEXT = {
  hang: "Hanglage: geneigtes Gelände ist nach DIN 4124 ein störender Einfluss – Standsicherheit der Böschung nachweisen (Baugrundgutachter).",
  tiefe_ueber_5m: "Böschungshöhe über 5 m: Böschungswinkel ohne Nachweis nach DIN 4124 nicht zulässig.",
  winkel_nur_fels: "Böschung steiler als 60° nur im Fels (DIN 4124: 80°) – die Bodenschicht darüber braucht 45° bzw. 60°.",
  eigen_bindig: "Verfüllung mit eigenem bindigem Boden: schwer verdichtbar, vor der Perimeterdämmung nur nach Freigabe des Gutachters.",
  umriss_box: "Kein rechteckiger Grundriss: gerechnet mit dem umschreibenden Rechteck (Baugrube eher zu groß).",
};

/**
 * One section as SVG: existing ground, pit surface, topsoil and rock lines, basement box, formation level.
 * @param {{punkte: Array<{s: number, gok: number, grube: number}>, b: any, von: number, bis: number, titel: string, testid: string, links: string, rechts: string}} p
 */
function Schnitt({ punkte, b, von, bis, titel, testid, links, rechts }) {
  const { t } = useI18n();
  if (!punkte.length) return null;
  const s0 = punkte[0].s, s1 = punkte[punkte.length - 1].s;
  const yTop = Math.max(0.6, ...punkte.map((q) => q.gok)) + 0.4, yBot = b.sohle_m - 0.9;
  const W = 640, k = W / (s1 - s0), H = (yTop - yBot) * k;
  const X = (/** @type {number} */ s) => (s - s0) * k, Y = (/** @type {number} */ y) => (yTop - y) * k;
  const linie = (/** @type {(q: any) => number} */ f) => punkte.map((q, i) => `${i ? "L" : "M"}${X(q.s).toFixed(1)},${Y(f(q)).toFixed(1)}`).join(" ");
  const aushub = `${linie((q) => q.gok)} ${[...punkte].reverse().map((q) => `L${X(q.s).toFixed(1)},${Y(q.grube).toFixed(1)}`).join(" ")} Z`;
  const p = b.parameter;
  return (
    <figure className="space-y-1" data-testid={testid}>
      <figcaption className="text-xs font-medium text-foreground">{t(titel)}</figcaption>
      <svg viewBox={`-4 -4 ${W + 70} ${H + 8}`} className="w-full rounded border border-border bg-background">
        <path d={aushub} className="fill-warnung" opacity={0.25} />
        <path d={linie((q) => Math.min(q.gok, Math.max(q.grube, q.gok - p.mutterboden_m)))} className="stroke-hinweis" fill="none" strokeDasharray="3 2" strokeWidth={0.8} />
        <path d={linie((q) => Math.max(q.grube, q.gok - p.fels_ab_m))} className="stroke-muted-foreground" fill="none" strokeDasharray="1 3" strokeWidth={0.8} />
        <rect x={X(von)} y={Y(0)} width={X(bis) - X(von)} height={Y(b.ukPlatte_m) - Y(0)} className="fill-muted stroke-foreground" strokeWidth={1.2} />
        <path d={linie((q) => q.grube)} className="stroke-primary" fill="none" strokeWidth={1.2} />
        <path d={linie((q) => q.gok)} className="stroke-foreground" fill="none" strokeWidth={1.4} />
        {[[0, "±0,00 OKFF EG"], [b.ukPlatte_m, `${kote(b.ukPlatte_m)} UK Bodenplatte`], [b.sohle_m, `${kote(b.sohle_m)} ${t("Sohle")}`]].map(([y, txt], i) => (
          <text key={i} x={W + 4} y={Y(/** @type {number} */ (y)) + (i === 2 ? 8 : 0)} fontSize={9} className="fill-muted-foreground">{txt}</text>
        ))}
        <text x={2} y={10} fontSize={9} className="fill-muted-foreground">{t(links)}</text>
        <text x={W - 2} y={10} fontSize={9} textAnchor="end" className="fill-muted-foreground">{t(rechts)}</text>
      </svg>
    </figure>
  );
}

/**
 * @param {{complexData?: any}} props complexData of the Komplex-Designer (buildings, parcel, drawn footprint) — only to place the
 *   sandbox terrain on the site exactly like the BIM studio does (startLageSite)
 */
export default function BaugrubePanel({ complexData = null }) {
  const { t } = useI18n();
  const { project } = useProject();
  const projectId = project?.id ?? null;
  const [modell, setModell] = useState(/** @type {any} */ (null));
  const [roh, setRoh] = useFachlayer(projectId, "baugrube_layer", LEER);
  const p = useMemo(() => baugrubeParameter(roh), [roh]);

  useEffect(() => {
    let weg = false;
    const laden = () => loadBimModel(projectId).then((m) => { if (!weg) setModell(m); }).catch(() => { if (!weg) setModell(null); });
    laden();
    // the model may change in the studio (terrain corners, footprint) while this tab is open
    const ab = aufBimModelAenderung?.((/** @type {any} */ pid) => { if (pid === projectId) laden(); });
    return () => { weg = true; if (typeof ab === "function") ab(); };
  }, [projectId]);

  // the one way from the model to the pit (baugrubeAusModell, also used by "Gelände 3D" and the MCP tool); the assumptions come from
  // this tab's layer state (it may be newer than the loaded model while a save is pending)
  const aus = useMemo(() => baugrubeAusModell({ modell, complexData, parameter: p }), [modell, complexData, p]);
  const { untergeschosse, umriss, terrasse } = aus;
  const ebenen = /** @type {NonNullable<typeof aus.ebenen>} */ (aus.ebenen);
  const b = aus.ergebnis;
  const setze = (/** @type {Record<string, any>} */ patch) => setRoh({ ...(roh || {}), ...patch });

  if (!modell) return <div className="p-4 text-sm text-muted-foreground" data-testid="baugrube-panel">{t("Gebäudemodell wird geladen …")}</div>;
  if (untergeschosse < 1) return <div className="p-4 text-sm text-muted-foreground" data-testid="baugrube-panel">{t("Das Gebäudemodell hat kein Untergeschoss – eine Baugrube entsteht erst mit Keller.")}</div>;
  if (!b) {
    return (
      <div className="space-y-2 p-4 text-sm" data-testid="baugrube-panel">
        <p className="font-medium text-foreground" data-testid="baugrube-ohne-gelaende">{t("Für die Baugrube fehlt das Bestandsgelände.")}</p>
        <p className="text-muted-foreground">{t("Im Gebäudemodell unter Ebenen → „Gelände je Gebäudeecke“ die Bestandshöhen an den Hausecken eintragen (oder ein Gelände im Massing-Sandkasten aufnehmen).")}</p>
      </div>
    );
  }

  const v = b.volumen;
  // plan: model x east → right, z south → down (north up)
  const pts = b.oberkante;
  // the plan also shows the terrace strip footing (its corners may lie outside the slope top line)
  const terrPunkte = terrasse ? terrasse.linien.flatMap((l) => [l.a, l.b]) : [];
  const xs = [...pts, ...terrPunkte].map((q) => q.x), zs = [...pts, ...terrPunkte].map((q) => q.z);
  const X0 = Math.min(...xs) - 2, X1 = Math.max(...xs) + 2, Z0 = Math.min(...zs) - 2, Z1 = Math.max(...zs) + 2;
  const PW = 520, k = PW / (X1 - X0), PH = (Z1 - Z0) * k;
  const PX = (/** @type {number} */ x) => (x - X0) * k, PZ = (/** @type {number} */ z) => (z - Z0) * k;
  const cx = (b.box.x0 + b.box.x1) / 2, cz = (b.box.z0 + b.box.z1) / 2;
  const schnittX = baugrubeSchnitt(/** @type {any} */ (ebenen.bestand), b, "x", cz);
  const schnittZ = baugrubeSchnitt(/** @type {any} */ (ebenen.bestand), b, "z", cx);
  const zeilen = /** @type {Array<[string, number, string, string?]>} */ ([
    ["Baugrube (Aushub ohne Randstreifen)", v.grube, "m³"],
    ["davon Mutterboden inkl. Randstreifen", v.mutterboden, "m³"],
    ["bindiger Boden inkl. Fundamentgräben", v.boden, "m³"],
    ["Fels", v.fels, "m³"],
    ["Aushub gesamt, fest", v.aushub, "m³", "fett"],
    [`Aushub gesamt, lose (× ${zahl(p.auflockerung, 2)})`, v.aushub_lose, "m³", "fett"],
    ["Mutterboden lose → Lager auf der Baustelle", v.mutterboden_lose, "m³"],
    [`Lagerfläche Mutterbodenmiete (h ≤ ${zahl(p.miete_h_m, 2)} m)`, b.miete_flaeche_m2, "m²"],
    ["Verfüllung Arbeitsraum / Böschung", v.verfuellung, "m³"],
    [p.verfuellung === "kies" ? "davon Kies 0/32 anliefern" : "davon eigener Boden", p.verfuellung === "kies" ? v.kies : v.verfuellung, "m³"],
    ["Abfuhr, lose", v.abfuhr_lose, "m³", "fett"],
    ["Beton Fundamente unter der Bodenplatte", v.beton_fundamente, "m³"],
    ["Fläche Baugrube oben", b.flaeche_oben_m2, "m²"],
    ["größte Aushubtiefe", b.tiefe_max_m, "m"],
    ...(terrasse ? /** @type {Array<[string, number, string, string?]>} */ ([
      ["Terrasse: Streifenfundament auf Rammpfählen", terrasse.streifen_m, "m"],
      ["Terrasse: Rammpfähle", terrasse.anzahl, "Stk"],
      ["Terrasse: Pfahllängen gesamt", terrasse.pfahl_laenge_summe_m, "m", "fett"],
    ]) : []),
  ]);

  return (
    <div className="space-y-4 p-2" data-testid="baugrube-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">{t("Baugrube")}</h2>
        <p className="text-xs text-muted-foreground">
          {t("Sohle")} {kote(b.sohle_m)} · UK {t("Bodenplatte")} {kote(b.ukPlatte_m)} · {t("Gelände Bestand aus")} {t(ebenen.quelleBestand === "ecken" ? "Höhen je Gebäudeecke" : ebenen.quelleBestand === "aufnahme" ? "Geländeaufnahme" : "Höhenmodell")}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <figure className="space-y-1" data-testid="baugrube-plan">
          <figcaption className="text-xs font-medium text-foreground">{t("Grundriss Baugrube")} · {t("Norden oben")}</figcaption>
          <svg viewBox={`0 0 ${PW} ${PH}`} className="w-full rounded border border-border bg-background">
            <polygon points={pts.map((q) => `${PX(q.x).toFixed(1)},${PZ(q.z).toFixed(1)}`).join(" ")} className="fill-warnung stroke-foreground" fillOpacity={0.2} strokeWidth={1.2} />
            <rect x={PX(b.sohle.x0)} y={PZ(b.sohle.z0)} width={(b.sohle.x1 - b.sohle.x0) * k} height={(b.sohle.z1 - b.sohle.z0) * k} className="stroke-primary" fill="none" strokeDasharray="4 3" />
            <polygon points={umriss.map((q) => `${PX(Number(q.x)).toFixed(1)},${PZ(Number(q.z)).toFixed(1)}`).join(" ")} className="fill-muted stroke-foreground" strokeWidth={1.6} />
            <rect x={PX(b.box.x0 + 0.2) - (p.streifen_b_m * k) / 2} y={PZ(b.box.z0 + 0.2) - (p.streifen_b_m * k) / 2}
              width={(b.box.x1 - b.box.x0 - 0.4 + p.streifen_b_m) * k} height={(b.box.z1 - b.box.z0 - 0.4 + p.streifen_b_m) * k}
              className="stroke-muted-foreground" fill="none" strokeWidth={p.streifen_b_m * k} strokeOpacity={0.35} />
            {terrasse?.linien.map((l, i) => (
              <line key={`tl${i}`} x1={PX(l.a.x)} y1={PZ(l.a.z)} x2={PX(l.b.x)} y2={PZ(l.b.z)} className="stroke-muted-foreground" strokeWidth={Math.max(2, 0.4 * k)} strokeOpacity={0.6} />
            ))}
            {terrasse?.pfaehle.map((q, i) => (
              <circle key={`tp${i}`} cx={PX(q.x)} cy={PZ(q.z)} r={3} className={q.ueber_baugrube ? "fill-destructive" : "fill-foreground"} data-testid="baugrube-terrassen-pfahl" />
            ))}
            {b.fundamente.pads.map((q, i) => (
              <rect key={i} x={PX(q.x) - (p.einzel_a_m * k) / 2} y={PZ(q.z) - (p.einzel_a_m * k) / 2} width={p.einzel_a_m * k} height={p.einzel_a_m * k} className="fill-muted-foreground" opacity={0.6} />
            ))}
            <line x1={PX(b.sohle.x0 - 3)} y1={PZ(cz)} x2={PX(b.sohle.x1 + 3)} y2={PZ(cz)} className="stroke-destructive" strokeDasharray="6 3 1 3" />
            <line x1={PX(cx)} y1={PZ(b.sohle.z0 - 3)} x2={PX(cx)} y2={PZ(b.sohle.z1 + 3)} className="stroke-destructive" strokeDasharray="6 3 1 3" />
            <text x={PX(b.sohle.x0 - 2.6)} y={PZ(cz) - 4} fontSize={11} className="fill-destructive">1</text>
            <text x={PX(cx) + 4} y={PZ(b.sohle.z0 - 2.4)} fontSize={11} className="fill-destructive">2</text>
            <line x1={8} y1={PH - 10} x2={8 + 5 * k} y2={PH - 10} className="stroke-foreground" strokeWidth={2} />
            <text x={8 + 5 * k + 4} y={PH - 7} fontSize={9} className="fill-muted-foreground">5 m</text>
          </svg>
          <p className="text-xs text-muted-foreground">{t("Gefüllt: Baugrube bis Böschungsoberkante · gestrichelt: Sohle mit Arbeitsraum · grau: Haus, Streifen- und Einzelfundamente.")}</p>
          <p className="text-xs text-muted-foreground" data-testid="baugrube-terrasse-hinweis">
            {terrasse
              ? t("Terrasse: Streifenfundament an den freien Außenkanten auf Rammpfählen (Punkte; rot = über der Baugrube, Pfahl durch die Verfüllung bis in den gewachsenen Boden).")
              : t("Keine Terrasse im Modell – Terrassenflächen kommen aus dem Exposé-Umfeld (Fläche „Terrasse“).")}
          </p>
        </figure>

        <div className="space-y-3">
          <Schnitt punkte={schnittX} b={b} von={b.box.x0} bis={b.box.x1} titel="Schnitt 1 (West – Ost)" testid="baugrube-schnitt-x" links="West" rechts="Ost" />
          <Schnitt punkte={schnittZ} b={b} von={b.box.z0} bis={b.box.z1} titel="Schnitt 2 (Nord – Süd)" testid="baugrube-schnitt-z" links="Nord" rechts="Süd" />
          <p className="text-xs text-muted-foreground">{t("Linien: Gelände Bestand (dick), Baugrube (blau), Unterkante Mutterboden (gestrichelt), Fels (gepunktet).")}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <table className="w-full text-sm" data-testid="baugrube-mengen">
          <tbody>
            {zeilen.map(([txt, wert, einheit, fett]) => (
              <tr key={txt} className="border-b border-border">
                <td className={`py-1 pr-2 ${fett ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{t(txt)}</td>
                <td className={`py-1 text-right tabular-nums ${fett ? "font-semibold" : ""}`}>{zahl(wert, einheit === "m" ? 2 : einheit === "Stk" ? 0 : 1)} {einheit}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              <span>{t("Böschungswinkel (DIN 4124)")}</span>
              <select className="h-8 w-full rounded border border-input bg-background px-2 text-sm text-foreground" value={p.boeschung_grad}
                onChange={(e) => setze({ boeschung_grad: Number(e.target.value) })}>
                {BOESCHUNG_WINKEL.map((w) => <option key={w} value={w}>{w}° {t(w === 45 ? "– weich bindig / nichtbindig" : w === 60 ? "– steif bindig" : "– Fels")}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              <span>{t("Verfüllung")}</span>
              <select className="h-8 w-full rounded border border-input bg-background px-2 text-sm text-foreground" value={p.verfuellung}
                onChange={(e) => setze({ verfuellung: e.target.value })}>
                <option value="kies">{t("Kies 0/32 (Boden wird abgefahren)")}</option>
                <option value="eigen">{t("eigener Boden (nach Freigabe Gutachter)")}</option>
              </select>
            </label>
            {FELDER.map(([key, label, einheit, schritt]) => (
              <label key={key} className="space-y-1 text-xs text-muted-foreground">
                <span>{t(label)}{einheit ? ` (${einheit})` : ""}</span>
                <input type="number" step={schritt} min={0} className="h-8 w-full rounded border border-input bg-background px-2 text-sm text-foreground"
                  value={/** @type {any} */ (p)[key]} onChange={(e) => setze({ [key]: Number(e.target.value) })} />
              </label>
            ))}
          </div>
          {b.hinweise.length > 0 && (
            <ul className="space-y-1 rounded border border-border p-2 text-xs text-warnung">
              {b.hinweise.map((h) => <li key={h}>{t(/** @type {any} */ (HINWEIS_TEXT)[h] || h)}</li>)}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{t("Annahmen ohne Bodengutachten: Schichtgrenzen, Böschungswinkel und Fundamente bestätigen Baugrundgutachter und Tragwerksplaner.")}</p>
        </div>
      </div>
    </div>
  );
}
