// kostenschaetzungLv.js — the cost estimate of a project from its priced LV, the way the office workbook computes it
// (overview, KG 700 and budget in one place): net sums per cost group DIN 276 (first digit of din276), a contingency reserve on KG 300 + 400 without
// named cost groups (PV / battery, KG 442), the general contractor surcharge on KG 300 + 400 (KG 739), VAT per position
// (ust_satz of the position: 0,19 / 0,07 / 0), gross, and the comparison with the construction cost ceiling.
//
// The rates are project settings, stored additively as Project.kosten_zuschlaege {reserve_satz, reserve_ohne_kg, gu_satz, ust_satz};
// a project without the field gets KOSTEN_ZUSCHLAG_STANDARD (office values, assumption) and is marked "angenommen".
//
// 23.12.2026: price escalation until execution as a line of its own (preissteigerungKontext() of @core/lib/rules/preissteigerung.js).
// Reserve and surcharge keep their amounts at the price level; the escalation line holds the whole extra amount, including the share
// of reserve and surcharge on it: the contractor charges on the cost at construction time, and a reserve of 10 % only covers the same
// share of surprises when it rises along. The fields known before stay at the price level; `gesamt` is what every display uses.
//
// 23.12.2026 (part B2): numbers, VAT rates and contingency items are read by @core/lib/lvWerte.js, the reading shared with the BoQ table
// and the client portal. Contingency items (Bedarfspositionen) are in no sum, reserve, surcharge or escalation, but reported; positions
// without a unit price are counted, so a total that misses them says so.
//
// In:  LVPosition records {quantity, unit_price, din276, ust_satz, kennz}, the project's rates, optionally the escalation context.
//      Out: kostenschaetzungAusLv(); zuschlaegeAusProjekt() and the default rates are passed on from @core/lib/kostenZuschlaege.js.
//      Pure — no React, no API (also usable from the MCP server).

import { SZENARIEN } from '@core/lib/baupreisindex';
import { PS_HINWEISE } from '@core/lib/rules/preissteigerung';
import { istBedarfsposition, ohnePreis, positionNetto, ustSatz } from '@core/lib/lvWerte';

export { KOSTEN_ZUSCHLAG_STANDARD, zuschlaegeAusProjekt } from '@core/lib/kostenZuschlaege';
/** @typedef {import('@core/lib/kostenZuschlaege').KostenZuschlaege} KostenZuschlaege */

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * @typedef {object} KostenschaetzungLv
 * @property {{anzahl: number, netto: number}} bedarf contingency items, euros net; in none of the sums
 * @property {number} ohne_preis number of positions with a quantity but no unit price (they count 0 €)
 * @property {Array<{kg: string, netto: number, anzahl: number}>} je_kg per cost group 100…700 ("ohne" = no din276), euros net
 * @property {number} lv_netto Σ LV, euros net
 * @property {{satz: number, basis_netto: number, ohne_kg: string[], netto: number}} reserve on KG 300 + 400 without the listed groups
 * @property {{satz: number, basis_netto: number, netto: number}} gu general contractor surcharge (KG 739) on KG 300 + 400
 * @property {number} kg700_weitere_netto further KG 700 not in the LV (project setting), euros net
 * @property {number} netto total net, euros (LV + reserve + surcharge + further KG 700)
 * @property {number} ust VAT, euros (per position at its ust_satz; reserve and surcharge at ust_satz of the rates)
 * @property {number} ohne_ust_netto net amount of positions without VAT, euros
 * @property {number} brutto total gross, euros
 * @property {number} netto_200_600_mit_reserve KG 200–600 + reserve, euros: the basis of the cost estimate stage (without KG 700)
 * @property {Preissteigerung|null} preissteigerung escalation until execution, also calculated when not counted in (preview); null = no context given
 * @property {{netto: number, ust: number, brutto: number, netto_200_600_mit_reserve: number, spanne: {niedrig: number, hoch: number}}} gesamt
 *   totals to show, euros: with the escalation of the chosen scenario when it is counted in, else the fields above; spanne = gross low / high
 */

/** @typedef {{positionen: number, reserve: number, gu: number, netto: number, ust: number, brutto: number, netto_200_600: number}} Mehrbetrag
 * extra amounts, euros: on the positions, their share in reserve and surcharge, sum net, VAT, gross; netto_200_600 = KG 200–600 + reserve share */
