// MoebelSymbolBild — the plan symbol of a furniture type as SVG (plan 115-11, D-115-46).
//
// Two renderers of lib/moebelSymbol.js, nothing else:
//   MoebelSymbolBild   — a small stand-alone picture for the catalogue tile (preview of the object, D-115-46
//                        "man sieht keine Vorschau der Objekte"); decorative (aria-hidden), the tile's text names the type.
//   MoebelSymbolLinien — the symbol of a PLACED piece inside the furnishing plan (MoebelSchicht), as polylines in plan
//                        coordinates through the overlay transformers of BimPlan2D.
// Lines: fine, sanitary objects in blue (D-115-22); the stroke keeps its screen width (vector-effect).
//
// In:  catalogue type / placed item. Out: SVG. No state, no listeners.

import React from "react";
import { moebelSymbol, symbolLinien, MOEBEL_STRICHFARBE } from "@designer/lib/moebelSymbol";
import { moebelById, moebelMasse } from "@designer/lib/moebel";

/** Screen stroke width in px per line kind (outline stronger than the inner detail). */
const STRICH_PX = { kontur: 1.1, fein: 0.6, gestrichelt: 0.6 };

/**
 * Catalogue preview of a type: its plan symbol fitted into a square of `groesse` px.
 * @param {{typ: any, groesse?: number}} props typ = catalogue type ({id, b, t, kategorie}); groesse in px
 * @returns {import("react").JSX.Element|null} null when the type has no footprint
 */
export default function MoebelSymbolBild({ typ, groesse = 30 }) {
  const s = moebelSymbol(typ);
  if (!s) return null;
  const rand = Math.max(s.b, s.t) * 0.06; // 6 % margin so the outline is not cut
  const { linien, texte } = symbolLinien(s);
  const farbe = MOEBEL_STRICHFARBE[s.farbe];
  return (
    <svg
      width={groesse} height={groesse} aria-hidden="true" focusable="false" data-moebel-symbol={typ?.id || ""}
      viewBox={`${-s.b / 2 - rand} ${-s.t / 2 - rand} ${s.b + 2 * rand} ${s.t + 2 * rand}`}
      preserveAspectRatio="xMidYMid meet" className="shrink-0"
    >
      {linien.map((l, i) => (
        <polyline
          key={i} points={l.punkte.map((p) => p.join(",")).join(" ") + (l.zu && l.punkte.length ? ` ${l.punkte[0].join(",")}` : "")}
          fill="none" stroke={farbe} strokeWidth={STRICH_PX[l.strich] || 0.6} vectorEffect="non-scaling-stroke"
          strokeDasharray={l.strich === "gestrichelt" ? "3 2" : undefined}
        />
      ))}
      {texte.map((tx, i) => (
        <text key={`t${i}`} x={tx.x} y={tx.y} fontSize={tx.h} textAnchor="middle" dominantBaseline="central" fill={farbe}>{tx.text}</text>
      ))}
    </svg>
  );
}

/**
 * Symbol lines of a placed piece in the furnishing plan (overlay of BimPlan2D). Not pickable — the body rect below
 * keeps the pointer handling.
 * @param {object} p
 * @param {{typ: string, x: number, y: number, rot?: number}} p.item placed piece (centre in METRES, zone coordinates)
 * @param {(x: number) => number} p.X metres → SVG units
 * @param {(z: number) => number} p.Z metres → SVG units (y axis)
 * @param {number} p.SCALE SVG units per metre (letter height of abbreviations)
 * @returns {import("react").JSX.Element|null} null for types without an own symbol (outline + name stay as before)
 */
export function MoebelSymbolLinien({ item, X, Z, SCALE }) {
  // Musterhaus item 9: the symbol is drawn at the piece's own size (the forms take width and depth as parameters)
  const typ = moebelById(item?.typ), mass = typ ? moebelMasse(item, typ) : null;
  const s = moebelSymbol(typ && mass?.eigen ? { ...typ, b: mass.b, t: mass.t } : item?.typ);
  if (!s || s.generisch) return null;
  const { linien, texte } = symbolLinien(s, { x: item.x, y: item.y, rot: item.rot || 0 });
  const farbe = MOEBEL_STRICHFARBE[s.farbe];
  return (
    <g pointerEvents="none" data-moebel-symbol={item.typ}>
      {linien.map((l, i) => (
        <polyline
          key={i} points={l.punkte.map(([x, y]) => `${X(x)},${Z(y)}`).join(" ") + (l.zu && l.punkte.length ? ` ${X(l.punkte[0][0])},${Z(l.punkte[0][1])}` : "")}
          fill="none" stroke={farbe} strokeWidth={STRICH_PX[l.strich] || 0.6} vectorEffect="non-scaling-stroke"
          strokeDasharray={l.strich === "gestrichelt" ? "3 2" : undefined}
        />
      ))}
      {texte.map((tx, i) => (
        <text key={`t${i}`} x={X(tx.x)} y={Z(tx.y)} fontSize={tx.h * SCALE} textAnchor="middle" dominantBaseline="central" fill={farbe}>{tx.text}</text>
      ))}
    </g>
  );
}
