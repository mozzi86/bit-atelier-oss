// UnterlagenKarte — "Unterlagen für Bauherren und Behörde" (12.12.2026): the approval facts of the project, its exemptions from the
// development plan (with an optional dormer section sketch), the drafts of the exemption request and the neighbours' sheet as PDF
// (@core/lib/druck/vorlagen.js), and the report bundle from PDF files (@core/lib/druck/berichtBuendel.js) — the document links
// that had only a script until now.
//
// 23.12.2026: documents are made from stored data by CostControl (onDrucken → gliedErzeugen(), stamped for the card "Kettenstand"); typed
// input stays when another card is saved, and is stored before printing.
//
// In:  project from useProject(), entwuerfe (useKettenEntwuerfe.js, draft "unterlagen"), onDrucken(link id), onGebuendelt(records) after the
//      report was bundled. Writes Project.genehmigung and Project.befreiungen (additive fields; the sketch is stored as its
//      parameters under befreiungen[i].skizze_parameter; vorlagen.js draws it on print, never stored as SVG), since 22.12.2026 also
//      .nachbar_erklaerung, .vorgelegte_unterlagen and .bericht_einleitung. Their text fields take blocks of the office library
//      (TextBausteinLeiste, entity TextBaustein).
// Out: the card; data-testids unt-karte, unt-feld (data-feld), unt-befreiung, unt-neu-befreiung, unt-speichern, unt-antrag,
//      unt-nachbarn, unt-erklaerung, unt-unterlagen, unt-einleitung, unt-bericht-dateien, unt-bericht-titel, unt-bericht, unt-offen, unt-fehler, unt-ok.
import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { bitApi } from "@core/api/bitApi";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { zeilenAnhaengen, istEigenerText, textBausteine } from "@core/lib/druck/textBausteine";
import TextBausteinLeiste from "./TextBausteinLeiste";
import EntwurfHinweis from "./EntwurfHinweis";
import { kettenDatenLesen } from "./useKettenDaten";
import { unterlagenPatch } from "@ava/lib/kettenFormulare";
import { berichtAngaben } from "@ava/lib/kettenErzeugen";
import { NACHBAR_NORM } from "@core/lib/druck/vorlagen";

const FELDER = /** @type {Array<[string, string]>} */ ([
  ["behoerde", "Bauaufsichtsbehörde"], ["gemeinde", "Gemeinde"], ["flurnummer", "Flurnummer"], ["gemarkung", "Gemarkung"],
  ["bebauungsplan", "Bebauungsplan"], ["verfasser", "Entwurfsverfasser"],
]);
const TEXTFELD = "w-full text-xs border border-input rounded p-2 bg-background";
const zeilenAus = (/** @type {string} */ s) => s.split("\n").map((z) => z.trim()).filter(Boolean);
const AUSWAHL = "h-8 w-full rounded border border-input bg-background px-2 text-sm";

