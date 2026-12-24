// baupreisindex.test.js — the official Destatis series in the office catalogue and its scenarios (@core/lib/baupreisindex.js):
// every value against the retrieval of 23.12.2026, the forecast table of the plan (calculated by hand), the extension after a newer
// actual value, the series per building type and the recognition of the old assumed row.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';
import { ALTE_ANNAHME_PUNKTE, ALTE_ANNAHME_REIHE } from '../../packages/nova-core/server/baupreisindex-daten.js';
import { prognosePunkte, reiheMitSzenario, indexArtFuer, reiheFuer, istAlteAnnahmeReihe, szenarioVon, SZENARIEN } from '@core/lib/baupreisindex';
import { GEBAEUDEARTEN } from '@core/lib/bauaufgaben';
import { indexFaktor, indexWert } from '@core/lib/kataloge';

/** Copy of the retrieval file (Destatis bpr110, 23.12.2026): period, residential, office, commercial. */
const ABRUF = [
  ['2021-02', 95.0, 94.7, 94.8],
  ['2021-05', 98.7, 98.5, 98.5],
  ['2021-08', 102.1, 102.2, 102.2],
  ['2021-11', 104.2, 104.6, 104.5],
  ['2022-02', 108.8, 109.4, 109.1],
  ['2022-05', 115.9, 116.7, 117.0],
  ['2022-08', 118.9, 119.9, 120.0],
  ['2022-11', 121.7, 122.8, 122.8],
  ['2023-02', 125.0, 126.0, 125.9],
  ['2023-05', 126.0, 127.1, 126.8],
  ['2023-08', 126.4, 127.6, 127.3],
  ['2023-11', 126.9, 128.2, 127.8],
  ['2024-02', 128.5, 130.0, 129.5],
  ['2024-05', 129.4, 131.0, 130.3],
  ['2024-08', 130.3, 132.0, 131.2],
  ['2024-11', 130.8, 132.6, 131.8],
  ['2025-02', 132.6, 134.5, 133.6],
  ['2025-05', 133.6, 135.6, 134.7],
  ['2025-08', 134.3, 136.4, 135.5],
  ['2025-11', 135.0, 137.3, 136.1],
  ['2026-02', 137.0, 139.4, 138.1],
  ['2026-05', 140.3, 142.7, 141.4],
  ['2026-08', 141.7, 144.2, 142.9],
];
const reihen = catalogSeed().Preisindexreihe;
const [wohnen, buero, gewerbe] = reihen;
const nah = (/** @type {number} */ a, /** @type {number} */ b, toleranz = 0.0005) => assert.ok(Math.abs(a - b) <= toleranz, `${a} statt ${b}`);

describe('Preisindexreihe im Katalog', () => {
  it('drei amtliche Reihen mit Quelle, Abruf und Lizenz, keine als Annahme', () => {
    assert.deepEqual(reihen.map((r) => r.index_art), ['wohngebaeude', 'buerogebaeude', 'gewerbe']);
    for (const r of reihen) {
      assert.equal(r.assumed, false);
      assert.equal(r.abruf, '2026-12-23');
      assert.match(r.quelle, /Destatis/);
      assert.match(r.lizenz, /Datenlizenz Deutschland/);
      assert.ok(r.punkte.every((p) => p.prognose === false), 'Prognosepunkte werden nie gespeichert');
    }
  });
  it('alle 69 Werte gleich dem Abruf', () => {
    [wohnen, buero, gewerbe].forEach((r, i) => {
      const amtlich = r.punkte.filter((p) => p.periode !== '2020-11').map((p) => [p.periode, p.wert]);
      assert.deepEqual(amtlich, ABRUF.map((z) => [z[0], z[i + 1]]));
      assert.equal(amtlich.length, 23);
    });
  });
  it('11/2020 nur bei Wohngebäuden, als abgeleitet gekennzeichnet: 95,0 / 1,045 = 90,9', () => {
    const p = wohnen.punkte[0];
    assert.equal(p.periode, '2020-11');
    assert.equal(p.wert, Math.round((95 / 1.045) * 10) / 10);
    assert.equal(p.abgeleitet, true);
    assert.match(p.herkunft, /abgeleitet aus \+4,5 %/);
    assert.equal(buero.punkte[0].periode, '2021-02');
    assert.equal(gewerbe.punkte[0].periode, '2021-02');
  });
  it('jede Rate nennt ihre Herkunft; belegt sind nur die BBSR-Raten 2027 und 2028 für Wohngebäude', () => {
    for (const r of reihen) for (const s of r.szenarien) for (const rate of s.raten) {
      assert.ok(rate.herkunft);
      assert.equal(rate.assumed, rate.herkunft.includes('[ASSUMED]'));
      assert.equal(rate.assumed, !(r === wohnen && s.key === 'niedrig' && rate.ab_jahr < 2029));
    }
  });
});

