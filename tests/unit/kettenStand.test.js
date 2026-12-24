// kettenStand.test.js — inputs, fingerprints and state of the document chain (plan 23.12.2026 § 7, parts B5–B7) on "Prüfmodell A":
// every input group changes the fingerprint when its records change and only then, no document changes without its fingerprint, and the
// states follow the order of the chain. Also the making of documents and the writing of the stamps.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DOKUMENT_KETTEN, ketteNachId } from '@core/lib/dokumentKetten';
import { KETTEN_EINGABEN, eingabeNachId } from '@core/lib/kettenEingaben';
import { gliedHash, kettenStand, kettenstandMit, neuZuErzeugen, stempelSatz, stempelSchreiben } from '@core/lib/kettenStand';
import { basisHash } from '@core/lib/csg/basisHash';
import { berichtAngaben, gliedErzeugen, OFFEN } from '@ava/lib/kettenErzeugen';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';

const kataloge = catalogSeed();
/** Prüfmodell A of the plan § 5, with an exemption, a cost stage and a block with a sheet. @returns {any} */
const modell = () => ({
  projekt: { id: 'pa', name: 'Prüfmodell A', client: 'Bauherr A', address: 'Musterweg 1', city: 'Musterstadt', updated_date: '2026-12-23T08:00:00.000Z',
    bauaufgabe: { gebaeudeart: 'efh', massnahme: 'neubau', standard: 'mittel' }, start_date: '2027-04-01', completion_date: '2028-10-31',
    preissteigerung: { aktiv: true, szenario: 'mittel', preisstand: '2026-08' },
    sparpakete: { deckel_brutto: 180000, basis: [], bausteine: [{ id: 'P1', titel: 'Maler später', aenderungen: [{ oz: '02.01', quantity: 0 }], blatt: { art: 'schrank', breite: 2, tiefe: 0.3, hoehe: 2 } }], pakete: [{ id: 'S1', titel: 'S1', bausteine: ['P1'] }] },
    genehmigung: { gemeinde: 'Musterstadt', bundesland: 'BY' }, befreiungen: [{ festsetzung: 'Kniestock', plan_wert: '0,50 m', antrag_wert: '0,75 m', begruendung: ['Grund'] }],
    nachbar_erklaerung: '', vorgelegte_unterlagen: ['Lageplan'], bericht_einleitung: 'Stand der Planung in [Gemeinde].' },
  positionen: [
    { id: 'a', oz: '01.01', trade: 'Rohbau', short_text: 'Rohbau', unit: 'psch', din276: '331', quantity: 1, unit_price: 100000, ust_satz: 0.19, updated_date: 'x' },
    { id: 'b', oz: '02.01', trade: 'Malerarbeiten', short_text: 'Maler', unit: 'psch', din276: '345', quantity: 1, unit_price: 20000, ust_satz: 0.19 },
  ],
  staende: [{ id: 's1', stufe: 'kostenschaetzung', betrag: 150000, datum: '2026-12-01' }],
  vorgaenge: [{ id: 'v1', trade: 'Rohbau', start_date: '2027-06-01', end_date: '2027-10-31' }, { id: 'v2', trade: 'Malerarbeiten', start_date: '2028-07-01', end_date: '2028-09-30' }],
  schichten: [], ausschreibungen: [], kataloge,
});
/** A changed copy. @param {(d: any) => void} f @param {any} [von] */
const mit = (f, von = modell()) => { const d = structuredClone(von); f(d); return d; };
const hash = (/** @type {string} */ id, /** @type {any} */ d) => basisHash(eingabeNachId(id)?.lies(d) ?? null);
const E = /** @type {const} */ ({ weg: 'app', jetzt: '2026-12-23T14:05:00.000Z' });
const DOKUMENTE = ['lv', 'kostenseite', 'befreiung', 'nachbarn'];
/** Makes documents and stores their stamps, like app and script. @param {any} d @param {string[]} ids */
const erzeugt = (d, ids) => {
  let p = d.projekt;
  for (const id of ids) {
    const daten = { ...d, projekt: p }, r = id === 'bericht' ? { stempelt: ['bericht'], kennzahlen: {} } : /** @type {any} */ (gliedErzeugen(id, daten, { datum: '23.12.2026' }));
    p = { ...p, kettenstand: kettenstandMit(p, stempelSatz(r.stempelt, daten, { ...E, kennzahlen: r.kennzahlen })) };
  }
  return { ...d, projekt: p };
};
const status = (/** @type {any} */ d) => Object.fromEntries(kettenStand(d).map((s) => [s.id, s.status]));
const ALLE = [...DOKUMENTE, 'bericht'];

