// First visit of the offline build (22.12.2026): the page starts WITHOUT a service worker, so the chunks it loads before the worker
// takes over pass by the cache. Without a network the next start then failed on exactly the page the user had opened ("error loading
// dynamically imported module"), unless it had been opened a second time online. Once the worker controls the page, the files already
// loaded are named to it and it stores them (build-sw.mjs, message 'besucht').
//
// In:  the browser objects (navigator.serviceWorker, performance, PerformanceObserver), URL base. Out: eigeneAssets(), meldeGeladenes().

/** How long files that were still loading during the hand-over are reported. [ASSUMED] covers a slow mobile line. */
const NACHLAUF_MS = 60000;

/**
 * Own build files among loaded URLs: same origin, below <base>assets/ (the only folder the worker keeps for good).
 * @param {string[]} urls absolute URLs
 * @param {string} herkunft origin of the page
 * @param {string} basis URL base with leading and trailing slash
 * @returns {string[]} without duplicates
 */
export function eigeneAssets(urls, herkunft, basis) {
  return [...new Set(urls.filter((u) => u.startsWith(`${herkunft}${basis}assets/`)))];
}

/**
 * Reports the files of a first visit to the worker. Call it BEFORE registering. Does nothing when a worker already controls the page:
 * then every request went through its cache.
 * @param {{sw: ServiceWorkerContainer, basis: string, fenster?: Window & typeof globalThis}} p
 * @returns {boolean} true when the page waits for the hand-over
 */
export function meldeGeladenes({ sw, basis, fenster = window }) {
  if (sw.controller || typeof fenster.PerformanceObserver !== 'function') return false;
  // the browser keeps 250 entries by default; a first page can load more
  fenster.performance.setResourceTimingBufferSize?.(2000);
  sw.addEventListener('controllerchange', () => {
    const beobachter = new fenster.PerformanceObserver((liste) => {
      const urls = eigeneAssets(liste.getEntries().map((e) => e.name), fenster.location.origin, basis);
      if (urls.length) sw.controller?.postMessage({ typ: 'besucht', urls });
    });
    beobachter.observe({ type: 'resource', buffered: true });
    fenster.setTimeout(() => beobachter.disconnect(), NACHLAUF_MS);
  }, { once: true });
  return true;
}
