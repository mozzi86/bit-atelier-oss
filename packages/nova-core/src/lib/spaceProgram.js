// Space program (Raumprogramm) → automatic vertical stacking, BIM-2.0 style
// early-stage design from an area brief (à la Hypar / Snaptrude).

// Use catalog: stacking order (0 = ground/bottom), color, default unit area.
export const USES = {
  parken: { label: "Tiefgarage / Parken", color: "#64748b", order: 0, unit: 25, unitLabel: "Stellplatz" },
  technik: { label: "Technik / Lager", color: "#94a3b8", order: 1, unit: 40, unitLabel: "Einheit" },
  handel: { label: "Einzelhandel", color: "#f59e0b", order: 2, unit: 150, unitLabel: "Laden" },
  gastronomie: { label: "Gastronomie", color: "#ef4444", order: 2, unit: 120, unitLabel: "Lokal" },
  gewerbe: { label: "Gewerbe", color: "#14b8a6", order: 2, unit: 200, unitLabel: "Einheit" },
  buero: { label: "Büro", color: "#8b5cf6", order: 3, unit: 25, unitLabel: "Arbeitsplatz" },
  gemeinschaft: { label: "Gemeinschaft", color: "#10b981", order: 3, unit: 60, unitLabel: "Raum" },
  wohnen: { label: "Wohnen", color: "#3b82f6", order: 4, unit: 70, unitLabel: "Wohnung" },
  // Musterhaus review 15.12.2026, item 10: the uses of a single-family house (rooms, not whole flats). [ASSUMED] unit areas
  keller: { label: "Keller / Lager", color: "#78716c", order: 0, unit: 15, unitLabel: "Raum" },
  // DIN 277: plant rooms / service connection are technical area (TF), corridors and stairs circulation area (VF) — both are part
  // of the net room area but NOT of the usable area (NUF); `din277` marks them, they stay out of the NUF total and of the stacking
  // (the efficiency NUF/BGF already holds them). Musterhaus review of item 10, 16.12.2026.
  har: { label: "Technik / HAR", color: "#a8a29e", order: 1, unit: 8, unitLabel: "Raum", din277: "TF" },
  wohnraum: { label: "Wohnräume", color: "#60a5fa", order: 4, unit: 18, unitLabel: "Raum" },
  neben: { label: "Nebenräume", color: "#93c5fd", order: 4, unit: 6, unitLabel: "Raum" },
  verkehr: { label: "Verkehrsfläche", color: "#cbd5e1", order: 4, unit: 8, unitLabel: "Raum", din277: "VF" },
};

export const usageInfo = (key) => USES[key] || { label: key, color: "#cbd5e1", order: 5, unit: 50, unitLabel: "Einheit" };

// total programmed area of an item (NUF, or TF / VF for the uses marked din277)
export const itemArea = (it) => (Number(it.area) || 0) * (Number(it.count) || 0);

/** Does the item count as usable area (NUF, DIN 277)? Technical (TF) and circulation (VF) areas do not. @param {{use: string}} it */
export const istNuf = (it) => !usageInfo(it?.use).din277;

/**
 * Areas of a programme by DIN 277 group, m².
 * @param {ReadonlyArray<{use: string, area?: number, count?: number}>} items
 * @returns {{nuf: number, tf: number, vf: number}}
 */
export function flaechenNachDin277(items) {
  const aus = { nuf: 0, tf: 0, vf: 0 };
  for (const it of items || []) {
    const g = usageInfo(it.use).din277;
    if (g === "TF") aus.tf += itemArea(it); else if (g === "VF") aus.vf += itemArea(it); else aus.nuf += itemArea(it);
  }
  return aus;
}

/** Uses that may fill a basement storey. [ASSUMED] cellar, parking and plant / store; everything else starts on the ground floor. */
const UG_NUTZUNGEN = new Set(["keller", "parken", "technik"]);

/** May the row lie in a basement? The storey known from the building model (`ug`) wins over the rule by use. @param {{use: string, ug?: boolean}} it */
const darfInsUg = (it) => (typeof it.ug === "boolean" ? it.ug : UG_NUTZUNGEN.has(it.use));

