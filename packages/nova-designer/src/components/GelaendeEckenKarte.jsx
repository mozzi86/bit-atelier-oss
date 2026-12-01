// Panel card "Gelände je Gebäudeecke" of the BIM studio (W-1118-23, rest of 108-10): type the existing and the new ground at every
// footprint corner (m relative to ±0,00) without the Massing sandbox, and read what follows from it — the visible plinth per side and the
// outside stair in front of the entrance. The heights go into the one terrain core (gelaendeEcken.js → gelaendeEbenen.js), so section,
// elevations, checks, 3D, IFC and the exposé follow; this card only edits the stored points (model field `gelaende_layer`).
//
// In: corner rows (gelaendeEcken.eckZeilen), sources of both layers, plinth rows (gelaendeSockel.sockelJeSeite), stair need
// (aussentreppeBedarf), a setter for one corner value. Out: calls onSetzen({x, z}, "bestand"|"neu", wert|null).
import { useState } from "react";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_EFH_108 } from "@core/lib/i18nTeile/efh-108.js"; // lazy part of phase 108 (entry chunk budget)

englischErgaenzen(EN_EFH_108);

const zahl = (/** @type {number|null|undefined} */ v) => (v == null || !Number.isFinite(v) ? "" : v.toFixed(2).replace(".", ","));

/**
 * One input of a corner height: commits on Enter / leaving the field; empty clears the stored value.
 * @param {{wert: number|null, platzhalter: number|null, gesperrt: boolean, onFertig: (v: number|null) => void, label: string, testid: string}} p
 */
function HoehenFeld({ wert, platzhalter, gesperrt, onFertig, label, testid }) {
  const [text, setText] = useState(/** @type {string|null} */ (null));
  const zeigen = text ?? zahl(wert);
  const fertig = () => {
    if (text == null) return;
    const roh = text.trim().replace(",", ".").replace("±", "");
    setText(null);
    if (roh === "") { if (wert != null) onFertig(null); return; }
    const v = Number(roh);
    if (Number.isFinite(v) && v !== wert) onFertig(v);
  };
  return (
    <input type="text" inputMode="decimal" value={zeigen} placeholder={zahl(platzhalter)} disabled={gesperrt} aria-label={label} data-testid={testid}
      onChange={(e) => setText(e.target.value)} onBlur={fertig} onKeyDown={(e) => { if (e.key === "Enter") fertig(); if (e.key === "Escape") setText(null); }}
      className={`w-[52px] rounded border border-border px-1 py-0.5 text-right text-[11px] ${wert != null ? "text-foreground" : "text-muted-foreground"} disabled:bg-muted/40`} />
  );
}

/**
 * @param {{zeilen: ReturnType<typeof import("@core/lib/massing/gelaendeEcken.js").eckZeilen>,
 *   quelleBestand: string|null, quelleNeu: string|null,
 *   sockel: ReturnType<typeof import("@core/lib/massing/gelaendeSockel.js").sockelJeSeite>,
 *   treppe: import("@core/lib/massing/gelaendeSockel.js").TreppenBedarf|null,
 *   fehler?: string, onSetzen: (p: {x: number, z: number}, art: "bestand"|"neu", wert: number|null) => void}} props
 */
