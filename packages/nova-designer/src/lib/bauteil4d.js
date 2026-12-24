// Plan 2030 A4 — 4D at element level: which component of the model is built, under construction or still open at a date.
// One rule for the table in the site control (FourDFiveD) and for showing/hiding elements in the BIM studio's 3D view.
//
// In:  ScheduleTask rows ({trade, name, start_date, end_date, bauteil_guids?: string[]}), elements of the model
//      ({guid, art, level, quelle}) and a date (ms since epoch).
// Out: per element its state (offen | laeuft | fertig | ohne), counts per kind, the GUIDs to show at that date.
//
// Link of an element to its tasks: 1) tasks that list its GUID (bauteil_guids); 2) otherwise the words of the task name (trade as
// fallback) name the element kind and, if present, the storey (KG/EG/1. OG/DG) [ASSUMED office mapping of usual German wording].
// A summary task of an imported plan (its sub-tasks are there too) links only the GUIDs it lists itself, never by its words.
// Under construction from the first linked start, finished with the last linked end. An element without task is "ohne" — never
// guessed as built (same rule as D-BW-03). Pure, no imports.

/**
 * End of a task. A plain day (Planner import) includes that day, as in the printed Gantt chart; a timestamp counts as it stands.
 * @param {string|undefined|null} wert end_date @returns {number} ms since epoch (plain day: last ms of it, local time), NaN if invalid
 */
export function vorgangEnde(wert) {
  const ms = Date.parse(wert ?? ""), tag = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(wert ?? "").trim());
  return tag && Number.isFinite(ms) ? new Date(Number(tag[1]), Number(tag[2]) - 1, Number(tag[3]) + 1).getTime() - 1 : ms;
}

/**
 * Time chosen on a slider that moves in steps: the last step before the end is the end itself, else the last task never gets finished.
 * @param {number} wert slider value @param {number} ende last end of the schedule @param {number} schritt step, all in ms
 * @returns {number} ms
 */
export function reglerZeit(wert, ende, schritt) {
  return wert + schritt > ende ? ende : wert;
}

/**
 * Planned share of a task done at a date, 0…1, linear over its duration [ASSUMED: no S-curve —
 * a task without resource histogram has no better planned course]. Invalid dates → null.
 * @param {{start_date?: string, end_date?: string}} task
 * @param {number} ms date in ms since epoch
 * @returns {number|null}
 */
export function sollAnteil(task, ms) {
  const s = Date.parse(task?.start_date ?? ""), e = vorgangEnde(task?.end_date);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return null;
  if (ms <= s) return 0;
  if (ms >= e) return 1;
  return (ms - s) / (e - s);
}

/** Outline number without empty parts ("1.2." = "1.2"), as its parts. @param {any} t @returns {string[]} */
const gliederungTeile = (t) => String(t?.planner_gliederung ?? "").split(".").map((x) => x.trim()).filter(Boolean);

/**
 * Summary tasks of an imported plan (plannerImport.js keeps them as bars): tasks of which at least one sub-task, by outline number and
 * of the same file, is in the list. Their span covers all sub-tasks, so counting both counts the work twice.
 * @param {any[]} tasks ScheduleTask rows
 * @returns {Set<any>} the rows themselves
 */
export function sammelvorgaenge(tasks) {
  const liste = Array.isArray(tasks) ? tasks : [];
  const key = (/** @type {any} */ t, /** @type {string[]} */ teile) => `${t.planner_datei ?? ""}|${teile.join(".")}`;
  const eltern = new Set(liste.flatMap((t) => { const g = gliederungTeile(t); return g.slice(1).map((_, i) => key(t, g.slice(0, i + 1))); }));
  return new Set(liste.filter((t) => { const g = gliederungTeile(t); return g.length > 0 && eltern.has(key(t, g)); }));
}

/** Words that build an element kind [ASSUMED]. */
export const GEWERK_REGELN = Object.freeze({
  wand: /mauer(werk|arbeit)|(?<!vor)wände|(?<!vor)wand\b/i,
  stuetze: /stütze(n)?\b|stahlbau/i,
  decke: /decken?\b|bodenplatte/i,
  dach: /dachstuhl|dachdeck|dachabdicht|dachkonstruktion|zimmer(er|arbeit|mann)|spengler|klempner|\bdach\b/i,
  fenster: /fenster|tischler|pfosten-riegel/i,
  treppe: /(?<!au(?:ß|ss)en)treppen?\b/i,
});

