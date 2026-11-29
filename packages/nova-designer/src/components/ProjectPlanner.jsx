import React, { useEffect, useMemo, useRef, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { Badge } from "@core/components/ui/badge";
import { Input } from "@core/components/ui/input";
import { Progress } from "@core/components/ui/progress";
import { toast } from "sonner";
import { useProject } from "@core/lib/ProjectContext";
import { mitVerlauf } from "@core/lib/leistungsstand.js";
import { heuteLokal } from "@core/lib/kalender/datum.js";
import { CalendarClock, Minus, Plus, Save, RotateCcw, Eraser } from "lucide-react";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";
import { entprelltSpeichern } from "@designer/lib/entprelltSpeichern";

englischErgaenzen(EN_DATEN_SYNC);

// fix/projekt-daten-sync (issue 6): typed values are saved automatically after this wait (and at once on a tab or
// project switch). Before, only the button saved and a tab switch dropped the values without a word.
const AUTOSAVE_MS = 1500;

// HOAI-Leistungsphasen 1–9. Der Fortschritt je LP wird eingegeben und
// projektbezogen persistiert (Entität HoaiPlan, Muster wie SpaceProgram /
// FoerderAntrag) — vorbelegt aus der HOAI-Phase der Project-Entität.
const HOAI_PHASES = [
  { lp: "LP 1", name: "Grundlagenermittlung" },
  { lp: "LP 2", name: "Vorplanung" },
  { lp: "LP 3", name: "Entwurfsplanung" },
  { lp: "LP 4", name: "Genehmigungsplanung" },
  { lp: "LP 5", name: "Ausführungsplanung" },
  { lp: "LP 6", name: "Vorbereitung der Vergabe" },
  { lp: "LP 7", name: "Mitwirkung bei der Vergabe" },
  { lp: "LP 8", name: "Objektüberwachung" },
  { lp: "LP 9", name: "Objektbetreuung" },
];

const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

// Wert aus der DB normalisieren: nur 0..100 oder null („nicht erfasst").
const normWert = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : clamp(Number(v)));

// Aktuelle HOAI-Phase der Project-Entität lesen. Im Bestand kommen beide
// Formate vor: Zahl 1..9 (ProjectForm) und String „LP 5 - …" (Seed-Daten).
export function aktuelleLp(project) {
  const raw = project?.hoai_phase;
  if (typeof raw === "number") return raw >= 1 && raw <= 9 ? raw : null;
  const m = String(raw ?? "").match(/LP\s*([1-9])/i);
  return m ? Number(m[1]) : null;
}

// Vorbelegung aus der Projektphase: Leistungsphasen VOR der aktuellen Phase
// gelten als abgeschlossen (100 %), die aktuelle und alle folgenden bleiben
// „nicht erfasst" (null) — deren Stand kennt nur die Projektleitung und wird
// hier nicht geraten.
function vorbelegung(lp) {
  return Array.from({ length: 9 }, (_, i) => (lp && i + 1 < lp ? 100 : null));
}

const deDateTime = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("de-DE");
};

