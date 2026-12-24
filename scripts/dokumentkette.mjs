// dokumentkette.mjs — the client document chain of a house project from the command line. Reads the project, its LV positions
// and cost stages from the running local API — never from constants — and writes the result to the console or an HTML file that
// the browser prints to PDF (A4, see the libraries for the layout).
//
// Usage (local API running, default http://localhost:3001/api, override with BIT_API):
//   node scripts/dokumentkette.mjs sparpakete <projektId>          packages vs. ceiling, as a table
//   node scripts/dokumentkette.mjs stand <projektId> [--json]      does the BoQ still belong to the model (modellabgleich), which documents still
//        match the data, what changed (read only)
//   node scripts/dokumentkette.mjs lv-geprueft <projektId>         notes that a PERSON checked the BoQ against the model as stored now
//        (Project.modellabgleich, like "LV geprüft" in the app); prints the changes it confirms. Not for agents: refused with BIT_KETTE_WEG=harness
//   node scripts/dokumentkette.mjs alle <projektId> <ordner> [--nur-veraltet]   makes everything outdated or missing in the order of
//        the chain: lv.html, kostenseite.html, befreiung.html, nachbarn.html; bericht.pdf once lv.pdf and kostenseite.pdf (printed
//        from the HTML files) lie in the folder and are newer. Current documents are left out. --nur-veraltet: nothing that was never made.
//        Warns first when the model is newer than the BoQ, and goes on: the documents match the BoQ, the warning stays until it is checked
//   node scripts/dokumentkette.mjs preissteigerung <projektId>     price escalation until execution (JSON, read only): counted in or
//        not, amounts per scenario, dates and factor per trade, positions without escalation, index series with source and licence
//   node scripts/dokumentkette.mjs lv <projektId> <out.html>       readable cost estimate + LV by trade
//   node scripts/dokumentkette.mjs kostenseite <projektId> <out.html>   client cost page (history, blocks, packages)
//   node scripts/dokumentkette.mjs befreiung <projektId> <out.html>     exemption request draft
//   node scripts/dokumentkette.mjs nachbarn <projektId> <out.html>      neighbour consent sheet
//   ATTENTION: lv, kostenseite, befreiung, nachbarn and alle write one thing into the project since 23.12.2026: the stamp of the document
//        (Project.kettenstand), so app and agents know its state. Nothing else of the project is changed.
//   node scripts/dokumentkette.mjs ketten                         the register of all chain links as JSON (for agents)
//   node scripts/dokumentkette.mjs kette <projektId>               links, reserve, chapters, checks for this project's task (JSON)
//   node scripts/dokumentkette.mjs skizze <eingabe.json> [out.html]    sketch → walls → quantities → LV (JSON; with out.html the
//        readable LV); needs no API. eingabe.json: {laenge, breite | punkte: [[x,z]…], geschosse, geschosshoehe, bauart, innenwaende_m}
//   node scripts/dokumentkette.mjs skizze-uebernehmen <projektId> <eingabe.json>   writes the outline + storeys into the project's
//        BimModel and the LV positions (quelle "skizze") into its LV; refuses when the project already has sketch positions.
//        Without a BoQ and a model before, it also notes that both belong together (Project.modellabgleich)
//   node scripts/dokumentkette.mjs textbausteine                 office library of text blocks (base stock + TextBaustein, without blocks from NDA projects), JSON; insert
//        their text into Project.befreiungen[i].begruendung or .vorgelegte_unterlagen (both a LIST, one entry per line of the text),
//        .nachbar_erklaerung or .bericht_einleitung (both a text)
//   node scripts/dokumentkette.mjs bibliothek                    office library of savings blocks (base stock + SparBaustein), JSON
//   node scripts/dokumentkette.mjs bibliothek-uebernehmen <projektId> <schluessel>   maps a library block onto the project's OZ and
//        adds it to Project.sparpakete; prints the changes that stayed open (no or several matching positions)
//   node scripts/dokumentkette.mjs bibliothek-speichern <projektId> <bausteinId>     stores a block of the project for the office
//   node scripts/dokumentkette.mjs bericht <out.pdf> "<Titel>" <teil.pdf>[=Teiltitel] …   report bundle (title, contents,
//        page numbers, bookmarks); needs no API
// In: the local API with its session token; BIT_KETTE_WEG=harness marks documents made by the harness tool. Out: console text or the HTML file; exit code 1 with the error in plain text.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
// the libraries use the package aliases (@core, @ava); the same loader as the unit tests resolves them in plain Node
await import('../tests/alias-register.mjs');
const { zuschlaegeAusProjekt } = await import('@ava/lib/kostenschaetzungLv');
const { ketteRechnen, preissteigerungJeGewerk, steigerungAusgewiesen, steigerungOhne, steigerungText, szenarioHerkunft } = await import('@ava/lib/kette');
const { ozHinweis } = await import('@ava/lib/sparpakete');
const { lvDruckHtml, mengenHinweis } = await import('@ava/lib/lvDruck');
const { berichtAngaben, gliedErzeugen } = await import('@ava/lib/kettenErzeugen');
const { DOKUMENT_KETTEN, ketteNachId } = await import('@core/lib/dokumentKetten');
const { kettenStand, neuZuErzeugen, stempelSatz, stempelSchreiben } = await import('@core/lib/kettenStand');
const { abgleichSchreiben, modellAbgleich } = await import('@core/lib/modellAbgleich');
const { abgleichAnzeige, aenderungText } = await import('@ava/lib/abgleichAnzeige');
const { ABGLEICH_FEHLER_TEXT, gruppenNachUebernahme } = await import('@ava/lib/skizzeUebernehmen');
const { setzeProjektAufbauten } = await import('@core/lib/bauteil/aufbauten');
const { ketteFuer } = await import('@core/lib/bauaufgaben');
const { skizzeZuLv } = await import('@ava/lib/skizzeZuLv');
const { bibliothekMitStart, bausteinAusBibliothek, bausteinFuerBibliothek } = await import('@ava/lib/sparBausteinBibliothek');