/** One change per input group that must change its fingerprint. @type {Record<string, (d: any) => void>} */
const AENDERUNG = {
  lv: (d) => { d.positionen[0].quantity = 2; },
  saetze: (d) => { d.projekt.kosten_zuschlaege = { gu_satz: 0.15 }; },
  reserve_vorgabe: (d) => { d.projekt.bauaufgabe.massnahme = 'umbau'; },
  sparplan_basis: (d) => { d.projekt.sparpakete.basis = [{ oz: '01.01', quantity: 0.9 }]; },
  sparplan: (d) => { d.projekt.sparpakete.deckel_brutto = 170000; },
  kostenstaende: (d) => { d.staende[0].betrag = 160000; },
  ps_auswahl: (d) => { d.projekt.preissteigerung.szenario = 'hoch'; },
  ps_reihe: (d) => { d.kataloge.Preisindexreihe.find((/** @type {any} */ r) => r.index_art === 'wohngebaeude').punkte.push({ periode: '2026-11', wert: 143.5, prognose: false }); },
  ps_termine: (d) => { d.vorgaenge[1].end_date = '2028-12-31'; },
  ps_preisstaende: (d) => { d.schichten.push({ id: 'x', position_id: 'a', art: 'vertrag', ep: 100000, stand: '2026-10' }); },
  projektname: (d) => { d.projekt.name = 'Prüfmodell B'; },
  bauherr: (d) => { d.projekt.client = 'Bauherr B'; },
  anschrift: (d) => { d.projekt.address = 'Musterweg 2'; },
  genehmigung: (d) => { d.projekt.genehmigung.flurnummer = '1/2'; },
  befreiungen: (d) => { d.projekt.befreiungen[0].antrag_wert = '0,80 m'; },
  nachbar_texte: (d) => { d.projekt.nachbar_erklaerung = 'Zur Kenntnis genommen.'; },
  einleitung: (d) => { d.projekt.bericht_einleitung = 'Neu'; },
};
/** Changes that no document may care about. @type {Array<[string, (d: any) => void]>} */
const OHNE_WIRKUNG = [
  ['updated_date überall', (d) => { d.projekt.updated_date = '2027-01-01T00:00:00.000Z'; for (const l of [d.positionen, d.staende, d.vorgaenge]) for (const x of l) x.updated_date = '2027'; }],
  ['Reihenfolge der Positionen und Vorgänge', (d) => { d.positionen.reverse(); d.vorgaenge.reverse(); }],
  ['Menge als Text statt Zahl', (d) => { d.positionen[0].quantity = '1'; d.positionen[1].unit_price = '20.000,00'; }],
  ['interne Notiz einer Position', (d) => { d.positionen[0].note = 'intern'; }],
  ['Vorgang eines Gewerks, das das LV nicht hat', (d) => { d.vorgaenge.push({ id: 'v3', trade: 'Gartenbau', start_date: '2029-01-01', end_date: '2029-02-01' }); }],
  ['Reihe einer anderen Gebäudeart', (d) => { d.kataloge.Preisindexreihe.find((/** @type {any} */ r) => r.index_art === 'gewerbe').punkte.push({ periode: '2026-11', wert: 150, prognose: false }); }],
];

describe('Register und Eingabegruppen', () => {
  it('jede eingaben-ID gibt es, jede Gruppe wird benutzt, die alten Schlüssel sind da', () => {
    const benutzt = new Set(DOKUMENT_KETTEN.flatMap((g) => g.eingaben));
    for (const id of benutzt) assert.ok(eingabeNachId(id), id);
    assert.deepEqual(KETTEN_EINGABEN.map((g) => g.id).filter((id) => !benutzt.has(id)), []);
    for (const g of DOKUMENT_KETTEN) for (const k of ['id', 'titel', 'zweck', 'liest', 'ergebnis', 'modul', 'befehl', 'ui', 'nach', 'fassung', 'erzeugung']) assert.ok(k in g, `${g.id}.${k}`);
    assert.ok(ketteNachId('lv')?.liest.includes('Project.bauaufgabe') && ketteNachId('lv')?.liest.includes('LVPosition'));
    assert.ok(ketteNachId('bericht')?.liest.includes('PDF-Dateien der Teile'));
  });
  for (const g of KETTEN_EINGABEN) {
    it(`${g.id}: eine Änderung ändert den Fingerabdruck, ohne Wirkung keiner`, () => {
      const d = modell(), neu = mit(AENDERUNG[g.id]);
      assert.notEqual(hash(g.id, neu), hash(g.id, d));
      for (const [name, f] of OHNE_WIRKUNG) assert.equal(hash(g.id, mit(f)), hash(g.id, d), name);
      assert.ok(g.kennzahl(d).length > 0 && g.kennzahl(neu).length > 0);
    });
  }
  it('nicht eingerechnet: Termine, Preisstände, Reihe, Bauzeit und Szenario zählen nicht', () => {
    const aus = mit((d) => { d.projekt.preissteigerung.aktiv = false; });
    for (const id of ['ps_auswahl', 'ps_reihe', 'ps_termine', 'ps_preisstaende']) assert.equal(hash(id, mit(AENDERUNG[id], aus)), hash(id, aus), id);
  });
});

