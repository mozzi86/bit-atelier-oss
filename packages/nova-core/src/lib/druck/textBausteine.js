// textBausteine.js — office library of text blocks for the approval paperwork and the client documents (22.12.2026, PLAN-10X
// "Bürobibliothek" item 4): reasons for an exemption (§ 31 Abs. 2 BauGB), the neighbours' declaration and list of documents, the
// introduction of a report. Written once, used in every project.
//
// A block never carries project facts. Where one belongs it has a placeholder in square brackets. Those of FAKTEN are filled from the
// project when the document is PRINTED, not when the block is inserted — the text in the project keeps "[beantragter Wert]", so a
// value changed later cannot leave an old number in the request. Every other placeholder stays and is highlighted in the draft.
//
// Base stock here (GRUNDTEXTE, read-only), office blocks as entity `TextBaustein` {scope: "buero", art, titel, text, basiert_auf?, nda?},
// no project_id. An office block never covers a base block, it names it in `basiert_auf`.
// `nda: true` = stored from a project with the NDA marker (finding BIB-3): every person sees the block, the command for agents
// (scripts/dokumentkette.mjs textbausteine) leaves it out.
//
// The base texts are drafting aids, no legal advice: [ASSUMED] wording along § 31 Abs. 2 BauGB (principles of the plan not affected,
// one of the three grounds, neighbours' interests considered), to be checked per case by the person who signs.
//
// In:  TextBaustein records, project and exemption records. Out: ARTEN, GRUNDTEXTE, textBausteine(), textBausteineFuerAgenten(), platzhalterFuellen(),
//      offenePlatzhalter(), neutralisieren(), neuerTextBaustein(), istEigenerText(), zeilenAusFeld(), zeilenAnhaengen(). Pure.

/** @typedef {'befreiung'|'nachbar_erklaerung'|'nachbar_unterlagen'|'bericht_einleitung'} TextArt */
/** @typedef {{schluessel: string, art: TextArt, titel: string, text: string, herkunft: 'grundbestand'|'buero', id?: string, basiert_auf?: string|null, nda?: boolean}} TextBaustein */

/** Kinds of blocks with their display name (German = i18n key). @type {Readonly<Record<TextArt, string>>} */
export const ARTEN = Object.freeze({
  befreiung: 'Begründung einer Befreiung', nachbar_erklaerung: 'Erklärung der Nachbarn', nachbar_unterlagen: 'Vorgelegte Unterlagen', bericht_einleitung: 'Einleitung eines Berichts',
});

/** Longest text of a block, characters: about one page. [ASSUMED] */
export const TEXT_MAX = 4000;

const g = (/** @type {string} */ schluessel, /** @type {TextArt} */ art, /** @type {string} */ titel, /** @type {string} */ text) =>
  Object.freeze(/** @type {TextBaustein} */ ({ schluessel, art, titel, text, herkunft: 'grundbestand' }));

