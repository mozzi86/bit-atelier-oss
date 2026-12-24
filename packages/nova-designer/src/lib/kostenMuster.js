// kostenMuster.js — the amount of an element written on its surface, for the cost lens of the 3D view (user 23.12.2026, wish
// W-1223-05: "dass der Preis sich so ständig wiederholt … die Zahl noch relativ lesbar bleibt", fixed on the element, no floating
// tags; look "wie in dem Spielfilm Matrix"; the euro sign close to the digits).
//
// Two parts:
//   musterTextur()   a tile with the amount in two rows, the second shifted by half a tile, drawn on a canvas and repeated.
//   musterMaterial() a copy of a mesh's material that lays the tile over the surface in WORLD metres. The studio's geometry has no
//                    usable texture coordinates (extrusions, boxes, roofs from a library), so the shader takes them from the
//                    position and the face normal: along the face horizontally and up the face. Text therefore has the same size
//                    on every element, runs left to right seen from outside, follows a roof's slope and does not turn to the
//                    camera. The copy keeps the original's clipping planes (3D section) and side.
//
// In:  amount text, colours "#rrggbb", a THREE material. Out: musterMasse(), musterTextur(), musterMaterial(). Metres, pixels.
//      Needs a browser canvas (musterTextur) — the pure part musterMasse() is node-testable.

import * as THREE from "three";

/** Tile in pixels (power of two; width : height = 2 : 1 like the tile in metres). */
const KACHEL_PX = Object.freeze({ b: 512, h: 256 });
/** Largest and smallest tile width on a surface, m [ASSUMED]: 2,4 m reads from a whole-house view, 0,5 m still fits a column. */
const KACHEL_M = Object.freeze({ max: 2.4, min: 0.5 });
const SCHRIFT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

/**
 * Size of the pattern tile on one mesh, in metres: as wide as the mesh's second-largest extent allows (a window gets a small tile, a
 * wall the largest), twice as wide as high.
 * @param {{x: number, y: number, z: number}} groesse extents of the mesh's bounding box, m
 * @returns {{b: number, h: number}} tile width and height, m
 */
export function musterMasse(groesse) {
  const d = [Math.abs(groesse?.x) || 0, Math.abs(groesse?.y) || 0, Math.abs(groesse?.z) || 0].sort((a, b) => b - a);
  const b = Math.min(KACHEL_M.max, Math.max(KACHEL_M.min, d[1] * 0.9));
  return { b: Math.round(b * 100) / 100, h: Math.round(b * 50) / 100 };
}