/**
 * Greedy vertical stacking: fills floors bottom-up by use order. A use can span several floors; a floor can mix the tail of one use
 * with the start of the next.
 *
 * With basements in the model (finding A-7) the basement storeys take the rows whose rooms lie there in the model (`ug` true) first,
 * then the UG_NUTZUNGEN of rows without a known storey; every other row starts on the ground floor, so a small cellar no longer pulls
 * living rooms below ground. A basement without such a row stays empty; what does not fit into the basements of the model goes on on
 * the ground floor (and counts above ground).
 * @param {ReadonlyArray<{use: string, area?: number, count?: number, ug?: boolean}>} items programme rows; ug = the rooms lie below / above
 *   ground in the building model (programmAusModell), missing = not known
 * @param {number} floorArea gross area of one storey in m²
 * @param {number} [efficiency] NUF / BGF, 0…1
 * @param {number} [untergeschosse] basement storeys of the model; 0 = none, one stack from the lowest floor as before
 * @returns {{floors: Array<{segments: Array<{key: string, label: string, color: string, area: number}>, used: number, free: number}>, totalBGF: number, bgfOberirdisch: number, floorsNeeded: number}}
 *   floors from the bottom (the first `untergeschosse` are the basements); areas in m² BGF; bgfOberirdisch = without the basements;
 *   floorsNeeded = storeys with a use
 */
export function autoStack(items, floorArea, efficiency = 0.8, untergeschosse = 0) {
  const ug = Math.max(0, Math.round(Number(untergeschosse) || 0));
  const fa = Math.max(1, Number(floorArea) || 1);
  // remaining BGF per item, sorted by stacking order then index
  const queue = items
    .filter(istNuf) // TF / VF are inside the BGF the efficiency adds, never a floor of their own
    .map((it, i) => ({
      key: it.use,
      label: usageInfo(it.use).label,
      color: usageInfo(it.use).color,
      order: usageInfo(it.use).order,
      idx: i,
      unten: darfInsUg(it),
      zuerst: ug > 0 && it.ug === true ? 0 : 1,
      remaining: itemArea(it) / Math.max(0.3, efficiency), // NUF → BGF
    }))
    .filter((x) => x.remaining > 0.01)
    .sort((a, b) => a.zuerst - b.zuerst || a.order - b.order || a.idx - b.idx);

  const floors = [];
  let guard = 0;
  while ((queue.some((q) => q.remaining > 0.01) || floors.length < ug) && guard < 80) {
    guard += 1;
    let cap = fa;
    const segments = [];
    for (const q of queue) {
      if (floors.length < ug && !q.unten) continue;
      if (q.remaining <= 0.01 || cap <= 0.01) continue;
      const take = Math.min(q.remaining, cap);
      q.remaining -= take;
      cap -= take;
      const existing = segments.find((s) => s.key === q.key);
      if (existing) existing.area += take;
      else segments.push({ key: q.key, label: q.label, color: q.color, area: take });
    }
    floors.push({ segments, used: fa - cap, free: cap });
  }

  const totalBGF = items.filter(istNuf).reduce((s, it) => s + itemArea(it) / Math.max(0.3, efficiency), 0);
  const bgfUg = floors.slice(0, ug).reduce((s, f) => s + f.used, 0);
  return { floors, totalBGF, bgfOberirdisch: Math.max(0, totalBGF - bgfUg), floorsNeeded: floors.filter((f) => f.used > 0.01).length };
}

/**
 * Name of the i-th stacked floor counted from the bottom. Musterhaus review of item 10: with basements in the model the stacking starts
 * there ("1. UG" … "EG" … "n. OG") instead of putting the cellar uses on the ground floor.
 * @param {number} i floor from the bottom, 0 = lowest
 * @param {number} [untergeschosse] number of basement storeys of the model
 */
export const floorLabel = (i, untergeschosse = 0) => {
  const k = i - Math.max(0, Math.round(Number(untergeschosse) || 0));
  return k < 0 ? `${-k}. UG` : k === 0 ? "EG" : `${k}. OG`;
};

/**
 * Start values of the programme tab for ONE project (finding A-4): the stored record first, the building model and the drawn plot over
 * it — but only once they belong to this project. Right after a project switch the shared store still holds the previous project's
 * outline, so its area must not reach the next programme.
 * @param {{items?: any[], footprint?: number|null, site_area?: number|null, efficiency?: number|null}|null|undefined} datensatz stored SpaceProgram, null = none
 * @param {{modellGeladen?: boolean, footArea?: number|null, siteArea?: number|null}} [quellen] modellGeladen = the store holds this
 *   project's model; footArea = its floor area in m²; siteArea = plot area of this project in m², null = not known
 * @returns {{items: any[], footprint: number, siteArea: number|null, efficiency: number}} areas in m², 0 / null = not known
 */
export function programmStartwerte(datensatz, { modellGeladen = false, footArea = null, siteArea = null } = {}) {
  const r = datensatz || {};
  return {
    items: r.items?.length ? r.items : [],
    footprint: modellGeladen && Number(footArea) > 0 ? Math.round(Number(footArea)) : r.footprint ?? 0,
    siteArea: Number(siteArea) > 0 ? Number(siteArea) : Number(r.site_area) > 0 ? Number(r.site_area) : null,
    efficiency: r.efficiency ?? 0.8,
  };
}

