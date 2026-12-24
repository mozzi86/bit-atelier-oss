// projektDateien.js — "one project = one file" on disk (like an Archicad .pln in a synced folder): a project of the
// local database is LINKED to a .bitproj file (e.g. in the project's folder on Google Drive). From then on the
// server keeps both in step:
//   - local change            → the file is rewritten (all records of the project + every blob they refer to);
//   - file changed elsewhere  → the project is replaced by the file's content (another computer saved);
//   - both changed            → the file wins; the local state is first written next to it as a conflict copy,
//                               so nothing is lost (decision in projektDateiAbgleich.js → abgleichEntscheidung).
// The links live in <data folder>/projektdateien.json (paths name the user's folders: never in db.json or a file).
//
// Routes (mounted under /api; only while the API is bound to this computer, like the .bitproj routes of 93-10;
// the session guard in index.js runs first):
//   GET  /api/projektdatei                       → { links: [{ projektId, pfad, stand, gespeichertAm, geladenAm }] }
//   POST /api/projektdatei/verknuepfen           { projektId, pfad } → writes the file now and links it
//   POST /api/projektdatei/oeffnen               { pfad } → loads the file's project (replacing a local one of the
//                                                 same id; db.json is copied to vor-import/ first) and links it
//   POST /api/projektdatei/trennen               { projektId } → drops the link; file and data stay
//   POST /api/projektdatei/abgleichen            → runs one sync pass now; { ergebnisse }
//
// In:  { db, blobs, lokalGebunden, anfrageEntfernt?, datenOrdnerFn?, jetzt?, intervallMs?, protokoll? }.
// Out: { router, abgleichen, stoppen }.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import { datenOrdner } from './datenPfad.js';
// the blob store throws on an id outside its whitelist; most scanned strings (dates, names) are not ids at all
import { ID_MUSTER } from '../packages/nova-core/server/blobs.js';
import { DATEI_ENDUNG } from '../packages/nova-core/src/api/projektDateiFormat.js';
import {
  projektAnteil, blobIdsIn, projektDateiObjekt, anteilEinspielen, abgleichEntscheidung, ART_PROJEKT,
} from '../packages/nova-core/src/api/projektDateiAbgleich.js';
import {
  DateiFehler, lokalerPfad, pfadPruefen, dateiEinlesen, atomarSchreiben, projektDateiBytes, vorImportSichern,
} from './dateiOeffnenRouter.js';

/** File of the links in the data folder. */
export const LINK_DATEI = 'projektdateien.json';
/** Default interval of the sync pass, milliseconds. [ASSUMED] 5 s: fast enough for "save, switch computer". */
export const INTERVALL_MS = 5000;

/** SHA-256 hex of a string or bytes. @param {string|Uint8Array} x */
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');

/**
 * Fingerprint of a project's local state: its records and the blob payloads they refer to.
 * @param {Record<string, object[]>} anteil @param {Record<string, any>} blobInhalte
 * @returns {string} SHA-256 hex
 */
export function lokalerStand(anteil, blobInhalte) {
  return sha(JSON.stringify([anteil, blobInhalte]));
}

/**
 * Conflict-copy name next to the linked file: `<name> (Konflikt <host> 2026-12-07 2215).bitproj`.
 * @param {string} pfad linked file @param {Date} jetzt @param {string} [rechner]
 * @returns {string}
 */
export function konfliktName(pfad, jetzt, rechner = os.hostname()) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const stamp = `${jetzt.getFullYear()}-${p(jetzt.getMonth() + 1)}-${p(jetzt.getDate())} ${p(jetzt.getHours())}${p(jetzt.getMinutes())}`;
  const sauber = String(rechner).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'Rechner';
  return path.join(path.dirname(pfad), `${path.basename(pfad, DATEI_ENDUNG)} (Konflikt ${sauber} ${stamp})${DATEI_ENDUNG}`);
}

/**
 * @param {{db: any, blobs: any, lokalGebunden: boolean, anfrageEntfernt?: (req: any) => boolean,
 *   datenOrdnerFn?: () => string, jetzt?: () => number, intervallMs?: number, protokoll?: (text: string) => void}} o
 */
