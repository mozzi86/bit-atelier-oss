// Office library of component types for the app (user 12.12.2026: build-ups made once are there in every project).
// The harness stores office types in <buero>/bauteilkatalog/typen/ and, with every save, their app form (names, type GUID —
// made only in the harness, D-MH-03) as <buero>/bauteilkatalog/app-katalog.json. This router serves that file read-only;
// the app adds the types to the base stock (bauteil/katalog ergaenzeBueroTypen).
//
// Folder: BIT_BUERO_BIBLIOTHEK, else ~/BIT-Atelier/buero-bibliothek — the same rule as harness.bauteilkatalog.buero_ordner().
// In: GET /bauteilkatalog/buero. Out: {typen: KatalogTyp[], quelle: "buero", vorhanden: boolean}; a missing file is an empty
// library (200), an unreadable one a 500 with a German message.
import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** @returns {string} absolute path of the office library's app file */
export function bueroKatalogPfad() {
  const roh = (process.env.BIT_BUERO_BIBLIOTHEK || '').trim();
  const ordner = roh || path.join(os.homedir(), 'BIT-Atelier', 'buero-bibliothek');
  return path.join(ordner, 'bauteilkatalog', 'app-katalog.json');
}

/** @returns {import('express').Router} */
export function bauteilBueroRouter() {
  const r = express.Router();
  r.get('/bauteilkatalog/buero', async (_req, res) => {
    const datei = bueroKatalogPfad();
    let text;
    try {
      text = await fs.readFile(datei, 'utf8');
    } catch (e) {
      if (/** @type {any} */ (e)?.code === 'ENOENT') return res.json({ typen: [], quelle: 'buero', vorhanden: false });
      return res.status(500).json({ error: `Bürobibliothek nicht lesbar: ${/** @type {any} */ (e)?.message || e}` });
    }
    try {
      const d = JSON.parse(text);
      const typen = Array.isArray(d?.typen) ? d.typen : [];
      return res.json({ typen, quelle: 'buero', vorhanden: true });
    } catch (e) {
      return res.status(500).json({ error: `Bürobibliothek ${path.basename(datei)} ist kein gültiges JSON: ${/** @type {any} */ (e)?.message || e}` });
    }
  });
  return r;
}
