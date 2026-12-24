// textBausteine.test.js — office library of text blocks (@core/lib/druck/textBausteine.js, PLAN-10X "Bürobibliothek" item 4): base stock
// without project facts, placeholders filled on print, project facts taken out before storing, blocks in the printed documents.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ARTEN, GRUNDTEXTE, TEXT_MAX, textBausteine, platzhalterFuellen, offenePlatzhalter, neutralisieren, neuerTextBaustein, zeilenAnhaengen, zeilenAusFeld, istEigenerText } from '@core/lib/druck/textBausteine';
import { befreiungsantragHtml, nachbarbeteiligungHtml } from '@core/lib/druck/vorlagen';
import { umbrechen } from '@core/lib/druck/berichtBuendel';

const BEF = { festsetzung: 'Kniestock', plan_wert: '0,50 m', antrag_wert: '0,75 m' };
const PROJEKT = { name: 'Neubau Musterhaus', address: 'Musterweg 1', city: '12345 Musterstadt', client: 'Familie Muster', genehmigung: { gemeinde: 'Musterstadt', bebauungsplan: '„Am Hang“', flurnummer: '1/2' } };

describe('library', () => {
  it('base stock: unique keys, every kind covered, no two titles alike', () => {
    assert.equal(new Set(GRUNDTEXTE.map((b) => b.schluessel)).size, GRUNDTEXTE.length);
    assert.equal(new Set(GRUNDTEXTE.map((b) => b.titel)).size, GRUNDTEXTE.length);
    assert.deepEqual(new Set(GRUNDTEXTE.map((b) => b.art)), new Set(Object.keys(ARTEN)));
  });
  it('office blocks come after the base stock and never cover it; broken records are left out', () => {
    const l = textBausteine([{ id: 7, scope: 'buero', art: 'befreiung', titel: 'Grundzüge der Planung', text: 'Eigen', basiert_auf: 'bef-grundzuege' }, { id: 8, scope: 'buero', art: 'rakete', titel: 'x', text: 'y' },
      { id: 9, scope: 'buero', art: 'befreiung', titel: '', text: 'y' }, { id: 10, art: 'befreiung', titel: 'x', text: 'y' }], 'befreiung');
    assert.equal(l.filter((b) => b.titel === 'Grundzüge der Planung').length, 2);
    assert.deepEqual(l.filter((b) => b.herkunft === 'buero').map((b) => b.id), ['7']);
  });
  it('a new block needs kind, title and text of sane length', () => {
    assert.deepEqual(neuerTextBaustein({ art: 'befreiung', titel: ' A ', text: ' x \n y ' }), { scope: 'buero', art: 'befreiung', titel: 'A', text: 'x\ny', basiert_auf: null });
    assert.throws(() => neuerTextBaustein({ art: 'befreiung', titel: ' ', text: 'x' }), /Titel fehlt/);
    assert.throws(() => neuerTextBaustein({ art: 'befreiung', titel: 'A', text: ' ' }), /Text fehlt/);
    assert.throws(() => neuerTextBaustein({ art: 'befreiung', titel: 'A', text: 'x'.repeat(TEXT_MAX + 1) }), /zu lang/);
    assert.throws(() => neuerTextBaustein({ art: /** @type {any} */ ('toString'), titel: 'A', text: 'x' }), /unbekannt/);
  });
  it('a block from an NDA project keeps its origin and is left out of the output for agents (finding BIB-3)', async () => {
    const rec = neuerTextBaustein({ art: 'befreiung', titel: 'Vertraulich', text: 'Text aus Projekt', nda: true });
    assert.equal(rec.nda, true);
    assert.equal('nda' in neuerTextBaustein({ art: 'befreiung', titel: 'A', text: 'x', nda: false }), false);
    const zeilen = [{ id: 1, ...rec }, { id: 2, scope: 'buero', art: 'befreiung', titel: 'Frei', text: 'Offen' }];
    assert.deepEqual(textBausteine(zeilen, 'befreiung').filter((b) => b.id).map((b) => [b.id, b.nda === true]), [['2', false], ['1', true]]);
    // the real script against a stand-in for the local API
    const server = createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(req.url?.endsWith('/sitzung') ? { token: 'probe' } : zeilen)); });
    await new Promise((ok) => { server.listen(0, '127.0.0.1', () => ok(undefined)); });
    try {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
      const aus = await new Promise((ok, nein) => { execFile(process.execPath, [fileURLToPath(new URL('../../scripts/dokumentkette.mjs', import.meta.url)), 'textbausteine'],
        { env: { ...process.env, BIT_API: `http://127.0.0.1:${port}/api` } }, (e, stdout, stderr) => (e ? nein(e) : ok({ stdout, stderr }))); });
      assert.ok(aus.stdout.includes('Offen') && !aus.stdout.includes('Vertraulich') && !aus.stdout.includes('Text aus Projekt'));
      assert.match(aus.stderr, /1 Textbaustein\(e\) aus NDA-Projekten ausgelassen/);
    } finally { server.close(); }
  });
  it('replacing the declaration asks only when own text would be lost (finding BIB-10)', () => {
    const l = textBausteine([{ id: 1, scope: 'buero', art: 'nachbar_erklaerung', titel: 'Eigen', text: 'Bürotext' }], 'nachbar_erklaerung');
    assert.equal(istEigenerText('Von Hand getippt', l), true);
    assert.equal(istEigenerText(`${l[0].text} Zusatz`, l), true);
    for (const t of ['', '  \n', l[0].text, ` ${l[1].text}\n`, 'Bürotext']) assert.equal(istEigenerText(t, l), false);
  });
  it('inserting twice adds the lines once', () => {
    assert.deepEqual(zeilenAnhaengen(['a', ''], 'b\na\n\nc'), ['a', 'b', 'c']);
    assert.deepEqual(zeilenAnhaengen(undefined, 'b'), ['b']);
  });
});

