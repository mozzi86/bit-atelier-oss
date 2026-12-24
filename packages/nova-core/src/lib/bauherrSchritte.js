// bauherrSchritte.js — the "next steps" of a client: what they can say yes to,
// what it means and what it costs (user 24.12.2026: the portal must be quiet and
// make the next decision easy).
//
// A step is an office row `Bemusterung` with `schritt: true` — an existing
// decision kind of the client portal, so the database whitelist
// (0016, BauherrBemusterung) carries it without a migration:
//   titel, raum (order as text), gewerk (SCHRITT_GEWERK marks a step), status
//   (state of the price), optionen (named text blocks: KEYS below).
// schrittProjektion() writes that shape, schrittLesen() reads it back; no other
// module knows the encoding.
//
// A yes in the portal is NOT a contract with a third party: as long as the price
// is an estimate it only starts the matter (schrittKnopf, schrittFussnote).
//
// In:  office rows / projection rows. Out: plain objects. Pure, no imports.

/** Value of `gewerk` that marks a projection as a step. */
export const SCHRITT_GEWERK = 'Nächster Schritt';

/**
 * State of a step. `entwurf`: the client confirms the design; `schaetzung`: the
 * price is an estimate; `angebot`: a binding offer is there; `beauftragt` and
 * `erledigt`: nothing left to decide.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const SCHRITT_STAENDE = Object.freeze([
  Object.freeze({ id: 'entwurf', label: 'Entwurf bestätigen' }),
  Object.freeze({ id: 'schaetzung', label: 'Preis geschätzt' }),
  Object.freeze({ id: 'angebot', label: 'Angebot liegt vor' }),
  Object.freeze({ id: 'beauftragt', label: 'Beauftragt' }),
  Object.freeze({ id: 'erledigt', label: 'Erledigt' }),
]);

/** Text blocks inside `optionen`; every other key is a point of the plan (p1, p2 …). */
const BLOCK = Object.freeze({ kosten: '1', kurz: 'kurz', warum: 'warum', danach: 'danach', plan: 'plan' });

/** @param {unknown} v @returns {string} trimmed text, '' otherwise */
const text = (v) => (typeof v === 'string' ? v.trim() : '');
/** @param {unknown} v @returns {number|null} finite amount in euro */
const betrag = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * @typedef {{ name: string, text: string }} SchrittPunkt a point of the plan, e.g. a bore hole
 * @typedef {{ titel: string, reihenfolge: number, stand: string, kurz: string, warum: string, danach: string,
 *   kosten_brutto: number|null, kosten_titel: string, plan_titel: string, punkte: SchrittPunkt[] }} Schritt
 *   kosten_brutto in euro incl. VAT; plan_titel: title of the released document that shows the step
 */

/** @param {Record<string, any>|null|undefined} q office row @returns {boolean} */
export const istSchritt = (q) => q?.schritt === true;
/** @param {Record<string, any>|null|undefined} z projection row @returns {boolean} */
export const istSchrittZeile = (z) => z?.gewerk === SCHRITT_GEWERK;

/**
 * Office row → fields of the projection BauherrBemusterung (not yet stripped).
 * @param {Record<string, any>} q
 * @returns {Record<string, unknown>}
 */
export function schrittProjektion(q) {
  const kosten = betrag(q.kosten_brutto);
  /** @type {Record<string, unknown>[]} */
  const optionen = [];
  if (kosten !== null) optionen.push({ schluessel: BLOCK.kosten, titel: text(q.kosten_titel) || 'Kosten', mehrkosten_brutto: Math.round(kosten * 100) / 100 });
  for (const k of /** @type {const} */ (['kurz', 'warum', 'danach'])) if (text(q[k])) optionen.push({ schluessel: BLOCK[k], beschreibung: text(q[k]) });
  if (text(q.plan_titel)) optionen.push({ schluessel: BLOCK.plan, titel: text(q.plan_titel) });
  (Array.isArray(q.punkte) ? q.punkte : []).filter((p) => text(p?.name)).forEach((p, i) => {
    optionen.push({ schluessel: `p${i + 1}`, titel: text(p.name), beschreibung: text(p.text) });
  });
  return {
    titel: text(q.gegenstand), raum: String(Number(q.reihenfolge) || 0), gewerk: SCHRITT_GEWERK,
    status: SCHRITT_STAENDE.some((s) => s.id === q.stand) ? q.stand : 'schaetzung', optionen,
  };
}

