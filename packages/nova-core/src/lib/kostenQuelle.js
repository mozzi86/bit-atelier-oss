// kostenQuelle.js — where the cost lens of the BIM studio gets its amounts from (user 23.12.2026: "Kosten-Brille").
//
// Package boundary: the lens is drawn in @designer, the amounts are calculated in @ava (document chain, cost per element), and
// @designer may not import @ava. The app root registers the source here as an async loader (dynamic import → own chunk), the same
// pattern as @core/lib/werkstattAbleitung.js. A mirror without the tender module registers nothing: the lens then says that the
// cost source is missing instead of showing empty colours.
//
// The registration arrives after start (the app root loads it lazily to keep the entry chunk small), so readers can wait for it:
// aufKostenQuelle() tells them when a source was registered or removed.
//
// In:  a loader registered by the app root. Out: registriereKostenQuelle(), hatKostenQuelle(), aufKostenQuelle(), kostenQuelle().
//      No I/O of its own.

/**
 * @typedef {object} KostenQuelle
 * @property {(projektId: string) => Promise<any>} laden reads everything the amounts are made from (records of the document chain,
 *   model filters, the building record); rejects when a record cannot be read
 * @property {(geladen: any, e: {bauteile: any[], brutto?: boolean, mitSteigerung?: boolean|null}) => any} rechnen
 *   the split over the classified elements (KostenVerteilung of @ava/lib/kostenJeBauteil.js), euros; pure
 */

/** @type {null | (() => Promise<KostenQuelle>)} */
let lader = null;
/** @type {null | Promise<KostenQuelle>} */
let geladen = null;
/** @type {Set<() => void>} */
const hoerer = new Set();
const melden = () => { for (const fn of hoerer) { try { fn(); } catch { /* a reader's error must not stop the others */ } } };

/**
 * Register the cost source (app root: `() => import("@ava/lib/kostenBrilleDaten").then((m) => m.KOSTEN_QUELLE)`).
 * @param {() => Promise<KostenQuelle>} loader async loader of the source
 * @returns {() => void} unregister (tests)
 */
export function registriereKostenQuelle(loader) {
  lader = typeof loader === "function" ? loader : null;
  geladen = null;
  melden();
  return () => { lader = null; geladen = null; melden(); };
}

/**
 * Be told when a cost source is registered or removed (shape of React's useSyncExternalStore: subscribe).
 * @param {() => void} fn
 * @returns {() => void} unsubscribe
 */
export function aufKostenQuelle(fn) {
  hoerer.add(fn);
  return () => { hoerer.delete(fn); };
}

/** @returns {boolean} is a cost source registered (full app, not a mirror without the tender module)? */
export const hatKostenQuelle = () => lader !== null;

/** @returns {Promise<KostenQuelle|null>} the source (loaded once; a failed load is tried again), null without registration */
export function kostenQuelle() {
  if (!lader) return Promise.resolve(null);
  if (!geladen) geladen = lader().catch((err) => { geladen = null; throw err; });
  return geladen;
}
