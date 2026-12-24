// InfrastrukturKarte.jsx — route axes and terrain of a loaded IFC (Plan 2030 D3): elements with station and radius, plan and gradient as a
// drawing, LandXML for the civil engineer. Read only: routes are designed elsewhere.
//
// In: infra + georef (parseIfcModel), merged geometry, projekt (name for the file). Out: a file, no stored data.
import React, { useMemo, useState } from "react";
import { englischErgaenzen, useI18n } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js"; // lazy part
import { achsBefund, achsPunkte } from "@core/lib/plan/achsgeometrie.js";
import { landXml } from "@core/lib/plan/landXml.js";
import { achseGeoreferenziert, gelaendeFlaeche, georefAbbild } from "@ifc/lib/ifcTrasse.js";

englischErgaenzen(EN_PLAN_2030_D);

const TYP_TEXT = /** @type {Record<string, string>} */ ({ LINE: "Gerade", CIRCULARARC: "Kreisbogen", CLOTHOID: "Klothoide" });
const zahl = (/** @type {number} */ v, n = 2) => v.toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n });

/** Polyline fitted into a box, y upwards. @param {{punkte: Array<[number, number]>, b: number, h: number, ue?: boolean, name: string}} p ue = stretch both axes separately */
function Linie({ punkte, b, h, ue = false, name }) {
  const xs = punkte.map((p) => p[0]), ys = punkte.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1, d = Math.max(...ys) - y0 || 1;
  const fx = ue ? b / w : Math.min(b / w, h / d), fy = ue ? h / d : fx;
  return <svg viewBox={`-4 -4 ${b + 8} ${h + 8}`} className="h-auto w-full rounded border border-border bg-background" role="img" aria-label={name}>
    <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={punkte.map((p) => `${((p[0] - x0) * fx).toFixed(1)},${(h - (p[1] - y0) * fy).toFixed(1)}`).join(" ")} /></svg>;
}

/** @param {{ infra: NonNullable<ReturnType<typeof import("@ifc/lib/ifcTrasse.js").infrastrukturAusModell>>, georef: any, merged: any, name: string }} props */
export default function InfrastrukturKarte({ infra, georef, merged, name }) {
  const { t } = useI18n();
  const [nr, setNr] = useState(0);
  const achse = infra.achsen[nr] ?? infra.achsen[0] ?? null;
  const d = useMemo(() => (achse ? { befund: achsBefund(achse), punkte: achsPunkte(achse) } : null), [achse]);
  const hinweis = (/** @type {{art: string, s: number, wert: string}} */ h) => `${t("Station")} ${zahl(h.s)}: ${h.art === "genaehert" ? t("Übergangsbogen {x} als Klothoide genähert") : h.art === "sprung" ? t("Sprung von {x} m zum nächsten Element") : t("Gradiente endet {x} m vor der Achse")}`.replace("{x}", h.wert);
  const speichern = () => {
    const abbild = georefAbbild(georef);
    const text = landXml({ projekt: name, crs: georef?.crs || "", achsen: infra.achsen.map((a) => achseGeoreferenziert(a, georef)),
      flaechen: infra.gelaende.flatMap((g) => gelaendeFlaeche(merged, g, infra.nachWelt, abbild) ?? []) });
    const url = URL.createObjectURL(new Blob([text], { type: "application/xml" })), a = document.createElement("a");
    a.href = url; a.download = `${name.replace(/\.ifc$/i, "")}.xml`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let s = 0;
  return (
    <section data-testid="infrastruktur" className="mt-3 space-y-2 rounded border border-border bg-card p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold">{t("Trassen und Gelände aus dem IFC")}</h2>
        <span className="text-muted-foreground">{t("Achsen")}: {infra.achsen.length} · {t("Gelände")}: {infra.gelaende.length}</span>
        {infra.achsen.length > 1 ? <select aria-label={t("Achse")} value={nr} onChange={(e) => setNr(Number(e.target.value))} className="rounded border border-input bg-background px-1 py-0.5">{infra.achsen.map((a, i) => <option key={i} value={i}>{a.name}</option>)}</select> : null}
        <button type="button" data-testid="infra-landxml" onClick={speichern} className="rounded border border-input bg-background px-2 py-1 hover:bg-muted">{t("Als LandXML speichern")}</button>
      </div>
      {achse && d ? (
        <>
          <p>{achse.name}: {t("Länge")} {zahl(d.befund.laenge)} m · {t("kleinster Radius")} {d.befund.minRadius === null ? "—" : `${zahl(d.befund.minRadius)} m`} · {t("größte Längsneigung")} {d.befund.maxNeigung === null ? "—" : `${zahl(d.befund.maxNeigung)} %`}</p>
          {d.befund.hinweise.map((h, i) => <p key={i} className="text-warnung">{hinweis(h)}</p>)}
          <div className="grid gap-3 md:grid-cols-2">
            <Linie punkte={d.punkte.map((p) => [p.x, p.y])} b={400} h={200} name={t("Lageplan der Achse")} />
            {achse.hoehe.length ? <Linie punkte={d.punkte.filter((p) => p.h !== null).map((p) => [p.s, Number(p.h)])} b={400} h={200} ue name={t("Gradiente, überhöht")} /> : null}
          </div>
          <div className="max-h-60 overflow-auto"><table className="w-full"><thead><tr className="text-left text-muted-foreground"><th>{t("Station")} (m)</th><th>{t("Element")}</th><th className="text-right">{t("Länge")} (m)</th><th className="text-right">{t("Radius Anfang → Ende (m)")}</th></tr></thead>
            <tbody>{achse.lage.map((e, i) => { const von = s; s += e.laenge; const r = (/** @type {number} */ v) => (v ? `${zahl(Math.abs(v))} ${v > 0 ? t("links") : t("rechts")}` : "∞");
              return <tr key={i}><td className="tabular-nums">{zahl(von)}</td><td>{TYP_TEXT[e.typ] ? t(TYP_TEXT[e.typ]) : e.typ}</td><td className="text-right tabular-nums">{zahl(e.laenge)}</td><td className="text-right tabular-nums">{e.r0 === e.r1 ? r(e.r0) : `${r(e.r0)} → ${r(e.r1)}`}</td></tr>; })}</tbody></table></div>
        </>
      ) : null}
      <p className="text-muted-foreground">{t("Stationen ab Achsanfang 0. Nur Ansicht und Weitergabe: BIT-Atelier entwirft keine Trassen.")}{georef?.art === "mapconversion" ? "" : ` ${t("Das IFC trägt keine Landeskoordinaten; die LandXML enthält Modellkoordinaten.")}`}</p>
    </section>
  );
}