describe('kein Dokument ändert sich, ohne dass sein Fingerabdruck es merkt', () => {
  const html = (/** @type {string} */ id, /** @type {any} */ d) => /** @type {any} */ (gliedErzeugen(id, d, { datum: '23.12.2026' })).html;
  for (const id of DOKUMENTE) {
    it(id, () => {
      const d = modell();
      for (const [name, f] of [...Object.entries(AENDERUNG), ...OHNE_WIRKUNG]) {
        const neu = mit(f);
        if (html(id, neu) !== html(id, d)) assert.notEqual(gliedHash(id, neu), gliedHash(id, d), `${name}: Dokument anders, Fingerabdruck gleich`);
      }
    });
  }
});

/** Price layers for all positions. @param {any} d */
const mitSchichten = (d) => { d.schichten = d.positionen.map((/** @type {any} */ p) => ({ id: `s-${p.id}`, position_id: p.id, art: 'angebot', ep: p.unit_price, stand: '2026-05' })); };
/** A position of KG 700, which never follows the index. @param {any} d */
const mitKg700 = (d) => { d.positionen.push({ id: 'c', oz: '03.01', trade: 'Planung', short_text: 'Planung', unit: 'psch', din276: '730', quantity: 1, unit_price: 5000, ust_satz: 0.19 }); };
const KOSTEN_DOKUMENTE = ['lv', 'kostenseite'];
/** Changes that leave these documents as they are: [name, documents, preparation, change]. @type {Array<[string, string[], (d: any) => void, (d: any) => void]>} */
const OHNE_FOLGEN = [
  ['Bauherr', KOSTEN_DOKUMENTE, () => {}, AENDERUNG.bauherr],
  ['Anschrift und Ort', KOSTEN_DOKUMENTE, () => {}, (d) => { d.projekt.address = 'Musterweg 2'; d.projekt.city = 'Musterdorf'; }],
  ['Baubeginn und Fertigstellung, alle Gewerke mit eigenem Vorgang', DOKUMENTE, () => {}, (d) => { d.projekt.start_date = '2027-09-01'; d.projekt.completion_date = '2029-03-31'; }],
  ['Baubeginn, nur eine Position der KG 700 ohne Vorgang', DOKUMENTE, mitKg700, (d) => { d.projekt.start_date = '2027-09-01'; }],
  ['Preisstand des Projekts, alle Positionen mit eigenem', DOKUMENTE, mitSchichten, (d) => { d.projekt.preissteigerung.preisstand = '2026-02'; }],
  ['Preisstand der Schicht einer Position der KG 700', DOKUMENTE, mitKg700, (d) => { d.schichten.push({ id: 'x', position_id: 'c', art: 'angebot', ep: 5000, stand: '2025-11' }); }],
  ['LV, Sätze und Termine', ['befreiung', 'nachbarn'], () => {}, (d) => { AENDERUNG.lv(d); AENDERUNG.saetze(d); AENDERUNG.ps_termine(d); }],
  ['Texte für die Nachbarn', [...KOSTEN_DOKUMENTE, 'befreiung'], () => {}, AENDERUNG.nachbar_texte],
];

