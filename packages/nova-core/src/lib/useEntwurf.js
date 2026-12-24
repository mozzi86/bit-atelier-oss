// useEntwurf.js — unsaved input of a form that belongs to a project record (plan 23.12.2026, part B1). The cost control cards copied the
// record into their state with an effect on [project]; every reload of the projects — also the one after saving ANOTHER card — threw
// typed input away. Here the draft only ends when it is saved, discarded, equal to the stored value, or the project changes.
//
// In:  the stored value of the form (any JSON), the project id. Out: entwurfStand() (pure, tested), useEntwurf() (hook).

import { useCallback, useState } from 'react';
import { kanonisch } from './csg/basisHash.js';

/** @template T @typedef {{projektId: string|null, basis: string, wert: T}} Entwurf basis = canonical text of the stored value when typing began */

/**
 * What a form shows now.
 * @template T
 * @param {Entwurf<T>|null} z draft, null = nothing typed
 * @param {T} gespeichert stored value now
 * @param {string|null} projektId
 * @returns {{entwurf: T, offen: boolean, fremdGeaendert: boolean}} offen = differs from the stored value; fremdGeaendert = the stored
 *   value changed after typing began (another tab, the script)
 */
export function entwurfStand(z, gespeichert, projektId) {
  const jetzt = kanonisch(gespeichert);
  if (!z || z.projektId !== projektId || kanonisch(z.wert) === jetzt) return { entwurf: gespeichert, offen: false, fremdGeaendert: false };
  return { entwurf: z.wert, offen: true, fremdGeaendert: z.basis !== jetzt };
}

/**
 * @template T
 * @param {T} gespeichert stored value of the form @param {string|null} projektId
 * @returns {{entwurf: T, setEntwurf: (v: T | ((alt: T) => T)) => void, offen: boolean, fremdGeaendert: boolean, verwerfen: (nur?: T) => void}}
 *   verwerfen(nur) = only when the draft is still this value (what was typed while saving stays)
 */
export function useEntwurf(gespeichert, projektId) {
  const [z, setZ] = useState(/** @type {Entwurf<T>|null} */ (null));
  const setEntwurf = useCallback((/** @type {T | ((alt: T) => T)} */ v) => setZ((alt) => {
    const s = entwurfStand(alt, gespeichert, projektId);
    const wert = typeof v === 'function' ? /** @type {(alt: T) => T} */ (v)(s.entwurf) : v;
    return { projektId, basis: s.offen && alt ? alt.basis : kanonisch(gespeichert), wert };
  }), [gespeichert, projektId]);
  const verwerfen = useCallback((/** @type {T} */ nur) => setZ((alt) => (nur !== undefined && alt && alt.wert !== nur ? alt : null)), []);
  return { ...entwurfStand(z, gespeichert, projektId), setEntwurf, verwerfen };
}
