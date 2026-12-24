// Plan 2030 A4 — the date bar of the BIM studio's 3D view: shows only the elements that are under construction or finished at a date.
//
// Loads the ScheduleTask rows of the project (read only), keeps the chosen date and hands the visible element keys (bauteil4d.js) to
// the studio, which hides the other meshes. Plan 2030 D2: "gemeldet" shows the reported instead of the planned state, and the selected
// element can be reported (BauteilMeldung, bauFortschritt.js). Closing the bar hands over null = whole model.

import React, { useEffect, useMemo, useState } from "react";
import { CalendarClock } from "lucide-react";
import { bitApi } from "@core/api/bitApi";
import { useAuth } from "@core/lib/AuthContext";
import { bauteilStand, reglerZeit, vorgangEnde } from "@designer/lib/bauteil4d";
import { istStand, meldeStichtag, meldung } from "@designer/lib/bauFortschritt";

const TAG_MS = 24 * 3600 * 1000;
/** Local calendar day "YYYY-MM-DD" of a time (ms). */
const tagVon = (/** @type {number} */ ms) => new Date(ms).toLocaleDateString("sv-SE");

/**
 * @param {{ projektId: string|null, elemente: Array<{guid: string, art: string, level: number, quelle: string}>, t: (k: string) => string,
 *   gewaehlt?: string|null, onSichtbar: (sichtbar: Set<string>|null) => void }} props onSichtbar gets the element keys to show, null = no filter; gewaehlt = key of the selected element
 */
export default function BauzustandLeiste({ projektId, elemente, t, onSichtbar, gewaehlt = null }) {
  const [tasks, setTasks] = useState(/** @type {any[]|null} */ (null));
  const [fehler, setFehler] = useState("");
  const [meldungen, setMeldungen] = useState(/** @type {any[]} */ ([]));
  const [gemeldet, setGemeldet] = useState(false);
  const { user } = /** @type {any} */ (useAuth());
  const [datum, setDatum] = useState(/** @type {number|null} */ (null));

  useEffect(() => {
    let aktiv = true;
    setTasks(null); setDatum(null); setFehler(""); setMeldungen([]);
    if (!projektId) { setTasks([]); return undefined; }
    bitApi.entities.ScheduleTask.filter({ project_id: projektId })
      .then((/** @type {any} */ r) => { if (aktiv) setTasks(Array.isArray(r) ? r : []); })
      .catch((/** @type {any} */ e) => { if (aktiv) { setTasks([]); setFehler(e?.message || String(e)); } });
    bitApi.entities.BauteilMeldung.filter({ project_id: projektId })
      .then((/** @type {any} */ r) => { if (aktiv) setMeldungen(Array.isArray(r) ? r : []); })
      .catch((/** @type {any} */ e) => { if (aktiv) setFehler(e?.message || String(e)); });
    return () => { aktiv = false; };
  }, [projektId]);

  const spanne = useMemo(() => {
    const s = (tasks || []).map((x) => Date.parse(x.start_date)).filter(Number.isFinite), e = (tasks || []).map((x) => vorgangEnde(x.end_date)).filter(Number.isFinite);
    return s.length && e.length ? { von: Math.min(...s), bis: Math.max(...e) } : null;
  }, [tasks]);
  const ms = spanne ? Math.min(spanne.bis, Math.max(spanne.von, datum ?? Date.now())) : null;
  const stand = useMemo(() => (ms === null ? null : bauteilStand(tasks || [], elemente, ms)), [tasks, elemente, ms]);

  const ist = useMemo(() => istStand(meldungen, tagVon(ms === null || !spanne ? Date.now() : meldeStichtag(ms, spanne.bis, Date.now()))), [meldungen, ms, spanne]);
  const sichtbar = useMemo(() => (gemeldet ? elemente.filter((e) => ["laeuft", "fertig"].includes(ist.get(e.guid)?.stand)).map((e) => e.guid) : stand?.sichtbar ?? null), [gemeldet, elemente, ist, stand]);

  useEffect(() => { onSichtbar(sichtbar ? new Set(sichtbar) : null); }, [sichtbar, onSichtbar]);
  useEffect(() => () => onSichtbar(null), [onSichtbar]);

  const wahl = gewaehlt && elemente.some((e) => e.guid === gewaehlt) ? gewaehlt : null;
  const melden = async (/** @type {string} */ st) => {
    const heute = tagVon(Date.now());
    try {
      const m = await bitApi.entities.BauteilMeldung.create({ ...meldung({ projektId: String(projektId), guids: [String(wahl)], stand: st, datum: heute, heute, von: user?.full_name || "" }), created_date: new Date().toISOString() });
      setMeldungen((l) => [...l, m]); setFehler("");
    } catch (e) { setFehler(/** @type {any} */ (e)?.message || String(e)); }
  };
  const ohne = stand ? stand.elemente.filter((e) => e.zustand === "ohne").length : 0;
  return (
    <div data-testid="bauzustand-3d" data-sichtbar={sichtbar ? sichtbar.length : ""} data-gesamt={elemente.length}
      className="absolute bottom-24 left-1/2 z-30 flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground shadow">
      <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      {spanne && ms !== null && stand ? (
        <>
          <input type="range" min={spanne.von} max={spanne.bis} step={TAG_MS} value={ms} data-testid="bauzustand-regler" aria-label={t("Zeitpunkt")}
            onChange={(e) => setDatum(reglerZeit(Number(e.target.value), spanne.bis, TAG_MS))} className="w-48" />
          <span className="tabular-nums">{new Date(ms).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
          <span className="text-muted-foreground">{t("Bauteile")}: {(sichtbar || []).length} / {elemente.length}{ohne && !gemeldet ? ` · ${t("ohne Vorgang")}: ${ohne}` : ""}</span>
        </>
      ) : (
        <span className="text-muted-foreground">{fehler || (tasks === null ? t("lädt …") : t("Keine Vorgänge mit Start- und Enddatum — im Bauzeitenplan anlegen."))}</span>
      )}
      <label className="flex items-center gap-1"><input type="checkbox" data-testid="bauzustand-gemeldet" checked={gemeldet} onChange={(e) => setGemeldet(e.target.checked)} />{t("gemeldeter Stand")}</label>
      {wahl ? (
        <span className="flex items-center gap-1" data-testid="bauzustand-melden">{t("Auswahl heute")}:
          {/** @type {const} */ ([["laeuft", "begonnen"], ["fertig", "fertig"], ["offen", "nicht begonnen"]]).map(([st, label]) => (
            <button key={st} type="button" aria-pressed={ist.get(wahl)?.stand === st} onClick={() => void melden(st)} className="rounded border border-input bg-background px-1.5 py-0.5 hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground">{t(label)}</button>
          ))}
        </span>
      ) : null}
      {fehler && spanne ? <span role="alert" className="text-destructive">{fehler}</span> : null}
    </div>
  );
}