/** General structural work without a named kind builds all of these [ASSUMED]. */
const ROHBAU = /\brohbau|betonarbeit|maurer/i;
const ROHBAU_ARTEN = Object.freeze(["wand", "stuetze", "decke", "treppe"]);
/** Building services and finishes never build structure, whatever their name mentions ("Lüftung Rohbau", "Abdichtung Wände"). */
const AUSBAU = /heizung|lüftung|sanitär|elektro|fliesen|maler|putz|estrich|dämmung unter|reinigung|abgehängte/i;
/** Building services a structural task may mention too ("Mauerwerk EG inkl. HLS-Schlitze"): in a name they count only without a structural trade. */
const TECHNIK = /\bTGA\b|\bHLSK?\b|\bleitung(?:en|s[a-zäöüß]*)?\b/i;
/** Trades that build structure. Wider than ROHBAU: "Hochbau" alone does not say which elements are built. */
const ROHBAU_GEWERK = /\brohbau|hochbau|maurer|beton(?:bau|arbeit)|\b(?:stahl)?beton\b/i;
/** @param {string} text @returns {string[]} element kinds its words name */
const artenImText = (text) => Object.keys(GEWERK_REGELN).filter((a) => GEWERK_REGELN[/** @type {keyof typeof GEWERK_REGELN} */ (a)].test(text));

/** Labels per kind (i18n keys). */
export const ART_LABEL = Object.freeze({ wand: "Wände", stuetze: "Stützen", decke: "Decken", dach: "Dächer", fenster: "Fenster", treppe: "Treppen" });

/**
 * Element kinds a task builds: the words of its name, else its trade, else general structural work. A trade that is only services or
 * finishes ("Elektro") builds nothing, whatever the name mentions; a mixed one ("Maurer- und Putzarbeiten") leaves it to the name.
 * Services in the name of a structural task ("Decke EG schalen, Leitungen einlegen", Rohbau) leave the elements the name mentions.
 * @param {any} task @returns {string[]} kinds of GEWERK_REGELN, empty for services/finishes
 */
export function artenVon(task) {
  const gewerk = String(task?.trade || "");
  const name = String(task?.name || "");
  const bautRohbau = ROHBAU_GEWERK.test(gewerk) || artenImText(gewerk).length > 0;
  if ((AUSBAU.test(gewerk) || TECHNIK.test(gewerk)) && !bautRohbau) return [];
  if (TECHNIK.test(name)) {
    if (AUSBAU.test(name)) return [];
    // An incidental mention of services does not turn masonry into building services.
    if (!bautRohbau && (gewerk.trim() || !/^\s*(?:Mauerwerk|Rohbau)\b.*\b(?:inkl|mit|einschl)\b/i.test(name))) return [];
    if (/^\s*Rohbau\b/i.test(name)) return [...ROHBAU_ARTEN];
    return artenImText(name);
  }
  for (const text of [name, gewerk]) {
    if (!text) continue;
    if (AUSBAU.test(text) || TECHNIK.test(text)) return [];
    const arten = artenImText(text);
    if (arten.length) return arten;
    if (ROHBAU.test(text)) return [...ROHBAU_ARTEN];
  }
  return [];
}

/** Between two numbers of a list; a comma without space only between single digits ("17,5" is a wall thickness). */
const TRENNER = "(?:[-–+&/]|(?<!\\d\\d),|,(?=\\s)|bis|und|u\\.)";
const OG_WORT = "(?:OG\\b|obergescho(?:ss|ß))";
/** All numbers joined by separators before the storey word: "1. OG", "2 OG", "1. und 2. OG", "1-3 OG", "1. OG bis 3. OG". */
const OG_ZAHL_VOR = new RegExp(`(?<![\\d.,a-zäöüß])(\\d{1,2}\\.?(?:\\s*(?:${OG_WORT}\\s*)?${TRENNER}\\s*\\d{1,2}\\.?)*)\\s*${OG_WORT}(e\\b)?`, "gi");
/** A number after these (or after a number that is no part of the list) counts something else: "Los 3 OG", "KW 5 OG", "T30-2 OG". */
const ANDERE_ZAHL = new RegExp(`(?:\\b(?:(?:Bau|Kalender)?(?:lose?|takte?|phasen?|wochen?|abschnitte?|teile?)|KW|BA|BT|WE|TH|Haus|Häuser|Block|Gebäude|Zonen?|Bereiche?|Achsen?|Etappen?|Wohnung|Trakt|Flügel|Fluegel|Riegel|Aufgang|Stiege|Halle|Geb|Bauabschn|Gebäudeteil|Gebaeudeteil|Kern|Treppe|Treppenhaus|Pos(?:ition)?|Typ|Nr|Nummer|OG)\\s*[.:]?|\\d\\s*${TRENNER})\\s*$`, "i");
/** Durations and counts after a number: "OG 4 Wochen", "OG 6 Stück" — but "OG 1 WE 3" is storey 1. */
const MENGE = "(?:Wochen?|Wo|Tagen?|Tage?|AT|KT|Monaten?|Monate?|Stunden?|Std|h|Stück|Stk|St|Wohnungen|Wohneinheiten|WE|Einheiten|Abschnitten?|Abschnitte|Takte|Mann)";
/** "OG 1", "OG1", "Obergeschoss 2", "OG 1 und 2", "OG 1-3" — not "OG 2. Abschnitt", "OG 17,5 cm", "OG 4 Wochen". */
const OG_ZAHL_NACH = new RegExp(`\\b(?:OG|obergeschoss)\\s*(\\d{1,2}(?:\\s*${TRENNER}\\s*(?:OG\\s*)?\\d{1,2})*)(?![-–]\\d|[a-z0-9äöüß_.]|,\\d|\\s*bis\\s*\\d|\\s*(?:cm|mm|m|m²|m³|%)(?![\\wäöüß])|\\s*${MENGE}(?![\\wäöüß]|\\.?\\s*\\d))`, "gi");

