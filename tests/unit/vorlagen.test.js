// vorlagen.test.js — approval drafts (@core/lib/druck/vorlagen.js), the register of chains (@core/lib/dokumentKetten.js) and the
// building task catalogue (@core/lib/bauaufgaben.js): facts from the project, placeholders highlighted, Land-specific neighbour
// rule, no Musterhaus facts in a blank project, chain links per task.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { befreiungsantragHtml, nachbarbeteiligungHtml } from '@core/lib/druck/vorlagen';
import { DOKUMENT_KETTEN, ketteNachId } from '@core/lib/dokumentKetten';
import { bauaufgabeAusProjekt, ketteFuer, GEBAEUDEARTEN, MASSNAHMEN } from '@core/lib/bauaufgaben';
import { gaubenSchnitt } from '@core/lib/druck/isoSkizze';

const PROJEKT = { name: 'Neubau Einfamilienhaus', address: 'Musterweg 1', city: '12345 Musterstadt', client: 'Familie Muster',
  genehmigung: { bundesland: 'BY', gemeinde: 'Musterstadt', flurnummer: '1/2', bebauungsplan: '„Am Hang“' },
  befreiungen: [{ festsetzung: 'Kniestock', plan_wert: '0,50 m', antrag_wert: '0,75 m', begruendung: ['Wohnfläche im Dach'],
    skizze: { svg: gaubenSchnitt({ titel: 'A', spannweite: 9, kniestock: 0.75, dachneigung: 38, gaube: { art: 'schlepp', neigung: 15, breite: 2.5 } }) } }] };

describe('vorlagen', () => {
  it('exemption request: project facts, values, sketch, placeholders marked', () => {
    const h = befreiungsantragHtml({ projekt: PROJEKT });
    for (const t of ['Musterweg 1, 12345 Musterstadt', 'Fl.-Nr. 1/2', '„Am Hang“', '0,75 m', 'Wohnfläche im Dach', '<svg', '§ 31 Abs. 2 BauGB'])
      assert.ok(h.includes(t), t);
    assert.ok(h.includes('<mark>[Gemarkung]</mark>'));
  });
  it('neighbour sheet uses the Land rule, placeholder when unknown', () => {
    assert.ok(nachbarbeteiligungHtml({ projekt: PROJEKT }).includes('Art. 66 BayBO'));
    const leer = nachbarbeteiligungHtml({ projekt: {} });
    assert.ok(leer.includes('<mark>[Vorschrift der Landesbauordnung'));
    assert.ok(befreiungsantragHtml({ projekt: {} }).includes('<mark>[Anschrift Baugrundstück]</mark>'), 'no project facts baked in');
  });
});

describe('dokumentKetten + bauaufgaben', () => {
  it('register: unique ids, order references exist', () => {
    const ids = DOKUMENT_KETTEN.map((g) => g.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const g of DOKUMENT_KETTEN) for (const n of g.nach) assert.ok(ketteNachId(n), `${g.id} → ${n}`);
  });
  it('every building type names only known links', () => {
    for (const g of GEBAEUDEARTEN) for (const id of g.glieder) assert.ok(ketteNachId(id), `${g.id}: ${id}`);
    for (const m of MASSNAHMEN) assert.ok(m.reserve_satz > 0 && m.reserve_satz < 0.5);
  });
  it('defaults, social housing only for residential, refurbishment reserve, demolition drops sheets', () => {
    const d = bauaufgabeAusProjekt(null);
    assert.equal(d.gebaeudeart.id, 'efh'); assert.equal(d.massnahme.id, 'neubau'); assert.equal(d.angenommen, true);
    assert.equal(bauaufgabeAusProjekt({ bauaufgabe: { gebaeudeart: 'flughafen', massnahme: 'neubau', standard: 'sozial' } }).standard.id, 'mittel');
    const san = ketteFuer({ bauaufgabe: { gebaeudeart: 'mfh', massnahme: 'sanierung', standard: 'sozial' } });
    assert.equal(san.reserve_satz, 0.2);
    assert.ok(san.hinweise.some((h) => h.includes('Förderrichtlinie')));
    assert.ok(!ketteFuer({ bauaufgabe: { gebaeudeart: 'efh', massnahme: 'abriss' } }).glieder.includes('blaetter'));
    assert.ok(ketteFuer({ bauaufgabe: { gebaeudeart: 'bruecke', massnahme: 'neubau' } }).hinweise.some((h) => h.includes('AKVS')));
  });
});

describe('reserve from the building task', () => {
  it('uses the measure when the project has no own reserve', async () => {
    const { zuschlaegeAusProjekt } = await import('@ava/lib/kostenschaetzungLv');
    assert.equal(zuschlaegeAusProjekt({ bauaufgabe: { massnahme: 'sanierung' } }).reserve_satz, 0.2);
    assert.equal(zuschlaegeAusProjekt({ bauaufgabe: { massnahme: 'sanierung' }, kosten_zuschlaege: { reserve_satz: 0.05 } }).reserve_satz, 0.05);
    assert.equal(zuschlaegeAusProjekt(null).reserve_satz, 0.1);
  });
});

describe('sketch from stored parameters', () => {
  it('draws the dormer section when only parameters are stored', () => {
    const h = befreiungsantragHtml({ projekt: { befreiungen: [{ festsetzung: 'Gaube', skizze_parameter: { art: 'spitz', kniestock: '0,75' } }] } });
    assert.ok(h.includes('<svg') && h.includes('Spitzgaube 42°') && h.includes('Kniestock 0,75 m'));
  });
});