describe('prognosePunkte', () => {
  // 141,7 × 1,027 = 145,5259; × 1,025 = 149,1640; × 1,025 = 152,8931; × 1,025 = 156,7155; × 1,025 = 160,6334
  // 141,7 × 1,043 = 147,7931; × 1,043 = 154,1482; … ; 141,7 × 1,055 = 149,4935; × 1,055 = 157,7156; …
  const TABELLE = {
    niedrig: [145.526, 149.164, 152.893, 156.715, 160.633],
    mittel: [147.793, 154.148, 160.777, 167.690, 174.901],
    hoch: [149.494, 157.716, 166.390, 175.541, 185.196],
  };
  it('Tabelle des Plans, 08/2027 bis 08/2031', () => {
    for (const s of SZENARIEN) {
      const p = prognosePunkte(wohnen, s);
      assert.equal(p.length, 10);
      assert.deepEqual(p.slice(0, 5).map((x) => x.periode), ['2027-08', '2028-08', '2029-08', '2030-08', '2031-08']);
      TABELLE[s].forEach((w, i) => nah(p[i].wert, w, 0.00051));
      assert.ok(p.every((x) => x.prognose));
    }
  });
  it('niedrig ist bis 08/2028 belegt, ab 2029 Annahme; mittel ist durchgehend Annahme', () => {
    assert.deepEqual(prognosePunkte(wohnen, 'niedrig', 4).map((p) => p.assumed), [false, false, true, true]);
    assert.ok(prognosePunkte(wohnen, 'mittel').every((p) => p.assumed));
  });
  it('ein neuer Ist-Wert 11/2026 verschiebt alle Szenarien ohne Handarbeit', () => {
    const neu = { ...wohnen, punkte: [...wohnen.punkte, { periode: '2026-11', wert: 143, prognose: false }] };
    const p = prognosePunkte(neu, 'hoch', 2);
    assert.deepEqual(p.map((x) => x.periode), ['2027-11', '2028-11']);
    nah(p[0].wert, 150.865); // 143 × 1,055
    nah(p[1].wert, 159.162575); // × 1,055
  });
  it('ohne Raten oder Ist-Punkte keine Prognose', () => {
    assert.deepEqual(prognosePunkte({ punkte: wohnen.punkte }, 'mittel'), []);
    assert.deepEqual(prognosePunkte({ punkte: [], szenarien: wohnen.szenarien }, 'mittel'), []);
  });
});