// ---- programme from the building model (Musterhaus review 15.12.2026, item 10) ------------------------------------------------------
// Without a stored programme the tab showed a city-quarter example (40 parking spaces, shops, 60 desks, 48 flats, 900 m² floor)
// for every project, a single-family house included. Now it starts empty and offers the rooms of the building model, summed per
// kind of room. Rule by name first, then by storey (below ground ⇒ cellar). [ASSUMED] name patterns of German room names.
/** @type {Array<[RegExp, string]>} */
const RAUMART_REGELN = [
  [/garage|carport|stellpl/, "parken"],
  [/flur|diele|(^|[^a-zäöüß])gang|treppe|windfang|podest|vorraum|eingang/, "verkehr"],
  [/technik|heiz|(^|[^a-zäöüß])har([^a-zäöüß]|$)|hausanschl/, "har"],
  [/keller|lager|hobby/, "keller"],
  [/bad|(^|[^a-zäöüß])wc|dusch|wasch|abstell|speis|vorrat|ankleide|garderobe/, "neben"],
  [/wohn|(^|[^a-zäöüß])ess|küche|kueche|koch|schlaf|kind|gäste|gaeste|arbeit|büro|buero|zimmer|studio|eltern|galerie/, "wohnraum"],
];

/**
 * Kind of room of a model room for the programme.
 * @param {{name?: string, level?: number}} zone
 * @returns {{use: string|null, nachName: boolean}} nachName false = by storey only (the room name says nothing); use null = no room of
 *   the programme (a shaft, a void: chimney, installation shaft, Luftraum — Musterhaus review of item 10)
 */
export function raumartFuerProgramm(zone) {
  const n = String(zone?.name || "").toLowerCase();
  if (/schacht|kamin|luftraum/.test(n)) return { use: null, nachName: true };
  const treffer = RAUMART_REGELN.find(([re]) => re.test(n));
  if (treffer) return { use: treffer[1], nachName: true };
  return { use: (Number(zone?.level) || 0) < 0 ? "keller" : "wohnraum", nachName: false };
}

/** Area of an outline in m² (shoelace over {x, z} points in metres). @param {Array<{x: number, z: number}>} pts */
function flaeche(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.z - b.x * a.z; }
  return Math.abs(s) / 2;
}
/** Point in polygon (ray casting) over {x, z}. */
function innen(/** @type {number} */ x, /** @type {number} */ z, /** @type {Array<{x: number, z: number}>} */ pts) {
  let ja = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i], b = pts[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) ja = !ja;
  }
  return ja;
}

/**
 * Share of the area of `o` that lies inside `r`, 0…1 (0 = clearly less than half), from the cell centres of a 20 × 20 grid over the bounding box of `o` (accuracy
 * a few percent, enough for the 90 % rule below). Holds for L-shaped rooms, whose mean corner point may lie outside the room.
 * @param {Array<{x: number, z: number}>} o @param {Array<{x: number, z: number}>} r outlines in m
 */
function ueberdeckung(o, r) {
  const N = 20;
  const x0 = Math.min(...o.map((p) => p.x)), x1 = Math.max(...o.map((p) => p.x)), z0 = Math.min(...o.map((p) => p.z)), z1 = Math.max(...o.map((p) => p.z));
  // the part inside r is never larger than the overlap of the two bounding boxes: neighbours are out without the grid
  const bx = Math.min(x1, Math.max(...r.map((p) => p.x))) - Math.max(x0, Math.min(...r.map((p) => p.x)));
  const bz = Math.min(z1, Math.max(...r.map((p) => p.z))) - Math.max(z0, Math.min(...r.map((p) => p.z)));
  if (bx <= 0 || bz <= 0 || bx * bz < 0.5 * flaeche(o)) return 0;
  let alle = 0, drin = 0;
  for (let i = 0; i < N; i += 1) {
    for (let j = 0; j < N; j += 1) {
      const x = x0 + ((i + 0.5) / N) * (x1 - x0), z = z0 + ((j + 0.5) / N) * (z1 - z0);
      if (!innen(x, z, o)) continue;
      alle += 1;
      if (innen(x, z, r)) drin += 1;
    }
  }
  return alle ? drin / alle : 0;
}

