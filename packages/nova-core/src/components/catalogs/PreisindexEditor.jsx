// PreisindexEditor — sub-form of the catalogue editor for one price index series (catalogue "Preisindexreihe"): actual points
// (month, value, origin), annual rates per scenario (from year, percent, origin, assumption yes/no) and, read-only, the forecast
// points calculated from them (@core/lib/baupreisindex.js). A new actual value moves every scenario at once.
//
// In:  zeile (the draft row of KatalogEditor), onChange(patch) for {punkte, szenarien}. Validation: rules/catalogs.js on save.
// Out: the form; data-testids pi-editor, pi-periode, pi-wert, pi-punkt-neu, pi-raten (data-szenario), pi-satz, pi-prognose
//      (data-szenario, data-periode), pi-abgeloest.
import React, { useMemo, useState } from "react";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { Plus, X } from "lucide-react";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN } from "@core/lib/i18nTeile/preissteigerung.js";
import { SZENARIEN, istAlteAnnahmeReihe, prognosePunkte } from "@core/lib/baupreisindex";

englischErgaenzen(EN);

/** Text field → number; empty → null, unreadable → NaN (the validation reports it). @param {string} s */
const alsZahl = (s) => (s.trim() === "" ? null : Number(s.trim().replace(",", ".")));
const komma = (/** @type {number} */ v, stellen = 1) => v.toLocaleString("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen });

/**
 * A number field that keeps the typed text (decimal comma) and hands the number on.
 * @param {{wert: number|null|undefined, onZahl: (v: number|null) => void, faktor?: number, label: string, testid?: string}} props
 *   faktor = shown value per stored value (100 for fractions shown as percent)
 */
function Zahlfeld({ wert, onZahl, faktor = 1, label, testid }) {
  const gezeigt = typeof wert === "number" && Number.isFinite(wert) ? String(Math.round(wert * faktor * 1e6) / 1e6).replace(".", ",") : "";
  const [text, setText] = useState(/** @type {string|null} */ (null));
  return (
    <Input aria-label={label} data-testid={testid} className="h-7 w-24 text-xs tabular-nums" inputMode="decimal" value={text ?? gezeigt}
      onChange={(e) => { setText(e.target.value); const z = alsZahl(e.target.value); onZahl(z === null ? null : z / faktor); }}
      onBlur={() => { if (!Number.isNaN(alsZahl(text ?? gezeigt))) setText(null); }} />
  );
}

/** @param {{zeile: any, onChange: (patch: {punkte?: any[], szenarien?: any[]}) => void}} props */
export default function PreisindexEditor({ zeile, onChange }) {
  const { t } = useI18n();
  const punkte = Array.isArray(zeile?.punkte) ? zeile.punkte : [];
  const szenarien = Array.isArray(zeile?.szenarien) ? zeile.szenarien : [];
  const prognose = useMemo(() => SZENARIEN.map((s) => ({ s, punkte: prognosePunkte(zeile, s, 5) })), [zeile]);
  const setPunkt = (/** @type {number} */ i, /** @type {any} */ patch) => onChange({ punkte: punkte.map((/** @type {any} */ p, /** @type {number} */ j) => (j === i ? { ...p, ...patch } : p)) });
  const setRaten = (/** @type {string} */ key, /** @type {(r: any[]) => any[]} */ fn) => {
    const da = szenarien.some((/** @type {any} */ s) => s.key === key);
    const liste = da ? szenarien : [...szenarien, { key, name: key, raten: [] }];
    onChange({ szenarien: liste.map((/** @type {any} */ s) => (s.key === key ? { ...s, raten: fn(Array.isArray(s.raten) ? s.raten : []) } : s)) });
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-background p-3 text-xs" data-testid="pi-editor">
      {istAlteAnnahmeReihe(zeile) && (
        <p className="text-warnung" data-testid="pi-abgeloest">{t("Diese angenommene Reihe ist durch die amtliche Reihe abgelöst. Sie bleibt, weil Index-Preisschichten auf sie zeigen; die Preissteigerung der Kette benutzt sie nicht.")}</p>
      )}
      {zeile?.hinweis && <p className="text-muted-foreground">{zeile.hinweis}{zeile.url ? <> · <a className="text-link hover:underline" href={zeile.url} target="_blank" rel="noreferrer">{t("Quelle öffnen")}</a></> : null}{zeile.lizenz ? ` · ${zeile.lizenz}` : ""}</p>}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{t("Ist-Werte (Basis {basis})").replace("{basis}", String(zeile?.basis || "—"))}</span>
          <Button type="button" size="sm" variant="outline" data-testid="pi-punkt-neu" onClick={() => onChange({ punkte: [...punkte, { periode: "", wert: null, prognose: false }] })}>
            <Plus className="mr-1 h-3 w-3" /> {t("Ist-Wert")}
          </Button>
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
          {punkte.map((/** @type {any} */ p, /** @type {number} */ i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input aria-label={t("Monat (JJJJ-MM)")} data-testid="pi-periode" className="h-7 w-24 text-xs" placeholder="2026-11" value={p.periode ?? ""} onChange={(e) => setPunkt(i, { periode: e.target.value })} />
              <Zahlfeld label={t("Indexwert")} testid="pi-wert" wert={p.wert} onZahl={(v) => setPunkt(i, { wert: v })} />
              <Input aria-label={t("Herkunft")} className="h-7 min-w-40 flex-1 text-xs" placeholder={t("Herkunft")} value={p.herkunft ?? ""} onChange={(e) => setPunkt(i, { herkunft: e.target.value })} />
              {p.prognose && <span className="text-warnung">{t("Prognose")}</span>}
              {p.abgeleitet && <span className="text-warnung">{t("abgeleitet")}</span>}
              <button type="button" aria-label={t("Ist-Wert entfernen")} className="text-muted-foreground hover:text-fehler" onClick={() => onChange({ punkte: punkte.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i) })}><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {prognose.map(({ s, punkte: pp }) => {
          const raten = szenarien.find((/** @type {any} */ x) => x.key === s)?.raten || [];
          return (
            <div key={s} className="space-y-1" data-testid="pi-raten" data-szenario={s}>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{t("Szenario")} {t(s)}</span>
                <Button type="button" size="sm" variant="outline" aria-label={`${t("Rate ergänzen")} ${t(s)}`}
                  onClick={() => setRaten(s, (r) => [...r, { ab_jahr: (r.at(-1)?.ab_jahr || new Date().getFullYear()) + 1, satz: r.at(-1)?.satz ?? 0, assumed: true, herkunft: "" }])}><Plus className="h-3 w-3" /></Button>
              </div>
              {raten.map((/** @type {any} */ r, /** @type {number} */ i) => {
                const patch = (/** @type {any} */ x) => setRaten(s, (liste) => liste.map((q, j) => (j === i ? { ...q, ...x } : q)));
                return (
                  <div key={i} className="space-y-1 rounded border border-border p-1.5">
                    <div className="flex items-center gap-1">
                      <span>{t("ab")}</span><Zahlfeld label={t("ab Jahr")} wert={r.ab_jahr} onZahl={(v) => patch({ ab_jahr: v })} />
                      <Zahlfeld label={t("Satz in % je Jahr")} testid="pi-satz" wert={r.satz} faktor={100} onZahl={(v) => patch({ satz: v })} /><span>%</span>
                      <button type="button" aria-label={t("Rate entfernen")} className="ml-auto text-muted-foreground hover:text-fehler" onClick={() => setRaten(s, (liste) => liste.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
                    </div>
                    <Input aria-label={t("Herkunft")} className="h-7 text-xs" placeholder={t("Herkunft (Pflicht)")} value={r.herkunft ?? ""} onChange={(e) => patch({ herkunft: e.target.value })} />
                    <label className="flex items-center gap-1"><input type="checkbox" checked={!!r.assumed} onChange={(e) => patch({ assumed: e.target.checked })} /> {t("Annahme")}</label>
                  </div>
                );
              })}
              <p className="text-muted-foreground">{t("Prognose, gerechnet ab dem letzten Ist-Wert:")}</p>
              <ul>
                {pp.map((p) => (
                  <li key={p.periode} className="flex justify-between tabular-nums" data-testid="pi-prognose" data-szenario={s} data-periode={p.periode}>
                    <span>{p.periode.slice(5)}/{p.periode.slice(0, 4)}{p.assumed ? ` · ${t("Annahme")}` : ""}</span><span>{komma(p.wert)}</span>
                  </li>
                ))}
                {!pp.length && <li className="text-warnung">{t("keine Raten – ohne Prognose")}</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
