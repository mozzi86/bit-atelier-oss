// bauteilBlatt.js — draws a component sheet of the tab "Bauteilzeichnungen": the component of bauteilZeichnung.js in three views —
// isometry (no scale), plan and front elevation (true scale 1:n, the same n for both) — with dimension chains, the spec text and the
// price table, laid out on an A4 or A3 landscape sheet. The result is a flat list of paper primitives in MILLIMETRES (y down), so the
// screen preview (SVG, BauteilZeichnungen.jsx) and the PDF (pdf-lib, @designer/lib/bauteilBlattPdf.js) draw exactly the same sheet.
//
// Projection of the isometry: the one of the client sheets (druck/isoSkizze.js iso()): P(x,y,z) = ((x−y)·cos30,
// (x+y)·sin30 − z), screen y down. Visible faces are the top, the front (+y) and the right side (+x).
// Painter's order: boxes are sorted by separating planes (a box that lies completely behind / left / below another is drawn first),
// which is exact for boxes that do not intersect; overlapping boxes fall back to the order of their centres.
// Line weights after DIN ISO 128-20 / DIN 1356-1 (line group 0.5): cut edges 0,5 mm, visible edges 0,35 mm, thin lines 0,18 mm on A4;
// A3 scales sizes by √2 (the sheet is a picture of the same drawing, not a second plan).
//
// In:  a sheet (Blatt), options {format, projekt, datum, lvPositionen}. Out: BLATT_FORMATE, MASSSTAEBE, isoReihenfolge(), ansichten(),
//      vergleichLayout() (A/B comparison sheet, 17.12.2026),
//      blattLayout(), textBreite(), wrapText(). Pure — no DOM.

import { iso } from "../druck/isoSkizze.js";
import { koerper, beschreibung, hinweise, preis, massText, euroText, UST_SATZ, ART_TITEL } from "./bauteilZeichnung.js";

/** Sheet sizes, landscape, millimetres. */
export const BLATT_FORMATE = Object.freeze({ A4: Object.freeze({ breite: 297, hoehe: 210 }), A3: Object.freeze({ breite: 420, hoehe: 297 }) });

/** Scale denominators tried for plan and elevation, largest drawing first (1:5 … 1:1000). */
export const MASSSTAEBE = Object.freeze([5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]);

/** @typedef {import("./bauteilZeichnung.js").Box} Box */
/** @typedef {import("./bauteilZeichnung.js").Koerper} Koerper */
/** @typedef {"dick"|"mittel"|"duenn"} Breite */
/** @typedef {"strich"|"strichpunkt"|"punkt"} Strich */
/**
 * A primitive of a view in view metres (u right, v down) or — after the layout — of the sheet in millimetres.
 * @typedef {{t: "poly", pts: number[][], ton: number|null, papier?: boolean, breite: Breite|number, strich?: Strich|number[]}
 *   | {t: "linie", a: number[], b: number[], breite: Breite|number, strich?: Strich|number[]}
 *   | {t: "text", p: number[], text: string, anker?: "start"|"middle"|"end", klein?: boolean, warn?: boolean, groesse?: number, fett?: boolean,
 *      papier?: boolean, grau?: boolean, winkel?: number}} Prim   winkel = rotation in degrees (SVG sense, −90 = reading upwards)
 */

const EPS = 1e-6;
const P = (/** @type {number[]} */ q) => iso(q[0], q[1], q[2], 1);

/**
 * Painter's order of isometric boxes (indices): box A is drawn before B when A lies completely behind B on one axis (x, y or z —
 * the viewer looks from +x, +y, +z) and B not behind A on any axis. Kahn's algorithm, ties in list order; boxes caught in a cycle
 * (intersecting boxes) follow by the sum of their centre coordinates.
 * @param {Box[]} boxen
 * @returns {number[]} indices in drawing order
 */
export function isoReihenfolge(boxen) {
  const n = boxen.length;
  const hinter = (/** @type {Box} */ a, /** @type {Box} */ b) => a.x1 <= b.x0 + EPS || a.y1 <= b.y0 + EPS || a.z1 <= b.z0 + EPS;
  /** @type {number[][]} */
  const nach = Array.from({ length: n }, () => []);
  const grad = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i !== j && hinter(boxen[i], boxen[j]) && !hinter(boxen[j], boxen[i])) { nach[i].push(j); grad[j]++; }
  }
  const out = [];
  const bereit = [];
  for (let i = 0; i < n; i++) if (!grad[i]) bereit.push(i);
  while (bereit.length) {
    bereit.sort((a, b) => a - b);
    const i = /** @type {number} */ (bereit.shift());
    out.push(i);
    for (const j of nach[i]) if (--grad[j] === 0) bereit.push(j);
  }
  if (out.length < n) {
    const mitte = (/** @type {Box} */ b) => b.x0 + b.x1 + b.y0 + b.y1 + b.z0 + b.z1;
    const rest = [];
    for (let i = 0; i < n; i++) if (!out.includes(i)) rest.push(i);
    rest.sort((a, b) => mitte(boxen[a]) - mitte(boxen[b]));
    out.push(...rest);
  }
  return out;
}