/**
 * Space programme from the rooms of the building model: one row per kind of room (USES key) with the number of rooms and their
 * mean area, so NUF = the summed room area. A zone that encloses other rooms of its storey (an apartment zone "WE 1") is left out
 * — its rooms are counted. [ASSUMED] enclosing = covers at least 90 % of another room and has at least 1,2 × its area. Shafts and voids
 * neither count as rooms nor make the room around them an enclosing zone (finding A-2). Rooms below and above ground of one kind are
 * two rows marked with `ug`, so the stacking leaves a laundry in the basement and a garage on the ground floor (finding A-7); TF / VF
 * rows are never stacked and stay one row without the mark.
 * @param {ReadonlyArray<{points?: Array<{x: number, z: number}>, level?: number, name?: string}>|null|undefined} zones store zones
 * @returns {{items: Array<{use: string, area: number, count: number, ug?: boolean}>, kennzahlen: {raeume: number, flaeche: number, geschosse: number[]},
 *   gruppen: Array<{use: string, ug?: boolean, label: string, anzahl: number, flaeche: number, beispiele: string[]}>, ohneNamensregel: string[], umschliessend: number, ausgelassen: string[]}}
 *   umschliessend / ausgelassen = number and names of the enclosing zones left out
 */
export function programmAusModell(zones) {
  const raeume = (zones || [])
    .filter((z) => Array.isArray(z?.points) && z.points.length >= 3)
    .map((z) => ({ z, a: flaeche(/** @type {any} */ (z.points)) }))
    // shafts / voids (raumartFuerProgramm use null) are no rooms of the programme: out of the key figures too
    .filter((r) => r.a >= 0.5 && raumartFuerProgramm(r.z).use);
  const umschliesst = (/** @type {typeof raeume[number]} */ r) => raeume.some((o) => o !== r && (o.z.level ?? 0) === (r.z.level ?? 0)
    && r.a >= 1.2 * o.a && ueberdeckung(/** @type {any} */ (o.z.points), /** @type {any} */ (r.z.points)) >= 0.9);
  const zonen = raeume.filter(umschliesst);
  const gezaehlt = raeume.filter((r) => !zonen.includes(r));
  /** @type {Map<string, {use: string, ug?: boolean, anzahl: number, flaeche: number, beispiele: string[]}>} */
  const je = new Map();
  /** @type {string[]} */
  const ohneNamensregel = [];
  for (const r of gezaehlt) {
    const { use, nachName } = raumartFuerProgramm(r.z);
    if (!nachName) ohneNamensregel.push(String(r.z.name || "—"));
    const lage = istNuf({ use }) ? { ug: (Number(r.z.level) || 0) < 0 } : {};
    const schluessel = `${use}${lage.ug ? "|ug" : ""}`;
    const g = je.get(schluessel) || { use, ...lage, anzahl: 0, flaeche: 0, beispiele: [] };
    g.anzahl += 1; g.flaeche += r.a;
    if (g.beispiele.length < 3 && r.z.name) g.beispiele.push(String(r.z.name));
    je.set(schluessel, g);
  }
  const reihe = [...je.values()].sort((a, b) => usageInfo(a.use).order - usageInfo(b.use).order || Object.keys(USES).indexOf(a.use) - Object.keys(USES).indexOf(b.use)
    || Number(b.ug === true) - Number(a.ug === true));
  const lageVon = (/** @type {{ug?: boolean}} */ g) => (g.ug === undefined ? {} : { ug: g.ug });
  return {
    items: reihe.map((g) => ({ use: g.use, ...lageVon(g), area: Math.round((g.flaeche / g.anzahl) * 10) / 10, count: g.anzahl })),
    kennzahlen: { raeume: gezaehlt.length, flaeche: Math.round(gezaehlt.reduce((s, r) => s + r.a, 0) * 10) / 10, geschosse: [...new Set(gezaehlt.map((r) => Number(r.z.level) || 0))].sort((a, b) => a - b) },
    gruppen: reihe.map((g) => ({ use: g.use, ...lageVon(g), label: usageInfo(g.use).label, anzahl: g.anzahl, flaeche: Math.round(g.flaeche * 10) / 10, beispiele: g.beispiele })),
    ohneNamensregel,
    umschliessend: zonen.length,
    ausgelassen: zonen.map((r) => String(r.z.name || "—")),
  };
}

/** Sum all rows, including the separate basement row. Null means no default.
 * @param {any[]} items */
export function programmSummen(items = []) {
  let wohnflaeche = null, stellplaetze = null;
  for (const it of items || []) {
    const n = Number(it.count) || 0;
    if (it.use === "wohnen") wohnflaeche = (wohnflaeche ?? 0) + (Number(it.area) || 70) * n;
    if (it.use === "parken") stellplaetze = (stellplaetze ?? 0) + n;
  }
  return { wohnflaeche, stellplaetze };
}

/** A different use no longer has the location of the imported model row.
 * @param {any} it @param {string} use */
export function nutzungWechseln(it, use) {
  return it.use === use ? it : { ...it, use, ug: undefined, area: it.area || usageInfo(use).unit };
}
