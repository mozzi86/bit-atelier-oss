// Plan 2030 E1 — the two faces of a learning path: the picker on the overview (LernpfadKarte) and the bar above every page that
// shows the running path's current step (LernpfadLeiste). Both read src/lib/lernpfade.js.
//
// In:  nothing. Out: default LernpfadKarte, named LernpfadLeiste; data-testids lernpfad-karte, lernpfad-start-<id>, lernpfad-leiste,
//      lernpfad-oeffnen, lernpfad-erledigt, lernpfad-beenden.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js";
import { Button } from "@core/components/ui/button";
import { LERNPFADE, LERNPFAD_EREIGNIS, lernpfadStand, lernpfadStarten, lernschrittSetzen, naechsterSchritt } from "@/lib/lernpfade.js";

englischErgaenzen(EN_PLAN_2030_D);

function useLernStand() {
  const [stand, setStand] = useState(() => lernpfadStand());
  useEffect(() => {
    const neu = (/** @type {any} */ e) => setStand(e.detail);
    window.addEventListener(LERNPFAD_EREIGNIS, neu);
    return () => window.removeEventListener(LERNPFAD_EREIGNIS, neu);
  }, []);
  return stand;
}

const fertigVon = (/** @type {any} */ p, /** @type {string[]} */ erledigt) => p.schritte.filter((/** @type {any} */ s) => erledigt.includes(`${p.id}/${s.id}`)).length;

export default function LernpfadKarte() {
  const { t } = useI18n();
  const stand = useLernStand();
  return (
    <details className="rounded-xl border border-border bg-card px-4 py-3" data-testid="lernpfad-karte">
      <summary className="cursor-pointer select-none font-semibold text-foreground">{t("Geführte Erstprojekte")}</summary>
      {/* Side by side only from lg on: beside the sidebar of a tablet "Leistungsverzeichnis" is wider than a third. */}
      <ul className="mt-3 grid gap-3 lg:grid-cols-3">
        {LERNPFADE.map((p) => (
          <li key={p.id} className="space-y-1 rounded-lg border border-border p-3 text-sm">
            <p className="font-medium">{t(p.titel)}</p>
            <p className="text-xs text-muted-foreground">{t(p.zweck)}</p>
            <ol className="list-decimal pl-4 text-xs">
              {p.schritte.map((s) => <li key={s.id} className={stand.erledigt.includes(`${p.id}/${s.id}`) ? "text-muted-foreground line-through" : ""}>{t(s.titel)}</li>)}
            </ol>
            <p className="text-xs text-muted-foreground">{fertigVon(p, stand.erledigt)}/{p.schritte.length}</p>
            <Button size="sm" variant="outline" data-testid={`lernpfad-start-${p.id}`} disabled={stand.aktiv === p.id} onClick={() => lernpfadStarten(p.id)}>
              {stand.aktiv === p.id ? t("Läuft") : t("Starten")}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function LernpfadLeiste() {
  const { t } = useI18n();
  const stand = useLernStand();
  const pfad = LERNPFADE.find((p) => p.id === stand.aktiv);
  if (!pfad) return null;
  const schritt = naechsterSchritt(pfad, stand.erledigt);
  return (
    <aside aria-label={t("Lernpfad")} data-testid="lernpfad-leiste"
      className="mx-4 mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-sm md:mx-6">
      <span className="min-w-0 flex-1">
        <span className="font-medium">{t(pfad.titel)}</span>
        {schritt
          ? <> · {t("Schritt")} {pfad.schritte.indexOf(schritt) + 1}/{pfad.schritte.length}: {t(schritt.titel)}. <span className="text-muted-foreground">{t(schritt.anleitung)}</span></>
          : <> · {t("Alle Schritte erledigt.")}</>}
      </span>
      {schritt && (
        <>
          <Button asChild size="sm" variant="outline"><Link to={schritt.ziel} data-testid="lernpfad-oeffnen">{t("Öffnen")}</Link></Button>
          <Button size="sm" data-testid="lernpfad-erledigt" onClick={() => lernschrittSetzen(pfad.id, schritt.id, true)}>{t("Erledigt")}</Button>
        </>
      )}
      <Button size="sm" variant="ghost" data-testid="lernpfad-beenden" onClick={() => lernpfadStarten("")}>{t("Beenden")}</Button>
    </aside>
  );
}
