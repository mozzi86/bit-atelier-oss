// bauherrNeuigkeiten.js — what a release changes for the client, and the message
// that tells them (user 24.12.2026: "every update of the portal sends a message
// that says what is new").
//
// The office page compares each projection it is about to release with the live
// one and keeps the differences; nachrichtText() turns them into a short German
// letter. The app has no mail service of its own, so the page opens the finished
// message in the user's mail program or WhatsApp — sending stays with the user.
//
// In:  projections (bauherrProjektion.js), the greeting. Out: plain objects and
//      text. Pure, no side effects.

import { BAUHERR_FELDER } from './bauherrProjektion.js';
import { istPhaseZeile } from './bauherrZeitstrahl.js';
import { istSchrittZeile } from './bauherrSchritte.js';

/** Fields that do not make a row new for the client: ids, the storage name of the file. */
const OHNE = new Set(['project_id', 'datei']);

/** Same value whatever the key order (jsonb reorders keys); empty values count as missing. @param {unknown} v @returns {unknown} */
function gleichform(v) {
  if (Array.isArray(v)) return v.map(gleichform);
  if (!v || typeof v !== 'object') return v === '' || v === undefined ? null : v;
  const o = /** @type {Record<string, unknown>} */ (v);
  return Object.keys(o).sort().map((k) => [k, gleichform(o[k])]).filter(([, w]) => w !== null);
}

/**
 * @typedef {{ schluessel: string, art: 'phase'|'schritt'|'foto'|'dokument'|'plan'|'kosten'|'termin'|'rechnung'|'modell'|'moeblierung'|'sonst', neu: boolean, titel: string }} Neuigkeit
 */

/** @type {Readonly<Record<string, Neuigkeit['art']>>} */
const ART = Object.freeze({
  BauherrFoto: 'foto', BauherrDokument: 'dokument', BauherrPlan: 'plan', BauherrKosten: 'kosten', BauherrTermin: 'termin',
  BauherrRechnung: 'rechnung', BauherrModell: 'modell', BauherrMoeblierung: 'moeblierung',
});

/**
 * Difference between the live projection and the one about to go out.
 * @param {string} art projection kind @param {string} quelleId source record
 * @param {Record<string, any>|null|undefined} alt live row, only when it is released
 * @param {Record<string, any>} neu projection to release
 * @returns {Neuigkeit|null} null when the client sees no difference; the project row (greeting, name) is no news
 */
export function neuigkeit(art, quelleId, alt, neu) {
  if (art === 'BauherrProjekt' || art === 'BauherrBeteiligter') return null;
  const felder = (BAUHERR_FELDER[art] || []).filter((f) => !OHNE.has(f));
  if (alt && felder.every((f) => JSON.stringify(gleichform(alt[f])) === JSON.stringify(gleichform(neu[f])))) return null;
  return {
    schluessel: `${art}:${quelleId}`, neu: !alt, titel: String(neu.titel || neu.nummer || '').replace(/\.(pdf|jpe?g|png|docx|xlsx)$/i, ''),
    art: istPhaseZeile(neu) ? 'phase' : istSchrittZeile(neu) ? 'schritt' : ART[art] || 'sonst',
  };
}

/**
 * Adds later differences to earlier ones that were not sent yet: one entry per
 * row, and a row that was new stays new.
 * @param {Neuigkeit[]} bisher @param {Neuigkeit[]} dazu @returns {Neuigkeit[]}
 */
export function neuigkeitenSammeln(bisher, dazu) {
  const m = new Map(bisher.map((n) => [n.schluessel, n]));
  for (const n of dazu) m.set(n.schluessel, { ...n, neu: n.neu || m.get(n.schluessel)?.neu === true });
  return [...m.values()];
}

/**
 * The differences as sentences for the client, most important first.
 * @param {Neuigkeit[]} liste @returns {string[]}
 */