describe('kein Dokument veraltet, wenn sich an ihm nichts ändert', () => {
  const html = (/** @type {string} */ id, /** @type {any} */ d) => /** @type {any} */ (gliedErzeugen(id, d, { datum: '23.12.2026' })).html;
  for (const [name, ids, vorher, aenderung] of OHNE_FOLGEN) {
    it(name, () => {
      const alt = erzeugt(mit(vorher), DOKUMENTE), neu = mit(aenderung, alt), s = status(neu);
      for (const id of ids) {
        assert.equal(html(id, neu), html(id, alt), `${id}: Dokument geändert`);
        assert.equal(s[id], 'aktuell', id);
      }
      if (ids.includes('kostenseite')) assert.deepEqual([s.sparpakete, s.blaetter], ['aktuell', 'aktuell']);
    });
  }
  it('Baubeginn und Preisstand zählen wieder, sobald eine Position sie braucht', () => {
    const ohneVorgang = (/** @type {any} */ d) => { d.vorgaenge.pop(); }; // the painting trade takes its dates from the project
    const alt = erzeugt(mit(ohneVorgang), DOKUMENTE);
    const lv = kettenStand(mit((d) => { d.projekt.start_date = '2027-09-01'; }, alt)).find((s) => s.id === 'lv');
    assert.deepEqual(lv?.gruende.find((g) => g.eingabe === 'ps_auswahl'), { eingabe: 'ps_auswahl', titel: 'Preissteigerung: Szenario, Preisstand, Bauzeit',
      vorher: 'mittel, Preisstand 08/2026, Bau 04/2027–10/2028', nachher: 'mittel, Preisstand 08/2026, Bau 09/2027–10/2028' });
    assert.equal(status(mit((d) => { d.projekt.preissteigerung.preisstand = '2026-02'; }, alt)).lv, 'veraltet');
  });
  it('Titelblatt des Berichts: Name und Bauherr ja, Anschrift nein', () => {
    const alle = erzeugt(modell(), ALLE);
    const gruende = (/** @type {(d: any) => void} */ f) => kettenStand(mit(f, alle)).find((s) => s.id === 'bericht')?.gruende.map((g) => g.eingabe);
    assert.deepEqual([gruende(AENDERUNG.projektname), gruende(AENDERUNG.bauherr), gruende(AENDERUNG.anschrift)], [['projektname'], ['bauherr'], []]);
  });
});

