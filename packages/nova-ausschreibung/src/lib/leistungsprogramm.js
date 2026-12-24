// Plan 2030 B1 — functional tender (Leistungsbeschreibung mit Leistungsprogramm, VOB/A § 7c) next to the unit-price LV: the client
// describes WHAT the building must do, the bidder plans HOW. This file collects the requirements from what the project already holds
// (space programme, room book, own IDS rules) and scores the offers with a weighted matrix.
//
// Stored additively on the tender: Tender.leistungsprogramm = Leistungsprogramm (below). The scoring values per offer live there too and
// not on the Bid, because a bid belongs to the bidder and the scoring to the office.
//
// The matrix is a calculation aid: weights and point formula are [ASSUMED] defaults, the award decision and its legal check stay with
// the person. Missing values are never replaced: such an offer has no total and no rank.
//
// In:  SpaceProgram items, IDS specs (parse form of @ifc/lib/ids.js), tender, bids. Out: requirements, scoring, printable HTML. Pure.

import { druckDokument, esc, zahlText } from "@core/lib/druck/druckSeite";
import { barwertFaktor } from "@core/lib/lebenszykluskosten.js";
import { RAUMBUCH_FELDER, raumbuchVon } from "@core/lib/raumbuch.js";
import { usageInfo } from "@core/lib/spaceProgram.js";
import { bidSumme } from "./angebotPruefung.js";

/** @typedef {"raum"|"qualitaet"|"modell"|"eigen"} Bereich */
/** @typedef {{id: string, bereich: Bereich, titel: string, text: string, vorlage?: string, quelle?: string, ohne_quelle?: boolean}} Anforderung
 *   vorlage/quelle = text and title as taken from the project (tell a changed entry from a stale one; quelle is missing in older records);
 *   ohne_quelle = changed by a person, but its room or rule is no longer found in the project */
/** @typedef {{bauzeit_wochen?: number|null, betrieb_eur_a?: number|null, gwp_t?: number|null, qualitaet_punkte?: number|null, klima_punkte?: number|null}} Werte
 *   bauzeit_wochen weeks; betrieb_eur_a operating costs € net per year; gwp_t t CO₂e over the life cycle; *_punkte 0–10 */
/** @typedef {{aufgabe?: string, anforderungen?: Anforderung[], gewichte?: Record<string, number>, jahre?: number, werte?: Record<string, Werte>}} Leistungsprogramm
 *   gewichte in percent per criterion id; jahre = period of the life-cycle costs; werte per bid id */

/** Sections of the requirements in document order; titles double as i18n keys. */
export const BEREICHE = Object.freeze(/** @type {Array<{id: Bereich, titel: string}>} */ ([
  { id: "raum", titel: "Raumanforderungen" }, { id: "qualitaet", titel: "Qualitätsstandards" },
  { id: "modell", titel: "Anforderungen an das Modell (IDS)" }, { id: "eigen", titel: "Weitere Anforderungen" }]));

/** Most points per criterion. */
export const PUNKTE_MAX = 10;
/** Period of the life-cycle costs without an entry, years [ASSUMED, as in the variant comparison]. */
export const JAHRE_STANDARD = 50;
/** Discount rate and price increase, % p. a. [ASSUMED, as in the variant comparison]. */
const ZINS_PCT = 2.5, STEIGERUNG_PCT = 2;

/**
 * Criteria with default weights in percent [ASSUMED: starting values, to be set per tender]. art "kosten": the lowest value gets full
 * points; art "punkte": a person enters 0–10. feld = entry in Werte (price and life-cycle costs are calculated).
 */
export const KRITERIEN = Object.freeze(/** @type {Array<{id: string, titel: string, einheit: string, art: "kosten"|"punkte", feld?: keyof Werte, gewicht_pct: number}>} */ ([
  { id: "preis", titel: "Preis", einheit: "€ netto", art: "kosten", gewicht_pct: 40 },
  { id: "qualitaet", titel: "Qualität des Entwurfs", einheit: "Punkte 0–10", art: "punkte", feld: "qualitaet_punkte", gewicht_pct: 20 },
  { id: "lcc", titel: "Lebenszykluskosten", einheit: "€ netto", art: "kosten", gewicht_pct: 15 },
  { id: "bauzeit", titel: "Bauzeit", einheit: "Wochen", art: "kosten", feld: "bauzeit_wochen", gewicht_pct: 10 },
  { id: "gwp", titel: "Treibhauspotenzial", einheit: "t CO₂e", art: "kosten", feld: "gwp_t", gewicht_pct: 10 },
  { id: "klima", titel: "Klimaresilienz", einheit: "Punkte 0–10", art: "punkte", feld: "klima_punkte", gewicht_pct: 5 },
]));

