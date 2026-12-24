// isoSkizze.js — isometric sheets with dimensions and price for client documents. Every sheet is a function of parameters
// (metres, euros) that the caller takes from the model or the LV, and the result is a plain SVG string (no DOM, no library), so
// it embeds in the cost page, the report and the print documents alike.
//
// Projection: standard isometric, x axis to the lower right at 30°, y axis to the lower left at 30°, z up; MASSSTAB pixels per
// metre. Colours: only currentColor with opacity (no fixed colours — farb-baseline), so print is black on white.
//
// In:  parameters per sheet. Out: iso(), isoBox(), isoMass(), schrankBlatt(), carportBlatt(), zaunBlatt(), gaubenSchnitt(). Pure.

import { esc, eur } from './druckSeite.js';

const COS30 = Math.cos(Math.PI / 6), SIN30 = 0.5;
const f = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const m = (/** @type {number} */ v) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m`;

/**
 * Isometric projection of a point.
 * @param {number} x metres (to the lower right) @param {number} y metres (to the lower left) @param {number} z metres (up)
 * @param {number} s pixels per metre
 * @returns {[number, number]} SVG pixels (y down), origin = point (0,0,0)
 */
export function iso(x, y, z, s) {
  return [(x - y) * COS30 * s, (x + y) * SIN30 * s - z * s];
}

/** @param {Array<[number, number]>} pts */
const poly = (pts, /** @type {string} */ attr) => `<polygon points="${pts.map(([a, b]) => `${f(a)},${f(b)}`).join(' ')}" ${attr}/>`;

/**
 * A solid box: the three visible faces (top, front-right, front-left) with light shading.
 * @param {{x: number, y: number, z: number, b: number, t: number, h: number, s: number}} k
 *   origin x/y/z, size b (along x), t (along y), h (up) — all metres; s pixels per metre
 * @returns {string} SVG fragment
 */
export function isoBox({ x, y, z, b, t, h, s }) {
  const P = (/** @type {number} */ dx, /** @type {number} */ dy, /** @type {number} */ dz) => iso(x + dx, y + dy, z + dz, s);
  const linie = 'stroke="currentColor" stroke-width="0.8" stroke-linejoin="round"';
  // each face: an opaque white base (hides what lies behind — painter's order is the caller's draw order, back to front), then
  // the shade as currentColor with opacity
  const flaeche = (/** @type {Array<[number, number]>} */ pts, /** @type {number} */ ton) =>
    poly(pts, 'fill="white" stroke="none"') + poly(pts, `fill="currentColor" fill-opacity="${ton}" ${linie}`);
  return [
    flaeche([P(0, 0, h), P(b, 0, h), P(b, t, h), P(0, t, h)], 0.06),
    flaeche([P(0, t, 0), P(b, t, 0), P(b, t, h), P(0, t, h)], 0.14),
    flaeche([P(b, 0, 0), P(b, t, 0), P(b, t, h), P(b, 0, h)], 0.24),
  ].join('');
}

/**
 * A dimension line between two 3D points, offset in screen space, with end ticks and the length as text.
 * @param {{von: [number, number, number], bis: [number, number, number], s: number, versatz?: [number, number], text?: string}} k
 *   points in metres; versatz = screen offset in pixels; text = label (default: the length in metres)
 * @returns {string} SVG fragment
 */
export function isoMass({ von, bis, s, versatz = [0, 14], text }) {
  const a = iso(...von, s), b = iso(...bis, s);
  const [ox, oy] = versatz;
  const A = [a[0] + ox, a[1] + oy], B = [b[0] + ox, b[1] + oy];
  const laenge = Math.hypot(bis[0] - von[0], bis[1] - von[1], bis[2] - von[2]);
  const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
  const tick = (/** @type {number[]} */ p) => `<line x1="${f(p[0] - 3)}" y1="${f(p[1] + 3)}" x2="${f(p[0] + 3)}" y2="${f(p[1] - 3)}" stroke="currentColor" stroke-width="1"/>`;
  return `<line x1="${f(A[0])}" y1="${f(A[1])}" x2="${f(B[0])}" y2="${f(B[1])}" stroke="currentColor" stroke-width="0.6"/>${tick(A)}${tick(B)}`
    + `<text x="${f(mx)}" y="${f(my - 4)}" font-size="10" text-anchor="middle" fill="currentColor">${esc(text ?? m(laenge))}</text>`;
}

/**
 * Wraps fragments into an SVG with a computed view box (from the drawn coordinates), a title and a price line below.
 * @param {{teile: string, titel: string, preis?: number|null, zeilen?: string[]}} k preis euros (net or gross as the caller says in zeilen)
 * @returns {string} SVG
 */
function blatt({ teile, titel, preis, zeilen = [] }) {
  const xs = [...teile.matchAll(/ (?:x|x1|x2)="(-?[\d.]+)"/g)].map((t) => +t[1]);
  const ys = [...teile.matchAll(/ (?:y|y1|y2)="(-?[\d.]+)"/g)].map((t) => +t[1]);
  for (const t of teile.matchAll(/points="([^"]+)"/g)) for (const p of t[1].split(' ')) { const [a, b] = p.split(',').map(Number); xs.push(a); ys.push(b); }
  if (!xs.length) return '';
  // 110 px left: room for labels anchored to the left (text width is not measured)
  // the lines below are as wide as their text; not measured (no DOM), 0.56 em per character [ASSUMED] average of Segoe UI / Arial
  const breite = Math.max(titel.length * 13 * 0.6, ...zeilen.map((z) => z.length * 10 * 0.56));
  const minX = Math.min(...xs) - 110, maxX = Math.max(Math.max(...xs) + 40, minX + breite + 20), minY = Math.min(...ys) - 40;
  const unten = Math.max(...ys) + 20;
  const text = [`<text x="${f(minX + 10)}" y="${f(minY + 20)}" font-size="13" font-weight="600" fill="currentColor">${esc(titel)}</text>`];
  let y = unten + 16;
  for (const z of zeilen) { text.push(`<text x="${f(minX + 10)}" y="${f(y)}" font-size="10" fill="currentColor">${esc(z)}</text>`); y += 14; }
  if (preis != null) { text.push(`<text x="${f(minX + 10)}" y="${f(y + 4)}" font-size="12" font-weight="600" fill="currentColor">${esc(eur(preis))}</text>`); y += 18; }
  const w = maxX - minX, h = y + 10 - minY;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(minX)} ${f(minY)} ${f(w)} ${f(h)}" width="${f(w)}" height="${f(h)}" font-family="Segoe UI, Arial, sans-serif">${teile}${text.join('')}</svg>`;
}