export default function ProjectPlanner({ selectedProject }) {
  const { t } = useI18n();
  // Persistenz hängt am globalen aktuellen Projekt (wie FoerderPlanner /
  // SpaceProgram). `selectedProject` ist der Komplex-Datensatz und liefert
  // nur den Titel-Zusatz.
  const { projectId, project } = useProject();
  const lp = aktuelleLp(project);

  const [progress, setProgress] = useState(() => vorbelegung(null));
  const [, setRecId] = useState(null); // the id itself lives per project in recIds (save queue)
  const [gespeichertAm, setGespeichertAm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [laden, setLaden] = useState(false);
  // Phase 81-05 (D-P81-17), additive spot in this Hermes file: the stored monthly
  // history travels with every save so the project controlling can show the earned
  // value per month; this tab stays the only progress editor.
  const verlaufRef = useRef(/** @type {any[]} */ ([]));
  // Save queue state per project (the queue may still write the previous project after a switch).
  const recIds = useRef(/** @type {Map<string, string>} */ (new Map()));
  const verlaeufe = useRef(/** @type {Map<string, any[]>} */ (new Map()));
  const aktuellPid = useRef(projectId);
  aktuellPid.current = projectId;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const ladenRef = useRef(false);
  const [speichertAuto, setSpeichertAuto] = useState(false);
  const warteschlange = useRef(/** @type {any} */ (null));
  if (!warteschlange.current) {
    warteschlange.current = entprelltSpeichern(async ({ pid, progress: werte }) => {
      if (pid === aktuellPid.current) setSpeichertAuto(true);
      try {
        const verlauf = mitVerlauf(verlaeufe.current.get(pid) || [], werte, heuteLokal()).verlauf;
        const payload = { project_id: pid, progress: werte, verlauf };
        const id = recIds.current.get(pid);
        const r = id ? await bitApi.entities.HoaiPlan.update(id, payload) : await bitApi.entities.HoaiPlan.create(payload);
        if (r?.id) recIds.current.set(pid, r.id);
        verlaeufe.current.set(pid, verlauf);
        if (pid === aktuellPid.current) {
          verlaufRef.current = verlauf;
          if (r?.id) setRecId(r.id);
          setGespeichertAm(r?.updated_date || r?.created_date || new Date().toISOString());
          if (!warteschlange.current?.ausstehend()) setDirty(false);
        }
      } finally {
        if (pid === aktuellPid.current) setSpeichertAuto(false);
      }
    }, AUTOSAVE_MS, { beiFehler: () => toast.error("Speichern fehlgeschlagen") });
  }

  // Gespeicherten Stand des aktuellen Projekts laden; ohne Datensatz die
  // Vorbelegung aus der Projektphase zeigen (sichtbar als „Vorbelegung").
  useEffect(() => {
    let abgebrochen = false;
    const reset = () => {
      verlaufRef.current = [];
      setRecId(null);
      setProgress(vorbelegung(lp));
      setGespeichertAm(null);
      setDirty(false);
    };
    if (!projectId) { reset(); return undefined; }
    setLaden(true);
    ladenRef.current = true;
    bitApi.entities.HoaiPlan.filter({ project_id: projectId })
      .then((rows) => {
        if (abgebrochen) return;
        const r = Array.isArray(rows) ? rows[0] : null;
        if (r && Array.isArray(r.progress)) {
          const werte = Array.from({ length: 9 }, (_, i) => normWert(r.progress[i]));
          setRecId(r.id);
          recIds.current.set(projectId, r.id);
          verlaufRef.current = Array.isArray(r.verlauf) ? r.verlauf : [];
          verlaeufe.current.set(projectId, verlaufRef.current);
          setProgress(werte);
          setGespeichertAm(r.updated_date || r.created_date || null);
          setDirty(false);
        } else {
          reset();
        }
      })
      .catch(() => { if (!abgebrochen) reset(); })
      .finally(() => { if (!abgebrochen) { setLaden(false); ladenRef.current = false; } });
    // tab switch (unmount) or project switch: write what is still waiting, now
    return () => { abgebrochen = true; ladenRef.current = false; warteschlange.current?.jetzt(); };
  }, [projectId, lp]);

  const planen = (/** @type {(number|null)[]} */ werte) => {
    if (projectId) warteschlange.current?.planen({ pid: projectId, progress: werte });
  };

  const setWert = (i, wert) => {
    if (ladenRef.current) return; // the stored values are still loading; an edit now would be overwritten
    const neu = progressRef.current.map((v, idx) => (idx === i ? wert : v));
    progressRef.current = neu;
    setProgress(neu);
    setDirty(true);
    planen(neu);
  };
  const adjust = (i, delta) => setWert(i, clamp((progress[i] ?? 0) + delta));
  const eingabe = (i, raw) => setWert(i, raw === "" ? null : clamp(Number(raw) || 0));

  const erfasst = useMemo(() => progress.filter((v) => v != null), [progress]);
  // Mittelwert NUR über erfasste Leistungsphasen — mit sichtbarem Nenner,
  // damit „Gesamt" nicht als Projektfortschritt über alle 9 LP gelesen wird.
  const mittel = erfasst.length
    ? Math.round(erfasst.reduce((a, b) => a + b, 0) / erfasst.length)
    : null;

  const statusOf = (v) => {
    if (v == null) return ["nicht erfasst", "bg-slate-100 text-slate-500"];
    if (v === 100) return ["Abgeschlossen", "bg-erfolg-flaeche text-erfolg"];
    if (v > 0) return ["Laufend", "bg-blue-100 text-blue-800"];
    return ["Offen", "bg-slate-100 text-slate-600"];
  };

  // The button writes at once through the same queue (one writer: no second HoaiPlan row from a parallel create).
  const speichern = async () => {
    if (!projectId) { toast.error("Kein Projekt gewählt — Fortschritt kann nicht gespeichert werden"); return; }
    setBusy(true);
    planen(progressRef.current);
    await warteschlange.current?.jetzt();
    if (!warteschlange.current?.ausstehend()) toast.success("HOAI-Fortschritt gespeichert");
    setBusy(false);
  };

  const zuruecksetzen = () => {
    if (ladenRef.current) return;
    const neu = vorbelegung(lp);
    progressRef.current = neu;
    setProgress(neu);
    setDirty(true);
    planen(neu);
  };

  const gespeichertText = deDateTime(gespeichertAm);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="w-4 h-4" /> HOAI-Projektplaner
            {selectedProject?.name ? ` — ${selectedProject.name}` : ""}
          </CardTitle>
          <div className="flex items-center gap-2">
            {mittel == null ? (
              <Badge className="bg-slate-100 text-slate-600">Kein Fortschritt erfasst</Badge>
            ) : (
              <Badge className="bg-muted text-foreground">
                Ø {mittel}% · {erfasst.length} von 9 LP erfasst
              </Badge>
            )}
            <Button size="sm" variant="outline" onClick={zuruecksetzen} title="Alle Werte auf die Vorbelegung aus der HOAI-Phase zurücksetzen">
              <RotateCcw className="w-3.5 h-3.5 mr-1" /> Vorbelegung
            </Button>
            <Button
              size="sm"
              onClick={speichern}
              disabled={busy || laden || !projectId}
              className="bg-primary hover:bg-primary/90"
            >
              <Save className="w-3.5 h-3.5 mr-1" /> Speichern
            </Button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          {project?.name ? `Projekt: ${project.name}` : "Kein Projekt gewählt"}
          {lp ? ` · HOAI-Phase laut Projektakte: LP ${lp}` : " · keine HOAI-Phase in der Projektakte"}
          {" · "}
          {!projectId
            ? "ohne Projekt keine Speicherung"
            : gespeichertText
              ? `gespeichert am ${gespeichertText}${speichertAuto ? ` · ${t("speichert …")}` : dirty ? ` · ${t("Änderungen werden automatisch gespeichert")}` : ""}`
              : dirty ? t("Änderungen werden automatisch gespeichert") : "noch nicht gespeichert — Werte sind eine Vorbelegung aus der Projektphase"}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {HOAI_PHASES.map((ph, i) => {
          const v = progress[i];
          const [label, color] = statusOf(v);
          const aktuell = lp === i + 1;
          return (
            <div key={ph.lp} className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <div className="w-40">
                <div className="text-sm font-medium">
                  {ph.lp}
                  {aktuell && <span className="ml-1.5 text-[10px] font-normal text-blue-600">aktuelle Phase</span>}
                </div>
                <div className="text-xs text-slate-500">{ph.name}</div>
              </div>
              <div className="flex items-center gap-3">
                <Progress value={v ?? 0} className={`flex-1 ${v == null ? "opacity-40" : ""}`} />
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={v ?? ""}
                  placeholder="—"
                  aria-label={`Fortschritt ${ph.lp} in Prozent`}
                  onChange={(e) => eingabe(i, e.target.value)}
                  className="h-7 w-16 text-right text-xs"
                />
                <Badge className={color}>{label}</Badge>
              </div>
              <div className="flex gap-1">
                <Button aria-label={t("Um 10 % verringern")} variant="outline" size="icon" className="h-7 w-7" title="−10 %" onClick={() => adjust(i, -10)}>
                  <Minus className="w-3.5 h-3.5" />
                </Button>
                <Button aria-label={t("Um 10 % erhöhen")} variant="outline" size="icon" className="h-7 w-7" title="+10 %" onClick={() => adjust(i, 10)}>
                  <Plus className="w-3.5 h-3.5" />
                </Button>
                <Button aria-label={t("Auf „nicht erfasst“ setzen")}
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 text-slate-400"
                  title="Auf „nicht erfasst“ setzen"
                  onClick={() => setWert(i, null)}
                >
                  <Eraser className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          );
        })}
        <p className="text-[11px] text-slate-400">
          „Ø" ist der Mittelwert über die erfassten Leistungsphasen, kein
          gewichteter Projektfortschritt (HOAI-Honoraranteile sind hier nicht
          hinterlegt). Leere Felder bleiben „nicht erfasst" und gehen nicht in
          den Mittelwert ein.
        </p>
      </CardContent>
    </Card>
  );
}