/** Numbers of a list, ranges filled ("1.-3." = 1, 2, 3). @param {string} s @returns {number[]} */
function zahlenListe(s) {
  const out = /** @type {number[]} */ ([]);
  for (const m of s.matchAll(/(\D*)(\d+)/g)) {
    const n = Number(m[2]), von = out.at(-1);
    if (von !== undefined && /[-–]|bis/i.test(m[1])) for (let k = von + 1; k < n; k += 1) out.push(k);
    out.push(n);
  }
  return out;
}

/**
 * The part of a number list before "OG" that names storeys, read from the end. A number with dot always does; one without dot only as
 * a single digit, ascending and not counted by another word ("Los 3 OG"). In doubt nothing: the task then means all upper storeys.
 * @param {string} liste @param {string} davor text before the list @param {boolean} mehrzahl "3 Obergeschosse" is a count
 * @returns {string}
 */
function geschossTeil(liste, davor, mehrzahl) {
  const teile = [...liste.matchAll(/(\d+)(\.?)/g)];
  const andere = ANDERE_ZAHL.test(davor);
  let ab = liste.length, folge = Infinity;
  for (const m of teile.reverse()) {
    const n = Number(m[1]), letzte = folge === Infinity;
    if (!m[2] && (andere || (letzte && mehrzahl) || n > 9 || n >= folge)) return letzte || !liste.endsWith(".") ? "" : liste.slice(ab);
    ab = m.index; folge = n;
  }
  return liste;
}

/** Name of a task without its outline number ("1.2 OG Mauerwerk" is no 2nd storey). @param {any} task @returns {string} */
function ohneGliederung(task) {
  const text = String(task?.name || ""), g = String(task?.planner_gliederung || "");
  return g && text.startsWith(`${g} `) ? text.slice(g.length + 1) : text.replace(/^\s*\d+(?:\.\d+)+\.?\s+/, "");
}

/**
 * Upper storeys a task names by number, in the usual spellings.
 * @param {any} task @returns {number[]} empty = none named by number
 */
export function obergeschosse(task) {
  const text = ohneGliederung(task);
  const vor = [...text.matchAll(OG_ZAHL_VOR)].flatMap((m) => zahlenListe(geschossTeil(m[1], text.slice(0, m.index), !!m[2])));
  return vor.length ? vor : [...text.matchAll(OG_ZAHL_NACH)].flatMap((m) => zahlenListe(m[1]));
}

/**
 * Does a task name a storey, and is it this one? Slabs: level = storey BELOW the slab ("Decke über EG" = 0), base slab = lowest.
 * @param {any} task @param {{art: string, level: number}} el
 * @param {{oben: number, unten: number}} grenzen top storey level and lowest slab level of the model
 * @returns {boolean} true also when the task names no storey
 */
export function geschossPasst(task, el, grenzen) {
  if (el.art === "dach") return true;
  const text = String(task?.name || "");
  if (el.art === "decke" && /bodenplatte/i.test(text)) return el.level === grenzen.unten;
  const og = obergeschosse(task);
  const proben = [
    [/\bKG\b|\bUG\b|keller/i.test(text), el.level < 0 && !(el.art === "decke" && el.level === grenzen.unten)],
    [/\bEG\b|erdgeschoss/i.test(text), el.level === 0],
    [og.length > 0, og.includes(el.level)],
    [!og.length && /\bOG\b|obergeschoss/i.test(text), el.level > 0],
    [/\bDG\b|dachgeschoss|kniestock|giebel/i.test(text), el.level === grenzen.oben],
  ];
  const genannt = proben.filter(([nennt]) => nennt);
  return genannt.length === 0 || genannt.some(([, passt]) => passt);
}