/**
 * Built-in cupboard or shelf: carcass with shelves (boden count), dimensions width / depth / height, price.
 * @param {{titel: string, breite: number, tiefe: number, hoehe: number, boeden?: number, offen?: boolean, preis?: number|null, zeilen?: string[], s?: number}} k
 *   metres; offen = shelf without doors (shelves visible), else doors drawn as a closed front
 * @returns {string} SVG
 */
export function schrankBlatt({ titel, breite, tiefe, hoehe, boeden = 4, offen = false, preis = null, zeilen = [], s = 60 }) {
  const teile = [];
  if (offen) {
    const d = 0.025;   // board thickness 25 mm [ASSUMED] usual shelf board
    // number of bays between the boards; at least one (bottom and top), 0 or an unreadable count gave NaN coordinates (23.12.2026)
    const felder = Math.max(1, Math.round(Number(boeden)) || 0);
    teile.push(isoBox({ x: 0, y: 0, z: 0, b: d, t: tiefe, h: hoehe, s }));
    for (let i = 0; i <= felder; i++) teile.push(isoBox({ x: 0, y: 0, z: (hoehe - d) * i / felder, b: breite, t: tiefe, h: d, s }));
    teile.push(isoBox({ x: breite - d, y: 0, z: 0, b: d, t: tiefe, h: hoehe, s }));
  } else {
    teile.push(isoBox({ x: 0, y: 0, z: 0, b: breite, t: tiefe, h: hoehe, s }));
  }
  teile.push(isoMass({ von: [0, tiefe, 0], bis: [breite, tiefe, 0], s, versatz: [-8, 18] }));
  teile.push(isoMass({ von: [breite, 0, 0], bis: [breite, tiefe, 0], s, versatz: [14, 10] }));
  teile.push(isoMass({ von: [0, tiefe, 0], bis: [0, tiefe, hoehe], s, versatz: [-22, 0] }));
  return blatt({ teile: teile.join(''), titel, preis, zeilen });
}

/**
 * Carport: posts, roof slab and the parking spaces marked on the ground.
 * @param {{titel: string, stellplaetze?: number, breite?: number, tiefe: number, hoehe: number, preis?: number|null, zeilen?: string[], s?: number}} k
 *   metres; breite defaults to 3,00 m per space [ASSUMED] usual carport bay
 * @returns {string} SVG
 */