/** Face shades of a box: explicit toene, else derived from ton (top lighter, side darker). @param {Box} b */
function toeneVon(b) {
  const t = typeof b.ton === "number" ? b.ton : 0.12;
  return { oben: b.toene?.oben ?? t * 0.5, vorn: b.toene?.vorn ?? t, seite: b.toene?.seite ?? Math.min(0.9, t * 1.6 + 0.04) };
}
const kanteVon = (/** @type {Box} */ b) => /** @type {Breite} */ (b.rolle === "figur" || b.rolle === "wand" ? "duenn" : "mittel");

/**
 * @typedef {object} Ansicht
 * @property {Prim[]} prims          view metres
 * @property {{u0: number, v0: number, u1: number, v1: number}} bbox geometry only (without dimensions and texts)
 * @property {any[]} masse           2D: Mass2 with v already in view orientation; iso: Mass3
 * @property {"iso"|"2d"} art
 * @property {string} titel
 */

/** @param {Prim[]} prims @returns {{u0: number, v0: number, u1: number, v1: number}} */
function rahmen(prims) {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const p of prims) {
    const pts = p.t === "poly" ? p.pts : p.t === "linie" ? [p.a, p.b] : [];
    for (const [u, v] of pts) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  }
  if (!Number.isFinite(u0)) return { u0: 0, v0: 0, u1: 1, v1: 1 };
  return { u0, v0, u1, v1 };
}

/**
 * The three views of a component in view metres: isometry (u, v down), plan (u = x, v = y) and front elevation (u = x, v = −z).
 * @param {Koerper} k
 * @returns {{iso: Ansicht, grundriss: Ansicht, ansicht: Ansicht}}
 */