/**
 * @typedef {object} Preissteigerung
 * @property {boolean} aktiv counted into `gesamt`
 * @property {import('@core/lib/baupreisindex').Szenario} szenario
 * @property {{niedrig: Mehrbetrag, mittel: Mehrbetrag, hoch: Mehrbetrag}} je
 * @property {{von: string|null, bis: string|null}} preisstand months "YYYY-MM" of the escalated positions
 * @property {{von: string|null, bis: string|null}} ausfuehrung ISO dates, first start to last end of the escalated positions
 * @property {any} reihe catalogue row of the index
 * @property {number} fortgeschrieben number of escalated positions
 * @property {Array<{grund: import('@core/lib/rules/preissteigerung').Grund, anzahl: number, netto: number}>} nicht positions with factor 1 and an amount, euros net at the price level
 * @property {string[]} hinweise German texts (i18n keys)
 */

/**
 * Collects the extra amounts of the positions in the three scenarios (unrounded).
 * @param {import('@core/lib/rules/preissteigerung').PreissteigerungKontext} kontext
 */
function steigerungSammler(kontext) {
  const roh = SZENARIEN.map((s) => ({ s, positionen: 0, ust: 0, reserveBasis: 0, guBasis: 0, kg2bis6: 0 }));
  /** @type {Map<string, {grund: any, anzahl: number, netto: number}>} */
  const nicht = new Map();
  const spanne = { psVon: '', psBis: '', von: '', bis: '' };
  let geklemmt = false, anzahl = 0;
  return {
    /** @param {any} p @param {{n: number, ust: number, reserve: boolean, gu: boolean, kg2bis6: boolean}} a n = net euros, ust = VAT fraction */
    position(p, a) {
      if (a.n === 0) return;                       // no amount, nothing to escalate or to report
      const f = kontext.fuer(p);
      if (f.grund) {
        const z = nicht.get(f.grund) || { grund: f.grund, anzahl: 0, netto: 0 };
        z.anzahl += 1; z.netto += a.n; nicht.set(f.grund, z);
        return;
      }
      anzahl += 1;
      geklemmt = geklemmt || f.geklemmt;
      const ps = f.preisstand.periode || '', von = f.ausfuehrung.von || '', bis = f.ausfuehrung.bis || '';
      if (!spanne.psVon || ps < spanne.psVon) spanne.psVon = ps;
      if (ps > spanne.psBis) spanne.psBis = ps;
      if (!spanne.von || von < spanne.von) spanne.von = von;
      if (bis > spanne.bis) spanne.bis = bis;
      for (const z of roh) {
        const mehr = a.n * (f.faktor[z.s] - 1);
        z.positionen += mehr; z.ust += mehr * a.ust;
        if (a.reserve) z.reserveBasis += mehr;
        if (a.gu) z.guBasis += mehr;
        if (a.kg2bis6) z.kg2bis6 += mehr;
      }
    },
    /** @param {KostenZuschlaege} zuschlaege @param {{netto: number, ust: number, kg2bis6: number}} basis unrounded totals at the price level */
    ergebnis(zuschlaege, basis) {
      const je = /** @type {any} */ ({}), summe = /** @type {any} */ ({});
      for (const z of roh) {
        const reserve = zuschlaege.reserve_satz * z.reserveBasis, gu = zuschlaege.gu_satz * z.guBasis;
        const netto = z.positionen + reserve + gu, ust = z.ust + (reserve + gu) * zuschlaege.ust_satz;
        je[z.s] = { positionen: r2(z.positionen), reserve: r2(reserve), gu: r2(gu), netto: r2(netto), ust: r2(ust), brutto: r2(netto + ust), netto_200_600: r2(z.kg2bis6 + reserve) };
        summe[z.s] = { netto: r2(basis.netto + netto), ust: r2(basis.ust + ust), brutto: r2(basis.netto + basis.ust + netto + ust), netto_200_600_mit_reserve: r2(basis.kg2bis6 + z.kg2bis6 + reserve) };
      }
      /** @type {Preissteigerung} */
      const preissteigerung = {
        aktiv: kontext.aktiv, szenario: kontext.szenario, je,
        preisstand: { von: spanne.psVon || null, bis: spanne.psBis || null }, ausfuehrung: { von: spanne.von || null, bis: spanne.bis || null },
        reihe: kontext.reihe, fortgeschrieben: anzahl, nicht: [...nicht.values()].map((z) => ({ ...z, netto: r2(z.netto) })),
        hinweise: [...kontext.hinweise, ...(geklemmt ? [PS_HINWEISE.geklemmt] : [])],
      };
      return { preissteigerung, gesamt: { ...summe[kontext.szenario], spanne: { niedrig: summe.niedrig.brutto, hoch: summe.hoch.brutto } } };
    },
  };
}

