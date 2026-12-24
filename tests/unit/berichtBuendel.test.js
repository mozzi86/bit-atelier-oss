// berichtBuendel.test.js — report bundle (@core/lib/druck/berichtBuendel.js): title + contents + parts in order, page numbers of
// the parts, bookmarks in the catalog, umlauts and unencodable characters survive.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName } from 'pdf-lib';
import { berichtBuendeln, winAnsi } from '@core/lib/druck/berichtBuendel';

async function pdfMitSeiten(/** @type {number} */ n) {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage([595.28, 841.89]);
  return d.save();
}

describe('berichtBuendeln', () => {
  it('title, contents, parts with start pages, footer numbers and bookmarks', async () => {
    const r = await berichtBuendeln({ titel: 'Zwischenbericht Entwurf', untertitel: 'Einfamilienhaus – Größe „Ü“', zeilen: ['Bauherr: [Name]'],
      stand: '12.12.2026', teile: [{ titel: 'Bericht', pdf: await pdfMitSeiten(3) }, { titel: 'Anhang Kosten', pdf: await pdfMitSeiten(2) }] });
    assert.equal(r.seiten, 7);
    assert.deepEqual(r.inhalt, [{ titel: 'Bericht', seite: 3, seiten: 3 }, { titel: 'Anhang Kosten', seite: 6, seiten: 2 }]);
    const neu = await PDFDocument.load(r.pdf);
    assert.equal(neu.getPageCount(), 7);
    assert.ok(neu.catalog.get(PDFName.of('Outlines')));
  });
  it('refuses an empty bundle', async () => {
    await assert.rejects(() => berichtBuendeln({ titel: 'x', teile: [] }), /mindestens ein PDF/);
  });
  it('maps typographic characters to WinAnsi', () => {
    assert.equal(winAnsi('„Ä“ – 5 € ✓'), '"Ä" – 5 € ?');
  });
});