export function ansichten(k) {
  // --- isometry ---
  /** @type {Prim[]} */
  const ip = [];
  for (const f of k.flaechen.filter((f) => !f.in || f.in.includes("iso"))) {
    ip.push({ t: "poly", pts: f.pts.map(P), ton: f.ton, papier: true, breite: "duenn", strich: f.strich ? "strich" : undefined });
  }
  for (const l of k.linien3d.filter((l) => !l.oben)) ip.push({ t: "linie", a: P(l.a), b: P(l.b), breite: l.breite || "duenn", strich: l.strich });
  const iboxen = k.boxen.filter((b) => b.nur !== "2d");
  for (const i of isoReihenfolge(iboxen)) {
    const b = iboxen[i], t = toeneVon(b), kante = kanteVon(b);
    const q = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => P([x, y, z]);
    ip.push({ t: "poly", pts: [q(b.x0, b.y0, b.z1), q(b.x1, b.y0, b.z1), q(b.x1, b.y1, b.z1), q(b.x0, b.y1, b.z1)], ton: t.oben, papier: true, breite: kante });
    ip.push({ t: "poly", pts: [q(b.x0, b.y1, b.z0), q(b.x1, b.y1, b.z0), q(b.x1, b.y1, b.z1), q(b.x0, b.y1, b.z1)], ton: t.vorn, papier: true, breite: kante });
    ip.push({ t: "poly", pts: [q(b.x1, b.y0, b.z0), q(b.x1, b.y1, b.z0), q(b.x1, b.y1, b.z1), q(b.x1, b.y0, b.z1)], ton: t.seite, papier: true, breite: kante });
    for (const d of b.details || []) ip.push({ t: "linie", a: P(d.a), b: P(d.b), breite: "duenn", strich: d.strich ? "strich" : undefined });
  }
  for (const l of k.linien3d.filter((l) => l.oben)) ip.push({ t: "linie", a: P(l.a), b: P(l.b), breite: l.breite || "duenn", strich: l.strich });
  const isoRahmen = rahmen(ip);
  for (const tx of k.texte3d) ip.push({ t: "text", p: P(tx.p), text: tx.text, anker: tx.anker, klein: tx.klein, warn: tx.warn });

  // --- plan: cut at k.grundriss.schnitt; below thin, cut bold and darker, above dashed ---
  /** @type {Prim[]} */
  const gp = [];
  const S = k.grundriss.schnitt;
  const zboxen = k.boxen.filter((b) => b.nur !== "iso");
  const rechteck = (/** @type {Box} */ b) => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
  for (const f of k.flaechen.filter((f) => f.in?.includes("grundriss"))) gp.push({ t: "poly", pts: f.pts.map((q) => [q[0], q[1]]), ton: f.ton, papier: true, breite: "duenn" });
  const unten = zboxen.filter((b) => b.rolle !== "figur" && b.z1 <= S + EPS).sort((a, b) => a.z1 - b.z1);
  for (const b of unten) {
    gp.push({ t: "poly", pts: rechteck(b), ton: toeneVon(b).oben, papier: true, breite: "duenn" });
    for (const d of b.details || []) if (Math.abs(d.a[2] - b.z1) < EPS && Math.abs(d.b[2] - b.z1) < EPS) gp.push({ t: "linie", a: [d.a[0], d.a[1]], b: [d.b[0], d.b[1]], breite: "duenn" });
  }
  for (const b of zboxen.filter((b) => b.rolle === "figur")) gp.push({ t: "poly", pts: rechteck(b), ton: null, breite: "duenn", strich: "punkt" });
  for (const b of zboxen.filter((b) => b.rolle !== "figur" && b.z0 < S - EPS && b.z1 > S + EPS)) {
    gp.push({ t: "poly", pts: rechteck(b), ton: b.rolle === "wand" ? 0.3 : Math.min(0.7, 0.22 + toeneVon(b).vorn), papier: true, breite: "dick" });
  }
  for (const b of zboxen.filter((b) => b.rolle !== "figur" && b.z0 >= S - EPS)) gp.push({ t: "poly", pts: rechteck(b), ton: null, breite: "duenn", strich: "strich" });
  for (const l of k.grundriss.linien) gp.push({ t: "linie", a: l.a, b: l.b, breite: l.breite || "duenn", strich: l.strich });
  const gRahmen = rahmen(gp);
  for (const tx of k.grundriss.texte) gp.push({ t: "text", p: tx.p, text: tx.text, anker: tx.anker, klein: tx.klein, warn: tx.warn });

  // --- front elevation (from +y): back to front by y; doors and joints on the front faces ---
  /** @type {Prim[]} */
  const ap = [];
  const vorne = [...zboxen].sort((a, b) => a.y1 - b.y1 || a.y0 - b.y0);
  for (const b of vorne) {
    const figur = b.rolle === "figur";
    ap.push({ t: "poly", pts: [[b.x0, -b.z0], [b.x1, -b.z0], [b.x1, -b.z1], [b.x0, -b.z1]], ton: figur ? null : toeneVon(b).vorn, papier: !figur,
      breite: figur ? "duenn" : kanteVon(b), strich: figur ? "punkt" : undefined });
    for (const d of b.details || []) {
      if (Math.abs(d.a[1] - b.y1) < 0.06 && Math.abs(d.b[1] - b.y1) < 0.06) ap.push({ t: "linie", a: [d.a[0], -d.a[2]], b: [d.b[0], -d.b[2]], breite: "duenn" });
    }
  }
  for (const l of k.ansicht.linien) ap.push({ t: "linie", a: [l.a[0], -l.a[1]], b: [l.b[0], -l.b[1]], breite: l.breite || "duenn", strich: l.strich });
  // ground line
  const ar0 = rahmen(ap);
  ap.push({ t: "linie", a: [ar0.u0 - 0.3, 0], b: [ar0.u1 + 0.3, 0], breite: "dick" });
  const aRahmen = rahmen(ap);
  for (const tx of k.ansicht.texte) ap.push({ t: "text", p: [tx.p[0], -tx.p[1]], text: tx.text, anker: tx.anker || "middle", klein: tx.klein, warn: tx.warn });
  const amasse = k.ansicht.masse.map((m) => ({ ...m, a: [m.a[0], -m.a[1]], b: [m.b[0], -m.b[1]] }));

  return {
    iso: { prims: ip, bbox: isoRahmen, masse: k.iso.masse, art: "iso", titel: k.iso.titel },
    grundriss: { prims: gp, bbox: gRahmen, masse: k.grundriss.masse, art: "2d", titel: k.grundriss.titel || "Grundriss" },
    ansicht: { prims: ap, bbox: aRahmen, masse: amasse, art: "2d", titel: k.ansicht.titel || "Ansicht von vorn" },
  };
}

// ------------------------------------------------------------------------------------------------------------------------------
// Sheet layout (millimetres)
// ------------------------------------------------------------------------------------------------------------------------------

/**
 * Estimated width of a text in Helvetica / Segoe at a size: 0,55 em per character [ASSUMED] average incl. digits. Used for the
 * layout only (the PDF measures the real width for anchoring).
 * @param {string} text @param {number} groesse font size, mm @returns {number} mm
 */
export function textBreite(text, groesse) {
  return String(text).length * groesse * 0.55;
}

/**
 * Wraps a text into lines that fit a width (word boundaries; a single over-long word stays on its own line).
 * @param {string} text @param {number} breite mm @param {number} groesse font size, mm @returns {string[]}
 */
