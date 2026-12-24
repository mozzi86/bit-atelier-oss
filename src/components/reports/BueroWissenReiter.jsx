// BueroWissenReiter — tab "Büro-Wissen" of Berichte & Dokumente (Plan 2030 C1): asks the office's own records ("how did we solve this last
// time?") and keeps the office standards. Ranking, sources, rights: @core/lib/wissen/bueroWissen.js; the same kernel answers the agent tool
// wissen_suchen. Everything is read and ranked in this browser.
//
// Entity BueroWissen (schemaless, new): {titel, text}. In: nothing. Out: the tab.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_BC } from "@core/lib/i18nTeile/plan-2030-bc.js";
import { useProject } from "@core/lib/ProjectContext";
import { useZugriff } from "@core/lib/ZugriffContext.jsx";
import { useBestaetigung } from "@core/lib/useBestaetigung";
import { seitenUrl } from "@core/lib/seitenLink";
import { trefferOeffnen, WISSEN_QUELLEN, wissensDokumente, wissenSuchen } from "@core/lib/wissen/bueroWissen.js";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { Label } from "@core/components/ui/label";
import { Textarea } from "@core/components/ui/textarea";

englischErgaenzen(EN_PLAN_2030_BC);

const entities = () => /** @type {any} */ (bitApi.entities);

