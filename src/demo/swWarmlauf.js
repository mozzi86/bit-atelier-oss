// Warm-up of the offline build: the files of the IFC check and viewer pages (list WARMUP in the generated sw.js, scripts/sw-inhalt.mjs)
// go into the cache without the user having opened a model before. The service worker loads them only when a page asks for it; this is
// the only place that asks. The former trigger was deleted with the online demo (83-02), and nothing was warmed since (BO-2).
//
// In:  the browser objects (navigator.serviceWorker, window). Out: planeWarmlauf().

/** Longest wait for an idle moment, milliseconds (same value as the former trigger, 69-04). */
const LEERLAUF_MS = 8000;
/** Fixed delay where requestIdleCallback is missing (Safari), milliseconds. */
const ERSATZ_MS = 3000;

/**
 * Sends the one 'warmup' message of this page as soon as a worker controls it and the page is idle. Call it once, before registering:
 * a first visit gets its controller only later (controllerchange). The worker skips what it already has, so later starts load nothing.
 * Nothing is sent when the browser asks to save data (about 1.8 MB compressed).
 * @param {{sw: ServiceWorkerContainer, fenster?: Window & typeof globalThis}} p
 * @returns {boolean} true when the warm-up is planned
 */
export function planeWarmlauf({ sw, fenster = window }) {
  if (/** @type {any} */ (fenster.navigator)?.connection?.saveData) return false;
  const senden = () => sw.controller?.postMessage({ typ: 'warmup' });
  const imLeerlauf = () => {
    if (typeof fenster.requestIdleCallback === 'function') fenster.requestIdleCallback(senden, { timeout: LEERLAUF_MS });
    else fenster.setTimeout(senden, ERSATZ_MS);
  };
  if (sw.controller) imLeerlauf();
  else sw.addEventListener('controllerchange', imLeerlauf, { once: true });
  return true;
}