describe('Status', () => {
  it('noch nie erzeugt → alles erzeugt → aktuell', () => {
    const d = modell();
    assert.deepEqual(status(d), Object.fromEntries(DOKUMENT_KETTEN.map((g) => [g.id, 'nie'])));
    const alle = erzeugt(d, ALLE);
    assert.deepEqual(new Set(Object.values(status(alle))), new Set(['aktuell']));
    assert.equal(alle.projekt.kettenstand.glieder.lv.kennzahlen.brutto, 183009.52);
    assert.equal(alle.projekt.kettenstand.glieder.kostenseite.kennzahlen.brutto, 183009.52);
    // stored and loaded again as JSON
    assert.equal(status(JSON.parse(JSON.stringify(alle))).bericht, 'aktuell');
  });
  it('LV geändert: fünf Glieder veraltet, mit vorher → nachher und Vorgängern', () => {
    const d = mit((x) => { x.positionen[1].quantity = 1.5; }, erzeugt(modell(), ALLE));
    assert.deepEqual(status(d), { sparpakete: 'veraltet', lv: 'veraltet', blaetter: 'veraltet', kostenseite: 'veraltet', befreiung: 'aktuell', nachbarn: 'aktuell', bericht: 'veraltet' });
    const [lv, bericht] = ['lv', 'bericht'].map((id) => kettenStand(d).find((s) => s.id === id));
    // 100.000 + 20.000 = 120.000 → 100.000 + 1,5 × 20.000 = 130.000
    assert.deepEqual(lv?.gruende, [{ eingabe: 'lv', titel: 'Leistungsverzeichnis', vorher: '2 Positionen, 120.000 € netto', nachher: '2 Positionen, 130.000 € netto' }]);
    assert.deepEqual([bericht?.gruende, bericht?.wegen], [[], ['lv', 'kostenseite']]);
  });
  it('zurückgeändert ist wieder aktuell', () => {
    const alle = erzeugt(modell(), ALLE);
    assert.equal(status(mit((x) => { x.positionen[1].quantity = 1; }, mit((x) => { x.positionen[1].quantity = 3; }, alle))).lv, 'aktuell');
  });
  it('nur das LV neu: der Bericht bleibt veraltet, bis er selbst neu gebündelt ist', () => {
    let d = erzeugt(mit((x) => { x.positionen[1].quantity = 1.5; }, erzeugt(modell(), ALLE)), ['lv']);
    assert.deepEqual([status(d).lv, status(d).kostenseite, status(d).bericht], ['aktuell', 'veraltet', 'veraltet']);
    // bundled while the cost page is still the old one: outdated because of the cost page, not of the BoQ
    d = erzeugt(d, ['bericht']);
    assert.deepEqual(kettenStand(d).find((s) => s.id === 'bericht')?.wegen, ['kostenseite']);
    assert.equal(status(erzeugt(d, ['kostenseite', 'bericht'])).bericht, 'aktuell');
  });
  it('Bericht ohne vorhandene Dokumente gebündelt: veraltet', () => { assert.equal(status(erzeugt(modell(), ['bericht'])).bericht, 'veraltet'); });
  it('Termin geändert, Steigerung nicht eingerechnet: nichts veraltet; eingerechnet: die Kostenglieder', () => {
    const aus = erzeugt(mit((d) => { d.projekt.preissteigerung.aktiv = false; }), ALLE);
    assert.deepEqual(new Set(Object.values(status(mit((d) => { d.vorgaenge[0].end_date = '2028-03-31'; d.projekt.start_date = '2027-09-01'; }, aus)))), new Set(['aktuell']));
    const an = kettenStand(mit((d) => { d.vorgaenge[0].end_date = '2028-03-31'; }, erzeugt(modell(), ALLE)));
    assert.deepEqual(an.filter((s) => s.status === 'veraltet').map((s) => s.id), ['sparpakete', 'lv', 'blaetter', 'kostenseite', 'bericht']);
    assert.deepEqual(an.find((s) => s.id === 'lv')?.gruende.map((g) => g.eingabe), ['ps_termine']);
  });
  it('kopiertes Projekt: noch nie erzeugt', () => { assert.equal(status(mit((d) => { d.projekt.id = 'kopie'; }, erzeugt(modell(), ALLE))).lv, 'nie'); });
  it('ohne Befreiung: nicht nötig; Bürogebäude: nur seine Glieder', () => {
    assert.equal(status(mit((d) => { d.projekt.befreiungen = []; })).befreiung, 'nicht_noetig');
    const buero = mit((d) => { d.projekt.bauaufgabe.gebaeudeart = 'buero'; });
    assert.deepEqual(Object.keys(status(erzeugt(buero, ['lv', 'kostenseite']))), ['sparpakete', 'lv', 'kostenseite', 'bericht']);
    assert.equal(status(erzeugt(buero, ['lv', 'kostenseite'])).kostenseite, 'aktuell');
  });
  it('ohne Befreiung nennt die Nachbarbeteiligung den Antrag nicht als Grund, mit Befreiung schon', () => {
    const nachbarn = (/** @type {any} */ d) => { const s = kettenStand(d).find((x) => x.id === 'nachbarn'); return [s?.status, s?.gruende.map((g) => g.eingabe), s?.wegen]; };
    const ohne = erzeugt(mit((d) => { d.projekt.befreiungen = []; }), ['nachbarn']);
    assert.deepEqual(nachbarn(ohne), ['aktuell', [], []]);
    assert.deepEqual(nachbarn(mit(AENDERUNG.bauherr, ohne)), ['veraltet', ['bauherr'], []]);
    assert.deepEqual(nachbarn(mit(AENDERUNG.bauherr, erzeugt(modell(), ALLE))), ['veraltet', ['bauherr'], ['befreiung']]);
    // the first exemption makes the request necessary, dropping the last one makes it unnecessary: outdated both times
    assert.deepEqual(nachbarn(mit((d) => { d.projekt.befreiungen = modell().projekt.befreiungen; }, ohne)), ['veraltet', ['befreiungen'], ['befreiung']]);
    assert.deepEqual(nachbarn(mit((d) => { d.projekt.befreiungen = []; }, erzeugt(modell(), ALLE))), ['veraltet', ['befreiungen'], []]);
  });
  it('neue Fassung des Dokuments: veraltet mit Grund', () => {
    const d = mit((x) => { x.projekt.kettenstand.glieder.lv.fassung = 0; }, erzeugt(modell(), ALLE));
    assert.deepEqual(kettenStand(d).find((s) => s.id === 'lv')?.gruende.map((g) => g.eingabe), ['fassung']);
  });
});

