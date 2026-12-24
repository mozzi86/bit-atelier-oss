// Plan 2030 D2 — reported progress per element against the schedule at the chosen date (site control, below the 4D table).
//
// Mount it with key={projektId}: hull keys are the same in every project, reports, photo and date of one must never show in another.
// In:  projektId, stand (bauteilStand(...).elemente at vergleichsZeit(date)), ms (the date, ms). Loads BauteilMeldung and BautagebuchEintrag.
// Out: writes BauteilMeldung (one record per click, append only) and, on click, one Issue per kind and storey with a reported delay.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { bitApi } from "@core/api/bitApi";
import { useAuth } from "@core/lib/AuthContext";
import { useI18n } from "@core/lib/i18n";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { geschossLabel } from "@core/lib/bauteil/ebenen.js";
import { ART_LABEL } from "@designer/lib/bauteil4d";
import { fortschritt, fortschrittGruppen, fortschrittTicket, istStand, meldung, tagebuchVorschlaege, vergleichsZeit } from "@designer/lib/bauFortschritt";
import { fotoAblegen } from "@designer/lib/fotoAblage";
import { istOffen } from "@ifc/lib/ticketLink";

const KNOEPFE = /** @type {const} */ ([["laeuft", "begonnen"], ["fertig", "fertig"], ["offen", "nicht begonnen"]]);
const STAND_TEXT = /** @type {Record<string, string>} */ ({ offen: "nicht begonnen", laeuft: "läuft", fertig: "fertig", ohne: "ohne Vorgang" });
const URTEIL_TEXT = /** @type {Record<string, string>} */ ({ ok: "nach Plan", verzug: "Verzug", voraus: "voraus", ungemeldet: "ungemeldet", ohne: "—", kuenftig: "—" });

