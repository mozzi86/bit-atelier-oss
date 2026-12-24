// bauherrZeitstrahl.js — the way from the design to the finished house as the
// client sees it: phases, where the project stands, the next milestones
// (user 24.12.2026).
//
// A phase is an office row `Bemusterung` with `schritt: true, phase: true`:
// `schritt` keeps it out of the sample lists like the next steps
// (bauherrSchritte.js), `phase` tells it apart from them. It travels in the
// existing kind BauherrBemusterung, so the database whitelist (0016) carries it
// without a migration:
//   titel, raum (order as text), gewerk (PHASE_GEWERK marks a phase), status
//   (state), optionen: 'zeit' (period as text) and one entry per point whose key
//   holds number, state and milestone flag ("p2-aktuell-m").
// A phase never asks for a decision; the client says yes on the step cards.
//
// The period is free text on purpose ("Januar bis Februar 2027"): these are
// plans, an exact day would read like a promise.
//
// In:  office rows / projection rows. Out: plain objects. Pure, no imports.

/** Value of `gewerk` that marks a projection as a phase. */
export const PHASE_GEWERK = 'Zeitstrahl';

/**
 * States of a phase and of its points.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const PHASE_STAENDE = Object.freeze([
  Object.freeze({ id: 'erledigt', label: 'Erledigt' }),
  Object.freeze({ id: 'aktuell', label: 'Läuft gerade' }),
  Object.freeze({ id: 'offen', label: 'Kommt noch' }),
]);

/** @param {unknown} v @returns {string} trimmed text, '' otherwise */
const text = (v) => (typeof v === 'string' ? v.trim() : '');
/** @param {unknown} v @returns {string} known state, 'offen' otherwise */
const stand = (v) => (PHASE_STAENDE.some((s) => s.id === v) ? String(v) : 'offen');

/**
 * @typedef {{ name: string, text: string, stand: string, meilenstein: boolean }} PhasenPunkt
 * @typedef {{ titel: string, reihenfolge: number, stand: string, zeit: string, punkte: PhasenPunkt[] }} Phase
 */

/** @param {Record<string, any>|null|undefined} q office row @returns {boolean} */
export const istPhase = (q) => q?.schritt === true && q?.phase === true;
/** @param {Record<string, any>|null|undefined} z projection row @returns {boolean} */
export const istPhaseZeile = (z) => z?.gewerk === PHASE_GEWERK;

/**
 * Office row → fields of the projection BauherrBemusterung (not yet stripped).
 * @param {Record<string, any>} q @returns {Record<string, unknown>}
 */
export function phaseProjektion(q) {
  /** @type {Record<string, unknown>[]} */
  const optionen = text(q.zeit) ? [{ schluessel: 'zeit', beschreibung: text(q.zeit) }] : [];
  (Array.isArray(q.punkte) ? q.punkte : []).filter((p) => text(p?.name)).forEach((p, i) => {
    optionen.push({ schluessel: `p${i + 1}-${stand(p.stand)}${p.meilenstein === true ? '-m' : ''}`, titel: text(p.name), beschreibung: text(p.text) });
  });
  return { titel: text(q.gegenstand), raum: String(Number(q.reihenfolge) || 0), gewerk: PHASE_GEWERK, status: stand(q.stand), optionen };
}

/**
 * Projection row → phase for the screen.
 * @param {Record<string, any>} z @returns {Phase}
 */
export function phaseLesen(z) {
  const optionen = /** @type {any[]} */ (Array.isArray(z?.optionen) ? z.optionen : []);
  return {
    titel: text(z?.titel), reihenfolge: Number(z?.raum) || 0, stand: stand(z?.status),
    zeit: text(optionen.find((o) => o?.schluessel === 'zeit')?.beschreibung),
    punkte: optionen.flatMap((o) => {
      const m = /^p\d+-(erledigt|aktuell|offen)(-m)?$/.exec(String(o?.schluessel));
      return m ? [{ name: text(o.titel), text: text(o.beschreibung), stand: m[1], meilenstein: Boolean(m[2]) }] : [];
    }),
  };
}

/**
 * Released rows → phases in order, the phase the project stands in and the next milestones.
 * Current = the first phase marked 'aktuell', else the first one that is not done.
 * @param {Record<string, any>[]} zeilen projection rows @param {number} [anzahl] how many milestones
 * @returns {{ phasen: Phase[], aktuell: number, meilensteine: (PhasenPunkt & { phase: string })[] }} aktuell: index, -1 when all is done
 */
