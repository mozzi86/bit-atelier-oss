// SparBibliothek — the office library of savings blocks inside the card "Sparpakete" (12.12.2026, @ava/lib/sparBausteinBibliothek.js):
// "Aus Bibliothek übernehmen" maps a library block onto this project's OZ by LV short text / StLB key / unit and adds it to the plan
// draft (changes that match no position or several are listed as open); "In Bibliothek speichern" stores a block of this plan for the
// office (entity SparBaustein, scope "buero", no project_id). The draft is saved with "Plan speichern" as before.
//
// In:  plan (raw draft), positions (LVPosition records), onChange(plan). Out: the section; data-testids spb-liste, spb-uebernehmen,
//      spb-offen, spb-projekt-baustein, spb-speichern, spb-meldung.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@core/components/ui/button";
import { bitApi } from "@core/api/bitApi";
import { useI18n } from "@core/lib/i18n";
import { bibliothekMitStart, bausteinAusBibliothek, bausteinFuerBibliothek } from "@ava/lib/sparBausteinBibliothek";

const AUSWAHL = "h-8 rounded border border-input bg-background px-2 text-sm";

/** @param {{plan: any, positions: any[], onChange: (plan: any) => void}} props */
export default function SparBibliothek({ plan, positions, onChange }) {
  const { t } = useI18n();
  const [zeilen, setZeilen] = useState(/** @type {any[]} */ ([]));
  const [wahl, setWahl] = useState("");
  const [eigen, setEigen] = useState("");
  const [meldung, setMeldung] = useState(/** @type {{art: 'ok'|'warn'|'fehler', text: string}|null} */ (null));
  const [offen, setOffen] = useState(/** @type {any[]} */ ([]));
  // the error keeps the rows read before; without any the base stock remains
  const laden = useCallback(async () => {
    try { setZeilen(await bitApi.entities.SparBaustein.list()); } catch (e) {
      setMeldung({ art: "fehler", text: `${t("Bürobibliothek nicht geladen, nur der Grundbestand steht zur Wahl")}: ${e instanceof Error ? e.message : String(e)}` });
    }
  }, [t]);
  useEffect(() => { laden(); }, [laden]);
  const bibliothek = useMemo(() => bibliothekMitStart(zeilen), [zeilen]);
  const bausteine = Array.isArray(plan?.bausteine) ? plan.bausteine : [];

  const uebernehmen = () => {
    const e = bibliothek.find((b) => b.schluessel === wahl);
    if (!e) return;
    const ids = new Set(bausteine.map((/** @type {any} */ b) => b.id));
    let id = e.schluessel; let n = 2;
    while (ids.has(id)) id = `${e.schluessel}-${n++}`;
    const r = bausteinAusBibliothek(e, positions || [], { id });
    onChange({ ...(plan || {}), bausteine: [...bausteine, r.baustein] });
    setOffen(r.offen);
    setMeldung(r.offen.length
      ? { art: "warn", text: t("{t} übernommen, {n} Änderung(en) offen — bitte im Plan zuordnen").replace("{t}", e.titel).replace("{n}", String(r.offen.length)) }
      : { art: "ok", text: t("{t} übernommen — mit „Plan speichern“ sichern").replace("{t}", e.titel) });
  };

  const speichern = async () => {
    const b = bausteine.find((/** @type {any} */ x) => x.id === eigen);
    if (!b) return;
    const { eintrag, fehlende_oz } = bausteinFuerBibliothek(b, positions || []);
    try {
      const vorhanden = zeilen.find((z) => z.schluessel === eintrag.schluessel);
      if (vorhanden?.id) await bitApi.entities.SparBaustein.update(vorhanden.id, eintrag);
      else await bitApi.entities.SparBaustein.create(eintrag);
      await laden();
      setOffen([]);
      setMeldung(fehlende_oz.length
        ? { art: "warn", text: t("In Bibliothek gespeichert; ohne OZ {oz} (nicht im LV)").replace("{oz}", fehlende_oz.join(", ")) }
        : { art: "ok", text: t("In Bibliothek gespeichert") });
    } catch (e) {
      setMeldung({ art: "fehler", text: String(/** @type {any} */ (e)?.message || e) });
    }
  };

  return (
    <div className="space-y-2 rounded border border-input p-2">
      <div className="text-xs font-medium">{t("Bürobibliothek Sparbausteine")}</div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={`${AUSWAHL} flex-1 min-w-48`} data-testid="spb-liste" value={wahl} onChange={(e) => setWahl(e.target.value)} aria-label={t("Baustein aus der Bibliothek")}>
          <option value="">{t("Baustein aus der Bibliothek …")}</option>
          {bibliothek.map((b) => <option key={b.schluessel} value={b.schluessel}>{b.titel}{b.herkunft === "buero" ? ` (${t("Büro")})` : ""}</option>)}
        </select>
        <Button size="sm" variant="outline" data-testid="spb-uebernehmen" disabled={!wahl} onClick={uebernehmen}>{t("Aus Bibliothek übernehmen")}</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className={`${AUSWAHL} flex-1 min-w-48`} data-testid="spb-projekt-baustein" value={eigen} onChange={(e) => setEigen(e.target.value)} aria-label={t("Baustein dieses Projekts")}>
          <option value="">{t("Baustein dieses Projekts …")}</option>
          {bausteine.map((/** @type {any} */ b) => <option key={b.id} value={b.id}>{b.titel || b.id}</option>)}
        </select>
        <Button size="sm" variant="outline" data-testid="spb-speichern" disabled={!eigen} onClick={speichern}>{t("In Bibliothek speichern")}</Button>
      </div>
      {meldung && <p data-testid="spb-meldung" className={`text-xs ${meldung.art === "ok" ? "text-erfolg" : meldung.art === "warn" ? "text-warnung" : "text-fehler"}`}>{meldung.text}</p>}
      {offen.length > 0 && (
        <ul data-testid="spb-offen" className="text-xs text-warnung list-disc pl-5">
          {offen.map((o, i) => (
            <li key={i}>„{o.kurztext}“: {o.grund === "mehrere" ? t("mehrere Positionen passen ({k})").replace("{k}", o.kandidaten.join(", ")) : t("keine passende LV-Position")}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