describe('neuZuErzeugen', () => {
  it('Reihenfolge der Kette, Teile stehen für ihr Dokument', () => {
    const d = mit((x) => { x.positionen[1].quantity = 1.5; x.projekt.befreiungen[0].antrag_wert = '1 m'; }, erzeugt(modell(), ALLE));
    assert.deepEqual(neuZuErzeugen(kettenStand(d)), ['lv', 'kostenseite', 'befreiung', 'nachbarn', 'bericht']);
    assert.deepEqual(neuZuErzeugen(kettenStand(erzeugt(d, ['lv', 'kostenseite']))), ['befreiung', 'nachbarn', 'bericht']);
  });
  it('nie Erzeugtes nur auf Wunsch', () => {
    const s = kettenStand(modell());
    assert.deepEqual([neuZuErzeugen(s), neuZuErzeugen(s, { auchFehlende: true })], [[], ['lv', 'kostenseite', 'befreiung', 'nachbarn', 'bericht']]);
    const teils = kettenStand(mit((x) => { x.positionen[1].quantity = 2; }, erzeugt(modell(), ['lv'])));
    assert.deepEqual([neuZuErzeugen(teils), neuZuErzeugen(teils, { nurFehlende: true })], [['lv'], ['kostenseite', 'befreiung', 'nachbarn', 'bericht']]);
  });
});

describe('gliedErzeugen und Stempel schreiben', () => {
  it('Teil eines Dokuments erzeugt das Dokument; Bericht und leeres LV nennen den Grund', () => {
    assert.equal(gliedErzeugen('sparpakete', modell(), { datum: 'x' }).id, 'kostenseite');
    assert.deepEqual(gliedErzeugen('bericht', modell(), { datum: 'x' }), { id: 'bericht', offen: OFFEN.pdf });
    assert.deepEqual(gliedErzeugen('lv', mit((d) => { d.positionen = []; }), { datum: 'x' }), { id: 'lv', offen: OFFEN.leeresLv });
    assert.throws(() => gliedErzeugen('rakete', modell(), { datum: 'x' }), /unbekannt/);
  });
  it('Titelblatt des Berichts: Angaben gefüllt, Offenes genannt', () => {
    const a = berichtAngaben(modell().projekt, { datum: '23.12.2026' });
    assert.deepEqual([a.titel, a.einleitung, a.zeilen, a.offen], ['Zwischenbericht – Prüfmodell A', 'Stand der Planung in Musterstadt.', ['Prüfmodell A', 'Bauherr A'], []]);
    assert.deepEqual(berichtAngaben({ bericht_einleitung: 'Bis [Termin]' }, { datum: 'x' }).offen, ['Termin']);
  });
  it('fremde Glieder bleiben, ein Konflikt wird einmal wiederholt', async () => {
    const neu = stempelSatz(['lv'], modell(), E);
    let satz = { id: 'pa', updated_date: '1', kettenstand: { projekt_id: 'pa', glieder: { befreiung: { hash: 'alt' } } } };
    const versuche = /** @type {any[]} */ ([]);
    const schreiben = async (/** @type {any} */ patch, /** @type {any} */ stand) => { versuche.push(stand); if (versuche.length === 1) { satz = { ...satz, updated_date: '2' }; throw Object.assign(new Error('409'), { status: 409 }); } satz = { ...satz, ...patch }; return satz; };
    await stempelSchreiben(neu, { lesen: async () => satz, schreiben });
    assert.deepEqual(versuche, ['1', '2']);
    assert.deepEqual(Object.keys(satz.kettenstand.glieder), ['befreiung', 'lv']);
    await assert.rejects(stempelSchreiben(neu, { lesen: async () => satz, schreiben: async () => { throw Object.assign(new Error('500'), { status: 500 }); } }), /500/);
  });
});

it('multiline input and equivalent lists have the same chain state, changes invalidate the affected document', () => {
  const d = erzeugt(mit((x) => {
    x.projekt.befreiungen[0].begruendung = 'A\nB';
    x.projekt.vorgelegte_unterlagen = 'Plan\nSchnitt';
  }), ALLE);
  const same = mit((x) => {
    x.projekt.befreiungen[0].begruendung = ['A', 'B'];
    x.projekt.vorgelegte_unterlagen = ['Plan', 'Schnitt'];
  }, d);
  assert.deepEqual(status(same), status(d));
  assert.equal(status(mit(x => { x.projekt.befreiungen[0].begruendung = 'A\nC'; }, d)).befreiung, 'veraltet');
  assert.equal(status(mit(x => { x.projekt.vorgelegte_unterlagen = 'Plan'; }, d)).nachbarn, 'veraltet');
});