/** @type {ReadonlyArray<TextBaustein>} */
export const GRUNDTEXTE = Object.freeze([
  g('bef-grundzuege', 'befreiung', 'Grundzüge der Planung', 'Die Grundzüge der Planung werden nicht berührt: Die Abweichung betrifft nur [Bauteil oder Maß]; Art der Nutzung, Bauweise und Anordnung der Gebäude bleiben wie im Bebauungsplan vorgesehen.'),
  g('bef-staedtebaulich', 'befreiung', 'Städtebaulich vertretbar', 'Die Abweichung ist städtebaulich vertretbar: [Grund, z. B. vergleichbare Gebäude in der Umgebung mit Anschrift].'),
  g('bef-haerte', 'befreiung', 'Nicht beabsichtigte Härte', 'Die Einhaltung der Festsetzung würde zu einer offenbar nicht beabsichtigten Härte führen: [Grund aus Grundstück oder Bestand].'),
  g('bef-allgemeinwohl', 'befreiung', 'Wohl der Allgemeinheit', 'Gründe des Wohls der Allgemeinheit erfordern die Befreiung: [Grund, z. B. Wohnbedarf in der Gemeinde].'),
  g('bef-nachbarn', 'befreiung', 'Nachbarliche Interessen', 'Nachbarliche Interessen sind gewürdigt: Die Abstandsflächen liegen auf dem eigenen Grundstück [Nachweis im Lageplan prüfen]; Belichtung und Besonnung der Nachbargrundstücke ändern sich nicht wesentlich [prüfen].'),
  g('bef-gering', 'befreiung', 'Geringe Abweichung', 'Die Abweichung ist gering: beantragt wird [beantragter Wert] statt [Wert laut Plan].'),
  g('bef-gelaende', 'befreiung', 'Geländeverlauf', 'Das Gelände fällt auf dem Baugrundstück um [Höhenunterschied in m]. Die Festsetzung geht von ebenem Gelände aus und lässt sich hier nur mit [Folge, z. B. Stützmauer oder Abgrabung] einhalten.'),
  g('bef-wohnflaeche', 'befreiung', 'Wohnraum ohne mehr Grundfläche', 'Die Abweichung schafft [Fläche in m²] nutzbare Wohnfläche im Dachgeschoss, ohne zusätzlichen Boden zu versiegeln.'),
  g('bef-vergleich', 'befreiung', 'Vergleichbare Befreiungen', 'Im Geltungsbereich des Bebauungsplans [Bebauungsplan] wurden vergleichbare Befreiungen erteilt: [Anschriften oder Aktenzeichen].'),
  g('nb-mit-befreiung', 'nachbar_erklaerung', 'Zustimmung mit Befreiungen', 'Ich habe / Wir haben die oben genannten Unterlagen eingesehen und stimme(n) dem Bauvorhaben einschließlich der beantragten Befreiungen zu. Die Nachbarn unterschreiben zusätzlich den Lageplan und jede Bauzeichnung.'),
  g('nb-ohne-befreiung', 'nachbar_erklaerung', 'Zustimmung ohne Befreiungen', 'Ich habe / Wir haben die oben genannten Unterlagen eingesehen und stimme(n) dem Bauvorhaben zu. Die Nachbarn unterschreiben zusätzlich den Lageplan und jede Bauzeichnung.'),
  g('nb-kenntnis', 'nachbar_erklaerung', 'Nur Kenntnisnahme', 'Ich habe / Wir haben die oben genannten Unterlagen eingesehen. Mit der Unterschrift ist keine Zustimmung zum Bauvorhaben verbunden.'),
  g('nu-standard', 'nachbar_unterlagen', 'Lageplan und Bauzeichnungen', 'Lageplan\nBauzeichnungen (Grundrisse, Schnitt, Ansichten)'),
  g('nu-befreiung', 'nachbar_unterlagen', 'Mit Antrag auf Befreiung', 'Lageplan\nBauzeichnungen (Grundrisse, Schnitt, Ansichten)\nAntrag auf Befreiung'),
  g('nu-aussen', 'nachbar_unterlagen', 'Abstandsflächen und Außenanlagen', 'Abstandsflächenplan\nFreiflächenplan mit Geländehöhen und Einfriedung'),
  g('be-stand', 'bericht_einleitung', 'Planungsstand', 'Dieser Bericht fasst den Planungsstand vom [Datum] zusammen. Er ist die Grundlage für das nächste Gespräch und ersetzt keine Genehmigungs- oder Ausführungsunterlagen.'),
  g('be-kosten', 'bericht_einleitung', 'Kosten sind Schätzungen', 'Alle Kosten in diesem Bericht sind Schätzungen zum genannten Stand. Verbindliche Preise liegen erst mit den Angeboten der Firmen vor.'),
  g('be-entscheidung', 'bericht_einleitung', 'Offene Entscheidungen', 'Bis zum [Termin] werden Entscheidungen zu folgenden Punkten benötigt: [Punkte].'),
]);

/**
 * The library: base stock, then the office blocks by title. Records without a known kind, title or text are left out.
 * @param {any[]|null|undefined} zeilen TextBaustein records
 * @param {TextArt} [art] only this kind
 * @returns {TextBaustein[]}
 */
export function textBausteine(zeilen, art) {
  const buero = (Array.isArray(zeilen) ? zeilen : [])
    .filter((z) => z?.scope === 'buero' && Object.hasOwn(ARTEN, z.art) && String(z.titel || '').trim() && String(z.text || '').trim())
    .map((z) => /** @type {TextBaustein} */ ({ schluessel: `buero:${z.id}`, id: String(z.id), art: z.art, titel: String(z.titel), text: String(z.text), herkunft: 'buero', basiert_auf: z.basiert_auf || null, ...(z.nda === true ? { nda: true } : {}) }))
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  return [...GRUNDTEXTE, ...buero].filter((b) => !art || b.art === art);
}

/**
 * The library for agents: without the blocks that came from an NDA project (finding BIB-3).
 * @param {any[]|null|undefined} zeilen TextBaustein records @returns {{bausteine: TextBaustein[], ausgelassen: number}} ausgelassen = number left out
 */
export function textBausteineFuerAgenten(zeilen) {
  const alle = textBausteine(zeilen), bausteine = alle.filter((b) => !b.nda);
  return { bausteine, ausgelassen: alle.length - bausteine.length };
}

const text = (/** @type {unknown} */ v) => String(v ?? '').trim();

/**
 * Placeholders that name a fact of the project or of one exemption, with their value ('' = unknown).
 * @param {any} projekt @param {any} [befreiung] @returns {Record<string, string>}
 */
function fakten(projekt, befreiung) {
  const gen = projekt?.genehmigung || {};
  return {
    'Bauvorhaben': text(projekt?.name), 'Anschrift Baugrundstück': [text(projekt?.address), text(projekt?.city)].filter(Boolean).join(', '), 'Bauherr': text(projekt?.client),
    'Gemeinde': text(gen.gemeinde), 'Bebauungsplan': text(gen.bebauungsplan), 'Flurnummer': text(gen.flurnummer), 'Gemarkung': text(gen.gemarkung),
    'Bauaufsichtsbehörde': text(gen.behoerde), 'Entwurfsverfasser': text(gen.verfasser),
    'Festsetzung': text(befreiung?.festsetzung), 'Wert laut Plan': text(befreiung?.plan_wert), 'beantragter Wert': text(befreiung?.antrag_wert),
  };
}