export function wrapText(text, breite, groesse) {
  const max = Math.max(4, Math.floor(breite / (groesse * 0.55)));
  /** @type {string[]} */
  const zeilen = [];
  let z = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if (!z) z = w;
    else if (z.length + 1 + w.length <= max) z += ` ${w}`;
    else { zeilen.push(z); z = w; }
  }
  if (z) zeilen.push(z);
  return zeilen;
}

/**
 * The shared drawing kit of a sheet: sizes scaled to the format, the primitive list and the helpers that place a view (with its
 * dimensions) and write text and lines. Used by the single sheet and the A/B comparison sheet, so both look the same.
 * @param {string|undefined} formatWunsch "A4" (default) or "A3"
 */
function neuerZeichner(formatWunsch) {
  const format = /** @type {"A4"|"A3"} */ (formatWunsch === "A3" ? "A3" : "A4");
  const { breite: W, hoehe: H } = BLATT_FORMATE[format];
  const f = W / 297;
  const pt = (/** @type {number} */ v) => v * 0.3528 * f;   // point → mm, scaled with the sheet
  const G = { titel: pt(13), unter: pt(8), label: pt(7.5), mass: pt(6), klein: pt(6.2), text: pt(7), fuss: pt(6.2) };
  const LINIE = { dick: 0.5 * f, mittel: 0.35 * f, duenn: 0.18 * f };
  const STRICH = { strich: [2 * f, 1.2 * f], strichpunkt: [5 * f, 1 * f, 0.6 * f, 1 * f], punkt: [0.5 * f, 1 * f] };
  const rand = 12 * f;

  /** @type {Prim[]} */
  const out = [];
  const text = (/** @type {number[]} */ p, /** @type {string} */ s, /** @type {number} */ g, mehr = {}) => out.push({ t: "text", p, text: s, groesse: g, anker: "start", ...mehr });
  const linie = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ w, /** @type {any} */ strich) => out.push({ t: "linie", a, b, breite: w, strich });

  const LABEL_H = 5 * f, ABST = 5 * f, KETTE = 6 * f, LUECKE = 4 * f;

  /** margins (mm) a view needs for its dimension chains and their texts @param {Ansicht} a */
  const raender = (a) => {
    const r = { links: 2 * f, rechts: 2 * f, oben: 2 * f, unten: 2 * f };
    for (const s of /** @type {const} */ (["links", "rechts", "oben", "unten"])) {
      const ms = a.masse.filter((m) => m.seite === s);
      if (!ms.length) continue;
      const e = Math.max(...ms.map((m) => m.ebene || 1));
      r[s] = ABST + (e - 1) * KETTE + G.mass + 2 * f;   // vertical chains carry their text turned, so every side needs one text height
    }
    return r;
  };
  /**
   * Places a view in its box and appends its primitives and dimensions.
   * @param {Ansicht} a @param {{x: number, y: number, w: number, h: number}} box @param {number} kmm mm per metre @param {{links: number, rechts: number, oben: number, unten: number}} r margins
   */
  const setzen = (a, box, kmm, r) => {
    const bw = (a.bbox.u1 - a.bbox.u0) * kmm, bh = (a.bbox.v1 - a.bbox.v0) * kmm;
    const ox = box.x + r.links + (box.w - r.links - r.rechts - bw) / 2 - a.bbox.u0 * kmm;
    const oy = box.y + LABEL_H + r.oben + (box.h - LABEL_H - r.oben - r.unten - bh) / 2 - a.bbox.v0 * kmm;
    const T = (/** @type {number[]} */ q) => [ox + q[0] * kmm, oy + q[1] * kmm];
    for (const p of a.prims) {
      if (p.t === "poly") out.push({ ...p, pts: p.pts.map(T), breite: LINIE[/** @type {Breite} */ (p.breite)] ?? LINIE.duenn, strich: p.strich ? STRICH[/** @type {Strich} */ (p.strich)] : undefined });
      else if (p.t === "linie") out.push({ ...p, a: T(p.a), b: T(p.b), breite: LINIE[/** @type {Breite} */ (p.breite)] ?? LINIE.duenn, strich: p.strich ? STRICH[/** @type {Strich} */ (p.strich)] : undefined });
      else out.push({ ...p, p: T(p.p), groesse: p.klein ? G.klein : G.label, papier: true });
    }
    const bb = { x0: ox + a.bbox.u0 * kmm, x1: ox + a.bbox.u1 * kmm, y0: oy + a.bbox.v0 * kmm, y1: oy + a.bbox.v1 * kmm };
    for (const m of a.masse) {
      const e = (m.ebene || 1) - 1;
      if (a.art === "iso") {
        const A = T(P(m.a)), B = T(P(m.b));
        const d0 = P([0, 0, 0]), d1 = P(m.dir);
        const dl = Math.hypot(d1[0] - d0[0], d1[1] - d0[1]) || 1;
        const n = [(d1[0] - d0[0]) / dl, (d1[1] - d0[1]) / dl], ab = ABST + e * KETTE;
        massZeichnen(A, B, [A[0] + n[0] * ab, A[1] + n[1] * ab], [B[0] + n[0] * ab, B[1] + n[1] * ab], m.text ?? massText(Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2])), "mitte");
        continue;
      }
      const A = T(m.a), B = T(m.b);
      const ab = ABST + e * KETTE;
      if (m.seite === "unten" || m.seite === "oben") {
        const y = m.seite === "unten" ? bb.y1 + ab : bb.y0 - ab;
        massZeichnen(A, B, [A[0], y], [B[0], y], m.text ?? massText(Math.abs(m.b[0] - m.a[0])), "ueber");
      } else {
        const x = m.seite === "rechts" ? bb.x1 + ab : bb.x0 - ab;
        massZeichnen(A, B, [x, A[1]], [x, B[1]], m.text ?? massText(Math.abs(m.b[1] - m.a[1])), "gedreht");
      }
    }
  };
  /**
   * One dimension: extension lines from the measured points to the dimension line, the line, 45° ticks and the value.
   * @param {number[]} A @param {number[]} B measured points (mm) @param {number[]} A2 @param {number[]} B2 ends of the dimension line
   * @param {string} wert @param {"mitte"|"ueber"|"gedreht"} lage mitte = centred on the line with a paper knockout (isometry),
   *   ueber = above a horizontal line, gedreht = turned 90° left of a vertical line (read from the right, DIN 406-11)
   */
  function massZeichnen(A, B, A2, B2, wert, lage) {
    const lang = Math.hypot(B2[0] - A2[0], B2[1] - A2[1]);
    if (lang < 0.3 * f) return;
    const u = [(B2[0] - A2[0]) / lang, (B2[1] - A2[1]) / lang];
    for (const [Q, Q2] of [[A, A2], [B, B2]]) {
      const dx = Q2[0] - Q[0], dy = Q2[1] - Q[1], l = Math.hypot(dx, dy);
      if (l > 1.2 * f) linie([Q[0] + dx / l * 0.8 * f, Q[1] + dy / l * 0.8 * f], [Q2[0] + dx / l * 1.2 * f, Q2[1] + dy / l * 1.2 * f], LINIE.duenn * 0.8, undefined);
    }
    linie(A2, B2, LINIE.duenn, undefined);
    // architectural tick: 45° to the dimension line, 2 mm long (DIN 406-11 "Schrägstrich")
    const t = [(u[0] - u[1]) * 0.7071 * f, (u[1] + u[0]) * 0.7071 * f];
    for (const Q of [A2, B2]) linie([Q[0] - t[0], Q[1] - t[1]], [Q[0] + t[0], Q[1] + t[1]], LINIE.mittel, undefined);
    let mx = (A2[0] + B2[0]) / 2, my = (A2[1] + B2[1]) / 2;
    // a segment shorter than its value: the value moves beside the segment, past its far end
    const tb = textBreite(wert, G.mass);
    if (lage === "ueber" && lang < tb + 1 * f) mx = Math.max(A2[0], B2[0]) + 1 * f + tb / 2;
    if (lage === "gedreht" && lang < tb + 1 * f) my = Math.max(A2[1], B2[1]) + 1 * f + tb / 2;
    if (lage === "mitte") text([mx, my + G.mass * 0.36], wert, G.mass, { anker: "middle", papier: true });
    else if (lage === "gedreht") text([mx - 0.9 * f, my], wert, G.mass, { anker: "middle", winkel: -90 });
    else text([mx, my - 0.9 * f], wert, G.mass, { anker: "middle" });
  }


  return { format, W, H, f, G, LINIE, rand, out, text, linie, LABEL_H, LUECKE, raender, setzen };
}