export function projektDateien({ db, blobs, lokalGebunden, anfrageEntfernt = () => false, datenOrdnerFn = () => datenOrdner(),
  jetzt = () => Date.now(), intervallMs = INTERVALL_MS, protokoll = (t) => console.log(t) }) {
  const linkPfad = () => path.join(datenOrdnerFn(), LINK_DATEI);

  /** @returns {Record<string, {pfad: string, stand: string, datei: string, gespeichertAm?: string, geladenAm?: string}>} */
  const linksLesen = () => {
    try {
      const o = JSON.parse(fs.readFileSync(linkPfad(), 'utf8'));
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch (e) {
      if (/** @type {any} */ (e)?.code === 'ENOENT') return {};
      throw new Error(`${LINK_DATEI} ist nicht lesbar: ${/** @type {Error} */ (e).message}`);
    }
  };
  /** @param {object} links */
  const linksSchreiben = (links) => {
    fs.mkdirSync(datenOrdnerFn(), { recursive: true });
    const tmp = `${linkPfad()}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(links, null, 1)}\n`, 'utf8');
    fs.renameSync(tmp, linkPfad());
  };

  /** @param {string} projektId */
  const projektName = (projektId) => {
    const p = (db._raw().Project || []).find((/** @type {any} */ r) => r?.id === projektId);
    return p ? String(p.name || p.title || projektId) : null;
  };

  /** The project's records, blob payloads and fingerprint as they are locally now. @param {string} projektId */
  const lokal = (projektId) => {
    const anteil = projektAnteil(db._raw(), projektId);
    /** @type {Record<string, any>} */
    const blobInhalte = {};
    for (const id of blobIdsIn(anteil, (id) => ID_MUSTER.test(id) && blobs.has(id))) blobInhalte[id] = blobs.get(id);
    return { anteil, blobInhalte, stand: lokalerStand(anteil, blobInhalte) };
  };

  /** Writes the project into `ziel`; returns the file's SHA-256. @param {string} projektId @param {string} ziel */
  const schreiben = async (projektId, ziel) => {
    const l = lokal(projektId);
    const obj = projektDateiObjekt(l.anteil, l.blobInhalte, { projektId, projektname: projektName(projektId) || projektId });
    const bytes = projektDateiBytes(obj);
    await atomarSchreiben(ziel, bytes);
    return { datei: sha(bytes), stand: l.stand };
  };

  /** Reads a linked/opened file and replaces the local project by it. @param {string} pfad */
  const laden = async (pfad) => {
    const echt = await pfadPruefen(pfad);
    const { obj, sha256 } = await dateiEinlesen(echt);
    const projektId = typeof obj?.projektId === 'string' ? obj.projektId
      : (Array.isArray(obj?.daten?.Project) && obj.daten.Project.length === 1 ? obj.daten.Project[0]?.id : null);
    if (!projektId) throw new DateiFehler(422, 'Die Datei enthält nicht genau ein Projekt.');
    if (obj.art && obj.art !== ART_PROJEKT && !(Array.isArray(obj.daten?.Project) && obj.daten.Project.length === 1)) {
      throw new DateiFehler(422, 'Die Datei ist eine Sicherung mehrerer Projekte, keine Projektdatei.');
    }
    const vorher = db._raw();
    vorImportSichern(datenOrdnerFn(), vorher, new Date(jetzt()));
    const { daten, verworfen } = anteilEinspielen(vorher, projektId, obj.daten || {});
    for (const [id, inhalt] of Object.entries(obj.blobs && typeof obj.blobs === 'object' ? obj.blobs : {})) {
      try { blobs.put(id, inhalt); } catch (e) { protokoll(`[projektdatei] Blob ${id} nicht übernommen: ${/** @type {Error} */ (e).message}`); }
    }
    db._reset(daten);
    if (verworfen) protokoll(`[projektdatei] ${verworfen} Datensätze aus ${path.basename(echt)} verworfen (id gehört einem anderen Projekt).`);
    return { projektId, datei: sha256, stand: lokal(projektId).stand, pfad: echt };
  };

  /** One sync pass over every link. @returns {Promise<Array<{projektId: string, aktion: string, fehler?: string}>>} */
  let laeuft = false;
  const abgleichen = async () => {
    if (laeuft) return [];
    laeuft = true;
    const ergebnisse = [];
    try {
      const links = linksLesen();
      let geaendert = false;
      for (const [projektId, link] of Object.entries(links)) {
        try {
          let bytes = null;
          try { bytes = await fs.promises.readFile(link.pfad); } catch { bytes = null; }
          const dateiSha = bytes ? sha(bytes) : null;
          const aktion = abgleichEntscheidung({
            dateiVorhanden: !!bytes,
            dateiGeaendert: !!bytes && dateiSha !== link.datei,
            lokalGeaendert: lokal(projektId).stand !== link.stand,
          });
          if (aktion === 'schreiben') {
            Object.assign(link, await schreiben(projektId, link.pfad), { gespeichertAm: new Date(jetzt()).toISOString() });
            geaendert = true;
          } else if (aktion === 'laden' || aktion === 'konflikt') {
            if (aktion === 'konflikt') {
              const kopie = konfliktName(link.pfad, new Date(jetzt()));
              await schreiben(projektId, kopie);
              protokoll(`[projektdatei] Konflikt: lokaler Stand von ${projektName(projektId)} als ${path.basename(kopie)} gesichert, Datei übernommen.`);
            }
            const r = await laden(link.pfad);
            Object.assign(link, { datei: r.datei, stand: r.stand, geladenAm: new Date(jetzt()).toISOString() });
            geaendert = true;
          }
          ergebnisse.push({ projektId, aktion });
        } catch (e) {
          ergebnisse.push({ projektId, aktion: 'fehler', fehler: /** @type {Error} */ (e).message });
          protokoll(`[projektdatei] ${projektId}: ${/** @type {Error} */ (e).message}`);
        }
      }
      if (geaendert) linksSchreiben(links);
    } finally {
      laeuft = false;
    }
    return ergebnisse;
  };

  const r = Router();
  /** @type {import('express').RequestHandler} */
  const nurLokal = (req, res, next) => (lokalGebunden && !anfrageEntfernt(req) ? next()
    : res.status(403).json({ error: 'Nur verfügbar, solange die App ausschließlich auf diesem Rechner erreichbar ist.' }));
  const fehler = (/** @type {any} */ res, /** @type {any} */ e) => res.status(e?.status || 500).json({ error: e?.message || String(e) });

  r.get('/projektdatei', nurLokal, (_req, res) => {
    try {
      res.json({ links: Object.entries(linksLesen()).map(([projektId, l]) => ({ projektId, name: projektName(projektId), ...l })) });
    } catch (e) { fehler(res, e); }
  });

  r.post('/projektdatei/verknuepfen', nurLokal, async (req, res) => {
    try {
      const projektId = String(req.body?.projektId || '');
      if (!projektName(projektId)) throw new DateiFehler(404, 'Projekt nicht gefunden.');
      const ziel = lokalerPfad(req.body?.pfad);
      if (path.extname(ziel).toLowerCase() !== DATEI_ENDUNG) throw new DateiFehler(400, `Der Dateiname muss auf ${DATEI_ENDUNG} enden.`);
      if (!fs.existsSync(path.dirname(ziel))) throw new DateiFehler(404, 'Der Ordner existiert nicht.');
      if (fs.existsSync(ziel)) throw new DateiFehler(409, 'Die Datei gibt es schon — „öffnen“ übernimmt sie, statt sie zu überschreiben.');
      const links = linksLesen();
      if (Object.entries(links).some(([id, l]) => id !== projektId && path.resolve(l.pfad) === path.resolve(ziel))) {
        throw new DateiFehler(409, 'Diese Datei ist schon mit einem anderen Projekt verknüpft.');
      }
      links[projektId] = { pfad: ziel, ...(await schreiben(projektId, ziel)), gespeichertAm: new Date(jetzt()).toISOString() };
      linksSchreiben(links);
      res.json({ ok: true, projektId, pfad: ziel });
    } catch (e) { fehler(res, e); }
  });

  r.post('/projektdatei/oeffnen', nurLokal, async (req, res) => {
    try {
      const ergebnis = await laden(req.body?.pfad);
      const links = linksLesen();
      links[ergebnis.projektId] = { pfad: ergebnis.pfad, datei: ergebnis.datei, stand: ergebnis.stand, geladenAm: new Date(jetzt()).toISOString() };
      linksSchreiben(links);
      res.json({ ok: true, projektId: ergebnis.projektId, name: projektName(ergebnis.projektId), pfad: ergebnis.pfad });
    } catch (e) { fehler(res, e); }
  });

  r.post('/projektdatei/trennen', nurLokal, (req, res) => {
    try {
      const links = linksLesen();
      const projektId = String(req.body?.projektId || '');
      if (!links[projektId]) throw new DateiFehler(404, 'Keine Verknüpfung für dieses Projekt.');
      delete links[projektId];
      linksSchreiben(links);
      res.json({ ok: true });
    } catch (e) { fehler(res, e); }
  });

  r.post('/projektdatei/abgleichen', nurLokal, async (_req, res) => {
    try { res.json({ ergebnisse: await abgleichen() }); } catch (e) { fehler(res, e); }
  });

  const timer = intervallMs > 0 ? setInterval(() => { abgleichen().catch((e) => protokoll(`[projektdatei] ${e?.message || e}`)); }, intervallMs) : null;
  if (timer && typeof timer.unref === 'function') timer.unref();
  return { router: r, abgleichen, stoppen: () => { if (timer) clearInterval(timer); } };
}
