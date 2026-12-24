// BueroStatistikReiter — tab "Statistik" of the Projektcontrolling (Plan 2030 B3): what finished projects really cost and took, by building
// type and by trade, without project names. Rules and privacy: src/lib/controlling/bueroStatistik.js.
//
// In:  projekte (all projects of the office). Out: the tab; "Export" writes a CSV with groups of at least MIN_PROJEKTE projects only.
import React, { useEffect, useMemo, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_BC } from "@core/lib/i18nTeile/plan-2030-bc.js";
import { GEBAEUDEARTEN, MASSNAHMEN } from "@core/lib/bauaufgaben.js";
import { Button } from "@core/components/ui/button";
import { GEWERKE_KATALOG } from "@/lib/planung/bauablauf";
import { bueroStatistik, exportZeilen, MIN_PROJEKTE } from "@/lib/controlling/bueroStatistik.js";

englischErgaenzen(EN_PLAN_2030_BC);

const QUELLEN = /** @type {const} */ ({ termine: "ScheduleTask", nachtraege: "ChangeOrder", kosten: "KostenStand", tagebuch: "BautagebuchEintrag" });
const HINWEIS = /** @type {Record<string, string>} */ ({
  nda: "Ausgenommene NDA-Projekte: {n}",
  ohneAufgabe: "Projekte ohne Bauaufgabe (eigene Zeile): {n}",
  ohneIst: "Vorgänge ohne gültigen tatsächlichen Beginn und Ende (im Bauablauf nachtragen; bis dahin fehlt die Bauzeit ihres Projekts): {n}",
  ohneKosten: "Projekte ohne Kostenfeststellung: {n}",
  ohneFlaeche: "Projekte ohne Gebäudefläche: {n}",
});

/** @param {{projekte: any[]}} props */
export default function BueroStatistikReiter({ projekte }) {
  const { t, lang } = useI18n();
  const [daten, setDaten] = useState(/** @type {any} */ (null));
  const [fehler, setFehler] = useState("");
  useEffect(() => {
    let da = true;
    const e = /** @type {any} */ (bitApi.entities);
    Promise.all(Object.entries(QUELLEN).map(async ([k, name]) => [k, await e[name].list()]))
      .then((l) => { if (da) setDaten(Object.fromEntries(l)); })
      .catch((err) => { if (da) setFehler(err instanceof Error ? err.message : String(err)); });
    return () => { da = false; };
  }, []);
  const s = useMemo(() => (daten ? bueroStatistik({ ...daten, projekte }) : null), [daten, projekte]);
  const raus = useMemo(() => (s ? exportZeilen(s) : []), [s]);

  const f = (/** @type {number} */ x) => new Intl.NumberFormat(lang === "en" ? "en-GB" : "de-DE", { maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0 }).format(x);
  const wert = (/** @type {any} */ k) => (k ? <>{f(k.median)}{k.n > 1 && <span className="block text-xs text-muted-foreground">{f(k.min)} – {f(k.max)}</span>}</> : "–");
  const gruppenName = (/** @type {string} */ key) => {
    if (!key) return t("ohne Bauaufgabe");
    const [a, m] = key.split("|");
    return [GEBAEUDEARTEN.find((x) => x.id === a)?.titel || a, /** @type {any[]} */ (/** @type {unknown} */ (MASSNAHMEN)).find((x) => x.id === m)?.titel || m].map((x) => t(x)).join(" · ");
  };
  const gewerkName = (/** @type {string} */ g) => { const x = GEWERKE_KATALOG.find((y) => y.lb === g); return x ? `${x.lb} ${t(x.name)}` : g; };

  const exportieren = () => {
    const feld = (/** @type {any} */ v) => { const x = typeof v === "number" ? String(Math.round(v * 100) / 100).replace(".", ",") : String(v); return `"${(/^[=+@]/.test(x) ? " " + x : x).replace(/"/g, '""')}"`; };
    const zeilen = [["Art", "Gruppe", "Kennzahl", "Projekte", "Median (gerundet)", "Gerundet auf"], ...raus.map((z) => [z.art, z.art === "gruppe" ? gruppenName(z.schluessel) : gewerkName(z.schluessel), z.kennzahl, z.n, z.median, z.schritt])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + zeilen.map((z) => z.map(feld).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "Buerostatistik.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (fehler) return <p role="alert" className="text-sm text-destructive">{t("Statistik konnte nicht geladen werden")}: {fehler}</p>;
  if (!s) return <p role="status" className="text-sm text-muted-foreground">{t("Statistik wird geladen …")}</p>;
  const th = "py-2 pr-4 text-left font-medium", td = "py-2 pr-4 align-top tabular-nums";
  return (
    <div className="space-y-6" data-testid="buerostatistik">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          {t("Kennzahlen abgeschlossener Projekte ohne Projektnamen: Median, darunter die Spanne.")}{" "}
          {t("Zeilen mit weniger als {n} Projekten lassen auf ein einzelnes Projekt schließen – sie bleiben im Büro und fehlen im Export.").replace("{n}", String(MIN_PROJEKTE))}{" "}
          {t("Der Export nennt nur den gerundeten Median, keine Spanne: Kleinster und größter Wert gehören immer zu einem einzelnen Projekt.")}
        </p>
        <Button variant="outline" onClick={exportieren} disabled={!raus.length} data-testid="bs-export">{t("Export (.csv)")}</Button>
      </div>
      {s.projekte === 0 ? <p className="text-sm">{t("Noch kein abgeschlossenes Projekt – der Status „Abgeschlossen“ im Projekt nimmt es in die Statistik auf.")}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="bs-gruppen">
            <thead><tr className="border-b">
              {["Bauaufgabe", "Projekte", "Kosten (€/m² netto)", "Abweichung zur Kostenberechnung (%)", "Nachträge (% der Kosten)", "Genehmigte Nachträge", "Tage mit Mängeln", "Bauzeit (Tage)"].map((k) => <th key={k} className={th}>{t(k)}</th>)}
            </tr></thead>
            <tbody>{s.gruppen.map((g) => (
              <tr key={g.schluessel} className="border-b">
                <td className={td}>{gruppenName(g.schluessel)}</td><td className={td}>{g.projekte}</td>
                {[g.kostenM2, g.abweichungProzent, g.nachtragProzent, g.nachtraege, g.maengeltage, g.bauzeit].map((k, i) => <td key={i} className={td}>{wert(k)}</td>)}
              </tr>))}</tbody>
          </table>
        </div>
      )}
      {s.gewerke.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="bs-gewerke">
            <thead><tr className="border-b">{["Gewerk", "Projekte", "Tatsächliche Dauer (Tage)", "Gegenüber Plan (%)"].map((k) => <th key={k} className={th}>{t(k)}</th>)}</tr></thead>
            <tbody>{s.gewerke.map((g) => (
              <tr key={g.gewerk} className="border-b"><td className={td}>{gewerkName(g.gewerk)}</td><td className={td}>{g.projekte}</td><td className={td}>{wert(g.dauer)}</td><td className={td}>{wert(g.verzugProzent)}</td></tr>))}</tbody>
          </table>
        </div>
      )}
      {s.hinweise.length > 0 && <ul className="list-disc pl-5 text-sm text-muted-foreground" data-testid="bs-hinweise">{s.hinweise.map((h) => <li key={h.key}>{t(HINWEIS[h.key]).replace("{n}", String(h.n))}</li>)}</ul>}
    </div>
  );
}