/**
 * Lays out a component sheet.
 * @param {import("./bauteilZeichnung.js").Blatt} blatt
 * @param {{format?: "A4"|"A3", projekt?: string, datum?: string, lvPositionen?: any[]}} [opt] projekt / datum go into the footer
 * @returns {{breite: number, hoehe: number, prims: Prim[], massstab: number, preis: import("./bauteilZeichnung.js").Preis,
 *   hinweise: Array<{stufe: string, text: string}>, format: "A4"|"A3"}} sizes in mm; massstab = denominator of plan and elevation
 */
export function blattLayout(blatt, opt = {}) {
  const { format, W, H, f, G, LINIE, rand, out, text, linie, LABEL_H, LUECKE, raender, setzen } = neuerZeichner(opt.format);
  let v = ansichten(koerper(blatt));
  const pr = preis(blatt, opt.lvPositionen || []);
  const hw = hinweise(blatt);

  // --- head ---
  text([rand, rand + 4 * f], blatt.titel || ART_TITEL[blatt.art], G.titel, { fett: true });
  text([rand, rand + 9.5 * f], `Bauteilzeichnung · ${ART_TITEL[blatt.art]} · Maße in m`, G.unter);

  const yC0 = rand + 15 * f, hb = 48 * f, yB0 = H - rand - hb, yC1 = yB0 - 5 * f;
  const innenB = W - 2 * rand;
  const isoBox = { x: rand, y: yC0, w: innenB * 0.5, h: yC1 - yC0 };
  const rechtsX = rand + innenB * 0.5 + 6 * f, rechtsW = W - rand - rechtsX;

  /** space a 2D view needs at a scale: width and height in mm incl. chains and label @param {Ansicht} a @param {number} kmm mm per m */
  const bedarf = (a, kmm) => {
    const r = raender(a);
    return { w: (a.bbox.u1 - a.bbox.u0) * kmm + r.links + r.rechts, h: (a.bbox.v1 - a.bbox.v0) * kmm + r.oben + r.unten + LABEL_H };
  };
  // plan and elevation share ONE scale (drawing convention) and the right column; its height is split by what each needs
  const spalteH = yC1 - yC0;
  const passt = (/** @type {number} */ M) => {
    const g = bedarf(v.grundriss, 1000 / M), a = bedarf(v.ansicht, 1000 / M);
    return g.w <= rechtsW && a.w <= rechtsW && g.h + a.h + LUECKE <= spalteH;
  };
  let gefunden = MASSSTAEBE.find(passt);
  if (gefunden == null) {
    // finding A-10: a run too long for the smallest scale (fences from about 125 m on A4) is drawn as a cut-out with break lines
    v = ansichten(koerper(blatt, { ausschnitt: true }));
    gefunden = MASSSTAEBE.find(passt);
  }
  const massstab = gefunden ?? MASSSTAEBE[MASSSTAEBE.length - 1];
  const bg = bedarf(v.grundriss, 1000 / massstab), ba = bedarf(v.ansicht, 1000 / massstab);
  const frei = Math.max(0, spalteH - bg.h - ba.h - LUECKE) / 2;
  const gBox = { x: rechtsX, y: yC0, w: rechtsW, h: bg.h + frei };
  const aBox = { x: rechtsX, y: yC0 + bg.h + frei + LUECKE, w: rechtsW, h: ba.h + frei };

  // --- views ---
  const ri = { links: 16 * f, rechts: 16 * f, oben: 12 * f, unten: 16 * f };
  const ib = v.iso.bbox;
  const kIso = Math.min(200 * f, (isoBox.w - ri.links - ri.rechts) / Math.max(0.1, ib.u1 - ib.u0), (isoBox.h - LABEL_H - ri.oben - ri.unten) / Math.max(0.1, ib.v1 - ib.v0));
  text([isoBox.x, isoBox.y + 3 * f], v.iso.titel, G.label, { fett: true });
  setzen(v.iso, isoBox, kIso, ri);
  const kmm = 1000 / massstab;
  text([gBox.x, gBox.y + 3 * f], `${v.grundriss.titel}   M 1:${massstab}`, G.label, { fett: true });
  setzen(v.grundriss, gBox, kmm, raender(v.grundriss));
  text([aBox.x, aBox.y + 3 * f], `${v.ansicht.titel}   M 1:${massstab}`, G.label, { fett: true });
  setzen(v.ansicht, aBox, kmm, raender(v.ansicht));

  // --- band: spec text left, price table right ---
  linie([rand, yB0 - 2 * f], [W - rand, yB0 - 2 * f], LINIE.duenn, undefined);
  const spalteB = innenB * 0.47;
  const zh = G.text * 1.45;
  let y = yB0 + 3.5 * f;
  text([rand, y], "Beschreibung", G.label, { fett: true });
  y += zh * 1.25;
  const yMax = H - rand - 3 * f;
  const absaetze = [...beschreibung(blatt).map((s) => ({ s, warn: false })), ...hw.map((h) => ({ s: `Hinweis: ${h.text}`, warn: h.stufe === "warn" }))];
  outer: for (const a of absaetze) {
    for (const z of wrapText(a.s, spalteB, G.text)) {
      if (y > yMax) { text([rand, y - zh], "…", G.text); break outer; }
      text([rand, y], z, G.text, { warn: a.warn });
      y += zh;
    }
    y += zh * 0.25;
  }
  const px = rand + innenB * 0.52, pw = W - rand - px;
  const col = { menge: px + pw * 0.7, ep: px + pw * 0.85, netto: px + pw };
  y = yB0 + 3.5 * f;
  text([px, y], pr.quelle === "lv" ? "Preis (Hauptposten aus dem LV)" : "Preis (Schätzung aus Einheitspreisen)", G.label, { fett: true });
  y += zh * 1.25;
  text([px, y], "Position", G.text, { grau: true });
  text([col.menge, y], "Menge", G.text, { anker: "end" });
  text([col.ep, y], "EP netto", G.text, { anker: "end" });
  text([col.netto, y], "netto", G.text, { anker: "end" });
  y += zh;
  const zahlDe = (/** @type {number} */ n) => n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
  for (const q of pr.posten) {
    const maxZ = Math.max(6, Math.floor((col.menge - px - 14 * f) / (G.text * 0.5)));
    text([px, y], q.text.length > maxZ ? `${q.text.slice(0, maxZ - 1)}…` : q.text, G.text);
    text([col.menge, y], `${zahlDe(q.menge)} ${q.einheit}`, G.text, { anker: "end" });
    text([col.ep, y], euroText(q.ep), G.text, { anker: "end" });
    text([col.netto, y], euroText(q.netto), G.text, { anker: "end" });
    y += zh;
  }
  linie([px, y - zh * 0.65], [W - rand, y - zh * 0.65], LINIE.duenn, undefined);
  text([px, y], "Summe netto", G.text, { fett: true });
  text([col.netto, y], euroText(pr.netto), G.text, { anker: "end", fett: true });
  y += zh;
  text([px, y], `zzgl. ${Math.round(UST_SATZ * 100)} % USt`, G.text);
  text([col.netto, y], euroText(pr.ust), G.text, { anker: "end" });
  y += zh;
  text([px, y], "Brutto", G.label, { fett: true });
  text([col.netto, y], euroText(pr.brutto), G.label, { anker: "end", fett: true });
  y += zh * 1.2;
  const fussnote = pr.quelle === "lv" ? `Hauptposten aus LV-Position ${pr.lv?.oz || ""}; Nebenposten aus Einheitspreisen.` : "Einheitspreise geschätzt (Richtwerte), keine Angebote; ohne Reserve und GU-Zuschlag.";
  for (const z of wrapText(fussnote, pw, G.fuss)) { if (y <= yMax + 2 * f) text([px, y], z, G.fuss); y += G.fuss * 1.4; }

  // --- footer ---
  const yF = H - rand * 0.55;
  text([rand, yF], `Isometrie ohne Maßstab · Grundriss und Ansicht M 1:${massstab} (${format}) · Maße in m`, G.fuss);
  text([W - rand, yF], [opt.projekt, opt.datum ? `Stand ${opt.datum}` : ""].filter(Boolean).join(" · "), G.fuss, { anker: "end" });

  return { breite: W, hoehe: H, prims: out, massstab, preis: pr, hinweise: hw, format };
}

