// KettenstandKarte — first card of the cost control (plan 23.12.2026, part B7): which documents of the chain are still true, what changed since
// they were made, and "Alle veralteten neu erzeugen" in the order of the chain.
//
// A browser opens one new window per click. The button therefore leads through the documents: the first opens, then it says
// "Weiter: Kostenseite … (2 von 3)". There is no combined PDF: costs for the clients and requests to the authority do not belong in one file.
// "erzeugt" means the print window was opened — whether the person printed cannot be known.
//
// Above the documents: does the BoQ still belong to the model (modellAbgleich(), plan PLAN-MODELLABGLEICH-2026-12-23.md § 3)? The documents keep
// their state — they match the BoQ — and may still be made; only "LV geprüft" removes the note, never a print.
//
// In:  stand (kettenStand() of the stored records, null = not known), laedt, offen (forms with unsaved input that concern documents),
//      onErzeugen(id) from CostControl (throws translated text), abgleich (null = no project), ifcAktiv (quantities from an IFC file that is
//      only loaded), onLvOeffnen(), onLvGeprueft(gruppen). Out: the card; data-testids kst-karte, kst-glied (data-id, data-status),
//      kst-grund, kst-erzeugen, kst-alle, kst-fehlende, kst-abbrechen, kst-offen, kst-meldung, kst-fehler, kst-modell (data-status),
//      kst-modell-aenderung (data-gruppe), kst-modell-ifc, kst-modell-neuer, kst-lv-oeffnen, kst-lv-geprueft, kst-lv-ungeprueft.
import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { useI18n } from "@core/lib/i18n";
import { ketteNachId } from "@core/lib/dokumentKetten";
import { neuZuErzeugen } from "@core/lib/kettenStand";
import { abgleichAnzeige, aenderungText } from "@ava/lib/abgleichAnzeige";
import { FORM_NAME } from "./EntwurfHinweis";

const STATUS = /** @type {Record<string, {text: string, klasse: string}>} */ ({
  aktuell: { text: "aktuell", klasse: "text-erfolg" }, veraltet: { text: "veraltet", klasse: "text-warnung" },
  nie: { text: "noch nie erzeugt", klasse: "text-muted-foreground" }, nicht_noetig: { text: "nicht nötig", klasse: "text-muted-foreground" },
});
const WEG = /** @type {Record<string, string>} */ ({ app: "App", skript: "Skript", harness: "KI-Agent" });
const zeit = (/** @type {string|null} */ iso) => (iso ? new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "");

/** @param {{stand: import("@core/lib/kettenStand").GliedStand[]|null, laedt: boolean, offen: Array<keyof typeof FORM_NAME>, onErzeugen: (id: string) => Promise<void>,
 *   abgleich: import("@core/lib/modellAbgleich").Abgleich|null, ifcAktiv: boolean, onLvOeffnen?: () => void,
 *   onLvGeprueft: (gruppen: import("@core/lib/modellAbgleich").Gruppen) => Promise<void>}} props */