/**
 * Element list of the plan model with stable GUIDs (drawn elements: the same as the IFC export, via the passed guid function; hull
 * elements: a key "huelle|…", they have no drawn record).
 * @param {any} plan usePlanModel result (model, hatHuelle — false leaves the hull out: it is only the default house —, envOpenings, customWalls, customColumns, customSlabs, customRoofs, customWindows, customStairs),
 *   plus regelOeffnungen = the rule openings (studio list or regelOeffnungenAusPlan)
 * @param {(quelle: string, el: any) => string} guidVon e.g. (q, el) => bauteilGuid(projektId, q, el)
 * @returns {Array<{guid: string, art: string, level: number, quelle: string}>}
 */
export function elementeAusPlan(plan, guidVon) {
  /** @type {Array<{guid: string, art: string, level: number, quelle: string}>} */
  const out = [];
  const huelle = plan?.hatHuelle === false ? null : plan?.model;
  for (const w of huelle?.walls || []) out.push({ guid: huelleSchluessel("wand", w.level, w.edge), art: "wand", level: Number(w.level) || 0, quelle: "huelle" });
  for (const s of huelle?.slabs || []) out.push({ guid: huelleSchluessel("decke", s.level, s.kehlbalkenlage ? "k" : ""), art: "decke", level: Number(s.level) || 0, quelle: "huelle" });
  if (plan?.dachform && plan.dachform !== "flach" && huelle?.walls?.length) out.push({ guid: huelleSchluessel("dach", 0, ""), art: "dach", level: 0, quelle: "huelle" });
  const regel = new Map((huelle ? plan?.regelOeffnungen || [] : []).map((/** @type {any} */ o) => [regelSchluessel(o), Number(o.level) || 0]));
  for (const [guid, level] of regel) out.push({ guid, art: "fenster", level, quelle: "huelle" });
  const quellen = [["customWalls", "wand"], ["customColumns", "stuetze"], ["customSlabs", "decke"], ["customRoofs", "dach"],
    ["envOpenings", "fenster"], ["customWindows", "fenster"], ["customStairs", "treppe"]];
  for (const [q, art] of quellen) {
    for (const [i, el] of (Array.isArray(plan?.[q]) ? plan[q] : []).entries()) {
      // a drawn opening has no storey of its own, it is that of its wall
      const level = q === "customWindows" ? (plan.customWalls || []).find((/** @type {any} */ w, /** @type {number} */ k) => (w._idx ?? k) === el?.wallIdx)?.level : el?.level;
      out.push({ guid: guidVon(q, { _idx: i, ...el }), art, level: Number(level) || 0, quelle: q });
    }
  }
  return out;
}

/**
 * Key of the rule openings (automatic windows, automatic entrance door) of a hull edge: they have no record of their own, so the
 * windows of one edge and storey are ONE element, the entrance door another.
 * @param {{kind?: string, level?: number, edge?: number}} o @returns {string}
 */
export function regelSchluessel(o) {
  return huelleSchluessel("fenster", Number(o.level) || 0, o.kind === "door" ? `tuer${Number(o.edge) || 0}` : Number(o.edge) || 0);
}

/** Key of a hull element. @param {string} art @param {number} level @param {string|number} teil edge index or "" @returns {string} */
export function huelleSchluessel(art, level, teil) {
  return `huelle|${art}|${level}|${teil}`;
}

/** Kind of the studio's meshes (userData.kind) → list the element comes from. */
const MESH_QUELLE = Object.freeze({ wall: "customWalls", column: "customColumns", cslab: "customSlabs", croof: "customRoofs", stair: "customStairs" });

/**
 * Key of the element a studio mesh shows, equal to `guid` of elementeAusPlan.
 * @param {any} ud userData of the mesh (kind, id, level, edge, scope)
 * @param {(quelle: string, id: any) => string} guidVon GUID of a drawn element by list and _idx
 * @returns {string|null} null = no element of the schedule (zones, canopy, chimney, penetrations)
 */