/**
 * What makes the price difference of an A/B sheet misleading (finding A-6): both sheets on the same LV position (its quantity and price
 * are fixed, so the main item costs the same for any size), or prices from different sources.
 * @param {import("./bauteilZeichnung.js").Preis} pa @param {import("./bauteilZeichnung.js").Preis} pb @returns {string[]} German texts (keys of t())
 */
export function vergleichHinweise(pa, pb) {
  if (pa.lv && pb.lv && pa.lv.id === pb.lv.id) return ["A und B nutzen dieselbe LV-Position – der Hauptposten kostet deshalb auch bei anderen Maßen gleich viel."];
  if (pa.quelle !== pb.quelle) return ["A und B haben verschiedene Preisquellen (LV, Bürovorlage oder Einheitspreise) – der Unterschied kommt nicht nur von den Maßen."];
  return [];
}

/**
 * The A/B comparison sheet (like the sheets of a savings plan): both variants as isometry side by side IN THE SAME SCALE
 * (so the sizes compare at a glance), under each its title and spec text, below a price table A, B and the difference net and gross.
 * @param {import("./bauteilZeichnung.js").Blatt} a variant A (usually the planned one)
 * @param {import("./bauteilZeichnung.js").Blatt} b variant B (the alternative)
 * @param {{format?: "A4"|"A3", projekt?: string, datum?: string, lvPositionen?: any[], titel?: string}} [opt] titel = sheet title
 *   (default "<A> oder <B>")
 * @returns {{breite: number, hoehe: number, prims: Prim[], format: "A4"|"A3", preisA: import("./bauteilZeichnung.js").Preis,
 *   preisB: import("./bauteilZeichnung.js").Preis, differenz: {netto: number, brutto: number}, hinweise: string[]}} mm; differenz = A − B in euros;
 *   hinweise = vergleichHinweise, also printed under the price table
 */