describe('reiheMitSzenario', () => {
  it('Faktor über indexFaktor: 02/2028 liegt in der Mitte von 147,7931 und 154,1482 → 150,97065 / 141,7 = 1,065425', () => {
    const r = indexFaktor(reiheMitSzenario(wohnen, 'mittel'), '2026-08', '2028-02');
    nah(r.bis_wert, 150.97065, 0.0001);
    nah(r.faktor, 1.065425, 0.000001);
    assert.equal(r.prognose, true);
    assert.equal(r.assumed, false);
  });
  it('reicht bis nach 2030 und lässt eine Reihe ohne Szenarien unverändert', () => {
    assert.equal(indexWert(reiheMitSzenario(wohnen, 'niedrig'), '2030-12').warnung?.includes('geklemmt'), false);
    const eigen = { punkte: [{ periode: '2026-01', wert: 1, prognose: true }] };
    assert.equal(reiheMitSzenario(eigen, 'hoch'), eigen);
  });
  it('unbekanntes Szenario ist mittel', () => {
    assert.equal(szenarioVon('hoch'), 'hoch');
    assert.equal(szenarioVon('extrem'), 'mittel');
    assert.equal(szenarioVon(undefined), 'mittel');
  });
});

describe('indexArtFuer', () => {
  it('alle 14 Gebäudearten', () => {
    const soll = { efh: 'wohngebaeude', dhh_rh: 'wohngebaeude', mfh: 'wohngebaeude', modulbau: 'wohngebaeude', buero: 'buerogebaeude', hotel: 'buerogebaeude',
      schule_kita: 'buerogebaeude', krankenhaus: 'buerogebaeude', einzelhandel: 'gewerbe', halle: 'gewerbe', parkhaus: 'gewerbe', bahnhof: 'gewerbe', flughafen: 'gewerbe', bruecke: 'gewerbe' };
    assert.equal(GEBAEUDEARTEN.length, 14);
    const ohneHinweis = ['efh', 'dhh_rh', 'mfh', 'buero', 'halle'];
    for (const g of GEBAEUDEARTEN) {
      const r = indexArtFuer({ bauaufgabe: { gebaeudeart: g.id, massnahme: 'neubau' } });
      assert.equal(r.art, soll[g.id], g.id);
      assert.equal(r.hinweise.length, ohneHinweis.includes(g.id) ? 0 : 1, g.id);
    }
  });
  it('ohne Bauaufgabe Wohngebäude mit Hinweis; Sanierung nennt „gilt für Neubau“', () => {
    assert.equal(indexArtFuer(null).art, 'wohngebaeude');
    assert.match(indexArtFuer({}).hinweise[0], /Bauaufgabe angenommen/);
    assert.match(indexArtFuer({ bauaufgabe: { gebaeudeart: 'efh', massnahme: 'sanierung' } }).hinweise[0], /gilt für Neubau/);
  });
});

describe('reiheFuer', () => {
  const eigen = { id: 'o', index_art: 'wohngebaeude', projekt_override_id: 'p1', punkte: [{ periode: '2026-08', wert: 100, prognose: false }] };
  it('Projekt-Override vor Bürozeile vor mitgelieferter Reihe', () => {
    const k = { Preisindexreihe: [{ ...wohnen, id: 'b' }, eigen] };
    assert.equal(reiheFuer(k, 'wohngebaeude', 'p1').reihe.id, 'o');
    assert.equal(reiheFuer(k, 'wohngebaeude', 'p2').reihe.id, 'b');
    assert.deepEqual([reiheFuer({}, 'gewerbe').reihe.index_art, reiheFuer({}, 'gewerbe').eingebaut], ['gewerbe', true]);
  });
  it('die alte angenommene Reihe wird nie benutzt', () => {
    const alt = { id: 'a', reihe: ALTE_ANNAHME_REIHE, assumed: true, punkte: ALTE_ANNAHME_PUNKTE.map((p) => ({ ...p })) };
    const r = reiheFuer({ Preisindexreihe: [alt] }, 'wohngebaeude');
    assert.equal(r.eingebaut, true);
    assert.equal(r.reihe.punkte.at(-1).wert, 141.7);
    assert.equal(istAlteAnnahmeReihe(alt), true);
    assert.equal(istAlteAnnahmeReihe({ ...alt, punkte: alt.punkte.map((p, i) => (i ? p : { ...p, wert: 96 })) }), false);
    assert.equal(istAlteAnnahmeReihe(wohnen), false);
  });
});
