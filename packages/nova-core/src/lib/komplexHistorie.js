// Undo history of the site data of the designer page (plot, building envelopes, blocks, location) — 115-05d (C-2 … C-4).
//
// One history per page instead of one per editor: the page (ComplexDesigner) outlives its tabs, so the history outlives a tab
// switch, and every writer of the site group lands in the same order of steps — drawing on the plan, dragging on the map, the
// parcel import, "Neu schätzen", the massing page moving the plot.
//
// A step is the state BEFORE a change, with a running number and a label. The number is page-wide (naechsteNr), so several
// histories of one page (site data, building model, massing bodies) can be undone in ONE order: neuesterVerlauf picks the history
// whose next step is the newest.
//
// A gesture (pointer held down) is one step: the first change inside it stores the state of the press, the later ones nothing.
// Typing into one field works the same way (an input group): consecutive changes of the same group (field + input element) are one
// step until the input loses focus (eingabeEnde), another change, a gesture or an undo comes in between.
//
// A state taken over from elsewhere (another writer's save, a decided conflict) rebases the history (komplexHistorieUmbasieren)
// instead of always clearing it.
//
// In:  snapshots (JSON-serialisable values). Out: new history objects (never mutated) and the snapshot to restore.
// Pure, no React, no DOM. Lives in @core because the draft core must not import @designer.
import { UNDO_MAX } from "./undoStack.js";

/**
 * @typedef {{nr: number, label: string, werte: any}} Schritt
 * @typedef {{past: Schritt[], future: Schritt[], ziehe: boolean, gemerkt: boolean, gruppe?: string|null}} KomplexHistorie
 *   gruppe = the input group of the newest step (typing into one field), null/absent = none open
 */

let zaehler = 0;
/** The next page-wide step number (strictly increasing). @returns {number} */
export function naechsteNr() { zaehler += 1; return zaehler; }

/** Empty history. @returns {KomplexHistorie} */
export function leereKomplexHistorie() {
  return { past: [], future: [], ziehe: false, gemerkt: false, gruppe: null };
}

const gleich = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Remembers `vorher` (the state before a change) as one step and clears the redo branch. Inside a gesture only the first change
 * is stored; likewise inside an open input group (`gruppe` equal to the group of the newest step). A state equal to the newest
 * stored one is not stored twice.
 * @param {KomplexHistorie} h
 * @param {any} vorher state before the change
 * @param {{label?: string, nr?: number, max?: number, gruppe?: string|null}} [o] label shown after an undo; nr default: the next
 *   page-wide number; gruppe = input group of this change (typing into one field), null = none (every change its own step)
 * @returns {KomplexHistorie}
 */
export function aufzeichnen(h, vorher, { label = "", nr = undefined, max = UNDO_MAX, gruppe = null } = {}) {
  // a typed change belongs to its input group, not to an open gesture: the click into the field opens a gesture that closes only
  // 80 ms after the release (ComplexDesigner), and the first keystroke may fall inside it - it must not be a step of its own
  const g = gruppe || null;
  if (!g && h.ziehe && h.gemerkt) return h;
  if (g && h.gruppe === g && h.past.length) return h.future.length ? { ...h, future: [] } : h;
  const gemerkt = g ? h.gemerkt : h.ziehe;
  const letzter = h.past[h.past.length - 1];
  if (letzter && gleich(letzter.werte, vorher)) return { ...h, future: [], gemerkt, gruppe: g };
  const past = [...h.past, { nr: nr ?? naechsteNr(), label, werte: vorher }];
  while (past.length > max) past.shift();
  return { past, future: [], ziehe: h.ziehe, gemerkt, gruppe: g };
}

/**
 * The input group is over (the field lost focus): the next change is a step of its own.
 * @param {KomplexHistorie} h @returns {KomplexHistorie}
 */
export function eingabeEnde(h) {
  return h.gruppe ? { ...h, gruppe: null } : h;
}

/** A gesture begins (pointer down); it also closes an open input group. @param {KomplexHistorie} h @returns {KomplexHistorie} */
export function gesteStart(h) {
  return h.ziehe ? h : { ...h, ziehe: true, gemerkt: false, gruppe: null };
}

/** The gesture is over (pointer up). @param {KomplexHistorie} h @returns {KomplexHistorie} */
export function gesteEnde(h) {
  return !h.ziehe && !h.gemerkt ? h : { ...h, ziehe: false, gemerkt: false };
}

/**
 * The gesture was cancelled (Esc) and the editor wrote the state of the press back: the step this gesture stored is taken off
 * again — only when the newest step really equals the state now. The gesture stays open until the pointer is released.
 * @param {KomplexHistorie} h
 * @param {any} aktuell the state now (after the editor restored it)
 * @returns {KomplexHistorie}
 */
export function gesteAbbrechen(h, aktuell) {
  const letzter = h.past[h.past.length - 1];
  if (!(h.ziehe && h.gemerkt && letzter && gleich(letzter.werte, aktuell))) return h;
  return { ...h, past: h.past.slice(0, -1), gemerkt: false };
}

/**
 * Undo: the newest step's state, the state now goes to redo under the same number and label.
 * @param {KomplexHistorie} h
 * @param {any} aktuell the state now
 * @returns {{historie: KomplexHistorie, werte: any, label: string, nr: number}|null} null when there is nothing to undo
 */
