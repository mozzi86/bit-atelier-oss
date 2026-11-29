// Debounced save queue for tabs that keep their values in component state (fix/projekt-daten-sync, issue 6:
// the HOAI planner lost typed values on a tab switch because it only saved on its own button).
//
// In:  speichern(wert) -> Promise (the write), wartezeit_ms, optional beiFehler(error).
// Out: { planen(wert), jetzt(), verwerfen(), ausstehend() }.
//   planen     remembers the newest value and (re)starts the timer;
//   jetzt      writes the pending value at once (button, unmount, project switch) and resolves when it is written;
//   verwerfen  drops a pending value (after a reload of foreign data);
//   ausstehend true while a value waits or failed.
// Saves run strictly one after another, so a create is finished (and its record id known) before the next update.
// A failed save keeps its value pending unless a newer one was planned meanwhile.

/**
 * @template T
 * @param {(wert: T) => Promise<unknown>} speichern
 * @param {number} [wartezeit_ms]
 * @param {{ beiFehler?: (e: any) => void }} [opt]
 */
export function entprelltSpeichern(speichern, wartezeit_ms = 1500, opt = {}) {
  /** @type {ReturnType<typeof setTimeout>|null} */
  let timer = null;
  /** @type {{ wert: T }|null} */
  let offen = null;
  /** @type {Promise<void>} */
  let kette = Promise.resolve();

  const ausfuehren = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    const auftrag = offen;
    if (!auftrag) return kette;
    offen = null;
    kette = kette.then(async () => {
      try {
        await speichern(auftrag.wert);
      } catch (e) {
        if (!offen) offen = auftrag; // keep it for the next try, a newer value wins
        opt.beiFehler?.(e);
      }
    });
    return kette;
  };

  return {
    /** @param {T} wert */
    planen(wert) {
      offen = { wert };
      if (timer) clearTimeout(timer);
      timer = setTimeout(ausfuehren, wartezeit_ms);
    },
    jetzt: ausfuehren,
    verwerfen() {
      if (timer) { clearTimeout(timer); timer = null; }
      offen = null;
    },
    ausstehend: () => offen != null,
  };
}
