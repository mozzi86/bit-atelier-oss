// useAussenraumAngaben.js — traffic counts, wind direction and day of the outdoor maps (Plan 2030 D4), shared by the massing studio and the
// variant space. Kept per project in this browser only (localStorage): inputs of a quick study, no project data. One fixed key holds all
// projects, so the registry browserSpeicher.js names it in the cookie policy and "Lokale Einstellungen löschen" removes it.
import { useState } from "react";

/** Storage key: {[project id]: Angaben}; "ohne" stands for no project. Registered in @core/lib/browserSpeicher.js. */
export const AUSSENRAUM_SCHLUESSEL = "bit-aussenraum";
/** First version: one key per project ("bit-aussenraum-<id>"), which no deletion reached; taken over once. */
const ALT_PRAEFIX = "bit-aussenraum-";

/** @typedef {{dtv: Record<string, number>, wind: number, tag: number}} Angaben  vehicles/day per road class, degrees, day of the year */
/** @type {Angaben} */
const START = { dtv: {}, wind: 240, tag: 80 };

/** All projects' entries; a broken entry counts as empty. @param {Storage} ort @returns {Record<string, Partial<Angaben>>} */
function alleLesen(ort) {
  try {
    const x = JSON.parse(ort.getItem(AUSSENRAUM_SCHLUESSEL) || "{}");
    return x && typeof x === "object" && !Array.isArray(x) ? x : {};
  } catch { return {}; }
}

/** Moves the per-project keys of the first version into the one entry and removes them. @param {Storage} ort */
function altesUebernehmen(ort) {
  const alt = Array.from({ length: ort.length }, (_, i) => ort.key(i)).filter((k) => k?.startsWith(ALT_PRAEFIX));
  if (!alt.length) return;
  const alle = alleLesen(ort);
  for (const k of alt) {
    try { alle[k.slice(ALT_PRAEFIX.length)] ??= JSON.parse(ort.getItem(k) || "{}"); } catch { /* unreadable: dropped */ }
  }
  ort.setItem(AUSSENRAUM_SCHLUESSEL, JSON.stringify(alle));
  for (const k of alt) ort.removeItem(k);
}

/** @param {string|null|undefined} projektId @param {Storage} [ort] storage (tests) @returns {Angaben} */
export function angabenLesen(projektId, ort) {
  try {
    const s = ort ?? localStorage;
    altesUebernehmen(s);
    return { ...START, ...alleLesen(s)[projektId || "ohne"] };
  } catch { return START; }
}

/** @param {string|null|undefined} projektId @param {Angaben} wert @param {Storage} [ort] storage (tests) */
export function angabenSchreiben(projektId, wert, ort) {
  try {
    const s = ort ?? localStorage;
    s.setItem(AUSSENRAUM_SCHLUESSEL, JSON.stringify({ ...alleLesen(s), [projektId || "ohne"]: wert }));
  } catch { /* private mode: the values live until the page closes */ }
}

/**
 * @param {string|null|undefined} projektId
 * @returns {[Angaben, (teil: Partial<Angaben>) => void]}
 */
export function useAussenraumAngaben(projektId) {
  const id = projektId || "ohne";
  const [stand, setStand] = useState(() => ({ id, wert: angabenLesen(id) }));
  const wert = stand.id === id ? stand.wert : angabenLesen(id);
  return [wert, (teil) => {
    const neu = { ...wert, ...teil };
    setStand({ id, wert: neu });
    angabenSchreiben(id, neu);
  }];
}
