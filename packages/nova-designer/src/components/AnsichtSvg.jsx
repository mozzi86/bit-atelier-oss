// Screen picture of a sheet graphic (W-1118-23: the elevations of ansichtGrafik.js). Draws the SAME primitive list the vector PDF draws
// (vektorPlan.blattZeichnen), so screen and sheet cannot differ: polygons {pts, fill, stroke, breite_mm, dash, offen, deckkraft} and
// texts {x, z, text, groesse_mm, ausrichtung, drehung_grad}, coordinates in metres with z pointing down.
//
// In: graphic {elemente, bbox}, scale denominator (line and text sizes as on paper), height in px. Out: an <svg> that fills its width.

/**
 * @param {{grafik: {elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}|null}|null, massstab?: number, hoehe?: number, testid?: string, leerText?: string}} props
 *   massstab: denominator; a line of breite_mm mm on paper is drawn breite_mm · massstab / 1000 m wide (at least a hairline on screen)
 */
export default function AnsichtSvg({ grafik, massstab = 100, hoehe = 460, testid = "ansicht-svg", leerText = "" }) {
  if (!grafik?.bbox) return <div className="p-4 text-xs text-muted-foreground" data-testid={testid}>{leerText}</div>;
  const k = massstab / 1000; // metres per mm on paper
  const { x0, z0, x1, z1 } = grafik.bbox;
  const rand = 4 * k;
  const vb = `${x0 - rand} ${z0 - rand} ${x1 - x0 + 2 * rand} ${z1 - z0 + 2 * rand}`;
  return (
    <svg viewBox={vb} preserveAspectRatio="xMidYMid meet" className="w-full bg-white" style={{ height: hoehe }} data-testid={testid} role="img">
      {grafik.elemente.map((e, i) => {
        if (e.art === "poly") {
          const d = e.pts.map((/** @type {{x: number, z: number}} */ p, /** @type {number} */ j) => `${j ? "L" : "M"}${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(" ") + (e.offen ? "" : " Z");
          const keinStrich = !e.stroke || e.stroke === "none" || !(e.breite_mm > 0);
          return (
            <path key={i} d={d} fill={e.fill && !e.offen ? e.fill : "none"} fillOpacity={e.deckkraft ?? 1}
              stroke={keinStrich ? "none" : e.stroke} strokeWidth={keinStrich ? 0 : Math.max(e.breite_mm * k, 0.25 * k)}
              strokeDasharray={e.dash ? e.dash.split(/\s+/).map((/** @type {string} */ v) => Number(v) * k).join(" ") : undefined}
              strokeLinejoin="round" data-ebene={e.ebene} />
          );
        }
        const groesse = e.groesse_mm * k;
        // the PDF puts the baseline a third of the font size below the anchor (vektorPlan.blattZeichnen); the same here
        const anker = e.ausrichtung === "links" ? "start" : e.ausrichtung === "rechts" ? "end" : "middle";
        return (
          <text key={i} x={e.x} y={e.z + groesse / 3} fontSize={groesse} textAnchor={anker} fill={e.farbe || "#334155"}
            transform={e.drehung_grad ? `rotate(${e.drehung_grad} ${e.x} ${e.z})` : undefined} data-ebene={e.ebene}>{e.text}</text>
        );
      })}
    </svg>
  );
}
