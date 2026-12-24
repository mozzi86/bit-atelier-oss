// WorkflowBuilder — tab "Workflows" of the AI centre (Plan 2030 C4): several AI roles work one after another on the open project and hand
// over to each other. Shown as a graph with the state of each step, below it the result, the proposals to decide and the call log.
// Rules (no writes by a role, release before every hand-over, log): @core/lib/agenten/rollenAblauf.js.
//
// The server builds the project context itself (recipe "projektAudit"). NDA projects run only with "Nur lokale KI" switched on; the marker is
// read fresh before every role, and the server refuses such a project for a model outside this computer.
// Writes: entity AgentenAblauf {project_id, name, begonnen, schritte} after every change; a ticket when the person takes a proposal over.
// In: current project (ProjectContext). Out: the tab content.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Play, Plus, Trash2, Workflow } from "lucide-react";
import { bitApi } from "@core/api/bitApi";
import { InvokeLLM } from "@core/integrations/Core";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_BC } from "@core/lib/i18nTeile/plan-2030-bc.js";
import { useProject } from "@core/lib/ProjectContext";
import * as A from "@core/lib/agenten/rollenAblauf.js";
import { Badge } from "@core/components/ui/badge";
import { Button } from "@core/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Input } from "@core/components/ui/input";
import { Label } from "@core/components/ui/label";
import { kiJson } from "@/lib/kiLokalApi";

englischErgaenzen(EN_PLAN_2030_BC);

/** @typedef {A.Ablauf & {id: string}} Gespeichert */
const STATUS = /** @type {Record<A.Status, string>} */ ({ offen: "○ offen", laeuft: "… läuft", wartet: "◆ wartet auf Sie", freigegeben: "✓ übergeben", fehler: "⚠ Fehler" });
const PRIO = /** @type {Record<string, string>} */ ({ hoch: "high", mittel: "medium", niedrig: "low" });
const entities = () => /** @type {any} */ (bitApi.entities);