/** @param {{ projektId: string|null, stand: Array<{guid: string, art: string, level: number, zustand: string, vorgang: string|null}>, ms: number }} props */
export default function BaufortschrittKarte({ projektId, stand, ms }) {
  const { t } = useI18n();
  const { user } = /** @type {any} */ (useAuth());
  const heute = format(new Date(), "yyyy-MM-dd");
  const [meldungen, setMeldungen] = useState(/** @type {any[]} */ ([]));
  const [tagebuch, setTagebuch] = useState(/** @type {any[]} */ ([]));
  const [fehler, setFehler] = useState("");
  const [datum, setDatum] = useState(heute);
  const [foto, setFoto] = useState(/** @type {File|null} */ (null));
  const [offen, setOffen] = useState(/** @type {string|null} */ (null));
  const [laeuft, setLaeuft] = useState(false);

  const laden = useCallback(async () => {
    if (!projektId) { setMeldungen([]); setTagebuch([]); return; }
    try {
      const [m, b] = await Promise.all([bitApi.entities.BauteilMeldung.filter({ project_id: projektId }), bitApi.entities.BautagebuchEintrag.filter({ project_id: projektId })]);
      setMeldungen(m || []); setTagebuch(b || []); setFehler("");
    } catch (e) { setFehler(/** @type {any} */ (e)?.message || String(e)); }
  }, [projektId]);
  useEffect(() => { void laden(); }, [laden]);

  const tag = format(new Date(ms), "yyyy-MM-dd");
  const jetzt = Date.now(), zukunft = vergleichsZeit(ms, jetzt) > jetzt; // the date slider reaches the end of the schedule: no delay, no tickets for a day still to come
  const gruppen = useMemo(() => fortschrittGruppen(fortschritt(stand, istStand(meldungen, tag), zukunft)), [stand, meldungen, tag, zukunft]);
  const vorschlaege = useMemo(() => tagebuchVorschlaege(tagebuch, stand, meldungen), [tagebuch, stand, meldungen]);
  const name = (/** @type {{art: string, level: number}} */ g) => (g.art === "dach" ? t(ART_LABEL.dach) : `${t(ART_LABEL[/** @type {keyof typeof ART_LABEL} */ (g.art)] || g.art)} ${geschossLabel(g.level, t)}`);
  const verzug = gruppen.filter((g) => g.verzug > 0);

  const ausfuehren = async (/** @type {() => Promise<void>} */ f) => {
    setLaeuft(true);
    try { await f(); await laden(); } catch (e) { toast.error(`${t("Nicht gespeichert")}: ${t(/** @type {any} */ (e)?.message || String(e))}`); } finally { setLaeuft(false); }
  };
  const melden = (/** @type {string[]} */ guids, /** @type {string} */ st, /** @type {{tagebuchId?: string, datum?: string, notiz: string}} */ o) => ausfuehren(async () => {
    const daten = { projektId: String(projektId), guids, stand: st, datum: o.datum ?? datum, heute, tagebuchId: o.tagebuchId ?? null, von: user?.full_name || "" };
    meldung(daten); // refuse before a photo is filed
    const dokumentId = foto && !o.tagebuchId ? await fotoAblegen({ projektId: String(projektId), datei: foto, typ: "Baustellenfoto", notiz: `${t("Baufortschritt")} ${o.notiz} ${daten.datum}` }) : null;
    await bitApi.entities.BauteilMeldung.create({ ...meldung({ ...daten, dokumentId }), created_date: new Date().toISOString() });
    if (dokumentId) setFoto(null);
  });
  const alsTickets = () => ausfuehren(async () => {
    const da = new Map((await bitApi.entities.Issue.filter({ project_id: projektId }) || []).filter((/** @type {any} */ i) => i.fortschritt_schluessel && istOffen(i)).map((/** @type {any} */ i) => [i.fortschritt_schluessel, i.id]));
    let neu = 0;
    for (const g of verzug) {
      const ticket = fortschrittTicket(g, { projektId: String(projektId), name: name(g), tag, t });
      const id = da.get(g.schluessel);
      // an open ticket keeps status and priority a person may have changed
      if (id) await bitApi.entities.Issue.update(id, { title: ticket.title, description: ticket.description, bauteil_guids: ticket.bauteil_guids });
      else { await bitApi.entities.Issue.create({ ...ticket, created_date: new Date().toISOString() }); neu += 1; }
    }
    toast.success(`${t("Tickets")}: ${neu} ${t("neu")}, ${verzug.length - neu} ${t("aktualisiert")}`);
  });

  return (
    <Card data-testid="baufortschritt">
      <CardHeader className="pb-2"><CardTitle className="text-base">{t("Baufortschritt je Bauteil: gemeldet gegen geplant")} · {format(new Date(ms), "dd.MM.yyyy")}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1"><span className="block text-muted-foreground">{t("Meldedatum")}</span>
            <input type="date" max={heute} value={datum} onChange={(e) => setDatum(e.target.value)} className="h-8 rounded border border-input bg-background px-2" /></label>
          <label className="space-y-1"><span className="block text-muted-foreground">{t("Foto als Beleg (gilt für die nächste Meldung)")}</span>
            <input key={foto ? "voll" : "leer"} type="file" accept="image/*" capture="environment" data-testid="bf-foto" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></label>
          {foto ? <span className="text-muted-foreground">{foto.name}</span> : null}
          <Button type="button" size="sm" variant="outline" disabled={laeuft || !verzug.length} onClick={() => void alsTickets()} data-testid="bf-tickets">{t("Verzug als Tickets")} ({verzug.length})</Button>
        </div>
        {zukunft ? <p role="status" data-testid="bf-zukunft" className="text-muted-foreground">{t("Der Stichtag liegt in der Zukunft: Verzug und fehlende Meldungen werden dafür nicht gewertet. Für Tickets einen früheren Zeitpunkt wählen.")}</p> : null}
        {fehler ? <p role="alert" className="text-destructive">{fehler}</p> : null}
        {vorschlaege.length ? (
          <ul className="space-y-1" data-testid="bf-vorschlaege">
            {vorschlaege.slice(0, 5).map((v) => (
              <li key={`${v.tagebuchId}|${v.text}`} className="flex flex-wrap items-center gap-2">
                <span>{t("Bautagebuch")} {format(new Date(v.datum), "dd.MM.yyyy")}: „{v.text}“ → {v.guids.length} {t("Bauteile")} {t("begonnen")}?</span>
                <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={laeuft} onClick={() => void melden(v.guids, "laeuft", { tagebuchId: v.tagebuchId, datum: v.datum, notiz: v.text })}>{t("Übernehmen")}</Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="text-left text-muted-foreground"><th>{t("Bauteil")}</th><th className="text-right">{t("Anzahl")}</th><th className="text-right">{t("Soll fertig")}</th><th className="text-right">{t("gemeldet läuft")}</th><th className="text-right">{t("gemeldet fertig")}</th><th className="pl-3">{t("Abweichung")}</th><th>{t("Alle melden als")}</th></tr></thead>
            <tbody>
              {gruppen.map((g) => (
                <React.Fragment key={g.schluessel}>
                  <tr data-gruppe={g.schluessel} className="border-t border-border">
                    <td><button type="button" className="underline-offset-4 hover:underline" aria-expanded={offen === g.schluessel} onClick={() => setOffen(offen === g.schluessel ? null : g.schluessel)}>{name(g)}</button></td>
                    <td className="text-right tabular-nums">{g.zeilen.length}</td><td className="text-right tabular-nums">{g.sollFertig}</td><td className="text-right tabular-nums">{g.istLaeuft}</td><td className="text-right tabular-nums">{g.istFertig}</td>
                    <td className="pl-3" data-verzug={g.verzug}>{[g.verzug ? `${t("Verzug")} ${g.verzug}` : "", g.voraus ? `${t("voraus")} ${g.voraus}` : "", g.ungemeldet ? `${t("ungemeldet")} ${g.ungemeldet}` : ""].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="space-x-1 whitespace-nowrap py-1">{KNOEPFE.map(([st, label]) => <Button key={st} type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={laeuft} data-testid={`bf-${st}`}
                      aria-label={`${name(g)}: ${t(label)}`} onClick={() => void melden(g.zeilen.map((z) => z.guid), st, { notiz: name(g) })}>{t(label)}</Button>)}</td>
                  </tr>
                  {offen === g.schluessel ? g.zeilen.map((z, i) => (
                    <tr key={z.guid} data-bauteil={z.guid} className="text-muted-foreground">
                      <td className="pl-4">{name(g)} · {i + 1}</td><td colSpan={2} className="text-right">{t("Soll")}: {t(STAND_TEXT[z.soll] || z.soll)}</td><td colSpan={2} className="text-right">{t("Ist")}: {z.ist ? t(STAND_TEXT[z.ist]) : t("ungemeldet")}</td>
                      <td className="pl-3">{t(URTEIL_TEXT[z.urteil])}</td>
                      <td className="space-x-1 whitespace-nowrap">{KNOEPFE.map(([st, label]) => <Button key={st} type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={laeuft} aria-label={`${name(g)} ${i + 1}: ${t(label)}`}
                        onClick={() => void melden([z.guid], st, { notiz: `${name(g)} ${i + 1}` })}>{t(label)}</Button>)}</td>
                    </tr>
                  )) : null}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground">{t("Gemeldet ist nur, was jemand auf der Baustelle eingetragen hat. Ein Bauteil ohne Meldung gilt als ungemeldet, nicht als Verzug. Einzelne Bauteile lassen sich auch im BIM-Studio unter „Bauzustand“ anklicken und melden.")}</p>
      </CardContent>
    </Card>
  );
}