/** @param {unknown} v @returns {number|null} number ≥ 0 or null when nothing usable is entered */
export const wert = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v));

/**
 * Requirements from the project data. The id is only unique within one run (place in the list); anforderungenAbgleichen matches by content.
 * @param {{items?: any[]|null, specs?: any[]|null}} q items: SpaceProgram items; specs: own IDS rules (pruefung_layer.eigene_specs)
 * @returns {Anforderung[]}
 */
export function anforderungenAus({ items, specs }) {
  /** @type {Anforderung[]} */
  const out = [];
  (items || []).forEach((it, i) => {
    const u = usageInfo(it?.use), anzahl = wert(it?.count) ?? 0, flaeche = wert(it?.area) ?? 0;
    if (!anzahl || !flaeche) return;
    const r = raumbuchVon(it), titel = String(it.name || u.label);
    const hoehe = r.lichte_hoehe_m !== null ? `, lichte Höhe mindestens ${zahlText(r.lichte_hoehe_m)} m` : "";
    out.push({ id: `raum-${i}-${it.use}`, bereich: "raum", titel, text: `${zahlText(anzahl)} × ${u.unitLabel || "Einheit"} mit je ${zahlText(flaeche)} m² (zusammen ${zahlText(anzahl * flaeche)} m²)${hoehe}.` });
    const ausbau = RAUMBUCH_FELDER.map((f) => [f.label, /** @type {any} */ (r)[f.key]]).filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`);
    if (r.bemerkung) ausbau.push(r.bemerkung);
    if (ausbau.length) out.push({ id: `qual-${i}-${it.use}`, bereich: "qualitaet", titel, text: `${ausbau.join("; ")} – oder gleichwertig.` });
  });
  (specs || []).forEach((s, i) => {
    const name = String(s?.name || "").trim();
    if (name) out.push({ id: `ids-${i}`, bereich: "modell", titel: name, text: String(s.hinweise || s.beschreibung || "").trim() || "Das Modell erfüllt diese Prüfregel; die IDS-Datei liegt den Vergabeunterlagen bei." });
  });
  return out.map((a) => ({ ...a, vorlage: a.text, quelle: a.titel }));
}

/**
 * Renewed requirements from the project; own entries stay, and so does every text a person has changed. Entries of the space programme have
 * no id, so a changed text finds its source by section, title and text as taken over. When only the text of the source differs, the title
 * must be unique on both sides: with several rooms of one name nobody can tell an edited room from a deleted one. A changed text without a
 * source is kept and marked (`ohne_quelle`) next to the new entries, so no room of the project is ever replaced by another one.
 * @param {Anforderung[]|undefined} alt @param {Anforderung[]} neu @returns {Anforderung[]}
 */
export function anforderungenAbgleichen(alt, neu) {
  const schluessel = (/** @type {Anforderung} */ a) => `${a.bereich}|${a.quelle ?? a.titel}`;
  const geaendert = (/** @type {Anforderung} */ a) => a.text !== a.vorlage;
  // unchanged entries claim their source first: of two equal rooms the changed text must not take the place of the other one
  const bisher = (alt || []).filter((a) => a.bereich !== "eigen").sort((a, b) => Number(geaendert(a)) - Number(geaendert(b)));
  /** @type {Map<number, Anforderung>} index in neu → stored entry */
  const zu = new Map();
  /** @type {Anforderung[]} */
  let rest = [];
  for (const a of bisher) {
    const i = neu.findIndex((n, k) => !zu.has(k) && schluessel(n) === schluessel(a) && n.vorlage === a.vorlage);
    if (i >= 0) zu.set(i, a); else rest.push(a);
  }
  const einmal = (/** @type {Anforderung[]} */ l, /** @type {string} */ s) => l.filter((x) => schluessel(x) === s).length === 1;
  rest = rest.filter((a) => {
    const s = schluessel(a), i = einmal(bisher, s) && einmal(neu, s) ? neu.findIndex((n) => schluessel(n) === s) : -1;
    if (i >= 0) zu.set(i, a);
    return i < 0;
  });
  const erneuert = neu.map((n, i) => {
    const a = zu.get(i);
    return a && geaendert(a) && a.text !== n.text ? { ...n, titel: a.titel, text: a.text } : n;
  });
  const ids = new Set(erneuert.map((a) => a.id));
  const ohneQuelle = rest.filter(geaendert).map((a) => {
    let id = a.id;
    while (ids.has(id)) id = `alt-${id}`;
    ids.add(id);
    return { ...a, id, ohne_quelle: true };
  });
  return [...erneuert, ...ohneQuelle, ...(alt || []).filter((a) => a.bereich === "eigen")];
}

/** Weights in percent, defaults where nothing is stored. @param {Leistungsprogramm|null|undefined} lp @returns {Record<string, number>} */
export const gewichteVon = (lp) => Object.fromEntries(KRITERIEN.map((k) => [k.id, wert(lp?.gewichte?.[k.id]) ?? k.gewicht_pct]));

/**
 * Price of an offer, € net: the recomputed offer sum (bidSumme, the same figure as offer check and award proposal: contingency items are
 * priced but not part of it, VOB) when ALL positions have a price; without any priced position the total the bidder names (a functional
 * tender has no LV). Partly priced offers have no comparable price, nor has a sum of 0 (e.g. contingency items only): it would win outright.
 * @param {any} bid @param {any[]} positionen positions of the tender @returns {number|null}
 */
export function angebotspreis(bid, positionen) {
  const lv = bidSumme(bid, positionen);
  if (positionen.length && lv.vollstaendig) return lv.summe > 0 ? lv.summe : null;
  const summe = wert(bid?.angebotssumme_bieter);
  return lv.ohnePreis === positionen.length && summe ? summe : null;
}

/** Offer price + present value of the operating costs over the period, € net. @param {number|null} preis @param {number|null} betrieb_eur_a @param {number} jahre @returns {number|null} */
export function lccAngebot(preis, betrieb_eur_a, jahre) {
  if (preis === null || betrieb_eur_a === null) return null;
  let rbf = 0;
  for (let t = 1; t <= jahre; t++) rbf += barwertFaktor(t, ZINS_PCT / 100, STEIGERUNG_PCT / 100);
  return Math.round(preis + betrieb_eur_a * rbf);
}

/**
 * Points of a cost-like value: the lowest gets full points, twice the lowest gets 0, linear between [ASSUMED: common linear
 * interpolation; the method must be named in the tender documents].
 * @param {number} v @param {number} min @returns {number} 0–PUNKTE_MAX
 */
export const kostenPunkte = (v, min) => (min <= 0 ? (v <= 0 ? PUNKTE_MAX : 0) : Math.max(0, Math.min(PUNKTE_MAX, (PUNKTE_MAX * (2 * min - v)) / min)));

/**
 * Scoring matrix of a tender.
 * @param {{tender: any, bids: any[], positionen: any[]}} e
 * @returns {{zeilen: Array<{bid_id: string, name: string, werte: Record<string, number|null>, punkte: Record<string, number|null>, summe: number|null, rang: number|null, fehlt: string[]}>, gewichtSumme: number, hinweise: string[]}}
 *   summe = weighted points 0–10, null while a weighted criterion has no value (`fehlt` = titles); hinweise = i18n keys
 */
export function wertungsmatrix({ tender, bids, positionen }) {
  /** @type {Leistungsprogramm} */
  const lp = tender?.leistungsprogramm || {};
  const gew = gewichteVon(lp), jahre = Math.min(100, Math.max(1, Math.round(wert(lp.jahre) || JAHRE_STANDARD)));
  const pos = positionen.filter((p) => tender?.position_ids?.includes(p.id));
  const gewichtSumme = Math.round(KRITERIEN.reduce((s, k) => s + gew[k.id], 0) * 100) / 100;
  const roh = bids.filter((b) => b.tender_id === tender?.id).map((b) => {
    const w = lp.werte?.[b.id] || {}, preis = angebotspreis(b, pos);
    /** @type {Record<string, number|null>} */
    const werte = {};
    for (const k of KRITERIEN) {
      const v = k.id === "preis" ? preis : k.id === "lcc" ? lccAngebot(preis, wert(w.betrieb_eur_a), jahre) : k.feld ? wert(w[k.feld]) : null;
      werte[k.id] = k.art === "punkte" && v !== null ? Math.min(PUNKTE_MAX, v) : v;
    }
    return { bid_id: String(b.id), name: String(b.bidder_name || ""), werte };
  });
  // offers with a gap would shift the minimum everybody is measured against, but a named value still is an offered value: min over all
  const min = Object.fromEntries(KRITERIEN.map((k) => { const v = roh.map((r) => r.werte[k.id]).filter((x) => x !== null); return [k.id, v.length ? Math.min(...v) : 0]; }));
  const zeilen = roh.map((r) => {
    const punkte = Object.fromEntries(KRITERIEN.map((k) => { const v = r.werte[k.id]; return [k.id, v === null ? null : k.art === "punkte" ? v : kostenPunkte(v, min[k.id])]; }));
    const fehlt = KRITERIEN.filter((k) => gew[k.id] > 0 && punkte[k.id] === null).map((k) => k.titel);
    const summe = fehlt.length || !(gewichtSumme > 0) ? null : Math.round(KRITERIEN.reduce((s, k) => s + gew[k.id] * (punkte[k.id] ?? 0), 0) / gewichtSumme * 1000) / 1000;
    return { ...r, punkte, summe, fehlt, rang: /** @type {number|null} */ (null) };
  });
  for (const z of zeilen) if (z.summe !== null) z.rang = 1 + zeilen.filter((x) => x.summe !== null && x.summe > /** @type {number} */ (z.summe)).length;
  zeilen.sort((a, b) => (a.rang ?? 999) - (b.rang ?? 999) || a.name.localeCompare(b.name, "de"));
  const hinweise = [];
  if (gewichtSumme !== 100) hinweise.push("Die Gewichte ergeben nicht 100 %.");
  if (gew.preis > 0 && gew.lcc > 0) hinweise.push("Die Lebenszykluskosten enthalten den Angebotspreis – er zählt damit doppelt.");
  if (zeilen.length) hinweise.push("Es liegen Angebote vor – Kriterien und Gewichte müssen den Bietern vor der Abgabe bekannt sein und dürfen jetzt nicht mehr geändert werden.");
  if (zeilen.some((z) => z.fehlt.length)) hinweise.push("Angebote mit fehlenden Angaben erhalten keine Gesamtpunktzahl und keinen Rang.");
  return { zeilen, gewichtSumme, hinweise };
}

/**
 * The functional tender as a printable document (German: goes to bidders). Offers and points are never printed.
 * @param {{tender: any, projekt: any, stand?: string}} e stand = date text (default: today)
 * @returns {string} complete HTML document
 */
export function leistungsprogrammHtml({ tender, projekt, stand }) {
  /** @type {Leistungsprogramm} */
  const lp = tender?.leistungsprogramm || {}, gew = gewichteVon(lp), jahre = wert(lp.jahre) || JAHRE_STANDARD;
  const absatz = (/** @type {string} */ s) => esc(s).replace(/\r?\n/g, "<br>");
  const h = [`<h1>Leistungsbeschreibung mit Leistungsprogramm</h1><div class="meta">${esc(projekt?.name || "[Projekt]")}<br>${esc(tender?.name || "")}<br>Stand ${esc(stand || new Date().toLocaleDateString("de-DE"))} · Entwurf</div>`];
  h.push(`<h2>1  Beschreibung der Bauaufgabe</h2><p>${absatz(lp.aufgabe || "") || "<mark>[Bauaufgabe beschreiben]</mark>"}</p>`);
  let nr = 1;
  for (const b of BEREICHE) {
    const liste = (lp.anforderungen || []).filter((a) => a.bereich === b.id);
    if (!liste.length) continue;
    nr++;
    h.push(`<h2>${nr}  ${esc(b.titel)}</h2><table><thead><tr><th>Nr.</th><th>Gegenstand</th><th>Anforderung</th></tr></thead><tbody>`);
    liste.forEach((a, i) => h.push(`<tr><td>${nr}.${i + 1}</td><td>${esc(a.titel)}</td><td>${absatz(a.text)}</td></tr>`));
    h.push("</tbody></table>");
  }
  h.push(`<h2>${nr + 1}  Zuschlagskriterien</h2><table><thead><tr><th>Kriterium</th><th>Einheit</th><th class="r">Gewicht</th></tr></thead><tbody>`);
  for (const k of KRITERIEN) if (gew[k.id] > 0) h.push(`<tr><td>${esc(k.titel)}</td><td>${esc(k.einheit)}</td><td class="r">${zahlText(gew[k.id])} %</td></tr>`);
  h.push(`</tbody></table><p>Je Kriterium werden 0 bis ${PUNKTE_MAX} Punkte vergeben. Bei Preis, Lebenszykluskosten, Bauzeit und Treibhauspotenzial erhält der niedrigste Wert ${PUNKTE_MAX} Punkte, der doppelte niedrigste Wert und jeder höhere 0 Punkte; dazwischen wird linear interpoliert.`
    + `${gew.lcc > 0 ? ` Lebenszykluskosten: Angebotspreis zuzüglich Barwert der angegebenen jährlichen Betriebskosten über ${zahlText(jahre)} Jahre (Zins ${zahlText(ZINS_PCT)} %, Preissteigerung ${zahlText(STEIGERUNG_PCT)} %).` : ""}</p>`);
  h.push('<p class="hinweis">Entwurf aus BIT-Atelier. Zulässigkeit der funktionalen Ausschreibung (VOB/A § 7c), Kriterien und Gewichte sind vor der Veröffentlichung zu prüfen.</p>');
  return druckDokument({ titel: `Leistungsprogramm ${tender?.name || ""}`.trim(), inhalt: h.join("") });
}