describe('a list field stored as one text (finding BIB-5)', () => {
  it('reads both forms and appends to both', () => {
    assert.deepEqual(zeilenAusFeld('a\nb'), ['a', 'b']);
    assert.deepEqual(zeilenAusFeld(['a', null]), ['a', '']);
    for (const leer of [undefined, null, '', 7, {}]) assert.deepEqual(zeilenAusFeld(leer), []);
    assert.deepEqual(zeilenAnhaengen('a\nb', 'b\nc'), ['a', 'b', 'c']);
  });
  it('prints reasons and documents of both forms', () => {
    const projekt = { ...PROJEKT, vorgelegte_unterlagen: 'Lageplan\nSchnitt\n', befreiungen: [{ ...BEF, begruendung: 'Grund eins\nGrund zwei' }] };
    const antrag = befreiungsantragHtml({ projekt });
    assert.ok(antrag.includes('<li>Grund eins</li>') && antrag.includes('<li>Grund zwei</li>') && !antrag.includes('[Begründung:'));
    const blatt = nachbarbeteiligungHtml({ projekt });
    assert.ok(blatt.includes('<li>Lageplan</li>') && blatt.includes('<li>Schnitt</li>') && !blatt.includes('Bauzeichnungen (Grundrisse') && !blatt.includes('<li></li>'));
  });
});

describe('placeholders', () => {
  it('fills known facts, keeps the rest', () => {
    const t = platzhalterFuellen('[beantragter Wert] statt [Wert laut Plan] in [Gemeinde]: [Grund] [Gemarkung] [constructor]', { projekt: PROJEKT, befreiung: BEF });
    assert.equal(t, '0,75 m statt 0,50 m in Musterstadt: [Grund] [Gemarkung] [constructor]');
    assert.deepEqual(offenePlatzhalter(`${t} [Grund]`), ['Grund', 'Gemarkung', 'constructor']);
  });
  it('taking the facts out and filling them again gives the same text', () => {
    const t = 'Neubau Musterhaus, Musterweg 1, 12345 Musterstadt: 0,75 m statt 0,50 m nach „Am Hang“ für Familie Muster';
    const n = neutralisieren(t, { projekt: PROJEKT, befreiung: BEF });
    assert.equal(n, '[Bauvorhaben], [Anschrift Baugrundstück]: [beantragter Wert] statt [Wert laut Plan] nach [Bebauungsplan] für [Bauherr]');
    assert.equal(platzhalterFuellen(n, { projekt: PROJEKT, befreiung: BEF }), t);
  });
  it('replaces whole values only, special characters are no pattern, the subject stays', () => {
    assert.equal(neutralisieren('Der Kniestock ist 10,75 m, in Musterstadtwald', { projekt: PROJEKT, befreiung: BEF }), 'Der Kniestock ist 10,75 m, in Musterstadtwald');
    assert.equal(neutralisieren('Haus (A+B) steht', { projekt: { name: 'Haus (A+B)' } }), '[Bauvorhaben] steht');
    assert.equal(neutralisieren('leer bleibt', { projekt: {}, befreiung: null }), 'leer bleibt');
  });
});

describe('in the documents', () => {
  const gering = /** @type {any} */ (GRUNDTEXTE.find((b) => b.schluessel === 'bef-gering')).text;
  it('the exemption request prints the CURRENT values, open facts stay marked', () => {
    const mit = (/** @type {string} */ wert) => befreiungsantragHtml({ projekt: { ...PROJEKT, befreiungen: [{ ...BEF, antrag_wert: wert, begruendung: [gering, 'Weil [Grund]'] }] } });
    assert.ok(mit('0,75 m').includes('beantragt wird 0,75 m statt 0,50 m'));
    assert.ok(mit('0,60 m').includes('beantragt wird 0,60 m statt 0,50 m'));
    assert.ok(mit('0,75 m').includes('Weil <mark>[Grund]</mark>'));
  });
  it('the neighbour sheet takes its own declaration and documents, else the standard text', () => {
    assert.ok(nachbarbeteiligungHtml({ projekt: PROJEKT }).includes('einschließlich der beantragten Befreiungen'));
    const h = nachbarbeteiligungHtml({ projekt: { ...PROJEKT, nachbar_erklaerung: 'Erste Zeile\nFür [Bauherr] & <b>', vorgelegte_unterlagen: ['Plan [Flurnummer]'] } });
    assert.ok(h.includes('<p>Erste Zeile</p>') && h.includes('Für Familie Muster &amp; &lt;b&gt;') && h.includes('<li>Plan 1/2</li>'));
    assert.ok(!h.includes('einschließlich der beantragten Befreiungen'));
  });
  it('[Datum] in a reason is filled with the date of the print, without one it stays marked (finding BIB-11)', () => {
    const projekt = { ...PROJEKT, befreiungen: [{ ...BEF, begruendung: ['Stand [Datum]'] }] };
    assert.ok(befreiungsantragHtml({ projekt, datum: '22.12.2026' }).includes('<li>Stand 22.12.2026</li>'));
    assert.ok(befreiungsantragHtml({ projekt }).includes('<li>Stand <mark>[Datum]</mark></li>'));
  });
  it('wraps the introduction at spaces', () => {
    assert.deepEqual(umbrechen(['aa bb cc', '', 'langeswort x'], (z) => z.length, 5), ['aa bb', 'cc', '', 'langeswort', 'x']);
    assert.deepEqual(umbrechen([], (z) => z.length, 5), []);
  });
});