/**
 * The cost estimate from the LV of one project.
 * @param {{positionen: any[], zuschlaege: KostenZuschlaege, preissteigerung?: import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null}} e
 *   preissteigerung = context of the project (preissteigerungKontext()); without it nothing is escalated
 * @returns {KostenschaetzungLv}
 */
export function kostenschaetzungAusLv({ positionen, zuschlaege, preissteigerung = null }) {
  const sammler = preissteigerung ? steigerungSammler(preissteigerung) : null;
  /** @type {Map<string, {kg: string, netto: number, anzahl: number}>} */
  const je = new Map();
  let lv = 0, ust = 0, ohneUst = 0, kg34 = 0, ausgenommen = 0, kg2bis6 = 0, unbepreist = 0;
  const bedarf = { anzahl: 0, netto: 0 };
  for (const p of positionen || []) {
    const n = positionNetto(p);
    if (istBedarfsposition(p)) { bedarf.anzahl += 1; bedarf.netto += n; continue; }
    if (ohnePreis(p)) unbepreist += 1;
    const din = String(p?.din276 ?? '').trim();
    const kg = /^[1-7]/.test(din) ? `${din[0]}00` : 'ohne';
    const z = je.get(kg) || { kg, netto: 0, anzahl: 0 };
    z.netto += n; z.anzahl += 1; je.set(kg, z);
    lv += n;
    const s = ustSatz(p?.ust_satz, zuschlaege.ust_satz);
    ust += n * s;
    if (s === 0) ohneUst += n;
    const in34 = kg === '300' || kg === '400', ohneReserve = zuschlaege.reserve_ohne_kg.some((k) => din.startsWith(k));
    if (in34) {
      kg34 += n;
      if (ohneReserve) ausgenommen += n;
    }
    const in2bis6 = ['200', '300', '400', '500', '600'].includes(kg);
    if (in2bis6) kg2bis6 += n;
    sammler?.position(p, { n, ust: s, reserve: in34 && !ohneReserve, gu: in34, kg2bis6: in2bis6 });
  }
  const reserveBasis = kg34 - ausgenommen;
  const reserve = zuschlaege.reserve_satz * reserveBasis;
  const gu = zuschlaege.gu_satz * kg34;
  const weitere = zuschlaege.kg700_weitere_netto || 0;
  ust += (reserve + gu + weitere) * zuschlaege.ust_satz;
  const summe = lv + reserve + gu + weitere;
  const steigerung = sammler?.ergebnis(zuschlaege, { netto: summe, ust, kg2bis6: kg2bis6 + reserve }) || null;
  const ohneSteigerung = { netto: r2(summe), ust: r2(ust), brutto: r2(summe + ust), netto_200_600_mit_reserve: r2(kg2bis6 + reserve),
    spanne: { niedrig: r2(summe + ust), hoch: r2(summe + ust) } };
  return {
    bedarf: { anzahl: bedarf.anzahl, netto: r2(bedarf.netto) }, ohne_preis: unbepreist,
    je_kg: [...je.values()].sort((a, b) => a.kg.localeCompare(b.kg)).map((z) => ({ ...z, netto: r2(z.netto) })),
    lv_netto: r2(lv),
    reserve: { satz: zuschlaege.reserve_satz, basis_netto: r2(reserveBasis), ohne_kg: [...zuschlaege.reserve_ohne_kg], netto: r2(reserve) },
    gu: { satz: zuschlaege.gu_satz, basis_netto: r2(kg34), netto: r2(gu) }, kg700_weitere_netto: r2(weitere),
    netto: r2(summe), ust: r2(ust), ohne_ust_netto: r2(ohneUst), brutto: r2(summe + ust),
    netto_200_600_mit_reserve: r2(kg2bis6 + reserve),
    preissteigerung: steigerung?.preissteigerung || null,
    gesamt: steigerung?.preissteigerung.aktiv ? steigerung.gesamt : ohneSteigerung,
  };
}