export default function WorkflowBuilder() {
  const { t } = useI18n();
  const { projectId } = useProject();
  const [name, setName] = useState("");
  const [rollen, setRollen] = useState(A.ROLLEN.map((r) => r.key));
  const [ablauf, setAblauf] = useState(/** @type {Gespeichert|null} */ (null));
  const [liste, setListe] = useState(/** @type {Gespeichert[]} */ ([]));
  const [gewaehlt, setGewaehlt] = useState(0);
  const [fehler, setFehler] = useState("");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  // The project on screen — an answer that arrives after a project change is stored, but not shown under the other project.
  const offen = useRef(projectId);
  offen.current = projectId;

  const laden = useCallback(async () => {
    if (!projectId) { setListe([]); return; }
    const l = await entities().AgentenAblauf.filter({ project_id: projectId });
    if (offen.current !== projectId) return;
    setListe((l || []).map((/** @type {any} */ x) => ({ ...A.ablaufLesen(x), id: x.id })).sort((/** @type {Gespeichert} */ a, /** @type {Gespeichert} */ b) => b.begonnen.localeCompare(a.begonnen)));
  }, [projectId]);
  useEffect(() => { setAblauf(null); setFehler(""); laden().catch((e) => setFehler(String(e?.message || e))); }, [laden]);

  /** Shows a flow and keeps the list on the same state. @param {string} id @param {A.Ablauf} a @param {string} pid */
  const zeigen = (id, a, pid) => {
    if (offen.current !== pid) return;
    setAblauf({ ...a, id }); setListe((l) => A.inListe(l, { ...a, id }));
  };
  /** @param {string} id @param {A.Ablauf} a @param {string} pid */
  const speichern = async (id, a, pid) => {
    await entities().AgentenAblauf.update(id, { schritte: a.schritte });
    zeigen(id, a, pid);
    return a;
  };
  /** One user action at a time: two saves of the same flow would overwrite each other. @param {() => Promise<any>} fn */
  const tun = async (fn) => {
    if (beschaeftigt) return;
    setBeschaeftigt(true); setFehler("");
    try { await fn(); } catch (e) { setFehler(t(e instanceof Error ? e.message : String(e))); }
    setBeschaeftigt(false);
  };

  /** Throws when the project may not run. Read at every step: marker and switch can change between two hand-overs, also in another window. @param {string} pid */
  const freigabePruefen = async (pid) => {
    const p = await entities().Project.get(pid).catch(() => null);
    const nurLokal = p?.nda === true && (await kiJson("/llm/einstellungen").catch(() => null))?.nur_lokal === true;
    const grund = A.sperrGrund(p, nurLokal);
    if (grund) throw new Error(grund);
  };
  /** Runs the step whose turn it is. @param {string} id @param {A.Ablauf} a */
  const laufen = async (id, a) => {
    const i = A.naechsterSchritt(a);
    if (i < 0 || !projectId) return;
    const pid = projectId;
    await freigabePruefen(pid);
    setGewaehlt(i);
    const laeuft = await speichern(id, A.schrittStarten(a, i), pid);
    const { prompt, daten, zeichen } = A.auftragFuer(laeuft, i);
    const start = new Date(), ruf = () => ({ start: start.toISOString(), dauer_ms: Date.now() - start.getTime(), zeichen });
    let danach;
    try {
      const antwort = A.antwortLesen(await InvokeLLM({ prompt, daten, response_json_schema: A.ANTWORT_SCHEMA, add_context_from_internet: false, projekt_id: projectId, kontext: "projektAudit" }));
      danach = A.schrittFertig(laeuft, i, antwort, ruf());
    } catch (e) {
      const text = /** @type {any} */ (e)?.text;
      danach = A.schrittFehler(laeuft, i, String(text || (e instanceof Error ? e.message : e)), ruf());
    }
    await speichern(id, danach, pid);
  };
  const starten = () => tun(async () => {
    if (!projectId) return;
    const neu = A.neuerAblauf(name, rollen, new Date().toISOString());
    await freigabePruefen(projectId); // before the record is made: a refused start leaves nothing behind
    const r = await entities().AgentenAblauf.create({ project_id: projectId, ...neu });
    await laufen(r.id, neu);
    await laden();
  });
  const uebernehmen = (/** @type {number} */ i, /** @type {number} */ k) => tun(async () => {
    if (!ablauf || !projectId) return;
    const v = ablauf.schritte[i].vorschlaege[k];
    if (v.entscheidung) return;
    await entities().Issue.create({ project_id: projectId, title: v.titel, description: [v.begruendung, `${t("Vorschlag der KI-Rolle")} ${t(A.rolleVon(ablauf.schritte[i].rolle)?.name || "")}`].filter(Boolean).join("\n"), priority: PRIO[v.prioritaet], status: "open" });
    // The ticket exists now: shown as taken over even when the save fails, otherwise a second click makes a second ticket.
    const neu = A.entscheiden(ablauf, i, k, "uebernommen");
    zeigen(ablauf.id, neu, projectId);
    await speichern(ablauf.id, neu, projectId);
  });

  const schritte = ablauf ? ablauf.schritte : rollen.map((rolle) => ({ rolle, status: /** @type {A.Status} */ ("offen") }));
  const s = ablauf?.schritte[gewaehlt];
  const letzter = ablauf ? gewaehlt === ablauf.schritte.length - 1 : false;
  const rolleName = (/** @type {string} */ key) => t(A.rolleVon(key)?.name || key);

  if (!projectId) return <p className="text-sm text-muted-foreground">{t("Bitte zuerst ein Projekt wählen.")}</p>;
  return (
    <div className="grid lg:grid-cols-3 gap-6" data-testid="aw-seite">
      <Card>
        <CardHeader><CardTitle className="text-base">{t("Rollen")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {ablauf ? <Button variant="outline" data-testid="aw-neu" onClick={() => { setAblauf(null); setFehler(""); }} disabled={beschaeftigt}>{t("Neuer Ablauf")}</Button>
            : A.ROLLEN.map((r) => (
              <Button key={r.key} variant="outline" className="h-auto w-full justify-start whitespace-normal text-left" disabled={rollen.includes(r.key)} onClick={() => setRollen((l) => [...l, r.key])}>
                <Plus className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" /><span>{t(r.name)}<span className="block text-xs font-normal text-muted-foreground">{t(r.aufgabe)}</span></span>
              </Button>))}
          {liste.length > 0 && <div><p className="pb-1 font-medium">{t("Bisherige Abläufe")}</p>
            <ul data-testid="aw-liste">{liste.map((l) => <li key={l.id}><button type="button" className="py-1 text-left underline-offset-2 hover:underline" disabled={beschaeftigt}
              onClick={() => { setAblauf(l); setGewaehlt(Math.max(0, l.schritte.findIndex((x) => x.status !== "freigegeben"))); setFehler(""); }}>{l.name} · {new Date(l.begonnen).toLocaleString("de-DE")}</button></li>)}</ul></div>}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Workflow className="h-4 w-4" aria-hidden="true" /> {ablauf ? ablauf.name : t("Ablauf mit mehreren KI-Rollen")}</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">{t("Jede Rolle liest die Projektdaten und das Ergebnis der Rollen davor. Sie macht Vorschläge und ändert nichts; weiter geht es erst, wenn Sie übergeben.")}</p>
          {!ablauf && <div className="space-y-1"><Label htmlFor="aw-name">{t("Name")}</Label><Input id="aw-name" data-testid="aw-name" value={name} onChange={(e) => setName(e.target.value)} /></div>}

          <ol className="flex flex-wrap items-center gap-2" data-testid="aw-graph" aria-label={t("Reihenfolge der Rollen")}>
            {schritte.map((x, i) => (
              <li key={x.rolle} className="flex items-center gap-2">
                {i > 0 && <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
                {ablauf ? (
                  <button type="button" data-testid={`aw-knoten-${x.rolle}`} aria-pressed={i === gewaehlt} onClick={() => setGewaehlt(i)} className={`rounded-md border px-3 py-2 text-left ${i === gewaehlt ? "border-primary bg-accent" : "border-border"}`}>
                    <span className="block font-medium">{rolleName(x.rolle)}</span><span className="block text-xs text-muted-foreground">{t(STATUS[x.status])}</span>
                  </button>
                ) : (
                  <Badge variant="outline" className="gap-1 py-1.5">{rolleName(x.rolle)}
                    <button type="button" aria-label={`${t("Schritt entfernen")}: ${rolleName(x.rolle)}`} onClick={() => setRollen((l) => l.filter((r) => r !== x.rolle))}><Trash2 className="h-3 w-3" aria-hidden="true" /></button></Badge>
                )}
              </li>))}
          </ol>

          {!ablauf && <Button onClick={starten} disabled={beschaeftigt || !rollen.length} data-testid="aw-start"><Play className="mr-2 h-4 w-4" aria-hidden="true" />{t("Ablauf starten")}</Button>}
          {fehler && <p role="alert" data-testid="aw-fehler" className="text-destructive">{fehler}</p>}

          {ablauf && s && <section className="space-y-3 border-t pt-3" aria-live="polite" data-testid="aw-schritt">
            {s.status === "laeuft" && <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t("Die Rolle arbeitet …")}</p>}
            {s.status === "fehler" && <p role="alert" className="text-destructive">{t(s.aufrufe.at(-1)?.fehler || "")}</p>}
            {s.ergebnis && <p className="whitespace-pre-wrap" data-testid="aw-ergebnis">{s.ergebnis}</p>}
            {s.vorschlaege.length > 0 && <ul className="divide-y" data-testid="aw-vorschlaege">{s.vorschlaege.map((v, k) => (
              <li key={k} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0 flex-1"><p className="font-medium">{v.titel}</p><p className="text-xs text-muted-foreground">{t("Priorität")}: {t(v.prioritaet)}{v.begruendung && ` · ${v.begruendung}`}</p></div>
                {v.entscheidung ? <span className="text-xs">{v.entscheidung === "uebernommen" ? `✓ ${t("als Ticket angelegt")}` : `✗ ${t("verworfen")}`}</span> : <span className="flex gap-1">
                  <Button size="sm" data-testid="aw-uebernehmen" disabled={beschaeftigt} onClick={() => uebernehmen(gewaehlt, k)}>{t("Als Ticket anlegen")}</Button>
                  <Button size="sm" variant="outline" data-testid="aw-verwerfen" disabled={beschaeftigt} onClick={() => tun(() => speichern(ablauf.id, A.entscheiden(ablauf, gewaehlt, k, "verworfen"), projectId))}>{t("Verwerfen")}</Button></span>}
              </li>))}</ul>}
            {s.status === "wartet" && <div className="flex flex-wrap gap-2">
              <Button data-testid="aw-uebergeben" disabled={beschaeftigt} onClick={() => tun(async () => { const a = await speichern(ablauf.id, A.uebergeben(ablauf, gewaehlt), projectId); await laufen(ablauf.id, a); await laden(); })}>{letzter ? t("Ablauf abschließen") : `${t("Übergeben an")} ${rolleName(ablauf.schritte[gewaehlt + 1].rolle)}`}</Button>
              {s.vorschlaege.every((v) => v.entscheidung !== "uebernommen") && <Button variant="outline" data-testid="aw-wiederholen" disabled={beschaeftigt} onClick={() => tun(() => laufen(ablauf.id, A.wiederholen(ablauf, gewaehlt)))}>{t("Neu antworten lassen")}</Button>}
            </div>}
            {A.naechsterSchritt(ablauf) === gewaehlt && <Button data-testid="aw-weiter" disabled={beschaeftigt} onClick={() => tun(() => laufen(ablauf.id, ablauf))}>{t("Rolle starten")}</Button>}
            {s.aufrufe.length > 0 && <details data-testid="aw-protokoll"><summary className="cursor-pointer">{t("Aufrufprotokoll")} ({s.aufrufe.length})</summary>
              <ul className="pt-1 text-xs text-muted-foreground">{s.aufrufe.map((r, k) => <li key={k}>{new Date(r.start).toLocaleString("de-DE")} · {(r.dauer_ms / 1000).toFixed(1)} s · {r.zeichen} {t("Zeichen Auftrag und Übergabe")} · {r.ok ? t("beantwortet") : `${t("Fehler")}: ${t(r.fehler || "")}`}</li>)}</ul></details>}
          </section>}
        </CardContent>
      </Card>
    </div>
  );
}