export function schluesselAusMesh(ud, guidVon) {
  if (!ud?.kind) return null;
  if (ud.kind === "wallShell") return huelleSchluessel("wand", ud.level, ud.edge);
  if (ud.kind === "slab") return huelleSchluessel("decke", ud.level, ud.kehlbalkenlage ? "k" : "");
  if (ud.kind === "globalroof" || ud.kind === "gaube") return huelleSchluessel("dach", 0, "");
  const q = MESH_QUELLE[/** @type {keyof typeof MESH_QUELLE} */ (ud.kind)];
  if (q) return ud.id === undefined ? null : guidVon(q, ud.id);
  if (ud.scope === "auto") return regelSchluessel(ud);
  if (ud.layer === "openings" && ud.id !== undefined && ud.kind !== "durchbruch") return guidVon(ud.scope === "env" ? "envOpenings" : "customWindows", ud.id);
  return null;
}

/** Selection type of the studio → list the element comes from. */
const AUSWAHL_QUELLE = Object.freeze({ wall: "customWalls", column: "customColumns", slab: "customSlabs", roof: "customRoofs", stair: "customStairs" });

/**
 * Key of the selected element, equal to `guid` of elementeAusPlan (Plan 2030 D2).
 * @param {any} sel selection entry of the studio ({type, index, scope?, kind?, level?, edge?})
 * @param {(quelle: string, id: any) => string} guidVon as in schluesselAusMesh
 * @returns {string|null} null = no element of the schedule
 */
export function schluesselAusAuswahl(sel, guidVon) {
  if (sel?.type === "hullwall") return huelleSchluessel("wand", sel.level, sel.edge);
  if (sel?.type === "autowin") return regelSchluessel(sel);
  if (sel?.type === "opening") return sel.index === undefined ? null : guidVon(sel.scope === "env" ? "envOpenings" : "customWindows", sel.index);
  const q = AUSWAHL_QUELLE[/** @type {keyof typeof AUSWAHL_QUELLE} */ (sel?.type)];
  return q && sel.index !== undefined ? guidVon(q, sel.index) : null;
}

/**
 * Element states at a date.
 * @param {any[]} tasks @param {Array<{guid: string, art: string, level: number}>} elemente @param {number} ms
 * @returns {{elemente: Array<{guid: string, art: string, level: number, zustand: "offen"|"laeuft"|"fertig"|"ohne", vorgang: string|null, explizit: boolean}>,
 *   jeArt: Record<string, {offen: number, laeuft: number, fertig: number, ohne: number}>, sichtbar: string[]}}
 *   vorgang = the linked task that ends last; sichtbar = GUIDs of elements under construction or finished
 */
export function bauteilStand(tasks, elemente, ms) {
  const gueltig = (Array.isArray(tasks) ? tasks : []).filter((t) => sollAnteil(t, ms) !== null);
  const sammel = sammelvorgaenge(gueltig);
  const liste = gueltig.map((t) => ({ t, arten: sammel.has(t) ? [] : artenVon(t), start: Date.parse(t.start_date), ende: vorgangEnde(t.end_date) }));
  /** @type {Map<string, typeof liste>} */
  const explizit = new Map();
  for (const v of liste) for (const g of Array.isArray(v.t.bauteil_guids) ? v.t.bauteil_guids : []) explizit.set(g, [...(explizit.get(g) || []), v]);
  const els = Array.isArray(elemente) ? elemente : [];
  const waende = els.filter((e) => e.art === "wand").map((e) => e.level), decken = els.filter((e) => e.art === "decke").map((e) => e.level);
  const grenzen = { oben: waende.length ? Math.max(...waende) : 0, unten: decken.length ? Math.min(...decken) : 0 };
  const out = [];
  /** @type {Record<string, {offen: number, laeuft: number, fertig: number, ohne: number}>} */
  const jeArt = {};
  for (const e of els) {
    const fest = explizit.get(e.guid);
    const passend = fest || liste.filter((v) => v.arten.includes(e.art) && geschossPasst(v.t, e, grenzen));
    /** @type {"offen"|"laeuft"|"fertig"|"ohne"} */
    let zustand = "ohne";
    if (passend.length) {
      const ende = Math.max(...passend.map((v) => v.ende)), start = Math.min(...passend.map((v) => v.start));
      zustand = ms >= ende ? "fertig" : ms <= start ? "offen" : "laeuft";
    }
    const letzter = passend.reduce((/** @type {any} */ b, v) => (!b || v.ende > b.ende ? v : b), null);
    out.push({ guid: e.guid, art: e.art, level: e.level, zustand, vorgang: letzter ? String(letzter.t.name || letzter.t.trade || "") : null, explizit: !!fest });
    const z = (jeArt[e.art] = jeArt[e.art] || { offen: 0, laeuft: 0, fertig: 0, ohne: 0 });
    z[zustand] += 1;
  }
  return { elemente: out, jeArt, sichtbar: out.filter((e) => e.zustand === "laeuft" || e.zustand === "fertig").map((e) => e.guid) };
}