/**
 * Fills the placeholders whose fact is known; all others stay as they are (and are highlighted by the document).
 * @param {string} t @param {{projekt?: any, befreiung?: any, datum?: string}} e
 * @returns {string}
 */
export function platzhalterFuellen(t, { projekt, befreiung, datum }) {
  const f = { ...fakten(projekt, befreiung), Datum: text(datum) };
  return String(t ?? '').replace(/\[([^\][]+)\]/g, (ganz, name) => (Object.hasOwn(f, name) && f[/** @type {keyof typeof f} */ (name)]) || ganz);
}

/** Placeholders still in a text, each once, without brackets. @param {string} t @returns {string[]} */
export function offenePlatzhalter(t) {
  return [...new Set([...String(t ?? '').matchAll(/\[([^\][]+)\]/g)].map((m) => m[1]))];
}

/**
 * Takes the facts of a project out of a text before it goes into the office library: the known values become their placeholders.
 * Finds only the exact values of the record — a surname inside a sentence or a description of the plot is not recognised, so the
 * card shows the result for reading before it is stored.
 * @param {string} t @param {{projekt?: any, befreiung?: any}} e
 * @returns {string}
 */
export function neutralisieren(t, { projekt, befreiung }) {
  const f = fakten(projekt, befreiung);
  delete f.Festsetzung; // "Kniestock" is the subject of the reason, not a project fact
  /** @type {Array<[string, string]>} */
  const ersatz = Object.entries(f).map(([name, wert]) => [wert, `[${name}]`]);
  ersatz.push([text(projekt?.address), '[Anschrift Baugrundstück]'], [text(projekt?.city), '[Gemeinde]'], [text(projekt?.city).replace(/^\d{5}\s+/, ''), '[Gemeinde]']);
  let aus = String(t ?? '');
  // longest first: the full address before the street, "0,75 m" before anything inside it
  for (const [wert, platz] of ersatz.filter(([w]) => w.length >= 3).sort((a, b) => b[0].length - a[0].length)) {
    const muster = new RegExp(`(?<![\\p{L}\\p{N}\\[])${wert.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
    aus = aus.replace(muster, platz);
  }
  return aus;
}

/**
 * Record of an office block.
 * @param {{art: TextArt, titel: string, text: string, basiert_auf?: string|null, nda?: boolean}} e nda = the text comes from an NDA project
 * @returns {{scope: 'buero', art: TextArt, titel: string, text: string, basiert_auf: string|null, nda?: true}}
 * @throws {Error} plain German text
 */
export function neuerTextBaustein(e) {
  if (!Object.hasOwn(ARTEN, e.art)) throw new Error(`Art des Textbausteins unbekannt: ${e.art}`);
  const titel = text(e.titel);
  const inhalt = String(e.text ?? '').split('\n').map((z) => z.trim()).join('\n').trim();
  if (!titel) throw new Error('Titel fehlt');
  if (!inhalt) throw new Error('Text fehlt');
  if (inhalt.length > TEXT_MAX) throw new Error(`Text zu lang: ${inhalt.length} Zeichen, höchstens ${TEXT_MAX}`);
  return { scope: 'buero', art: e.art, titel, text: inhalt, basiert_auf: e.basiert_auf || null, ...(e.nda === true ? { nda: /** @type {const} */ (true) } : {}) };
}

/**
 * True when a field holds text of its own, i.e. not empty and not exactly a block of the library: replacing it would lose typed text
 * (finding BIB-10). The neighbours' declarations exclude each other, so a new one replaces the old instead of being appended.
 * @param {string} feld current text of the field @param {TextBaustein[]} bausteine blocks of the kind (textBausteine()) @returns {boolean}
 */
export function istEigenerText(feld, bausteine) {
  const glatt = (/** @type {string} */ s) => String(s ?? '').split('\n').map((z) => z.trim()).filter(Boolean).join('\n');
  const f = glatt(feld);
  return !!f && !bausteine.some((b) => glatt(b.text) === f);
}

/**
 * Lines of a project field that is a list by definition (reasons of an exemption, documents shown) but may have been stored as one text
 * by an agent or a script (finding BIB-5). Untrimmed, so it also serves a text field while typing.
 * @param {unknown} v @returns {string[]}
 */
export function zeilenAusFeld(v) {
  if (Array.isArray(v)) return v.map((z) => String(z ?? ''));
  return typeof v === 'string' && v ? v.split('\n') : [];
}

/** Appends the lines of a block that are not there yet. @param {string[]|string|null|undefined} zeilen @param {string} neu @returns {string[]} */
export function zeilenAnhaengen(zeilen, neu) {
  const aus = zeilenAusFeld(zeilen).map((z) => z.trim()).filter(Boolean);
  for (const z of String(neu).split('\n').map((x) => x.trim()).filter(Boolean)) if (!aus.includes(z)) aus.push(z);
  return aus;
}