/** @param {{entwuerfe: ReturnType<typeof import("./useKettenEntwuerfe").useKettenEntwuerfe>, onDrucken: (id: string) => Promise<void>, onGebuendelt: (daten: any) => Promise<void>}} props */
export default function UnterlagenKarte({ entwuerfe, onDrucken, onGebuendelt }) {
  const { t } = useI18n();
  const { project } = /** @type {any} */ (useProject());
  const projektId = project?.id || null;
  const { entwurf: form, setEntwurf: setForm, offen } = entwuerfe.unterlagen;
  const { genehmigung: gen, befreiungen: befr, erklaerung, unterlagen, einleitung } = form;
  /** A setter for one part of the draft; takes a value or a function like a state setter. @param {keyof typeof form} k */
  const teil = (k) => (/** @type {any} */ v) => setForm((f) => ({ ...f, [k]: typeof v === "function" ? v(f[k]) : v }));
  const setGen = teil("genehmigung"), setBefr = teil("befreiungen"), setErklaerung = teil("erklaerung"), setUnterlagen = teil("unterlagen"), setEinleitung = teil("einleitung");
  const [dateien, setDateien] = useState(/** @type {File[]} */ ([]));
  const [titel, setTitel] = useState("");
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));
  const [ok, setOk] = useState(/** @type {string|null} */ (null));
  const [bausteine, setBausteine] = useState(/** @type {any[]} */ ([]));
  // without the office rows the base blocks remain; the error is shown
  const bausteineLaden = useCallback(async () => {
    try { setBausteine(await bitApi.entities.TextBaustein.list()); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); }
  }, []);
  useEffect(() => { bausteineLaden(); }, [bausteineLaden]);
  const projektName = project?.name || "";
  useEffect(() => { setTitel(projektName ? `${t("Zwischenbericht")} – ${projektName}` : t("Zwischenbericht")); }, [projektId, projektName, t]);

  const entwurf = { ...project, ...unterlagenPatch(form) };
  const leiste = { zeilen: bausteine, projekt: entwurf, onGespeichert: bausteineLaden };
  const bef = (/** @type {number} */ i, /** @type {Record<string, any>} */ patch) => setBefr((/** @type {any[]} */ l) => l.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const melde = (/** @type {unknown} */ e) => setFehler(t(String(/** @type {any} */ (e)?.message || e)));

  // the declarations exclude each other ("consent" / "only seen"), so a block replaces the text - own words only after asking
  const erklaerungErsetzen = (/** @type {string} */ x) => {
    if (istEigenerText(erklaerung, textBausteine(bausteine, "nachbar_erklaerung")) && !window.confirm(t("Der eingetragene Text der Erklärung wird durch den Textbaustein ersetzt. Fortfahren?"))) return;
    setErklaerung(x);
  };

  const speichern = async () => {
    if (!projektId) return;
    setFehler(null); setOk(null);
    try {
      await entwuerfe.speichern(["unterlagen"]);
      setOk(t("Gespeichert"));
    } catch (e) { melde(e); }
  };
  const drucke = async (/** @type {string} */ id) => { setFehler(null); setOk(null); try { await onDrucken(id); } catch (e) { melde(e); } };
  const druckText = (/** @type {string} */ text) => (entwuerfe.wirksam.length > 0 ? `${t(text)} (${t("speichert zuerst")})` : t(text));

  const buendeln = async () => {
    setFehler(null); setOk(null);
    try {
      const { berichtBuendeln } = await import("@core/lib/druck/berichtBuendel");
      const teile = await Promise.all(dateien.map(async (f) => ({ titel: f.name.replace(/\.pdf$/i, ""), pdf: new Uint8Array(await f.arrayBuffer()) })));
      if (offen) await entwuerfe.speichern(["unterlagen"]);
      const daten = await kettenDatenLesen(/** @type {string} */ (projektId));
      const angaben = berichtAngaben(daten.projekt, { datum: new Date().toLocaleDateString("de-DE") });
      if (angaben.offen.length) throw new Error(`${t("In der Einleitung sind noch Angaben offen")}: ${angaben.offen.join(", ")}`);
      const r = await berichtBuendeln({ ...angaben, titel, teile });
      const url = URL.createObjectURL(new Blob([/** @type {BlobPart} */ (/** @type {unknown} */ (r.pdf))], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url; a.download = `${titel.replace(/[\\/:*?"<>|]+/g, "_")}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setOk(`${t("Bericht gebündelt")}: ${r.seiten} ${t("Seiten")}`);
      await onGebuendelt(daten);
    } catch (e) { melde(e); }
  };

  return (
    <Card data-testid="unt-karte" id="unterlagen-karte">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Unterlagen für Bauherren und Behörde")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("Entwürfe aus den Projektdaten; Fehlendes bleibt gelb markiert. Erst nach Prüfung weitergeben.")}</p>
        <EntwurfHinweis entwuerfe={entwuerfe} testid="unt-offen" nur={["unterlagen"]} />
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-muted-foreground space-y-1">
            <span>{t("Bundesland")}</span>
            <select className={AUSWAHL} data-testid="unt-feld" data-feld="bundesland" value={gen.bundesland || ""} onChange={(e) => setGen((/** @type {any} */ g) => ({ ...g, bundesland: e.target.value }))}>
              <option value="">—</option>
              {Object.keys(NACHBAR_NORM).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          {FELDER.map(([k, l]) => (
            <label key={k} className="text-xs text-muted-foreground space-y-1">
              <span>{t(l)}</span>
              <Input className="h-8" data-testid="unt-feld" data-feld={k} value={gen[k] || ""} onChange={(e) => setGen((/** @type {any} */ g) => ({ ...g, [k]: e.target.value }))} />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium">{t("Befreiungen vom Bebauungsplan")}</div>
          {befr.map((b, i) => (
            <div key={i} className="rounded border border-input p-2 space-y-2" data-testid="unt-befreiung">
              <div className="grid gap-2 sm:grid-cols-3">
                <Input className="h-8" placeholder={t("Festsetzung")} aria-label={t("Festsetzung")} value={b.festsetzung || ""} onChange={(e) => bef(i, { festsetzung: e.target.value })} />
                <Input className="h-8" placeholder={t("laut Bebauungsplan")} aria-label={t("laut Bebauungsplan")} value={b.plan_wert || ""} onChange={(e) => bef(i, { plan_wert: e.target.value })} />
                <Input className="h-8" placeholder={t("beantragt")} aria-label={t("beantragt")} value={b.antrag_wert || ""} onChange={(e) => bef(i, { antrag_wert: e.target.value })} />
              </div>
              <textarea className="w-full h-16 text-xs border border-input rounded p-2 bg-background" aria-label={t("Begründung, ein Punkt je Zeile")}
                placeholder={t("Begründung, ein Punkt je Zeile")} value={(b.begruendung || []).join("\n")}
                onChange={(e) => bef(i, { begruendung: e.target.value.split("\n") })} onBlur={(e) => bef(i, { begruendung: e.target.value.split("\n").map((z) => z.trim()).filter(Boolean) })} />
              <TextBausteinLeiste {...leiste} art="befreiung" befreiung={b} titel={b.festsetzung ? `${b.festsetzung}` : ""} text={(b.begruendung || []).join("\n")}
                onEinfuegen={(x) => bef(i, { begruendung: zeilenAnhaengen(b.begruendung, x) })} />
              <div className="flex flex-wrap gap-2 items-center text-xs text-muted-foreground">
                {t("Skizze")}
                <select className="h-8 rounded border border-input bg-background px-2" aria-label={t("Skizze")} value={b.skizze_parameter?.art || ""}
                  onChange={(e) => bef(i, { skizze_parameter: e.target.value ? { kniestock: 0.75, dachneigung: 38, spannweite: 9, neigung: e.target.value === "spitz" ? 42 : 15, breite: 2.5, ...b.skizze_parameter, art: e.target.value } : undefined })}>
                  <option value="">{t("keine")}</option><option value="schlepp">{t("Schleppgaube")}</option><option value="spitz">{t("Spitzgaube")}</option>
                </select>
                {b.skizze_parameter?.art && (/** @type {Array<[string, string]>} */ ([["kniestock", "Kniestock (m)"], ["dachneigung", "Dach (°)"], ["neigung", "Gaube (°)"], ["spannweite", "Hausbreite (m)"]])).map(([f, l]) => (
                  <label key={f} className="flex items-center gap-1">{t(l)}
                    <Input className="h-8 w-16" inputMode="decimal" value={b.skizze_parameter[f] ?? ""} onChange={(e) => bef(i, { skizze_parameter: { ...b.skizze_parameter, [f]: e.target.value } })} />
                  </label>
                ))}
                <Button size="sm" variant="ghost" aria-label={t("Befreiung entfernen")} onClick={() => setBefr((/** @type {any[]} */ l) => l.filter((_, j) => j !== i))}>✕</Button>
              </div>
            </div>
          ))}
          <Button size="sm" variant="outline" data-testid="unt-neu-befreiung" onClick={() => setBefr((/** @type {any[]} */ l) => [...l, { festsetzung: "", plan_wert: "", antrag_wert: "", begruendung: [] }])}>{t("+ Befreiung")}</Button>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium">{t("Nachbarbeteiligung")}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <textarea className={`${TEXTFELD} h-24`} data-testid="unt-unterlagen" aria-label={t("Vorgelegte Unterlagen, eine je Zeile")} placeholder={t("Vorgelegte Unterlagen, eine je Zeile (leer = Lageplan und Bauzeichnungen)")}
                value={unterlagen} onChange={(e) => setUnterlagen(e.target.value)} />
              <TextBausteinLeiste {...leiste} art="nachbar_unterlagen" text={unterlagen} onEinfuegen={(x) => setUnterlagen(zeilenAnhaengen(zeilenAus(unterlagen), x).join("\n"))} />
            </div>
            <div className="space-y-1">
              <textarea className={`${TEXTFELD} h-24`} data-testid="unt-erklaerung" aria-label={t("Erklärung der Nachbarn")} placeholder={t("Erklärung der Nachbarn (leer = Zustimmung einschließlich der Befreiungen)")}
                value={erklaerung} onChange={(e) => setErklaerung(e.target.value)} />
              <TextBausteinLeiste {...leiste} art="nachbar_erklaerung" text={erklaerung} onEinfuegen={erklaerungErsetzen} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" data-testid="unt-speichern" onClick={speichern} disabled={!projektId}>{t("Angaben speichern")}</Button>
          <Button size="sm" variant="outline" data-testid="unt-antrag" disabled={!projektId} onClick={() => drucke("befreiung")}>{druckText("Antrag auf Befreiung als PDF")}</Button>
          <Button size="sm" variant="outline" data-testid="unt-nachbarn" disabled={!projektId} onClick={() => drucke("nachbarn")}>{druckText("Nachbarbeteiligung als PDF")}</Button>
        </div>

        <div className="space-y-2 border-t border-input pt-3">
          <div className="text-xs font-medium">{t("Bericht bündeln")}</div>
          <p className="text-xs text-muted-foreground">{t("PDFs in der gewünschten Reihenfolge wählen; es entstehen Titelblatt, Inhaltsverzeichnis, Seitenzahlen und Lesezeichen.")}</p>
          <textarea className={`${TEXTFELD} h-16`} data-testid="unt-einleitung" aria-label={t("Einleitung auf dem Titelblatt")} placeholder={t("Einleitung auf dem Titelblatt (optional)")}
            value={einleitung} onChange={(e) => setEinleitung(e.target.value)} />
          <TextBausteinLeiste {...leiste} art="bericht_einleitung" text={einleitung} onEinfuegen={(x) => setEinleitung(zeilenAnhaengen(einleitung.split("\n"), x).join("\n"))} />
          <div className="flex flex-wrap items-center gap-2">
            <Input className="h-8 flex-1 min-w-48" data-testid="unt-bericht-titel" aria-label={t("Titel des Berichts")} value={titel} onChange={(e) => setTitel(e.target.value)} />
            <input type="file" accept="application/pdf" multiple data-testid="unt-bericht-dateien" aria-label={t("PDF-Dateien")} className="text-xs"
              onChange={(e) => setDateien(Array.from(e.target.files || []))} />
            <Button size="sm" variant="outline" data-testid="unt-bericht" disabled={!dateien.length} onClick={buendeln}>{t("Bericht als PDF")}</Button>
          </div>
        </div>
        {fehler && <p className="text-xs text-fehler" data-testid="unt-fehler">{fehler}</p>}
        {ok && <p className="text-xs text-erfolg" data-testid="unt-ok">{ok}</p>}
      </CardContent>
    </Card>
  );
}
