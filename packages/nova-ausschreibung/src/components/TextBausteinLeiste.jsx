// TextBausteinLeiste — one line under a text field of the documents card: insert a block of the office library, or put the field's
// text into the library (22.12.2026, @core/lib/druck/textBausteine.js). Before storing, the project facts are replaced by
// placeholders and the result is shown for reading and editing — an office block is seen in every project.
//
// In:  art, library rows (TextBaustein records), the field's text, a title proposal, project + exemption (for the placeholders),
//      onEinfuegen(text), onGespeichert(). Out: the line; data-testids tb-wahl, tb-ablegen, tb-form, tb-titel, tb-text, tb-nda, tb-speichern, tb-fehler
//      (each inside data-testid tb-<art>).
import React, { useMemo, useState } from "react";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_TEXTBAUSTEINE } from "@core/lib/i18nTeile/textbausteine.js"; // lazy part
import { textBausteine, neutralisieren, neuerTextBaustein } from "@core/lib/druck/textBausteine";

englischErgaenzen(EN_TEXTBAUSTEINE);

/**
 * @param {{art: import("@core/lib/druck/textBausteine").TextArt, zeilen: any[], text: string, titel?: string, projekt: any, befreiung?: any,
 *   onEinfuegen: (text: string) => void, onGespeichert: () => void|Promise<void>}} props
 */
export default function TextBausteinLeiste({ art, zeilen, text, titel = "", projekt, befreiung, onEinfuegen, onGespeichert }) {
  const { t } = useI18n();
  const [form, setForm] = useState(/** @type {{titel: string, text: string}|null} */ (null));
  const [fehler, setFehler] = useState("");
  const liste = useMemo(() => textBausteine(zeilen, art), [zeilen, art]);
  const speichern = async () => {
    if (!form) return;
    try {
      await bitApi.entities.TextBaustein.create(neuerTextBaustein({ art, ...form, nda: projekt?.nda === true }));
      setForm(null); setFehler("");
      await onGespeichert();
    } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); }
  };
  return (
    <div className="space-y-2 text-xs" data-testid={`tb-${art}`}>
      <div className="flex flex-wrap items-center gap-2">
        <select data-testid="tb-wahl" aria-label={t("Textbaustein einfügen")} className="h-8 max-w-full rounded border border-input bg-background px-2" value=""
          onChange={(e) => { const b = liste.find((x) => x.schluessel === e.target.value); if (b) onEinfuegen(b.text); }}>
          <option value="">{t("Textbaustein einfügen")}</option>
          {liste.map((b) => <option key={b.schluessel} value={b.schluessel}>{b.herkunft === "buero" ? `${b.titel} (${t("Büro")})` : t(b.titel)}</option>)}
        </select>
        <Button size="sm" variant="ghost" data-testid="tb-ablegen" disabled={!text.trim()}
          onClick={() => { setFehler(""); setForm(form ? null : { titel, text: neutralisieren(text, { projekt, befreiung }) }); }}>{t("Als Textbaustein ablegen")}</Button>
      </div>
      {form && (
        <div className="space-y-2 rounded border border-input p-2" data-testid="tb-form">
          <p className="text-muted-foreground">{t("Gilt für alle Projekte: Projektangaben wurden durch Platzhalter ersetzt. Bitte gegenlesen, Namen und Anschriften im Satz erkennt die App nicht.")}</p>
          {projekt?.nda === true && (
            <p className="rounded border border-warnung-rand bg-warnung-flaeche p-2 text-warnung" role="alert" data-testid="tb-nda">
              {t("NDA-Projekt: Der abgelegte Text ist danach in allen Projekten zu sehen. Entfernen Sie alles, was unter die Vertraulichkeit fällt. Der Baustein wird als „aus NDA-Projekt“ gekennzeichnet; der Agenten-Befehl für Textbausteine lässt ihn aus, andere Lesewerkzeuge verbundener Agenten können ihn weiter lesen.")}
            </p>
          )}
          <Input className="h-8" data-testid="tb-titel" aria-label={t("Titel")} placeholder={t("Titel")} value={form.titel} onChange={(e) => setForm({ ...form, titel: e.target.value })} />
          <textarea className="h-24 w-full rounded border border-input bg-background p-2" data-testid="tb-text" aria-label={t("Text")} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" data-testid="tb-speichern" onClick={speichern}>{t("Speichern")}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setForm(null); setFehler(""); }}>{t("Abbrechen")}</Button>
          </div>
        </div>
      )}
      {fehler && <p className="text-fehler" data-testid="tb-fehler">{fehler}</p>}
    </div>
  );
}