export default function BueroWissenReiter() {
  const { t } = useI18n();
  const zugriff = useZugriff();
  const { darf, darfProjekt } = zugriff;
  const ctx = /** @type {any} */ (useProject());
  const projekte = /** @type {any[]} */ (ctx.alleProjekte ?? ctx.projects ?? []);
  const navigate = useNavigate();
  const bestaetige = useBestaetigung();
  const [daten, setDaten] = useState(/** @type {Record<string, any[]>|null} */ (null));
  const [ausfall, setAusfall] = useState(/** @type {string[]} */ ([]));
  const [frage, setFrage] = useState("");
  const [art, setArt] = useState("");
  const [form, setForm] = useState(/** @type {{id?: string, titel: string, text: string}|null} */ (null));
  const [fehler, setFehler] = useState("");

  const laden = useCallback(async () => {
    const quellen = WISSEN_QUELLEN.filter((q) => darf(q.modul));
    const l = await Promise.allSettled(quellen.map((q) => entities()[q.entity].list()));
    setDaten(Object.fromEntries(quellen.map((q, i) => { const r = l[i]; return [q.entity, r.status === "fulfilled" ? r.value || [] : []]; })));
    setAusfall(quellen.filter((_, i) => l[i].status === "rejected").map((q) => q.art));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit; darf is a new function on every render
  }, []);
  useEffect(() => { laden(); }, [laden]);

  const dokumente = useMemo(() => (daten ? wissensDokumente(daten, { projekte, mitNda: true, erlaubt: (m, pid) => darf(/** @type {any} */ (m)) && darfProjekt(pid) }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
    [daten, projekte]);
  const treffer = useMemo(() => wissenSuchen(art ? dokumente.filter((d) => d.quelle === art) : dokumente, frage), [dokumente, frage, art]);
  const nurTitel = useMemo(() => dokumente.filter((d) => d.nur_titel).length, [dokumente]);
  const standards = daten?.BueroWissen || [];

  const speichern = async (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    if (!form) return;
    const satz = { titel: form.titel.trim(), text: form.text.trim() };
    try {
      if (form.id) await entities().BueroWissen.update(form.id, satz); else await entities().BueroWissen.create(satz);
      setForm(null); setFehler(""); await laden();
    } catch (err) { setFehler(`${t("Speichern fehlgeschlagen")}: ${err instanceof Error ? err.message : err}`); }
  };
  const loeschen = async (/** @type {any} */ r) => {
    if (!(await bestaetige({ titel: t("Bürostandard löschen?"), text: r.titel, bestaetigen: t("Löschen"), gefahr: true }))) return;
    try { await entities().BueroWissen.delete(r.id); setFehler(""); await laden(); } catch (err) { setFehler(`${t("Löschen fehlgeschlagen")}: ${err instanceof Error ? err.message : err}`); }
  };
  /** A plain click switches the project in this window; a new tab (modifier key, middle button) reads it from the address
   *  (seitenUrl: in the serverless build ?projekt= has to stand before the "#", which a router Link cannot do). */
  const oeffnen = (/** @type {React.MouseEvent} */ e, /** @type {any} */ d) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    trefferOeffnen(d, { projectId: ctx.projectId, setProjectId: ctx.setProjectId, navigate });
  };

  return (
    <div className="space-y-6" data-testid="buero-wissen">
      <section className="space-y-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          {t("Durchsucht Schreiben, Protokolle, Bautagebuch, Prüfberichte, Tickets, Nachträge, LV-Texte und Bürostandards aller Projekte, die Sie sehen dürfen. Die Suche läuft auf diesem Rechner. Die Wissenssuche der KI-Agenten lässt NDA-Projekte aus; andere Lesewerkzeuge verbundener Agenten liefern Texte aus NDA-Projekten.")}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1 space-y-1">
            <Label htmlFor="bw-frage">{t("Wie haben wir das zuletzt gelöst?")}</Label>
            <Input id="bw-frage" data-testid="bw-frage" type="search" value={frage} onChange={(e) => setFrage(e.target.value)} placeholder={t("z. B. Abdichtung der Attika im Holzbau")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bw-art">{t("Quelle")}</Label>
            <select id="bw-art" className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={art} onChange={(e) => setArt(e.target.value)}>
              <option value="">{t("Alle Quellen")}</option>
              {WISSEN_QUELLEN.filter((q) => darf(/** @type {any} */ (q.modul))).map((q) => <option key={q.entity} value={q.entity}>{t(q.art)}</option>)}
            </select>
          </div>
        </div>
        <p role="status" className="text-sm text-muted-foreground" data-testid="bw-stand">
          {!daten ? t("Quellen werden gelesen …") : frage.trim() && !treffer.length ? t("Nichts gefunden – andere Begriffe versuchen.") : t("{n} Einträge durchsuchbar").replace("{n}", String(dokumente.length))}
        </p>
        {ausfall.length > 0 && <p role="alert" className="text-sm text-destructive">{t("Nicht lesbar")}: {ausfall.map((a) => t(a)).join(", ")}</p>}
        {nurTitel > 0 && <p className="text-sm text-muted-foreground" data-testid="bw-nur-titel">{t("Ältere große Prüfberichte, von denen nur der Titel durchsucht wird: {n}. In der Prüf-Suite einmal zum Vergleich wählen, dann zählt auch ihr Inhalt.").replace("{n}", String(nurTitel))}</p>}
        <ol className="divide-y">
          {treffer.map((d) => (
            <li key={d.id} className="py-3" data-testid="bw-treffer">
              <a href={seitenUrl(d.ziel, { projekt: d.projekt_id })} onClick={(e) => oeffnen(e, d)} className="font-medium text-link hover:underline">{d.titel || t(d.art)}</a>
              <p className="text-xs text-muted-foreground">{[t(d.art), d.projekt, d.datum].filter(Boolean).join(" · ")}</p>
              {d.auszug !== d.titel && <p className="mt-1 max-w-3xl text-sm">{d.auszug}</p>}
            </li>))}
        </ol>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t("Bürostandards")}</h2>
          {!form && <Button variant="outline" data-testid="bw-neu" onClick={() => setForm({ titel: "", text: "" })}>{t("Standard anlegen")}</Button>}
        </div>
        {fehler && <p role="alert" className="text-sm text-destructive">{fehler}</p>}
        {form && (
          <form onSubmit={speichern} className="max-w-3xl space-y-3">
            <div className="space-y-1"><Label htmlFor="bw-titel">{t("Titel")}</Label><Input id="bw-titel" data-testid="bw-titel" required value={form.titel} onChange={(e) => setForm({ ...form, titel: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="bw-text">{t("Regel oder Lösung")}</Label><Textarea id="bw-text" data-testid="bw-text" required rows={5} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></div>
            <div className="flex gap-2"><Button type="submit" data-testid="bw-speichern">{t("Speichern")}</Button><Button type="button" variant="outline" onClick={() => setForm(null)}>{t("Abbrechen")}</Button></div>
          </form>
        )}
        {daten && !standards.length && !form && <p className="text-sm text-muted-foreground">{t("Noch keine Standards – hier stehen Lösungen, die für alle Projekte gelten sollen.")}</p>}
        <ul className="divide-y">
          {standards.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3" data-testid="bw-standard">
              <div className="min-w-0 max-w-3xl"><p className="font-medium">{r.titel}</p><p className="whitespace-pre-line text-sm">{r.text}</p></div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setForm({ id: r.id, titel: r.titel || "", text: r.text || "" })}>{t("Bearbeiten")}</Button>
                <Button size="sm" variant="outline" onClick={() => loeschen(r)}>{t("Löschen")}</Button>
              </div>
            </li>))}
        </ul>
      </section>
    </div>
  );
}