export function carportBlatt({ titel, stellplaetze = 1, breite, tiefe, hoehe, preis = null, zeilen = [], s = 22 }) {
  const b = breite ?? stellplaetze * 3.0;
  const st = 0.12, dach = 0.2;   // post 12 cm, roof 20 cm [ASSUMED] timber carport
  const teile = [];
  // bay lines on the ground first: posts and roof drawn later cover them (back to front)
  for (let i = 1; i < stellplaetze; i++) {
    const [x1, y1] = iso(b * i / stellplaetze, 0, 0, s), [x2, y2] = iso(b * i / stellplaetze, tiefe, 0, s);
    teile.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="currentColor" stroke-dasharray="4 3" stroke-width="0.6"/>`);
  }
  for (const [px, py] of [[0, 0], [b - st, 0], [0, tiefe - st], [b - st, tiefe - st]]) teile.push(isoBox({ x: px, y: py, z: 0, b: st, t: st, h: hoehe - dach, s }));
  teile.push(isoBox({ x: -0.15, y: -0.15, z: hoehe - dach, b: b + 0.3, t: tiefe + 0.3, h: dach, s }));
  teile.push(isoMass({ von: [0, tiefe, 0], bis: [b, tiefe, 0], s, versatz: [-8, 20] }));
  teile.push(isoMass({ von: [b, 0, 0], bis: [b, tiefe, 0], s, versatz: [16, 10] }));
  teile.push(isoMass({ von: [0, tiefe, 0], bis: [0, tiefe, hoehe], s, versatz: [-24, 0] }));
  return blatt({ teile: teile.join(''), titel, preis, zeilen: [stellplaetze === 1 ? '1 Stellplatz' : `${stellplaetze} Stellplätze`, ...zeilen] });
}

/**
 * Stove (wood stove or tiled stove): plinth, body, top plate and flue pipe above the body.
 * @param {{titel: string, breite: number, tiefe: number, hoehe: number, rohr?: number, preis?: number|null, zeilen?: string[], s?: number}} k
 *   metres; hoehe = body incl. plinth and top plate; rohr = flue pipe length above the body (default 0,5 m)
 * @returns {string} SVG
 */
export function ofenBlatt({ titel, breite, tiefe, hoehe, rohr = 0.5, preis = null, zeilen = [], s = 90 }) {
  const sockel = 0.08, platte = 0.04, d = 0.15;   // plinth 8 cm, top plate 4 cm, flue Ø 150 mm drawn square [ASSUMED] usual stove
  const teile = [
    isoBox({ x: 0.03, y: 0.03, z: 0, b: breite - 0.06, t: tiefe - 0.06, h: sockel, s }),
    isoBox({ x: 0, y: 0, z: sockel, b: breite, t: tiefe, h: hoehe - sockel - platte, s }),
    isoBox({ x: -0.02, y: -0.02, z: hoehe - platte, b: breite + 0.04, t: tiefe + 0.04, h: platte, s }),
    isoBox({ x: (breite - d) / 2, y: (tiefe - d) / 2, z: hoehe, b: d, t: d, h: rohr, s }),
    isoMass({ von: [0, tiefe, 0], bis: [breite, tiefe, 0], s, versatz: [-8, 20] }),
    isoMass({ von: [breite, 0, 0], bis: [breite, tiefe, 0], s, versatz: [16, 10] }),
    isoMass({ von: [0, tiefe, 0], bis: [0, tiefe, hoehe], s, versatz: [-24, 0] }),
  ];
  return blatt({ teile: teile.join(''), titel, preis, zeilen });
}

/**
 * Fence run with posts every feldbreite and one gate opening.
 * @param {{titel: string, laenge: number, hoehe: number, feldbreite?: number, torBreite?: number, torBei?: number, preis?: number|null, zeilen?: string[], s?: number}} k
 *   metres; torBei = distance of the gate from the start (default: centre); feldbreite 2,50 m [ASSUMED] usual fence panel
 * @returns {string} SVG
 */
export function zaunBlatt({ titel, laenge, hoehe, feldbreite = 2.5, torBreite = 0, torBei, preis = null, zeilen = [], s = 18 }) {
  const teile = [];
  const tor0 = torBreite > 0 ? (torBei ?? (laenge - torBreite) / 2) : Infinity;
  const pf = 0.08;   // post 8 cm
  let x = 0;
  while (x < laenge - 1e-6) {
    const ende = Math.min(laenge, x + feldbreite, x < tor0 ? tor0 : Infinity);
    if (x >= tor0 && x < tor0 + torBreite) {
      teile.push(isoBox({ x: tor0, y: 0, z: 0.05, b: torBreite, t: 0.04, h: hoehe - 0.05, s }));   // gate leaf
      x = tor0 + torBreite;
      continue;
    }
    teile.push(isoBox({ x, y: 0, z: 0, b: pf, t: pf, h: hoehe + 0.1, s }));
    teile.push(isoBox({ x: x + pf, y: 0.02, z: 0.1, b: Math.max(0, ende - x - pf), t: 0.03, h: hoehe - 0.15, s }));
    x = ende;
  }
  teile.push(isoBox({ x: laenge - pf, y: 0, z: 0, b: pf, t: pf, h: hoehe + 0.1, s }));
  teile.push(isoMass({ von: [0, 0, 0], bis: [laenge, 0, 0], s, versatz: [-10, 24] }));
  teile.push(isoMass({ von: [0, 0, 0], bis: [0, 0, hoehe], s, versatz: [-22, 0] }));
  if (torBreite > 0) teile.push(isoMass({ von: [tor0, 0, hoehe], bis: [tor0 + torBreite, 0, hoehe], s, versatz: [0, -14], text: `Tor ${m(torBreite)}` }));
  return blatt({ teile: teile.join(''), titel, preis, zeilen });
}

/**
 * Section through a pitched roof with knee wall and a dormer variant (for the exemption sketch): shed dormer at its own pitch or
 * gable dormer. 2D section, not isometric.
 * @param {{titel: string, spannweite: number, kniestock: number, dachneigung: number, gaube: {art: 'schlepp'|'spitz', neigung: number, breite: number, hoehe?: number, abstand?: number},
 *   zeilen?: string[], s?: number}} k metres and degrees; spannweite = outer width of the section; gaube.breite = width of the dormer along the
 *   eaves (gable dormer: sets its ridge height); abstand = front wall from the outer wall; hoehe = front wall height of a shed dormer above the floor (default 2,00 m [ASSUMED])
 * @returns {string} SVG
 */
export function gaubenSchnitt({ titel, spannweite, kniestock, dachneigung, gaube, zeilen = [], s = 40 }) {
  const P = (/** @type {number} */ x, /** @type {number} */ z) => `${f(x * s)},${f(-z * s)}`;
  const tan = (/** @type {number} */ g) => Math.tan(g * Math.PI / 180);
  const first = kniestock + (spannweite / 2) * tan(dachneigung);
  const teile = [];
  teile.push(`<polyline points="${[P(0, 0), P(0, kniestock), P(spannweite / 2, first), P(spannweite, kniestock), P(spannweite, 0), P(0, 0)].join(' ')}" fill="currentColor" fill-opacity="0.05" stroke="currentColor" stroke-width="1.2"/>`);
  const a = gaube.abstand ?? 0.5;   // front wall of the dormer set back from the outer wall, m [ASSUMED] usual 0,5 m
  const zDach = (/** @type {number} */ x) => kniestock + x * tan(dachneigung);
  if (gaube.art === 'schlepp') {
    const hw = gaube.hoehe ?? 2.0;
    // dormer roof hw + (x − a)·tan(g) meets the main roof kniestock + x·tan(d): x = (kniestock − hw + a·tan(g)) / (tan(g) − tan(d))
    const xs = (kniestock - hw + a * tan(gaube.neigung)) / (tan(gaube.neigung) - tan(dachneigung));
    const x2 = Math.min(spannweite / 2, Math.max(a, xs));
    teile.push(`<polyline points="${[P(a, zDach(a)), P(a, hw), P(x2, zDach(x2))].join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6"/>`);
    teile.push(`<text x="${f(a * s + 6)}" y="${f(-hw * s - 6)}" font-size="10" fill="currentColor">${esc(`Schleppgaube ${gaube.neigung}°`)}</text>`);
  } else {
    // gable dormer: in this section only its front wall shows; the ridge of the dormer runs perpendicular to the section
    const zSpitze = zDach(a) + (gaube.breite / 2) * tan(gaube.neigung);
    teile.push(`<polyline points="${[P(a, zDach(a)), P(a, zSpitze)].join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6"/>`);
    teile.push(`<text x="${f(a * s + 6)}" y="${f(-zSpitze * s)}" font-size="10" fill="currentColor">${esc(`Spitzgaube ${gaube.neigung}°`)}</text>`);
  }
  teile.push(`<line x1="${f(-0.4 * s)}" y1="0" x2="${f(-0.4 * s)}" y2="${f(-kniestock * s)}" stroke="currentColor" stroke-width="0.6"/>`
    + `<text x="${f(-0.4 * s - 4)}" y="${f(-kniestock * s / 2)}" font-size="10" text-anchor="end" fill="currentColor">${esc(`Kniestock ${m(kniestock)}`)}</text>`);
  teile.push(`<text x="${f(spannweite * 0.7 * s)}" y="${f(-(kniestock + spannweite * 0.3 * tan(dachneigung)) * s - 8)}" font-size="10" fill="currentColor">${esc(`Dach ${dachneigung}°`)}</text>`);
  return blatt({ teile: teile.join(''), titel, zeilen });
}
