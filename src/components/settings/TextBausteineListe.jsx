// Settings › Kataloge: the office library of text blocks (22.12.2026, @core/lib/druck/textBausteine.js). Base blocks are read-only and
// can be derived; office blocks (entity TextBaustein, scope "buero") are edited and deleted here. The documents card of the cost control
// inserts them and stores new ones (TextBausteinLeiste.jsx).
//
// In:  nothing. Out: the section; data-testids textbausteine, textbaustein (data-key), textbaustein-form, -titel, -text, -speichern, -fehler.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_TEXTBAUSTEINE } from "@core/lib/i18nTeile/textbausteine.js"; // lazy part
import { ARTEN, textBausteine, neuerTextBaustein } from "@core/lib/druck/textBausteine.js";

englischErgaenzen(EN_TEXTBAUSTEINE);

const KNOPF = "shrink-0 rounded border border-border px-1 hover:bg-muted";
const FELD = "w-full rounded border border-input bg-background px-1 py-0.5";

/** @returns {React.ReactElement} */
export default function TextBausteineListe() {
  const { t } = useI18n();
  const [zeilen, setZeilen] = useState(/** @type {any[]} */ ([]));
  const [fehler, setFehler] = useState("");
  /** key = row the form stands under; id = record to change (none = new one, derived) */
  const [form, setForm] = useState(/** @type {{key: string, id?: string, art: any, titel: string, text: string, basiert_auf?: string|null, nda?: boolean}|null} */ (null));
  const laden = useCallback(async () => { setZeilen(await bitApi.entities.TextBaustein.list()); }, []);
  const melde = (/** @type {unknown} */ e) => setFehler(String(/** @type {any} */ (e)?.message || e));
  useEffect(() => { laden().catch(melde); }, [laden]);
  const liste = useMemo(() => textBausteine(zeilen), [zeilen]);
  const speichern = async () => {
    if (!form) return;
    try {
      const rec = neuerTextBaustein(form);
      if (form.id) await bitApi.entities.TextBaustein.update(form.id, rec);
      else await bitApi.entities.TextBaustein.create(rec);
      await laden(); setForm(null); setFehler("");
    } catch (e) { melde(e); }
  };
  const loeschen = async (/** @type {any} */ b) => {
    if (!window.confirm(t("Textbaustein „{titel}“ für alle Projekte löschen? Bereits eingefügte Texte bleiben.").replace("{titel}", b.titel))) return;
    try { await bitApi.entities.TextBaustein.delete(b.id); await laden(); setFehler(""); } catch (e) { melde(e); }
  };
  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="textbausteine">
      <h3 className="text-sm font-semibold text-foreground">{t("Textbausteine")}</h3>
      <p className="text-xs text-muted-foreground">{t("Für Befreiungsantrag, Nachbarbeteiligung und Berichte. Angaben in eckigen Klammern füllt die App beim Drucken aus dem Projekt; was fehlt, bleibt gelb markiert. Die Texte sind Formulierungshilfen und vor dem Einreichen zu prüfen.")}</p>
      {fehler && <p className="text-xs text-warnung" data-testid="textbaustein-fehler">{fehler}</p>}
      {Object.entries(ARTEN).map(([art, name]) => (
        <div key={art}>
          <div className="text-xs font-semibold text-muted-foreground">{t(name)}</div>
          <ul className="divide-y divide-border rounded-md border border-border">
            {liste.filter((b) => b.art === art).map((b) => (
              <li key={b.schluessel} className="px-2 py-1 text-xs" data-testid="textbaustein" data-key={b.schluessel}>
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 whitespace-nowrap font-medium text-foreground">{b.herkunft === "buero" ? b.titel : t(b.titel)}</span>
                  <span className="min-w-0 truncate text-muted-foreground" title={b.text}>{b.text.replace(/\n/g, " · ")}</span>
                  {b.nda && <span className="shrink-0 rounded border border-warnung-rand px-1 text-warnung" data-testid="textbaustein-nda">{t("aus NDA-Projekt")}</span>}
                  <span className={`ml-auto shrink-0 rounded border px-1 ${b.herkunft === "buero" ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{b.herkunft === "buero" ? t("Büro") : t("Grundbestand")}</span>
                  {b.herkunft === "buero" ? (
                    <>
                      <button type="button" className={KNOPF} onClick={() => { setFehler(""); setForm({ key: b.schluessel, id: b.id, art: b.art, titel: b.titel, text: b.text, basiert_auf: b.basiert_auf, nda: b.nda }); }}>{t("Bearbeiten")}</button>
                      <button type="button" className={KNOPF} onClick={() => loeschen(b)}>{t("Löschen")}</button>
                    </>
                  ) : (
                    <button type="button" className={KNOPF} onClick={() => { setFehler(""); setForm({ key: b.schluessel, art: b.art, titel: t(b.titel), text: b.text, basiert_auf: b.schluessel }); }}>{t("Ableiten")}</button>
                  )}
                </div>
                {form?.key === b.schluessel && (
                  <div className="mt-1 space-y-1 rounded border border-border p-2" data-testid="textbaustein-form">
                    <input className={FELD} data-testid="textbaustein-titel" aria-label={t("Titel")} value={form.titel} onChange={(e) => setForm({ ...form, titel: e.target.value })} />
                    <textarea className={`${FELD} h-24`} data-testid="textbaustein-text" aria-label={t("Text")} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
                    <div className="flex gap-2">
                      <button type="button" data-testid="textbaustein-speichern" onClick={speichern} className="rounded-md border border-border px-2 py-1 hover:bg-muted">{t("Speichern")}</button>
                      <button type="button" onClick={() => { setForm(null); setFehler(""); }} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted">{t("Abbrechen")}</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
