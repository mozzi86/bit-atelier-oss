// DatenfreigabeKarte — card "Datenfreigabe (Prototyp)" on the page Projektstände (Plan 2030 C3): releases one data set of the project with
// terms of use as a file, keeps the list of releases, and checks a package received from a partner. Rules and limits:
// @core/lib/datenraum/freigabePaket.js. Nothing is sent: the person hands the file over.
//
// Entity Datenfreigabe (schemaless, new): {project_id, paket_id, art, empfaenger, zweck, bis, weitergabe, bearbeiten, mit_preisen, sha256,
//   erstellt_am, widerrufen_am}. In: project. Out: the card.
import React, { useCallback, useEffect, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { useI18n } from "@core/lib/i18n";
import { useBriefkopf } from "@core/lib/useBriefkopf";
import { inhaltLaden } from "@core/lib/speicherOrt.js";
import { loadBimModel } from "@core/lib/useBimModelSync";
import { FREIGABE_ARTEN, NUTZUNGSZWECKE, inhaltAus, paketBauen, paketPruefen } from "@core/lib/datenraum/freigabePaket.js";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Input } from "@core/components/ui/input";
import { Label } from "@core/components/ui/label";

const entities = () => /** @type {any} */ (bitApi.entities);
const label = (/** @type {ReadonlyArray<{key: string, label: string}>} */ liste, /** @type {string} */ key) => liste.find((x) => x.key === key)?.label || key;
const heute = () => new Date().toISOString().slice(0, 10);
const FELD = "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const PRUEFTEXT = /** @type {Record<string, string>} */ ({
  "inhalt:pass": "Inhalt unverändert seit der Freigabe", "inhalt:warn": "Inhalt wurde nach der Freigabe verändert",
  "frist:pass": "Nutzungsfrist läuft noch", "frist:warn": "Nutzungsfrist ist abgelaufen",
});