export function vergleichLayout(a, b, opt = {}) {
  const { format, W, H, f, G, LINIE, rand, text, linie, out, LABEL_H, setzen } = neuerZeichner(opt.format);
  const lv = opt.lvPositionen || [];
  const pa = preis(a, lv), pb = preis(b, lv);
  const differenz = { netto: Math.round((pa.netto - pb.netto) * 100) / 100, brutto: Math.round((pa.brutto - pb.brutto) * 100) / 100 };

  text([rand, rand + 4 * f], opt.titel || `${a.titel} oder ${b.titel}`, G.titel, { fett: true });
  text([rand, rand + 9.5 * f], `Vergleich zweier Varianten · ${ART_TITEL[a.art]}${a.art !== b.art ? ` / ${ART_TITEL[b.art]}` : ""} · Maße in m`, G.unter);

  const innenB = W - 2 * rand, spalte = (innenB - 8 * f) / 2;
  const yC0 = rand + 15 * f, yPreis = H - rand - 40 * f, yText = yPreis - 30 * f, yC1 = yText - 4 * f;
  const boxen = [{ x: rand, y: yC0, w: spalte, h: yC1 - yC0 }, { x: rand + spalte + 8 * f, y: yC0, w: spalte, h: yC1 - yC0 }];
  const vs = [ansichten(koerper(a)).iso, ansichten(koerper(b)).iso];
  const ri = { links: 14 * f, rechts: 14 * f, oben: 10 * f, unten: 14 * f };
  // one scale for both: the larger variant sets it, the smaller one is drawn at the same mm per metre
  const k = Math.min(200 * f, ...vs.map((v, i) => Math.min(
    (boxen[i].w - ri.links - ri.rechts) / Math.max(0.1, v.bbox.u1 - v.bbox.u0),
    (boxen[i].h - LABEL_H - ri.oben - ri.unten) / Math.max(0.1, v.bbox.v1 - v.bbox.v0))));
  vs.forEach((v, i) => setzen(v, boxen[i], k, ri));

  // titles and spec text under each picture
  const zh = G.text * 1.45;
  [a, b].forEach((bl, i) => {
    const x = boxen[i].x;
    let y = yText;
    text([x, y], `${i ? "B" : "A"}  ${bl.titel}`, G.label * 1.15, { fett: true });
    y += zh * 1.4;
    outer: for (const satz of beschreibung(bl)) {
      for (const z of wrapText(satz, spalte - 4 * f, G.text)) {
        if (y > yPreis - 4 * f) { text([x, y - zh], "…", G.text); break outer; }
        text([x, y], z, G.text);
        y += zh;
      }
    }
  });

  // price table: A, B, difference
  linie([rand, yPreis - 3 * f], [W - rand, yPreis - 3 * f], LINIE.duenn, undefined);
  const col = { netto: rand + innenB * 0.62, brutto: rand + innenB * 0.8 };
  let y = yPreis + 2 * f;
  text([rand, y], "Preis", G.label, { fett: true });
  text([col.netto, y], "netto", G.text, { anker: "end", grau: true });
  text([col.brutto, y], `brutto (${Math.round(UST_SATZ * 100)} % USt)`, G.text, { anker: "end", grau: true });
  y += zh * 1.3;
  for (const [marke, bl, pr] of /** @type {const} */ ([["A", a, pa], ["B", b, pb]])) {
    text([rand, y], `${marke}  ${bl.titel}${pr.quelle === "lv" ? ` (LV ${pr.lv?.oz || ""})` : ""}`, G.text);
    text([col.netto, y], euroText(pr.netto), G.text, { anker: "end" });
    text([col.brutto, y], euroText(pr.brutto), G.text, { anker: "end" });
    y += zh;
  }
  linie([rand, y - zh * 0.65], [col.brutto, y - zh * 0.65], LINIE.duenn, undefined);
  const spart = differenz.netto >= 0;
  text([rand, y], spart ? "Unterschied (Ersparnis mit B)" : "Unterschied (Mehrkosten mit B)", G.text, { fett: true });
  text([col.netto, y], euroText(Math.abs(differenz.netto)), G.text, { anker: "end", fett: true });
  text([col.brutto, y], euroText(Math.abs(differenz.brutto)), G.text, { anker: "end", fett: true });
  y += zh * 1.4;
  const vh = vergleichHinweise(pa, pb);
  for (const h of vh) for (const z of wrapText(`Hinweis: ${h}`, innenB * 0.8, G.fuss)) { text([rand, y], z, G.fuss, { warn: true }); y += G.fuss * 1.4; }
  const fuss = "Preise aus Einheitspreisen (Richtwerte, keine Angebote) bzw. aus dem LV, wo eine Position verknüpft ist; ohne Reserve und GU-Zuschlag.";
  for (const z of wrapText(fuss, innenB * 0.8, G.fuss)) { text([rand, y], z, G.fuss); y += G.fuss * 1.4; }

  const yF = H - rand * 0.55;
  text([rand, yF], `Isometrien ohne Maßstab, beide im selben Maßstab (${format}) · Maße in m`, G.fuss);
  text([W - rand, yF], [opt.projekt, opt.datum ? `Stand ${opt.datum}` : ""].filter(Boolean).join(" · "), G.fuss, { anker: "end" });
  return { breite: W, hoehe: H, prims: out, format, preisA: pa, preisB: pb, differenz, hinweise: vh };
}