export default function KettenstandKarte({ stand, laedt, offen, onErzeugen, abgleich, ifcAktiv, onLvOeffnen, onLvGeprueft }) {
  const { t } = useI18n();
  // the run through several documents: fixed when it starts, so "2 von 3" stays true while states change
  const [lauf, setLauf] = useState(/** @type {{ids: string[], i: number}|null} */ (null));
  const [arbeitet, setArbeitet] = useState(false);
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));
  const [meldung, setMeldung] = useState(/** @type {string|null} */ (null));
  const titel = (/** @type {string} */ id) => t(ketteNachId(id)?.titel || id);
  const zuDenPdf = () => document.getElementById("unterlagen-karte")?.scrollIntoView({ behavior: "smooth" });

  /** One document; true = made (or the person was led to the PDF selection). @param {string} id */
  const erzeuge = async (id) => {
    setFehler(null); setMeldung(null);
    if (ketteNachId(id)?.erzeugung === "buendel") { zuDenPdf(); setMeldung(t("Bericht: fertige PDF-Dateien in der Karte Unterlagen wählen und bündeln.")); return true; }
    setArbeitet(true);
    try { await onErzeugen(id); return true; } catch (e) { setFehler(e instanceof Error ? e.message : String(e)); return false; } finally { setArbeitet(false); }
  };
  const weiter = async (/** @type {{ids: string[], i: number}} */ l) => {
    if (!(await erzeuge(l.ids[l.i]))) { setLauf(l); return; }
    const naechster = { ids: l.ids, i: l.i + 1 };
    if (naechster.i < l.ids.length) { setLauf(naechster); return; }
    setLauf(null);
    if (ketteNachId(l.ids[l.i])?.erzeugung !== "buendel") setMeldung(t("{n} Dokumente erzeugt.").replace("{n}", String(l.ids.length)));
  };

  const anzeige = abgleichAnzeige(abgleich);
  /** Confirms the state shown here; a change of the model made meanwhile shows up again. */
  const geprueft = async () => {
    if (!abgleich) return;
    setFehler(null); setMeldung(null); setArbeitet(true);
    try { await onLvGeprueft(abgleich.gruppen); } catch (e) { setFehler(`${t("Der Abgleich konnte nicht gespeichert werden")}: ${e instanceof Error ? e.message : String(e)}`); } finally { setArbeitet(false); }
  };

  const veraltet = stand ? neuZuErzeugen(stand) : [], fehlend = stand ? neuZuErzeugen(stand, { nurFehlende: true }) : [];
  return (
    <Card data-testid="kst-karte">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Kettenstand")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("Welche Dokumente noch zu den gespeicherten Daten passen. „Erzeugt“ heißt: Das Druckfenster war offen.")}</p>
        {offen.length > 0 && <p className="text-xs text-warnung" data-testid="kst-offen">{t("Nicht gespeicherte Eingaben zählen hier noch nicht")}: {offen.map((n) => t(FORM_NAME[n])).join(", ")}. {t("Beim Erzeugen werden sie zuerst gespeichert.")}</p>}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {anzeige && abgleich && (
          <div className={`flex flex-wrap items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs ${anzeige.warnung ? "border-warnung-rand bg-warnung-flaeche text-warnung" : "border-border text-muted-foreground"}`}
            role={anzeige.warnung ? "status" : undefined} data-testid="kst-modell" data-status={abgleich.status}>
            <div className="min-w-0 flex-1">
              <p className={anzeige.warnung ? "font-medium" : ""}>{t(anzeige.text).replace("{d}", zeit(anzeige.geprueft_am))}</p>
              {anzeige.aenderungen.length > 0 && (
                <ul>{anzeige.aenderungen.map((a) => <li key={a.gruppe} data-testid="kst-modell-aenderung" data-gruppe={a.gruppe}>{aenderungText(a, t)}</li>)}</ul>
              )}
            </div>
            {anzeige.pruefbar && (
              <div className="flex flex-wrap gap-2">
                {onLvOeffnen && <Button size="sm" variant="ghost" data-testid="kst-lv-oeffnen" onClick={onLvOeffnen}>{t("LV öffnen")}</Button>}
                <Button size="sm" variant="outline" data-testid="kst-lv-geprueft" disabled={arbeitet} title={t("Bestätigt: Das LV ist gegen das Modell in diesem Stand geprüft.")} onClick={geprueft}>{t("LV geprüft")}</Button>
              </div>
            )}
          </div>
        )}
        {ifcAktiv && <p className="text-xs text-muted-foreground" data-testid="kst-modell-ifc">{t("Die geladene IFC-Datei zählt für den Abgleich nicht, nur das gespeicherte Modell.")}</p>}
        {!stand ? <p className="text-xs text-muted-foreground" data-testid="kst-unbekannt">{laedt ? t("Daten werden geladen …") : t("Der Stand ist nicht bestimmbar, weil Daten fehlen (Hinweis oben).")}</p> : (
          <ul>
            {stand.map((s) => {
              const g = ketteNachId(s.id), eingebettet = g?.erzeugung === "eingebettet";
              return (
                <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 border-t border-border py-1.5 first:border-t-0" data-testid="kst-glied" data-id={s.id} data-status={s.status}>
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{titel(s.id)}</span> <span className={`text-xs ${STATUS[s.status].klasse}`}>{t(STATUS[s.status].text)}</span>
                    {s.erzeugt_am && <span className="text-xs text-muted-foreground"> · {t("erzeugt")} {zeit(s.erzeugt_am)}{s.weg ? ` (${t(WEG[s.weg] || s.weg)})` : ""}</span>}
                    {eingebettet && <span className="text-xs text-muted-foreground"> · {t("Teil der Kostenseite")}</span>}
                    {anzeige?.warnung && g?.eingaben.includes("lv") && <span className="text-xs text-warnung" data-testid="kst-modell-neuer"> · {t("Modell ist neuer als das LV")}</span>}
                    {(s.gruende.length > 0 || s.wegen.length > 0) && (
                      <ul className="text-xs text-muted-foreground">
                        {s.gruende.map((x) => (
                          <li key={x.eingabe} data-testid="kst-grund" data-eingabe={x.eingabe}>{t(x.titel)}: {x.vorher === x.nachher ? `${x.nachher} (${t("Einzelheiten geändert")})` : `${x.vorher} → ${x.nachher}`}</li>
                        ))}
                        {s.wegen.length > 0 && <li>{t("wegen")}: {s.wegen.map(titel).join(", ")}</li>}
                      </ul>
                    )}
                  </div>
                  {!eingebettet && s.status !== "nicht_noetig" && (
                    <Button size="sm" variant="ghost" data-testid="kst-erzeugen" disabled={arbeitet} aria-label={`${t("Erzeugen")}: ${titel(s.id)}`} onClick={() => erzeuge(s.id)}>
                      {g?.erzeugung === "buendel" ? t("PDF-Teile wählen") : t("Erzeugen")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {lauf ? (
            <>
              <Button size="sm" data-testid="kst-alle" disabled={arbeitet} onClick={() => weiter(lauf)}>
                {t("Weiter")}: {titel(lauf.ids[lauf.i])} ({t("{a} von {b}").replace("{a}", String(lauf.i + 1)).replace("{b}", String(lauf.ids.length))})
              </Button>
              <Button size="sm" variant="ghost" data-testid="kst-abbrechen" disabled={arbeitet} onClick={() => setLauf(null)}>{t("Abbrechen")}</Button>
            </>
          ) : (
            <>
              <Button size="sm" data-testid="kst-alle" disabled={arbeitet || !veraltet.length} onClick={() => weiter({ ids: veraltet, i: 0 })}>{t("Alle veralteten neu erzeugen")} ({veraltet.length})</Button>
              {fehlend.length > 0 && <Button size="sm" variant="outline" data-testid="kst-fehlende" disabled={arbeitet} onClick={() => weiter({ ids: fehlend, i: 0 })}>{t("Fehlende erzeugen")} ({fehlend.length})</Button>}
            </>
          )}
          {anzeige?.warnung && <span className="text-xs text-warnung" data-testid="kst-lv-ungeprueft">{t("Das LV ist noch nicht gegen das geänderte Modell geprüft.")}</span>}
          {meldung && <span className="text-xs text-erfolg" role="status" data-testid="kst-meldung">{meldung}</span>}
          {fehler && <span className="text-xs text-fehler" role="alert" data-testid="kst-fehler">{fehler}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