/** @param {{project: any}} props */
export default function DatenfreigabeKarte({ project }) {
  const { t } = useI18n();
  const { briefkopf } = useBriefkopf();
  const [liste, setListe] = useState(/** @type {any[]} */ ([]));
  const [form, setForm] = useState({ art: "modellstand", empfaenger: "", zweck: "planung", bis: "", weitergabe: false, bearbeiten: false, mitPreisen: false });
  const [meldung, setMeldung] = useState({ text: "", fehler: false });
  const [befund, setBefund] = useState(/** @type {Awaited<ReturnType<typeof paketPruefen>>|null} */ (null));
  const setze = (/** @type {Partial<typeof form>} */ p) => setForm((f) => ({ ...f, ...p }));
  const melde = (/** @type {unknown} */ e) => setMeldung({ text: t(e instanceof Error ? e.message : String(e)), fehler: true });

  const laden = useCallback(async () => {
    const l = await entities().Datenfreigabe.filter({ project_id: project.id });
    setListe([...(l || [])].sort((a, b) => String(b.erstellt_am).localeCompare(String(a.erstellt_am))));
  }, [project.id]);
  useEffect(() => { laden().catch((e) => setMeldung({ text: String(e?.message || e), fehler: true })); }, [laden]);

  const freigeben = async (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    try {
      /** @type {any} */
      const daten = {};
      if (form.art === "modellstand") daten.modell = await loadBimModel(project.id);
      if (form.art === "lv") daten.positionen = await entities().LVPosition.filter({ project_id: project.id });
      if (form.art === "pruefbericht") {
        const l = [...((await entities().PruefLauf.filter({ project_id: project.id })) || [])].sort((a, b) => String(b.datum).localeCompare(String(a.datum)))[0];
        if (l) daten.lauf = { ...l, befunde: await inhaltLaden(l.befunde, l.befunde_blob) };
      }
      const id = crypto.randomUUID(), jetzt = new Date().toISOString();
      const paket = await paketBauen({ art: form.art, inhalt: inhaltAus(form.art, daten, { mitPreisen: form.mitPreisen }), projekt: project, anbieter: briefkopf?.office || "", empfaenger: form.empfaenger, id, jetzt,
        bedingungen: { zweck: form.zweck, bis: form.bis, weitergabe: form.weitergabe, bearbeiten: form.bearbeiten } });
      // Logged first: a file without an entry in the list would be a release nobody knows of.
      await entities().Datenfreigabe.create({ project_id: project.id, paket_id: id, art: form.art, empfaenger: form.empfaenger.trim(), zweck: form.zweck, bis: form.bis, weitergabe: form.weitergabe, bearbeiten: form.bearbeiten,
        mit_preisen: form.art === "lv" && form.mitPreisen, sha256: paket["bit:sha256"], erstellt_am: jetzt, widerrufen_am: null });
      const url = URL.createObjectURL(new Blob([JSON.stringify(paket, null, 1)], { type: "application/ld+json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `freigabe-${form.art}-${jetzt.slice(0, 10)}.jsonld`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMeldung({ text: t("Paket gespeichert – die Übergabe an den Partner machen Sie selbst."), fehler: false });
      await laden();
    } catch (err) { melde(err); }
  };
  const widerrufen = async (/** @type {any} */ r) => {
    try {
      await entities().Datenfreigabe.update(r.id, { widerrufen_am: new Date().toISOString() });
      setMeldung({ text: t("Widerruf vermerkt – den Partner bitte selbst informieren; eine übergebene Datei bleibt bei ihm."), fehler: false });
      await laden();
    } catch (err) { melde(err); }
  };
  const pruefen = async (/** @type {File|undefined} */ datei) => {
    setBefund(null);
    if (!datei) return;
    try {
      let json;
      try { json = JSON.parse(await datei.text()); } catch { throw new Error("Die Datei ist kein Freigabepaket von BIT-Atelier."); }
      setBefund(await paketPruefen(json, heute())); setMeldung({ text: "", fehler: false });
    } catch (err) { melde(err); }
  };
  const rechte = (/** @type {any} */ r) => [r.bearbeiten ? t("Bearbeiten erlaubt") : t("Bearbeiten nicht erlaubt"), r.weitergabe ? t("Weitergabe erlaubt") : t("Weitergabe nicht erlaubt")].join(" · ");

  return (
    <Card data-testid="df-karte">
      <CardHeader className="pb-2"><CardTitle className="text-base">{t("Datenfreigabe (Prototyp)")}</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t("Gibt einen einzelnen Datensatz mit Nutzungsbedingungen als Datei heraus, beschrieben wie in Datenräumen üblich (DCAT, ODRL). Die Bedingungen gelten als Vereinbarung, technisch erzwungen werden sie nicht.")}</p>
        {project.nda === true ? <p data-testid="df-nda">{t("NDA-Projekte werden nicht freigegeben.")}</p> : (
          <form onSubmit={freigeben} className="space-y-3">
            <div className="space-y-1"><Label htmlFor="df-art">{t("Datensatz")}</Label>
              <select id="df-art" data-testid="df-art" className={FELD} value={form.art} onChange={(e) => setze({ art: e.target.value })}>{FREIGABE_ARTEN.map((a) => <option key={a.key} value={a.key}>{t(a.label)}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="df-an">{t("Empfänger")}</Label><Input id="df-an" data-testid="df-an" required value={form.empfaenger} onChange={(e) => setze({ empfaenger: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="df-zweck">{t("Zweck")}</Label>
              <select id="df-zweck" className={FELD} value={form.zweck} onChange={(e) => setze({ zweck: e.target.value })}>{NUTZUNGSZWECKE.map((a) => <option key={a.key} value={a.key}>{t(a.label)}</option>)}</select></div>
            <div className="space-y-1"><Label htmlFor="df-bis">{t("Nutzung bis")}</Label><Input id="df-bis" data-testid="df-bis" type="date" required min={heute()} value={form.bis} onChange={(e) => setze({ bis: e.target.value })} /></div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.bearbeiten} onChange={(e) => setze({ bearbeiten: e.target.checked })} />{t("Bearbeiten erlaubt")}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.weitergabe} onChange={(e) => setze({ weitergabe: e.target.checked })} />{t("Weitergabe erlaubt")}</label>
            {form.art === "lv" && <label className="flex items-center gap-2"><input type="checkbox" data-testid="df-preise" checked={form.mitPreisen} onChange={(e) => setze({ mitPreisen: e.target.checked })} />{t("mit Einheitspreisen")}</label>}
            <Button type="submit" data-testid="df-freigeben">{t("Paket speichern")}</Button>
          </form>
        )}
        {meldung.text && <p role={meldung.fehler ? "alert" : "status"} data-testid="df-meldung" className={meldung.fehler ? "text-destructive" : ""}>{meldung.text}</p>}
        {liste.length > 0 && <ul className="divide-y" data-testid="df-liste">{liste.map((r) => (
          <li key={r.id} className="space-y-1 py-2">
            <p className="font-medium">{t(label(FREIGABE_ARTEN, r.art))} → {r.empfaenger}</p>
            <p className="text-xs text-muted-foreground">{t(label(NUTZUNGSZWECKE, r.zweck))} · {t("bis")} {r.bis} · {rechte(r)}</p>
            {r.widerrufen_am ? <p className="text-xs">{t("Widerrufen am")} {String(r.widerrufen_am).slice(0, 10)}</p> : <Button size="sm" variant="outline" data-testid="df-widerruf" onClick={() => widerrufen(r)}>{t("Widerrufen")}</Button>}
          </li>))}</ul>}
        <div className="space-y-1 border-t pt-3">
          <Label htmlFor="df-datei">{t("Erhaltenes Paket prüfen")}</Label>
          <input id="df-datei" data-testid="df-datei" type="file" accept=".jsonld,.json" className="block w-full text-xs" onChange={(e) => { void pruefen(e.target.files?.[0]); e.target.value = ""; }} />
          {befund && <div data-testid="df-befund" className="space-y-1 pt-2">
            <p className="font-medium">{befund.titel}</p>
            <p className="text-xs text-muted-foreground">{befund.anbieter} → {befund.empfaenger} · {t(label(NUTZUNGSZWECKE, befund.zweck))} · {t("bis")} {befund.bis} · {rechte(befund)}</p>
            <ul>{befund.pruefung.map((p) => <li key={p.key}>{p.stufe === "pass" ? "✓" : "⚠"} {t(PRUEFTEXT[`${p.key}:${p.stufe}`])}</li>)}</ul>
          </div>}
        </div>
      </CardContent>
    </Card>
  );
}