/** @param {string} hex "#rrggbb" @returns {[number, number, number]} 0…255 */
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** @param {string} a @param {string} b @param {number} t share of b, 0…1 @returns {string} "rgb(r,g,b)" */
const misch = (a, b, t) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`; };
/** Relative luminance 0…1 (sRGB, WCAG 2.x formula) — picks the ink on a coloured surface. @param {string} hex */
const helligkeit = (hex) => { const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

/**
 * The tile: the amount twice, the lower row shifted by half a tile so the pattern does not line up in columns.
 * @param {object} e
 * @param {string} e.zahl digits, e.g. "23.800" @param {string} e.einheit "€" or "€/m²"
 * @param {string} e.farbe scale colour of the element, "#rrggbb"
 * @param {{id: string, dunkel: string, hell?: string, grund?: number}} e.stil entry of KOSTEN_ZAHLEN.stile (@core/lib/plan/kostenDarstellung.js)
 * @returns {THREE.CanvasTexture} sRGB, repeating in both directions
 */
export function musterTextur({ zahl, einheit, farbe, stil }) {
  const c = document.createElement("canvas");
  c.width = KACHEL_PX.b; c.height = KACHEL_PX.h;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  const leuchtend = stil.id === "leuchtend";
  // ground: nearly black with a tint of the scale colour (glowing digits), or the scale colour itself
  g.fillStyle = leuchtend ? misch(stil.dunkel, farbe, stil.grund ?? 0.2) : farbe;
  g.fillRect(0, 0, c.width, c.height);
  // ink: the scale colour lifted towards white so dark classes still glow; on a coloured surface the ink with more contrast
  const tinte = leuchtend ? misch(farbe, "#ffffff", 0.35) : helligkeit(farbe) > 0.3 ? stil.dunkel : (stil.hell || "#ffffff");
  // number and sign are set apart: a monospace gap would push the sign a whole digit away
  let px = 96;
  const breite = () => { g.font = `700 ${px}px ${SCHRIFT}`; const z = g.measureText(zahl).width; g.font = `700 ${Math.round(px * 0.72)}px ${SCHRIFT}`; return { z, e: g.measureText(einheit).width }; };
  let m = breite();
  const platz = c.width * 0.86, luecke = () => px * 0.14;
  if (m.z + luecke() + m.e > platz) { px = Math.floor(px * platz / (m.z + luecke() + m.e)); m = breite(); }
  const gesamt = m.z + luecke() + m.e;
  g.textBaseline = "middle";
  g.fillStyle = tinte;
  if (leuchtend) { g.shadowColor = farbe; g.shadowBlur = px * 0.28; }
  /** @param {number} x left edge @param {number} y centre line */
  const zeile = (x, y) => {
    g.font = `700 ${px}px ${SCHRIFT}`; g.fillText(zahl, x, y);
    g.font = `700 ${Math.round(px * 0.72)}px ${SCHRIFT}`; g.fillText(einheit, x + m.z + luecke(), y + px * 0.06);
  };
  const x0 = (c.width - gesamt) / 2;
  zeile(x0, c.height * 0.25);
  // lower row: shifted by half a tile, drawn twice so it wraps over the tile's edge
  zeile(x0 + c.width / 2, c.height * 0.75);
  zeile(x0 - c.width / 2, c.height * 0.75);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Shader parts: world position and world normal to the fragment stage. */
const VERTEX_KOPF = "varying vec3 vKostenPos;\nvarying vec3 vKostenNormale;";
const VERTEX_RUMPF = "vKostenPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvKostenNormale = normalize(mat3(modelMatrix) * normal);";
const FRAGMENT_KOPF = "uniform sampler2D kostenMuster;\nuniform vec2 kostenKachel;\nuniform float kostenLeuchten;\nvarying vec3 vKostenPos;\nvarying vec3 vKostenNormale;";
/**
 * Texture coordinates from the face: t runs horizontally along the face (to the right, seen from outside), b up the face. A level
 * face (floor, flat roof) has no "up": seen from above x runs right and −z up, as in the plan; its underside is mirrored so the text
 * is readable from below.
 */
const FRAGMENT_MUSTER = [
  "vec3 kN = normalize(vKostenNormale);",
  "vec2 kUv;",
  "if (abs(kN.y) > 0.98) { kUv = vec2(vKostenPos.x, kN.y > 0.0 ? -vKostenPos.z : vKostenPos.z); }",
  "else { vec3 kT = normalize(vec3(kN.z, 0.0, -kN.x)); vec3 kB = cross(kN, kT); kUv = vec2(dot(vKostenPos, kT), dot(vKostenPos, kB)); }",
  "vec4 kTex = texture2D(kostenMuster, kUv / kostenKachel);",
  "diffuseColor.rgb = kTex.rgb;",
].join("\n");

/**
 * Lays the pattern over a material (in place) and keeps it on copies: the studio's hover tint works on a private clone of the
 * mesh's material, and Material.copy() does not carry onBeforeCompile.
 * @param {any} material @param {{kostenMuster: {value: THREE.Texture}, kostenKachel: {value: THREE.Vector2}, kostenLeuchten: {value: number}}} uniforms
 * @returns {any} the same material
 */
function musterAnbringen(material, uniforms) {
  material.onBeforeCompile = (/** @type {any} */ shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_KOPF}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_RUMPF}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_KOPF}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${FRAGMENT_MUSTER}`)
      // light of its own, so the digits stay readable on faces in shadow (materials without an emissive term skip this)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += kTex.rgb * kostenLeuchten;");
  };
  // one program for all pattern materials of a base type; the uniforms differ per material
  material.customProgramCacheKey = () => "kosten-muster";
  const klonen = Object.getPrototypeOf(material).clone;
  material.clone = function kostenKlon() { return musterAnbringen(klonen.call(this), uniforms); };
  return material;
}

/**
 * A copy of `basis` that shows the pattern in the element's colour. The caller owns the copy (dispose it); the texture is shared and
 * stays with the caller's cache.
 * @param {any} basis the mesh's material (not an array)
 * @param {object} e
 * @param {THREE.Texture} e.textur tile of musterTextur()
 * @param {{b: number, h: number}} e.kachel tile size on this mesh, m (musterMasse)
 * @param {number} e.leuchten share of the pattern added as light of its own, 0…1
 * @returns {any} material
 */
export function musterMaterial(basis, { textur, kachel, leuchten }) {
  const m = basis.clone();
  if (m.color) m.color.set("#ffffff");
  if ("map" in m) m.map = null;
  if ("vertexColors" in m) m.vertexColors = false;
  m.transparent = false; m.opacity = 1; m.depthWrite = true;
  return musterAnbringen(m, { kostenMuster: { value: textur }, kostenKachel: { value: new THREE.Vector2(kachel.b, kachel.h) }, kostenLeuchten: { value: leuchten } });
}