export function schrittZurueck(h, aktuell) {
  const s = h.past[h.past.length - 1];
  if (!s) return null;
  return { historie: { past: h.past.slice(0, -1), future: [...h.future, { nr: s.nr, label: s.label, werte: aktuell }], ziehe: false, gemerkt: false },
    werte: s.werte, label: s.label, nr: s.nr };
}

/**
 * Redo: the mirror of schrittZurueck.
 * @param {KomplexHistorie} h
 * @param {any} aktuell the state now
 * @returns {{historie: KomplexHistorie, werte: any, label: string, nr: number}|null} null when there is nothing to redo
 */
export function schrittVor(h, aktuell) {
  const s = h.future[h.future.length - 1];
  if (!s) return null;
  return { historie: { past: [...h.past, { nr: s.nr, label: s.label, werte: aktuell }], future: h.future.slice(0, -1), ziehe: false, gemerkt: false },
    werte: s.werte, label: s.label, nr: s.nr };
}

/**
 * One order for several histories of a page: which one holds the step Strg+Z (or Strg+Y) means now. Undo takes the history whose
 * newest step has the highest number; redo the one whose next redo step has the lowest (steps come back in the order they were made).
 * @template T
 * @param {Array<{name: T, zurueckNr?: number|null, vorNr?: number|null}>} verlaeufe per history: number of its newest undo step and
 *   of its next redo step (null / absent = it has none)
 * @param {"zurueck"|"vor"} [richtung]
 * @returns {T|null} the name of the history to use, null when none has a step
 */
export function neuesterVerlauf(verlaeufe, richtung = "zurueck") {
  /** @type {{name: T, nr: number}|null} */
  let wahl = null;
  for (const v of Array.isArray(verlaeufe) ? verlaeufe : []) {
    const nr = richtung === "vor" ? v.vorNr : v.zurueckNr;
    if (nr == null || !Number.isFinite(nr)) continue;
    if (!wahl || (richtung === "vor" ? nr < wahl.nr : nr > wahl.nr)) wahl = { name: v.name, nr };
  }
  return wahl ? wahl.name : null;
}

/**
 * 115-05d (C-5): the history after a state taken over from elsewhere (another writer's stored state merged in, a decided conflict).
 * Plan §7 rebases every snapshot three ways (base = the state before the take-over, mine = the snapshot, foreign = the state after).
 * For the site group this is done at the level of the WHOLE group, because the group is one unit that is never mixed (K6c,
 * komplexAbgleich.js: a parcel from one side with buildings or a north angle from the other breaks the geometry - pixel
 * coordinates hang on site_parcel.m_per_px and the location). Per snapshot that three-way merge has only three outcomes:
 *   - the take-over did not touch the group's core fields → every snapshot stays as it is (the history is kept unchanged);
 *   - a snapshot equals the state before or after the take-over → after the merge it equals the state now: an empty step;
 *   - otherwise both sides changed the group → a conflict; the snapshot cannot be rebuilt without mixing the unit, and every older
 *     snapshot builds on it.
 * So a take-over that changes the group's core leaves no usable step: the history starts empty (the open gesture stays open, so
 * the rest of a drag is still one step). There are no renumbered elements to follow here (umbenanntJeListe of the building model):
 * the site lists carry their own string ids, a save never renumbers them.
 * @param {KomplexHistorie} h
 * @param {Record<string, any>} alt the site group before the take-over
 * @param {Record<string, any>} neu the site group after the take-over
 * @param {ReadonlyArray<string>} [kern] the fields that decide (default: all keys of both); derived fields stay out
 * @returns {KomplexHistorie} the same object when nothing changes
 */
export function komplexHistorieUmbasieren(h, alt, neu, kern) {
  const felder = kern ?? [...new Set([...Object.keys(alt || {}), ...Object.keys(neu || {})])];
  const auswahl = (/** @type {Record<string, any>} */ w) => felder.map((k) => w?.[k] ?? null);
  if (gleich(auswahl(alt), auswahl(neu))) return h;
  if (!h.past.length && !h.future.length) return h;
  return { past: [], future: [], ziehe: h.ziehe, gemerkt: false, gruppe: null };
}

/**
 * The history of ONE value whose editor records only its own writes (furniture of the Innenausbau tab): a value that arrives from
 * anywhere else - another project, the late load, a discard, another tab's save - ends the history, because each step is a
 * complete snapshot of the value before and would bring the old state back over the new one (finding A-1).
 * @param {KomplexHistorie} h
 * @param {any} vorher the value shown before
 * @param {any} jetzt the value shown now
 * @param {any} eigener the value the editor itself wrote last (same object as `jetzt` = an own write)
 * @returns {KomplexHistorie} the same object when nothing changes, else an empty history
 */
export function historieNachStand(h, vorher, jetzt, eigener) {
  return vorher === jetzt || jetzt === eigener ? h : komplexHistorieUmbasieren(h, { wert: vorher }, { wert: jetzt });
}

/** Numbers of the newest undo step and the next redo step of a history, for neuesterVerlauf. @param {KomplexHistorie} h */
export function verlaufNummern(h) {
  return { zurueckNr: h.past.length ? h.past[h.past.length - 1].nr : null, vorNr: h.future.length ? h.future[h.future.length - 1].nr : null };
}