/**
 * Projection row → step for the screen.
 * @param {Record<string, any>} z
 * @returns {Schritt}
 */
export function schrittLesen(z) {
  const optionen = Array.isArray(z?.optionen) ? z.optionen : [];
  /** @param {string} k */
  const o = (k) => optionen.find((/** @type {any} */ x) => x?.schluessel === k) || {};
  return {
    titel: text(z?.titel), reihenfolge: Number(z?.raum) || 0, stand: text(z?.status) || 'schaetzung',
    kurz: text(o(BLOCK.kurz).beschreibung), warum: text(o(BLOCK.warum).beschreibung), danach: text(o(BLOCK.danach).beschreibung),
    kosten_brutto: betrag(o(BLOCK.kosten).mehrkosten_brutto), kosten_titel: text(o(BLOCK.kosten).titel),
    plan_titel: text(o(BLOCK.plan).titel),
    punkte: optionen.filter((/** @type {any} */ x) => /^p\d+$/.test(String(x?.schluessel))).map((/** @type {any} */ x) => ({ name: text(x.titel), text: text(x.beschreibung) })),
  };
}

/**
 * Label of the yes button (i18n key); '' when nothing is left to decide.
 * @param {string} stand SCHRITT_STAENDE id
 * @returns {string}
 */
export function schrittKnopf(stand) {
  if (stand === 'entwurf') return 'Passt so';
  if (stand === 'schaetzung') return 'Ja, in die Wege leiten';
  if (stand === 'angebot') return 'Beauftragen';
  return '';
}

/**
 * One line that says what the yes means (i18n key), shown once per state.
 * Liability: an estimate must not read like an order to a third party.
 * @param {string} stand
 * @returns {string}
 */
export function schrittFussnote(stand) {
  if (stand === 'schaetzung') return 'Bei geschätzten Preisen ist ein Ja noch kein Auftrag. Erst kommt das genaue Angebot, dann wird unterschrieben.';
  if (stand === 'angebot') return 'Das Büro bereitet den Auftrag zur Unterschrift vor.';
  return '';
}

/**
 * Templates of the steps before a building application. Texts only — prices are
 * entered per project, an invented figure would be read as an offer.
 * @type {ReadonlyArray<Readonly<Record<string, any>>>}
 */
export const SCHRITT_VORLAGEN = Object.freeze([
  Object.freeze({
    gegenstand: 'Entwurf bestätigen', stand: 'entwurf', kurz: 'Wenn Grundrisse und Ansichten passen, geht es mit dem Bauantrag weiter.',
    danach: 'Der Bauantrag wird mit diesem Entwurf ausgearbeitet.', punkte: [],
  }),
  Object.freeze({
    gegenstand: 'Vermessung', stand: 'schaetzung', kurz: 'Ein Vermesser misst Grundstück und Höhen genau ein.',
    warum: 'Der Bauantrag braucht einen Lageplan mit gemessenen Höhen. Danach steht fest, wie hoch das Haus sitzt.',
    danach: 'Der Vermesser schickt ein Angebot. Nach dem Auftrag misst er vor Ort.', punkte: [],
  }),
  Object.freeze({
    gegenstand: 'Baugrundgutachten', stand: 'schaetzung', kurz: 'Ein Gutachter bohrt an wenigen Stellen und prüft, was unter dem Haus liegt.',
    warum: 'Das Gutachten zeigt, wie tief der Fels liegt, ob Wasser im Hang steht und wie das Haus gegründet wird. Es schützt vor teuren Überraschungen beim Aushub.',
    danach: 'Der Gutachter schickt ein Angebot. Nach dem Auftrag bohrt er und schreibt den Bericht.', punkte: [],
  }),
  Object.freeze({
    gegenstand: 'Statik', stand: 'schaetzung', kurz: 'Ein Tragwerksplaner berechnet Decken, Stützen, Wände und Dach.',
    warum: 'Ohne Standsicherheitsnachweis darf nicht gebaut werden. Er legt fest, wie dick Decken und Stützen werden.',
    danach: 'Der Tragwerksplaner schickt ein Angebot und beginnt nach dem Auftrag mit der Berechnung.', punkte: [],
  }),
]);
