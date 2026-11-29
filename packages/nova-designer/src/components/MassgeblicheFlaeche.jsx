// Authoritative plot area editor (location tab) — fix/projekt-daten-sync, follow-up of issue 1.
// The planner enters the binding plot area with its source (e.g. "B-Plan", document, page). It wins over the drawn
// parcel and the cached site_area in every tab (@designer/lib/grundstuecksFlaeche); the drawn parcel stays visible
// as a deviation. An area without a source note is not accepted.
import React, { useEffect, useState } from "react";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_DATEN_SYNC } from "@core/lib/i18nTeile/projekt-daten-sync.js";
import { grundstuecksFlaeche, massgeblicheFlaeche, massgeblicheFlaecheAusEingabe } from "@designer/lib/grundstuecksFlaeche";

englischErgaenzen(EN_DATEN_SYNC);

const leer = (/** @type {any} */ mf) => ({ m2: mf ? String(mf.m2) : "", quelle: mf?.quelle ?? "", dokument: mf?.dokument ?? "", seite: mf?.seite ?? "" });

/** @param {{complexData: any, onChange: (wert: any) => void}} props onChange gets the normalised record or null (cleared) */
export default function MassgeblicheFlaeche({ complexData, onChange }) {
  const { t } = useI18n();
  const mf = massgeblicheFlaeche(complexData);
  const info = grundstuecksFlaeche(complexData);
  const [form, setForm] = useState(() => leer(mf));
  const schluessel = JSON.stringify(mf);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setForm(leer(mf)); }, [schluessel]);
  const neu = massgeblicheFlaecheAusEingabe({ ...form, m2: String(form.m2).replace(",", ".") });
  const feld = (/** @type {keyof ReturnType<typeof leer>} */ k) => (/** @type {any} */ e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="space-y-2 rounded-md border border-border p-2" data-testid="mf-editor">
      <div className="text-xs font-medium text-foreground">{t("Maßgebliche Grundstücksfläche")}</div>
      {mf ? (
        <div className="text-xs text-foreground" data-testid="mf-aktuell" data-m2={mf.m2} data-quelle={mf.quelle}>
          <b>{mf.m2.toLocaleString("de-DE")} m²</b> · {t("Quelle")}: {info.quelleText}
          {info.parzelleM2 != null && info.parzelleM2 !== mf.m2 && (
            <div className="mt-1 rounded border border-warnung-rand bg-warnung-flaeche px-2 py-1 text-[11px] text-warnung" data-testid="mf-abweichung" data-parzelle-m2={info.parzelleM2}>
              {t("Gezeichnete Parzelle")}: {info.parzelleM2.toLocaleString("de-DE")} m² ({t("Abweichung")} {(info.parzelleM2 - mf.m2).toLocaleString("de-DE", { signDisplay: "always" })} m²) — {t("GRZ/GFZ rechnen mit der maßgeblichen Fläche.")}
            </div>
          )}
        </div>
      ) : (
        <div className="text-[11px] text-muted-foreground" data-testid="mf-aktuell">{t("Keine maßgebliche Fläche — es gilt die gezeichnete Parzelle.")}</div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Input aria-label={t("Fläche m²")} data-testid="mf-m2" placeholder={t("Fläche m²")} inputMode="decimal" value={form.m2} onChange={feld("m2")} />
        <Input aria-label={t("Quelle")} data-testid="mf-quelle" placeholder={t("Quelle, z. B. B-Plan")} value={form.quelle} onChange={feld("quelle")} />
        <Input aria-label={t("Dokument")} data-testid="mf-dokument" placeholder={t("Dokument")} value={form.dokument} onChange={feld("dokument")} />
        <Input aria-label={t("Seite")} data-testid="mf-seite" placeholder={t("Seite")} value={form.seite} onChange={feld("seite")} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" data-testid="mf-setzen" disabled={!neu} onClick={() => onChange(neu)}>{t("Als maßgeblich setzen")}</Button>
        {mf && <Button size="sm" variant="outline" data-testid="mf-entfernen" onClick={() => onChange(null)}>{t("Entfernen")}</Button>}
      </div>
      {!neu && form.m2 !== "" && <div className="text-[11px] text-muted-foreground">{t("Fläche und Quelle angeben.")}</div>}
    </div>
  );
}