const { textBausteineFuerAgenten } = await import('@core/lib/druck/textBausteine');
const { ladeKatalog, ergaenzeBueroTypen } = await import('@core/lib/bauteil/katalog/index.js');

const { aufbautenPatch } = await import('@ava/lib/aufbauLv');
const { stempelFuerSave } = await import('@core/lib/fachlayerSchema');

const API = process.env.BIT_API || 'http://localhost:3001/api';
const schalter = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [befehl, projektId, ziel] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
/** Where the document is made, for its stamp. @type {'skript'|'harness'} */
const WEG = process.env.BIT_KETTE_WEG === 'harness' ? 'harness' : 'skript';
const heute = () => new Date().toLocaleDateString('de-DE');

/** GET on the local API with the session token. @param {string} url */
async function hole(url) {
  const sitzung = await (await fetch(`${API}/sitzung`)).json();
  const r = await fetch(API + url, { headers: { 'x-bit-session': sitzung.token } });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(o.error || `HTTP ${r.status} bei ${url}`);
  return o;
}

/** POST/PUT on the local API with the session token. @param {'POST'|'PUT'} methode @param {string} url @param {any} body */
async function sende(methode, url, body) {
  const sitzung = await (await fetch(`${API}/sitzung`)).json();
  const r = await fetch(API + url, { method: methode, headers: { 'x-bit-session': sitzung.token, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(o.error || `HTTP ${r.status} bei ${methode} ${url}`), { status: r.status });
  return o;
}

/** The sketch input from a JSON file. @param {string|undefined} pfad */
function eingabeLesen(pfad) {
  if (!pfad) throw new Error('Eingabedatei fehlt (<eingabe.json>)');
  try { return JSON.parse(readFileSync(pfad, 'utf8')); } catch (e) { throw new Error(`${pfad}: ${/** @type {Error} */ (e).message}`); }
}

/** The sketch chain; a build-up (aufbau_*) needs the catalogue plus the office types of the running app. Without the app the assumed rates apply. @param {any} eingabe */
async function skizzeRechnen(eingabe) {
  /** @type {any[]} */
  let buerowerte = [];
  if (Object.keys(eingabe || {}).some((k) => k.startsWith('aufbau_') && eingabe[k])) {
    if (!(await ladeKatalog())) throw new Error('Bauteilkatalog konnte nicht geladen werden');
    try { ergaenzeBueroTypen((await hole('/bauteilkatalog/buero')).typen || []); } catch (e) {
      console.error(`Hinweis: Bürotypen nicht geladen (${/** @type {Error} */ (e).message}) — nur der Grundbestand steht zur Wahl`);
    }
  }
  // office rates apply with and without a build-up (concrete, formwork, reinforcement steel)
  try { buerowerte = await hole('/entities/AufbauKennwert'); } catch (e) {
    console.error(`Hinweis: Bürowerte nicht geladen (${/** @type {Error} */ (e).message}) — es gelten die angenommenen Kennwerte`);
  }
  return skizzeZuLv(eingabe, { buerowerte });
}

/** sketch → LV without the API: JSON to the console, the readable LV as HTML when a target is given. @param {string[]} a */
async function skizze([pfad, aus]) {
  const r = await skizzeRechnen(eingabeLesen(pfad));
  if (aus) {
    writeFileSync(aus, lvDruckHtml({ projekt: { name: 'Skizze → LV' }, positionen: r.positionen, zuschlaege: zuschlaegeAusProjekt(null) }), 'utf8');
    console.error('geschrieben:', aus, '— im Browser öffnen und als PDF drucken');
  }
  console.log(JSON.stringify({ mengen: r.mengen, positionen: r.positionen, bim_patch: r.bim_patch }, null, 2));
}

/** sketch → outline in the BimModel + LV positions of a project. @param {string[]} a */
async function skizzeUebernehmen([id, pfad]) {
  if (!id) throw new Error('projektId fehlt');
  const r = await skizzeRechnen(eingabeLesen(pfad));
  const q = `?project_id=${encodeURIComponent(id)}`;
  const [modelle, positionen] = await Promise.all([hole(`/entities/BimModel${q}`), hole(`/entities/LVPosition${q}`)]);
  if (positionen.some((/** @type {any} */ p) => p.quelle === 'skizze')) {
    throw new Error('Projekt hat schon LV-Positionen aus einer Skizze — erst diese in der App löschen, dann erneut übernehmen');
  }
  // LV first: if it fails, the outline stays as it was (no half takeover)
  await sende('POST', '/entities/LVPosition/bulk', { records: r.positionen.map((p) => ({ ...p, project_id: id, quelle: 'skizze' })) });
  const huelle = aufbautenPatch(r.skizze.aufbauten, modelle[0]?.aufbauten_layer); // the model gets the types the LV prices
  if (huelle.aufbauten_layer) huelle.aufbauten_layer = stempelFuerSave('aufbauten_layer', huelle.aufbauten_layer);
  const patch = { ...r.bim_patch, ...huelle, footprintQuelle: { art: 'skizze', datum: new Date().toISOString().slice(0, 10) } };
  const gespeichert = modelle[0]?.id ? await sende('PUT', `/entities/BimModel/${encodeURIComponent(modelle[0].id)}`, patch)
    : await sende('POST', '/entities/BimModel', { project_id: id, ...patch });
  console.log(`übernommen: Umriss ${r.mengen.grundflaeche_m2} m², ${r.skizze.storeys} Geschosse, ${r.positionen.length} LV-Positionen`);
  try {
    const gruppen = gruppenNachUebernahme(positionen, modelle[0] ?? null, patch, gespeichert);
    if (gruppen) await abgleichSetzen(id, gruppen);
  } catch (e) { console.log(`Achtung: ${ABGLEICH_FEHLER_TEXT.replace('{f}', () => /** @type {Error} */ (e).message)}`); } // the takeover itself is stored
}

/** The office library: base stock + SparBaustein rows. */
async function bibliothekLaden() {
  const zeilen = await hole('/entities/SparBaustein').catch((e) => { console.error(`Hinweis: Bürobibliothek nicht geladen (${e.message}) — nur der Grundbestand`); return []; });
  return { zeilen, liste: bibliothekMitStart(zeilen) };
}

/** library block → project plan. @param {string[]} a */
async function bibliothekUebernehmen([id, schluessel]) {
  if (!id || !schluessel) throw new Error('projektId und Schlüssel angeben (Schlüssel aus "bibliothek")');
  const { liste } = await bibliothekLaden();
  const e = liste.find((b) => b.schluessel === schluessel);
  if (!e) throw new Error(`Baustein "${schluessel}" nicht in der Bibliothek`);
  const { projekt, positionen } = await projektDaten(id);
  const plan = projekt.sparpakete && typeof projekt.sparpakete === 'object' ? projekt.sparpakete : {};
  const bausteine = Array.isArray(plan.bausteine) ? plan.bausteine : [];
  const ids = new Set(bausteine.map((/** @type {any} */ b) => b.id));
  let neu = e.schluessel; let n = 2;
  while (ids.has(neu)) neu = `${e.schluessel}-${n++}`;
  const r = bausteinAusBibliothek(e, positionen, { id: neu });
  await sende('PUT', `/entities/Project/${encodeURIComponent(id)}`, { sparpakete: { ...plan, bausteine: [...bausteine, r.baustein] } });
  console.log(JSON.stringify({ uebernommen: r.baustein, offen: r.offen }, null, 2));
}

/** project block → office library. @param {string[]} a */
async function bibliothekSpeichern([id, bausteinId]) {
  if (!id || !bausteinId) throw new Error('projektId und Baustein-ID angeben');
  const { projekt, positionen } = await projektDaten(id);
  const b = (projekt.sparpakete?.bausteine || []).find((/** @type {any} */ x) => x.id === bausteinId);
  if (!b) throw new Error(`Baustein "${bausteinId}" nicht im Sparplan des Projekts`);
  const { eintrag, fehlende_oz } = bausteinFuerBibliothek(b, positionen);
  const { zeilen } = await bibliothekLaden();
  const da = zeilen.find((/** @type {any} */ z) => z.schluessel === eintrag.schluessel);
  if (da?.id) await sende('PUT', `/entities/SparBaustein/${encodeURIComponent(da.id)}`, eintrag);
  else await sende('POST', '/entities/SparBaustein', eintrag);
  console.log(JSON.stringify({ gespeichert: eintrag, fehlende_oz }, null, 2));
}

/**
 * The records of one project the chain reads (KettenDaten, @ava/lib/kette.js). A record that cannot be loaded ends the command: a missing
 * schedule or catalogue would give a wrong escalation, not none.
 * @param {string} id
 */
async function projektDaten(id) {
  const q = `?project_id=${encodeURIComponent(id)}`;
  const [projekt, positionen, staende, vorgaenge, schichten, ausschreibungen, kataloge] = await Promise.all([
    hole(`/entities/Project/${encodeURIComponent(id)}`), hole(`/entities/LVPosition${q}`), hole(`/entities/KostenStand${q}`),
    hole(`/entities/ScheduleTask${q}`), hole(`/entities/PreisSchicht${q}`), hole(`/entities/Tender${q}`), hole('/catalogs'),
  ]);
  return { projekt, positionen, staende, vorgaenge, schichten, ausschreibungen, kataloge };
}

/**
 * Does the BoQ still belong to the model? Loaded apart from projektDaten(): no document is made from the model, so a model that cannot be read
 * does not end the command — the state is then "unbekannt", never "no model".
 * @param {any} projekt @returns {Promise<import('@core/lib/modellAbgleich').Abgleich>}
 */
async function abgleichLesen(projekt) {
  /** @type {any} */
  let modell;
  try { modell = (await hole(`/entities/BimModel?project_id=${encodeURIComponent(projekt.id)}`))[0] ?? null; } catch (e) {
    console.error(`Hinweis: Modell nicht geladen (${/** @type {Error} */ (e).message})`);
  }
  setzeProjektAufbauten(modell?.aufbauten_layer ?? null); // names of the project's build-ups in the texts, as in the app
  return modellAbgleich(projekt, modell);
}

/** The comparison in words, the same sentences as in the app; [] = the project has no model. @param {import('@core/lib/modellAbgleich').Abgleich} abgleich */
function abgleichZeilen(abgleich) {
  const a = abgleichAnzeige(abgleich);
  return a ? [a.text.replace('{d}', zeit(a.geprueft_am)), ...a.aenderungen.map((x) => `    ${aenderungText(x)}`)] : [];
}

/** Stores Project.modellabgleich. @param {string} id @param {import('@core/lib/modellAbgleich').Gruppen} gruppen */
async function abgleichSetzen(id, gruppen) {
  const url = `/entities/Project/${encodeURIComponent(id)}`;
  await abgleichSchreiben(gruppen, { weg: WEG, jetzt: new Date().toISOString() },
    { lesen: () => hole(url), schreiben: (patch, basis) => sende('PUT', `${url}${basis ? `?stand=${encodeURIComponent(basis)}` : ''}`, patch) });
}

const eur = (/** @type {number|null} */ v) => (v == null ? '—' : `${Math.round(v).toLocaleString('de-DE')} €`);

/** @typedef {Awaited<ReturnType<typeof projektDaten>>} Daten */

/** Notes the documents just written in the project. @param {string[]} ids @param {Daten} daten the records they were made from @param {Record<string, any>} [kennzahlen] */
async function stempeln(ids, daten, kennzahlen = {}) {
  const satz = stempelSatz(ids, daten, { weg: WEG, jetzt: new Date().toISOString(), kennzahlen });
  if (!Object.keys(satz).length) return;
  const url = `/entities/Project/${encodeURIComponent(daten.projekt.id)}`;
  await stempelSchreiben(satz, { lesen: () => hole(url), schreiben: (patch, basis) => sende('PUT', `${url}${basis ? `?stand=${encodeURIComponent(basis)}` : ''}`, patch) });
}

/** One document as HTML file, with its stamp. @param {string} id @param {Daten} daten @param {string} datei */
async function dokument(id, daten, datei) {
  const r = gliedErzeugen(id, daten, { datum: heute() });
  if (!('html' in r)) throw new Error(r.offen);
  writeFileSync(datei, r.html, 'utf8');
  await stempeln(r.stempelt, daten, r.kennzahlen);
}

const STATUS = /** @type {Record<string, string>} */ ({ aktuell: 'aktuell', veraltet: 'VERALTET', nie: 'noch nie erzeugt', nicht_noetig: 'nicht nötig' });
const WEG_TEXT = /** @type {Record<string, string>} */ ({ app: 'App', skript: 'Skript', harness: 'KI-Agent' });
const zeit = (/** @type {string|null} */ iso) => (iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '');

/**
 * The report bundle of `alle`: from lv.pdf and kostenseite.pdf when both show the documents as they are now.
 * @param {string} projektId @param {string} ordner @returns {Promise<string|null>} why not; null = written
 */
async function berichtAusOrdner(projektId, ordner) {
  const daten = await projektDaten(projektId), stand = kettenStand(daten), teile = [];
  for (const id of ketteNachId('bericht')?.nach || []) {
    const s = stand.find((x) => x.id === id);
    if (!s) continue;
    if (s.status !== 'aktuell') return `${s.titel} ist ${STATUS[s.status]}`;
    const pdf = join(ordner, `${id}.pdf`), html = join(ordner, `${id}.html`);
    if (!existsSync(pdf)) return `wartet auf PDF: ${id}.html im Browser öffnen und als ${id}.pdf in den Ordner drucken`;
    const erzeugt = Math.max(Date.parse(String(s.erzeugt_am)), existsSync(html) ? statSync(html).mtimeMs : 0);
    if (statSync(pdf).mtimeMs < erzeugt) return `wartet auf PDF: ${id}.pdf ist älter als das Dokument, neu drucken`;
    teile.push({ titel: s.titel, pdf: readFileSync(pdf) });
  }
  if (!teile.length) return 'keine Teile';
  const { offen, ...angaben } = berichtAngaben(daten.projekt, { datum: heute() });
  if (offen.length) return `in der Einleitung sind noch Angaben offen: ${offen.join(', ')}`;
  const { berichtBuendeln } = await import('@core/lib/druck/berichtBuendel');
  writeFileSync(join(ordner, 'bericht.pdf'), (await berichtBuendeln({ ...angaben, teile })).pdf);
  await stempeln(['bericht'], daten);
  return null;
}

/** Everything outdated (and missing) in the order of the chain. @param {Daten} daten @param {string} ordner @param {boolean} nurVeraltet */
async function alle(daten, ordner, nurVeraltet) {
  if (!ordner) throw new Error('Zielordner fehlt (alle <projektId> <ordner>)');
  mkdirSync(ordner, { recursive: true });
  const abgleich = await abgleichLesen(daten.projekt);
  if (abgleich.status === 'anders' || abgleich.status === 'unbekannt') {
    console.log(`Achtung: ${abgleichZeilen(abgleich).join('\n')}`);
    if (abgleich.status === 'anders') console.log('    Die Dokumente entstehen aus dem gespeicherten LV; der Hinweis bleibt, bis jemand das LV geprüft hat.');
  }
  const stand = kettenStand(daten), ids = neuZuErzeugen(stand, { auchFehlende: !nurVeraltet });
  for (const s of stand) {
    const g = ketteNachId(s.id);
    if (g?.erzeugung === 'eingebettet') continue;
    if (!ids.includes(s.id)) {
      console.log(`übersprungen: ${s.titel} — ${s.status === 'aktuell' ? `aktuell, erzeugt ${zeit(s.erzeugt_am)} (${WEG_TEXT[s.weg || ''] || s.weg})` : STATUS[s.status]}`);
      continue;
    }
    if (g?.erzeugung === 'buendel') {
      const grund = await berichtAusOrdner(daten.projekt.id, ordner);
      console.log(grund ? `offen: ${s.titel} — ${grund}` : `geschrieben: ${join(ordner, 'bericht.pdf')}`);
      continue;
    }
    if (s.id === 'lv' && !daten.positionen.length) { console.log(`offen: ${s.titel} — das LV hat keine Positionen`); continue; }
    const datei = join(ordner, `${s.id}.html`);
    await dokument(s.id, daten, datei);
    console.log(`geschrieben: ${datei}`);
  }
}

/** @type {Record<string, (d: Daten) => Promise<void>>} */
const befehle = {
  async stand(daten) {
    const stand = kettenStand(daten), abgleich = await abgleichLesen(daten.projekt);
    const { status, geprueft_am, aenderungen } = abgleich;
    if (schalter.includes('--json')) { console.log(JSON.stringify({ modellabgleich: { status, geprueft_am, aenderungen }, stand, neu_zu_erzeugen: neuZuErzeugen(stand), fehlend: neuZuErzeugen(stand, { nurFehlende: true }) }, null, 2)); return; }
    for (const z of abgleichZeilen(abgleich)) console.log(z);
    for (const s of stand) {
      console.log(`${s.titel.padEnd(34)} ${STATUS[s.status]}${s.erzeugt_am ? `  (erzeugt ${zeit(s.erzeugt_am)}, ${WEG_TEXT[s.weg || ''] || s.weg})` : ''}`);
      for (const g of s.gruende) console.log(`    ${g.titel}: ${g.vorher === g.nachher ? `${g.nachher} (Einzelheiten geändert)` : `${g.vorher} → ${g.nachher}`}`);
      if (s.wegen.length) console.log(`    wegen: ${s.wegen.map((id) => ketteNachId(id)?.titel || id).join(', ')}`);
    }
  },
  async 'lv-geprueft'({ projekt }) {
    if (WEG === 'harness') throw new Error('Das LV prüft ein Mensch: in der App (Kettenstand, „LV geprüft“) oder selbst im Terminal bestätigen');
    const abgleich = await abgleichLesen(projekt);
    if (abgleich.status === 'unbekannt') throw new Error('Das Modell ist nicht geladen, nichts bestätigt');
    if (!abgleichAnzeige(abgleich)) throw new Error('Das Projekt hat kein Modell, nichts zu bestätigen');
    if (abgleich.status === 'gleich') { console.log(abgleichZeilen(abgleich)[0]); return; }
    await abgleichSetzen(projekt.id, abgleich.gruppen);
    console.log('LV als geprüft vermerkt, zum Modell wie jetzt gespeichert');
    for (const x of abgleich.aenderungen) console.log(`    ${aenderungText(x)}`);
  },
  alle: (daten) => alle(daten, ziel, schalter.includes('--nur-veraltet')),
  async preissteigerung(daten) {
    const { schaetzung, preissteigerung, entwurf } = ketteRechnen(daten);
    const ps = schaetzung.preissteigerung;
    if (!ps) return;
    const { reihe, ...rest } = ps;
    console.log(JSON.stringify({
      ...rest, gesamt: schaetzung.gesamt, brutto_preisstand: schaetzung.brutto, je_gewerk: preissteigerungJeGewerk({ positionen: entwurf.positionen, preissteigerung }),
      szenario_herkunft: szenarioHerkunft(ps),
      reihe: reihe && { reihe: reihe.reihe, index_art: reihe.index_art, basis: reihe.basis, quelle: reihe.quelle, url: reihe.url, abruf: reihe.abruf, lizenz: reihe.lizenz, hinweis: reihe.hinweis },
    }, null, 2));
  },
  async kette({ projekt }) {
    const k = ketteFuer(projekt);
    console.log(JSON.stringify({ ...k, glieder: k.glieder.map((id) => DOKUMENT_KETTEN.find((g) => g.id === id)) }, null, 2));
  },
  async sparpakete(daten) {
    const r = ketteRechnen(daten).pakete, ps = r.basis.preissteigerung;
    const zeile = (/** @type {string} */ n, /** @type {number} */ netto, /** @type {number} */ brutto, /** @type {number|null} */ zum) =>
      `${n.padEnd(40)} netto ${eur(netto).padStart(12)}  brutto ${eur(brutto).padStart(12)}  zum Deckel ${zum == null ? '—' : (zum > 0 ? '+' : '') + eur(zum)}`;
    console.log(zeile('Basis', r.basis.netto, r.basis.brutto, r.basis.zum_deckel));
    for (const p of r.pakete) console.log(zeile(p.titel, p.netto, p.brutto, p.zum_deckel) + (ozHinweis(p) ? `  (${ozHinweis(p)})` : ''));
    if (steigerungAusgewiesen(ps)) {
      console.log(`Preissteigerung bis Ausführung eingerechnet: brutto ${eur(ps.je[ps.szenario].brutto)} (${steigerungText(ps)}); Basis zum Preisstand brutto ${eur(r.basis.brutto_preisstand)}`);
      for (const p of [{ titel: 'Basis', spanne: r.basis.spanne }, ...r.pakete]) console.log(`  Spanne ${p.titel}: brutto ${eur(p.spanne.niedrig)} (niedrig) bis ${eur(p.spanne.hoch)} (hoch)`);
    } else console.log('Preissteigerung bis zur Ausführung nicht enthalten.');
    if (mengenHinweis(r.basis)) console.log(mengenHinweis(r.basis));
    if (ozHinweis(r.basis)) console.log(`Änderungen am Entwurf nicht vollständig gerechnet: ${ozHinweis(r.basis)}`);
    if (ps?.aktiv) for (const x of steigerungOhne(ps)) console.log(`  ohne Preissteigerung – ${x}`);
    for (const b of r.bausteine) console.log(`  Baustein ${b.titel}: Ersparnis brutto ${eur(b.ersparnis_brutto)}${ozHinweis(b) ? `  (${ozHinweis(b)})` : ''}`);
  },
};

/** Report bundle from PDF files: argv = out.pdf, title, parts ("datei.pdf" or "datei.pdf=Titel"). */
async function bericht(/** @type {string[]} */ [aus, titel, ...dateien]) {
  if (!aus || !titel || !dateien.length) throw new Error('bericht <out.pdf> "<Titel>" <teil.pdf>[=Teiltitel] …');
  const { berichtBuendeln } = await import('@core/lib/druck/berichtBuendel');
  const teile = dateien.map((d) => {
    const [datei, t] = d.split(/=(.*)/s);
    return { titel: t || basename(datei, '.pdf'), pdf: readFileSync(datei) };
  });
  const r = await berichtBuendeln({ titel, stand: new Date().toLocaleDateString('de-DE'), teile });
  writeFileSync(aus, r.pdf);
  console.log(`geschrieben: ${aus} (${r.seiten} Seiten)`);
  for (const e of r.inhalt) console.log(`  S. ${e.seite}  ${e.titel} (${e.seiten} S.)`);
}

async function main() {
  if (befehl === 'bericht') return bericht(process.argv.slice(3));
  if (befehl === 'skizze') return skizze(process.argv.slice(3));
  if (befehl === 'textbausteine') {
    const zeilen = await hole('/entities/TextBaustein').catch((e) => { console.error(`Hinweis: Bürotexte nicht geladen (${e.message}) — nur der Grundbestand`); return []; });
    const { bausteine, ausgelassen } = textBausteineFuerAgenten(zeilen); // the output goes to the model
    if (ausgelassen) console.error(`Hinweis: ${ausgelassen} Textbaustein(e) aus NDA-Projekten ausgelassen`);
    console.log(JSON.stringify(bausteine, null, 2));
    return;
  }
  if (befehl === 'bibliothek') { console.log(JSON.stringify((await bibliothekLaden()).liste, null, 2)); return; }
  if (befehl === 'bibliothek-uebernehmen') return bibliothekUebernehmen(process.argv.slice(3));
  if (befehl === 'bibliothek-speichern') return bibliothekSpeichern(process.argv.slice(3));
  if (befehl === 'skizze-uebernehmen') return skizzeUebernehmen(process.argv.slice(3));
  if (befehl === 'ketten') { console.log(JSON.stringify(DOKUMENT_KETTEN, null, 2)); return; }
  const istDokument = ['lv', 'kostenseite', 'befreiung', 'nachbarn'].includes(befehl);
  if ((!befehle[befehl] && !istDokument) || !projektId) {
    console.error('Befehle: ketten | textbausteine | bibliothek | bibliothek-uebernehmen <projektId> <schluessel> | bibliothek-speichern <projektId> <bausteinId> | skizze <eingabe.json> [out.html] | skizze-uebernehmen <projektId> <eingabe.json> | kette <projektId> | bericht <out.pdf> "<Titel>" <teil.pdf>… | stand <projektId> [--json] | lv-geprueft <projektId> | alle <projektId> <ordner> [--nur-veraltet] | sparpakete <projektId> | preissteigerung <projektId> | lv <projektId> <out.html> | kostenseite <projektId> <out.html> | befreiung <projektId> <out.html> | nachbarn <projektId> <out.html>');
    process.exit(1);
  }
  if (!istDokument) return befehle[befehl](await projektDaten(projektId));
  if (!ziel) throw new Error('Zieldatei fehlt (<out.html>)');
  await dokument(befehl, await projektDaten(projektId), ziel);
  console.log('geschrieben:', ziel, '— im Browser öffnen und als PDF drucken');
}

main().catch((e) => { console.error('Fehler:', e.message); process.exit(1); });