export function neuigkeitenZeilen(liste) {
  /** @param {Neuigkeit['art']} a */
  const von = (a) => liste.filter((n) => n.art === a);
  const zeilen = [];
  if (von('phase').length) zeilen.push('Der Zeitstrahl zeigt, wo wir stehen und was die nächsten Meilensteine sind.');
  for (const n of von('schritt')) zeilen.push(`${n.neu ? 'Neuer Schritt' : 'Schritt aktualisiert'}: ${n.titel}`);
  if (von('modell').length) zeilen.push('Das 3D-Modell ist neu.');
  for (const n of von('plan')) zeilen.push(`${n.neu ? 'Neuer Plan' : 'Plan aktualisiert'}: ${n.titel}`);
  for (const n of von('dokument')) zeilen.push(`${n.neu ? 'Neues Dokument' : 'Dokument aktualisiert'}: ${n.titel}`);
  const fotos = von('foto').length;
  if (fotos) zeilen.push(fotos === 1 ? 'Ein neues Bild' : `${fotos} neue Bilder`);
  if (von('kosten').length) zeilen.push('Die Kosten sind aktualisiert.');
  for (const n of von('termin')) zeilen.push(`${n.neu ? 'Neuer Termin' : 'Termin geändert'}: ${n.titel}`);
  for (const n of von('rechnung')) zeilen.push(`${n.neu ? 'Neue Rechnung' : 'Rechnung aktualisiert'}: ${n.titel}`);
  if (von('moeblierung').length) zeilen.push('Die Möblierung ist aktualisiert.');
  for (const n of von('sonst')) zeilen.push(`${n.neu ? 'Neu' : 'Aktualisiert'}: ${n.titel}`);
  return zeilen;
}

/** Longest list in the message; a mail link cannot carry much more on Windows. */
const MAX_ZEILEN = 10;

/**
 * The message. Its tone follows the office's greeting in the portal: "ihr/euch" there means "euer Haus" here.
 * @param {{ neuigkeiten: Neuigkeit[], hinweis?: string, projekt?: string, link: string }} e
 * @returns {{ betreff: string, text: string }}
 */
export function nachrichtText({ neuigkeiten, hinweis = '', projekt = '', link }) {
  const kopf = hinweis.trim().split('\n')[0].trim();
  const anrede = kopf && kopf.length <= 60 && /,$/.test(kopf) ? kopf : 'Guten Tag,';
  const plural = /\b(ihr|euch|euer|eure[mnrs]?)\b/.test(hinweis);
  const du = !plural && /\b(du|dir|dich|dein(e[mnrs]?)?)\b/.test(hinweis);
  const zeilen = neuigkeitenZeilen(neuigkeiten);
  const gezeigt = zeilen.length > MAX_ZEILEN ? [...zeilen.slice(0, MAX_ZEILEN - 1), `und ${zeilen.length - MAX_ZEILEN + 1} weitere Neuigkeiten`] : zeilen;
  return {
    betreff: `${projekt ? `${projekt}: ` : ''}Neues im Bauherrenportal`,
    text: [
      anrede, '', `${plural ? 'euer' : du ? 'dein' : 'Ihr'} Haus ist jetzt auf dem neuesten Stand.`, '',
      ...(gezeigt.length ? ['Das ist neu:', ...gezeigt.map((z) => `- ${z}`), ''] : []),
      `Hier ${plural ? 'geht es zu eurem' : du ? 'geht es zu deinem' : 'geht es zu Ihrem'} Portal: ${link}`,
    ].join('\n'),
  };
}

/** Addresses out of a free text ("a@example.com, b@example.org"), without duplicates. @param {unknown} s @returns {string[]} */
export const empfaengerLesen = (s) => [...new Set(String(s ?? '').split(/[\s,;]+/).filter((a) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a)))];

/** @param {string[]} an @param {string} betreff @param {string} text @returns {string} link that opens the mail program */
export const mailLink = (an, betreff, text) => `mailto:${an.map(encodeURIComponent).join(',').replace(/%40/g, '@')}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