export function zeitstrahl(zeilen, anzahl = 3) {
  const phasen = zeilen.filter(istPhaseZeile).map(phaseLesen).sort((a, b) => a.reihenfolge - b.reihenfolge);
  const laufend = phasen.findIndex((p) => p.stand === 'aktuell');
  return {
    phasen,
    aktuell: laufend >= 0 ? laufend : phasen.findIndex((p) => p.stand !== 'erledigt'),
    meilensteine: phasen.flatMap((p) => p.punkte.filter((x) => x.meilenstein && x.stand !== 'erledigt').map((x) => ({ ...x, phase: p.titel }))).slice(0, anzahl),
  };
}

/** Marks in front of a point in the office's text field. */
const ZEICHEN = Object.freeze({ erledigt: 'x', aktuell: '>', offen: '-' });

/**
 * Points as the office types them, one per line: state mark, "!" for a milestone, "name: text".
 * @param {ReadonlyArray<Record<string, any>>|undefined} punkte @returns {string}
 */
export const phasenPunkteSchreiben = (punkte) => (punkte || [])
  .map((p) => `${ZEICHEN[/** @type {keyof typeof ZEICHEN} */ (stand(p.stand))]}${p.meilenstein ? '!' : ''} ${p.name}${p.text ? `: ${p.text}` : ''}`).join('\n');

/** The reverse; a line without a mark is open. @param {unknown} s @returns {PhasenPunkt[]} */
export function phasenPunkteLesen(s) {
  return String(s ?? '').split('\n').map((z) => z.trim()).filter(Boolean).flatMap((z) => {
    const m = /^(?:([x>-])(!)?\s+|(!)\s*)?(.*)$/i.exec(z);
    const rest = (m?.[4] || '').trim();
    if (!rest) return [];
    const zeichen = (m?.[1] || '-').toLowerCase();
    const i = rest.indexOf(':');
    return [{
      name: i < 0 ? rest : rest.slice(0, i).trim(), text: i < 0 ? '' : rest.slice(i + 1).trim(),
      stand: zeichen === 'x' ? 'erledigt' : zeichen === '>' ? 'aktuell' : 'offen', meilenstein: Boolean(m?.[2] || m?.[3]),
    }];
  });
}

/** @param {string} name @param {boolean} [meilenstein] */
const punkt = (name, meilenstein = false) => Object.freeze({ name, text: '', stand: 'offen', meilenstein });

/**
 * Usual way of a house that a general contractor builds. No periods: they are entered per project.
 * @type {ReadonlyArray<Readonly<Record<string, any>>>}
 */
export const PHASEN_VORLAGEN = Object.freeze([
  { gegenstand: 'Entwurf', stand: 'aktuell', punkte: [punkt('Wünsche und Grundstück geklärt'), punkt('Kosten geschätzt'), punkt('Entwurf bestätigt', true)] },
  { gegenstand: 'Aufträge', stand: 'offen', punkte: [punkt('Bauantrag beauftragt', true), punkt('Angebote für Vermessung, Baugrund und Statik'), punkt('Fachleute beauftragt', true)] },
  { gegenstand: 'Grundlagen', stand: 'offen', punkte: [punkt('Grundstück vermessen'), punkt('Baugrundgutachten liegt vor'), punkt('Statik vorbemessen')] },
  { gegenstand: 'Eingabe', stand: 'offen', punkte: [punkt('Pläne an Vermessung und Statik angepasst'), punkt('Nachbarn informiert'), punkt('Bauantrag eingereicht', true)] },
  { gegenstand: 'Vergabe', stand: 'offen', punkte: [punkt('Anfrage an Generalunternehmer verschickt'), punkt('Angebote verglichen'), punkt('Generalunternehmer beauftragt', true)] },
  { gegenstand: 'Baufreigabe', stand: 'offen', punkte: [punkt('Baugenehmigung erteilt', true), punkt('Standsicherheit und Wärmeschutz nachgewiesen'), punkt('Baubeginn angezeigt')] },
  { gegenstand: 'Hausbau', stand: 'offen', punkte: [punkt('Baubeginn', true), punkt('Rohbau und Dach'), punkt('Ausbau'), punkt('Einzug', true)] },
].map((p) => Object.freeze({ ...p, punkte: Object.freeze(p.punkte) })));