export default function GelaendeEckenKarte({ zeilen, quelleBestand, quelleNeu, sockel, treppe, fehler = "", onSetzen }) {
  const { t } = useI18n();
  if (!zeilen.length) return null;
  // the sandbox raster of a layer is its detailed model and governs (gelaendeEbenen.js): its values are shown, typed ones would be ignored
  const bestandGesperrt = quelleBestand === "aufnahme", neuGesperrt = quelleNeu === "sandkasten";
  const sockelSichtbar = sockel.filter((s) => s.sockel_max_m > 0.05);
  const verschuettet = sockel.filter((s) => s.ueberOkff_m > 0);
  return (
    <div className="px-2 py-2 border-t text-[11px] space-y-1" data-testid="gelaende-ecken">
      <div className="font-semibold text-foreground" title={t("Geländehöhe je Gebäudeecke in m bezogen auf ±0,00 (Erdgeschoss). Zwischen den Ecken wird geradlinig interpoliert; Schnitt, Ansichten, Prüfungen, 3D und IFC folgen.")}>
        {t("Gelände je Gebäudeecke")}
      </div>
      <table className="w-full">
        <thead>
          <tr className="text-muted-foreground"><th className="text-left font-normal">{t("Ecke")}</th><th className="font-normal">{t("Bestand")}</th><th className="font-normal">{t("Neu")}</th></tr>
        </thead>
        <tbody>
          {zeilen.map((z) => (
            <tr key={z.i} data-testid="gelaende-ecke" data-ecke={z.i}>
              <td className="text-muted-foreground" title={`x ${zahl(z.x)} m · z ${zahl(z.z)} m`}>{z.i + 1} {z.himmel}</td>
              <td className="text-right"><HoehenFeld wert={bestandGesperrt ? z.bestand.wirksam : z.bestand.eigen} platzhalter={z.bestand.wirksam} gesperrt={bestandGesperrt}
                label={`${t("Gelände Bestand")} ${z.i + 1}`} testid={`gelaende-ecke-bestand-${z.i}`} onFertig={(v) => onSetzen(z, "bestand", v)} /></td>
              <td className="text-right"><HoehenFeld wert={neuGesperrt ? z.neu.wirksam : z.neu.eigen} platzhalter={z.neu.wirksam} gesperrt={neuGesperrt}
                label={`${t("Gelände neu")} ${z.i + 1}`} testid={`gelaende-ecke-neu-${z.i}`} onFertig={(v) => onSetzen(z, "neu", v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {(bestandGesperrt || neuGesperrt) && <div className="text-muted-foreground">{t("Ebene aus dem Massing-Sandkasten — dort ändern.")}</div>}
      {fehler && <div className="text-warnung" role="alert">{fehler}</div>}
      {sockelSichtbar.length > 0 && (
        <div data-testid="gelaende-sockel" title={t("Sichtbarer Kellersockel: Wand zwischen Gelände und ±0,00, 10 cm vor der Außenwand gelesen.")}>
          {t("Kellersockel sichtbar")}: {sockelSichtbar.map((s) => `${s.himmel} ${s.sockel_min_m === s.sockel_max_m ? zahl(s.sockel_max_m) : `${zahl(s.sockel_min_m)}–${zahl(s.sockel_max_m)}`} m`).join(" · ")}
        </div>
      )}
      {verschuettet.length > 0 && (
        <div className="text-warnung" data-testid="gelaende-ueber-okff" title={t("Gelände über ±0,00 an der Außenwand: Abdichtung und Sockelhöhe prüfen (Spritzwasser mind. 15 cm über Gelände) — Hinweis, keine Sperre.")}>
          {t("Gelände über ±0,00")}: {verschuettet.map((s) => `${s.himmel} +${zahl(s.ueberOkff_m)} m`).join(" · ")}
        </div>
      )}
      {treppe && (treppe.noetig ? (
        <div data-testid="gelaende-treppe" data-stufen={treppe.stufen} title={t("Außentreppe vor dem Eingang: Podest 1,50 m, Steigung höchstens 15 cm, Auftritt 30 cm (Annahme wie im Exposé-Bild); folgt dem maßgebenden Gelände.")}>
          {t("Außentreppe am Eingang: {{n}} Steigungen à {{s}} cm, Podest {{p}} m, Lauf {{l}} m")
            .replace("{{n}}", String(treppe.stufen)).replace("{{s}}", (treppe.steigung_m * 100).toFixed(1).replace(".", ","))
            .replace("{{p}}", zahl(treppe.podest_tiefe_m)).replace("{{l}}", zahl(treppe.lauf_m))}
        </div>
      ) : (
        <div className={treppe.ueberSchwelle_m > 0 ? "text-warnung" : "text-muted-foreground"} data-testid="gelaende-treppe" data-stufen="0">
          {treppe.ueberSchwelle_m > 0 ? t("Eingang: Gelände {{h}} m über der Schwelle — Abgrabung oder Gegengefälle nötig").replace("{{h}}", zahl(treppe.ueberSchwelle_m)) : t("Eingang ebenerdig — keine Außentreppe")}
        </div>
      ))}
    </div>
  );
}
