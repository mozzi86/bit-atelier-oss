// projektLader.js — loading rows of the open project so that nothing of the project before stays or arrives late.
//
// In:  laden(projektId) → Promise of the rows, setze(rows). Out: a function to call with the open project on every change, and without argument to reload. No React.

/**
 * @template T
 * @param {(projektId: string) => Promise<T>} laden @param {(wert: T) => void} setze @param {T} leer value while a newly opened project loads
 * @returns {(projektId?: string|null) => Promise<void>} without argument the open project is reloaded; a reload keeps the shown rows until the answer is there;
 *   a change clears them at once, and an answer for a project that is no longer open is dropped (an error is passed on)
 */
export function projektLader(laden, setze, leer) {
  /** @type {string|null} */
  let offen = null;
  return async (projektId) => {
    const id = projektId === undefined ? offen : projektId || null;
    if (id !== offen) { offen = id; setze(leer); }
    if (!id) return;
    const wert = await laden(id);
    if (offen === id) setze(wert);
  };
}
