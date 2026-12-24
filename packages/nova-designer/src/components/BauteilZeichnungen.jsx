// Komplex-Designer tab "Bauteilzeichnungen" (15.12.2026): dimensioned sheets with price, like the sheets of a savings plan. One sheet per
// component: carport, built-in cupboard / shelf, stove (tiled stove or wood stove) with the safety package against bathroom extract
// fans, fence with gate along a boundary. Each sheet shows isometry, plan and elevation with dimension chains, a short spec text and
// the net and gross price; it updates live while the parameters change and goes out as a vector PDF (A4 / A3) — download, or filed
// in the project's documents (folder 04_Zeichnungen / Aktuell, the same place as the plan PDFs of the BIM studio).
//
// 22.12.2026 (office library): templates of the office (ObjektVorlage) stand beside the base stock and bring their price; "Als LV-Position
// anlegen" writes the main item into the project's LV and links the sheet to it.
//
// In:  complexData (moeblierung, moebel_eigene, site_parcel — read only), the project's LV positions (price of the main item), the
//      rooms of the building programme (bath / WC → extract fans likely). Writes ONLY the model field `bauteilblatt_layer`
//      ({blaetter: Blatt[], aktiv, format}) via useFachlayer (KD-17: one field per tab).
// Out: the panel. Model and drawing: @core/lib/bauteil/bauteilZeichnung.js and bauteilBlatt.js; PDF: ../lib/bauteilBlattPdf.js.
//      data-testids bauteil-panel, bauteil-neu-<art>, bauteil-liste, bauteil-blatt, bauteil-preis, bauteil-vorlage, bauteil-lv-anlegen, bauteil-pdf, bauteil-ablegen.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useI18n, englischErgaenzen } from "@core/lib/i18n";
import { EN as EN_PLAN_2030_D } from "@core/lib/i18nTeile/plan-2030-d.js"; // lazy part
import { EN as EN_BIBLIOTHEK } from "@core/lib/i18nTeile/bibliothek-1223.js"; // lazy part
import { useProject } from "@core/lib/ProjectContext";
import { useBuildingProgram } from "@core/lib/useBuildingProgram";
import { bitApi } from "@core/api/bitApi";
import { dokumentAblegen } from "@core/lib/ablage";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import { objektVorlagen } from "@core/lib/bauteil/objektVorlagen";
import {
  BAUTEIL_ARTEN, ART_TITEL, neuesBlatt, variantenKopie, mitLvPosition, blattAusVorlage, schrankAusMoebel, schraenkeAusMoebel, grenzenAusParzelle,
  badluefterAusRaeumen, wirksameParameter, wirksameSaetze, vorlagenHinweis, lvPositionAusBlatt, carportBreiteStandard, euroText, massText,
} from "@core/lib/bauteil/bauteilZeichnung";
import { blattLayout, vergleichLayout } from "@core/lib/bauteil/bauteilBlatt";
import { useFachlayer } from "@designer/lib/useFachlayer";
import { alleKatalogTypen } from "@designer/lib/moebel";
import { pdfDataUrl } from "@designer/lib/planAblage";
import StaenderKarte from "./StaenderKarte";

englischErgaenzen(EN_PLAN_2030_D);
englischErgaenzen(EN_BIBLIOTHEK);

/** Stable empty layer for useFachlayer. */
const LEER = Object.freeze({ blaetter: [] });
const feldCls = "h-8 w-full rounded border border-input bg-background px-2 text-sm text-foreground";

/** Parameter fields per type: [key, label, kind, unit?, step?, only for stove variant?]. kind: zahl | ganz | text | ja | wahl:<a|b|c>. */
const FELDER = /** @type {Record<string, Array<[string, string, string, string?, number?, string?]>>} */ ({
  carport: [
    ["stellplaetze", "Stellplätze", "wahl:1|2|3"], ["breite", "Breite", "zahl", "m", 0.05], ["tiefe", "Tiefe", "zahl", "m", 0.05],
    ["hoehe", "Höhe", "zahl", "m", 0.05], ["grenze_seite", "Grundstücksgrenze", "wahl:vorn|hinten|links|rechts"],
    ["grenzabstand", "Abstand zur Grenze", "zahl", "m", 0.05], ["material", "Ausführung", "text"], ["figuren", "Autos als Maßstab", "ja"],
  ],
  schrank: [
    ["breite", "Breite", "zahl", "m", 0.01], ["tiefe", "Tiefe", "zahl", "m", 0.01], ["hoehe", "Höhe", "zahl", "m", 0.01],
    ["faecher", "Fächer / Türen", "ganz"], ["boeden", "Einlegeböden je Fach", "ganz"], ["offen", "Offenes Regal", "ja"],
    ["sockel", "Sockel", "zahl", "m", 0.01], ["wand", "Wand dahinter zeichnen", "ja"], ["material", "Ausführung", "text"],
  ],
  ofen: [
    ["variante", "Art", "wahl:kachelofen|kaminofen"], ["breite", "Breite", "zahl", "m", 0.01], ["tiefe", "Tiefe", "zahl", "m", 0.01],
    ["hoehe", "Höhe", "zahl", "m", 0.01], ["rohr", "Rauchrohr über dem Ofen", "zahl", "m", 0.05, "kaminofen"],
    ["wand_abstand", "Abstand zur Wand", "zahl", "m", 0.01], ["glasplatte", "Glas-Bodenplatte", "ja", undefined, undefined, "kaminofen"],
    ["raumhoehe", "Raumhöhe", "zahl", "m", 0.01], ["schornstein", "Schornstein", "wahl:neu|vorhanden"],
    ["schornstein_laenge", "Schornsteinlänge", "zahl", "m", 0.1], ["badluefter", "Abluftventilatoren in Bad/WC", "ja"],
    ["sicherheit", "Unterdruckwächter mit Sensor", "wahl:auto|ja|nein"],
  ],
  zaun: [
    ["laenge", "Länge", "zahl", "m", 0.1], ["hoehe", "Höhe", "zahl", "m", 0.05], ["feldbreite", "Feldbreite", "zahl", "m", 0.05],
    ["tor_breite", "Torbreite (0 = ohne)", "zahl", "m", 0.05], ["tor_bei", "Tor ab Anfang", "zahl", "m", 0.05], ["material", "Ausführung", "text"],
  ],
});

/** Unit rates per type: [key, label, unit]. */
const SAETZE = /** @type {Record<string, Array<[string, string, string]>>} */ ({
  carport: [["dach_m2", "Dach", "€/m²"], ["pfosten_st", "Pfosten mit Fundament", "€/St"]],
  schrank: [["front_m2", "Schrank je m² Front", "€/m²"], ["offen_m2", "Regal je m² Ansicht", "€/m²"], ["boden_st", "Einlegeboden", "€/St"]],
  ofen: [["ofen_st", "Ofen", "€/St"], ["sicherheit_psch", "Sicherheitspaket", "€ psch"], ["schornstein_m", "Schornstein", "€/m"], ["glasplatte_st", "Glasplatte", "€/St"]],
  zaun: [["zaun_m", "Zaun", "€/m"], ["tor_st", "Tor", "€/St"]],
});

/** German option labels of the select fields (translated through t()). */
const WAHL_TEXT = /** @type {Record<string, string>} */ ({
  vorn: "vorn (Straße)", hinten: "hinten", links: "links", rechts: "rechts", kachelofen: "Kachelofen", kaminofen: "Kaminofen",
  neu: "neu", vorhanden: "vorhanden", auto: "automatisch (bei Badlüftern)", ja: "ja", nein: "nein",
});

/**
 * The sheet as SVG — draws the paper primitives of blattLayout (millimetres) exactly as the PDF does. Paper is always white
 * (a print preview, also in dark mode).
 * @param {{layout: {breite: number, hoehe: number, prims: any[]}}} props single sheet (blattLayout) or A/B sheet (vergleichLayout)
 */
function BlattSvg({ layout }) {
  const tinte = "#111";
  return (
    <svg viewBox={`0 0 ${layout.breite} ${layout.hoehe}`} className="w-full rounded border border-border shadow-sm" style={{ background: "#fff", color: tinte }}
      data-testid="bauteil-blatt" fontFamily="Helvetica, Arial, sans-serif">
      {layout.prims.map((p, i) => {
        const dash = p.t !== "text" && Array.isArray(p.strich) ? p.strich.join(" ") : undefined;
        if (p.t === "poly") {
          const pts = p.pts.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(" ");
          const fill = p.ton != null ? `rgb(${Array(3).fill(Math.round(255 * (1 - p.ton))).join(",")})` : p.papier ? "#fff" : "none";
          return <polygon key={i} points={pts} fill={fill} stroke={tinte} strokeWidth={/** @type {number} */ (p.breite)} strokeDasharray={dash} strokeLinejoin="round" />;
        }
        if (p.t === "linie") return <line key={i} x1={p.a[0]} y1={p.a[1]} x2={p.b[0]} y2={p.b[1]} stroke={tinte} strokeWidth={/** @type {number} */ (p.breite)} strokeDasharray={dash} />;
        const g = p.groesse || 2.5;
        const anker = p.anker || "start";
        const breite = p.text.length * g * 0.55;
        const x0 = anker === "middle" ? p.p[0] - breite / 2 : anker === "end" ? p.p[0] - breite : p.p[0];
        return (
          <g key={i} transform={p.winkel ? `rotate(${p.winkel} ${p.p[0]} ${p.p[1]})` : undefined}>
            {p.papier && !p.winkel ? <rect x={x0 - 0.6} y={p.p[1] - g * 0.84} width={breite + 1.2} height={g * 1.12} fill="#fff" /> : null}
            <text x={p.p[0]} y={p.p[1]} fontSize={g} textAnchor={anker} fontWeight={p.fett ? 700 : 400}
              fill={p.warn ? "#b3261e" : p.grau ? "#555" : tinte}>{p.text}</text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * @param {{complexData?: any}} props complexData of the Komplex-Designer — furniture (moeblierung, moebel_eigene) and the parcel (site_parcel)
 */
export default function BauteilZeichnungen({ complexData = null }) {
  const { t } = useI18n();
  const { project } = useProject();
  const projectId = project?.id ?? null;
  const projektRef = useRef(projectId);
  projektRef.current = projectId;
  const [roh, setRoh] = useFachlayer(projectId, "bauteilblatt_layer", LEER);
  const { zones } = useBuildingProgram();
  const [lv, setLv] = useState(/** @type {any[]} */ ([]));
  const [meldung, setMeldung] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [vorlagen, setVorlagen] = useState(() => objektVorlagen([]).vorlagen);

  useEffect(() => {
    let weg = false;
    bitApi.entities.ObjektVorlage.list()
      .then((/** @type {any} */ l) => { if (!weg) setVorlagen(objektVorlagen((l || []).filter((/** @type {any} */ r) => r?.scope === "buero")).vorlagen); })
      .catch((/** @type {any} */ e) => { if (!weg) setMeldung(`${t("Bürovorlagen konnten nicht geladen werden")}: ${e?.message || e}`); });
    return () => { weg = true; };
  }, [t]);

  useEffect(() => {
    let weg = false;
    if (!projectId) { setLv([]); return undefined; }
    bitApi.entities.LVPosition.filter({ project_id: projectId })
      .then((/** @type {any} */ l) => { if (!weg) setLv(Array.isArray(l) ? l.slice().sort((a, b) => String(a.oz || "").localeCompare(String(b.oz || ""), "de", { numeric: true })) : []); })
      .catch((/** @type {any} */ e) => { if (!weg) { setLv([]); setMeldung(`${t("LV-Positionen konnten nicht geladen werden")}: ${e?.message || e}`); } });
    return () => { weg = true; };
  }, [projectId, t]);

  const blaetter = /** @type {import("@core/lib/bauteil/bauteilZeichnung").Blatt[]} */ (Array.isArray(roh?.blaetter) ? roh.blaetter : []);
  const aktiv = blaetter.find((b) => b.id === roh?.aktiv) || blaetter[0] || null;
  const format = roh?.format === "A3" ? "A3" : "A4";
  const badRaeume = useMemo(() => badluefterAusRaeumen(zones), [zones]);
  const schraenke = useMemo(() => schraenkeAusMoebel(complexData?.moeblierung, alleKatalogTypen(complexData?.moebel_eigene || []), complexData?.moebel_eigene || []),
    [complexData?.moeblierung, complexData?.moebel_eigene]);
  const grenzen = useMemo(() => grenzenAusParzelle(complexData?.site_parcel), [complexData?.site_parcel]);
  const datum = new Date().toLocaleDateString("de-DE");
  const layout = useMemo(() => (aktiv ? blattLayout(aktiv, { format, projekt: project?.name || "", datum, lvPositionen: lv }) : null),
    [aktiv, format, project?.name, datum, lv]);
  // 17.12.2026: the active sheet is A, the sheet named in vergleich_mit is B
  const partner = aktiv?.vergleich_mit ? blaetter.find((x) => x.id === aktiv.vergleich_mit && x.id !== aktiv.id) || null : null;
  const [zeigeVergleich, setZeigeVergleich] = useState(false);
  const vergleich = useMemo(() => (aktiv && partner ? vergleichLayout(aktiv, partner, { format, projekt: project?.name || "", datum, lvPositionen: lv }) : null),
    [aktiv, partner, format, project?.name, datum, lv]);
  const gezeigt = zeigeVergleich && vergleich ? vergleich : layout;

  const speichern = (/** @type {any} */ neu) => setRoh({ ...(roh || {}), ...neu });
  const blattSetzen = (/** @type {any} */ b) => speichern({ blaetter: blaetter.map((x) => (x.id === b.id ? b : x)) });
  const hinzu = (/** @type {any} */ b) => {
    // a new stove starts with the bathroom fans the room programme suggests (the architect unticks it if they have none)
    if (b.art === "ofen" && badRaeume > 0 && b.parameter.badluefter === undefined) b = { ...b, parameter: { ...b.parameter, badluefter: true } };
    speichern({ blaetter: [...blaetter, b], aktiv: b.id });
  };
  const loeschen = (/** @type {string} */ id) => { const rest = blaetter.filter((x) => x.id !== id); speichern({ blaetter: rest, aktiv: rest[0]?.id ?? null }); };
  // the copy becomes variant B of the original (A/B sheet), the copy is opened for editing
  const kopieren = (/** @type {any} */ b) => {
    const kopie = variantenKopie(b, { id: neuesBlatt(b.art).id, titel: `${b.titel} (${t("Variante")})` });
    speichern({ blaetter: [...blaetter.map((x) => (x.id === b.id ? { ...x, vergleich_mit: kopie.id } : x)), kopie], aktiv: kopie.id });
  };

  /** Sets one parameter; an empty number field goes back to the default. @param {string} key @param {any} wert */
  const param = (key, wert) => {
    if (!aktiv) return;
    /** @type {Record<string, any>} */
    let p = { ...aktiv.parameter };
    if (wert === "" || wert === undefined || (typeof wert === "number" && !Number.isFinite(wert))) delete p[key];
    else p[key] = wert;
    let saetze = aktiv.saetze || {};
    if (aktiv.art === "carport" && key === "stellplaetze") p.breite = carportBreiteStandard(Number(wert));
    if (aktiv.art === "ofen" && key === "variante") {
      // another stove type: its own default size and unit price; the safety / chimney choices stay
      p = { variante: wert, badluefter: p.badluefter, sicherheit: p.sicherheit, schornstein: p.schornstein, schornstein_laenge: p.schornstein_laenge };
      for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k];
      const { ofen_st: _weg, ...rest } = saetze;
      saetze = rest;
    }
    if (aktiv.art === "zaun" && key === "laenge") delete p.grenze;
    blattSetzen({ ...aktiv, parameter: p, saetze });
  };
  const satz = (/** @type {string} */ key, /** @type {string} */ wert) => {
    if (!aktiv) return;
    const s = { ...(aktiv.saetze || {}) };
    const n = Number(String(wert).replace(",", "."));
    if (wert === "" || !Number.isFinite(n)) delete s[key]; else s[key] = n;
    blattSetzen({ ...aktiv, saetze: s });
  };

  /** The main item as a new LV position; the sheet is linked to it, so its price follows the LV from then on. */
  const lvAnlegen = async () => {
    if (!aktiv || !projectId || laeuft) return;
    // finding A-11: the answer may come after further typing or a project switch — only the link of THIS sheet is written, on the state of
    // then, and nothing at all into another project
    const pid = projectId, blattId = aktiv.id;
    setLaeuft(true); setMeldung("");
    try {
      const pos = await bitApi.entities.LVPosition.create({ ...lvPositionAusBlatt(aktiv, lv), project_id: pid });
      if (projektRef.current !== pid) return;
      setLv((l) => [...l, pos].sort((a, b) => String(a.oz || "").localeCompare(String(b.oz || ""), "de", { numeric: true })));
      setRoh((/** @type {any} */ alt) => mitLvPosition(alt, blattId, pos.id));
      setMeldung(`${t("LV-Position angelegt")}: ${pos.oz} ${pos.short_text}`);
    } catch (e) { if (projektRef.current === pid) setMeldung(`${t("LV-Position konnte nicht angelegt werden")}: ${/** @type {any} */ (e)?.message || e}`); } finally { setLaeuft(false); }
  };

  const pdfBauen = async () => {
    if (!aktiv || !gezeigt) return null;
    const { bauteilBlattPdf } = await import("../lib/bauteilBlattPdf.js");
    const ab = gezeigt === vergleich && partner;
    const titel = ab ? `${aktiv.titel} oder ${partner.titel}` : aktiv.titel;
    const bytes = await bauteilBlattPdf(gezeigt, { titel: `${titel} – ${ab ? "Vergleich A/B" : "Bauteilzeichnung"}`, betreff: ART_TITEL[aktiv.art] });
    const datei = (/** @type {string} */ x) => String(x).replace(/[^\w-]+/g, "_");
    const name = `${datei(project?.name || "Projekt")}_${ab ? "Vergleich" : "Bauteil"}_${datei(titel)}_${format}.pdf`;
    return { bytes, name };
  };
  const herunterladen = async () => {
    setLaeuft(true); setMeldung("");
    try {
      const r = await pdfBauen();
      if (!r) return;
      const url = URL.createObjectURL(new Blob([/** @type {any} */ (r.bytes)], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url; a.download = r.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMeldung(t("PDF erstellt."));
    } catch (e) { setMeldung(`${t("PDF konnte nicht erstellt werden")}: ${/** @type {any} */ (e)?.message || e}`); } finally { setLaeuft(false); }
  };
  const ablegen = async () => {
    if (!projectId) { setMeldung(t("Kein Projekt gewählt.")); return; }
    setLaeuft(true); setMeldung("");
    try {
      const r = await pdfBauen();
      if (!r) return;
      const erg = await dokumentAblegen({ projectId, name: r.name, typ: "Plan-PDF", daten: pdfDataUrl(r.bytes), notiz: `Bauteilzeichnung ${aktiv?.titel || ""}` });
      if (!erg.ok) throw new Error(erg.grund || "Ablage fehlgeschlagen");
      setMeldung(`${t("In der Projektablage abgelegt")}: ${(erg.pfad || []).join(" / ")} / ${r.name}`);
    } catch (e) { setMeldung(`${t("PDF konnte nicht abgelegt werden")}: ${/** @type {any} */ (e)?.message || e}`); } finally { setLaeuft(false); }
  };

  const p = aktiv ? wirksameParameter(aktiv) : {};
  const s = aktiv ? wirksameSaetze(aktiv) : {};
  const masseHinweis = aktiv ? vorlagenHinweis(aktiv, lv) : null;
  const zeile = (/** @type {string} */ label, /** @type {React.ReactNode} */ feld, /** @type {string} */ key) => (
    <label key={key} className="grid grid-cols-[1fr_8.5rem] items-center gap-2 text-xs text-muted-foreground">{label}{feld}</label>
  );

  return (
    <div className="space-y-3 p-2" data-testid="bauteil-panel">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{t("Neues Blatt")}:</span>
        {BAUTEIL_ARTEN.map((art) => (
          <Button key={art} size="sm" variant="outline" data-testid={`bauteil-neu-${art}`} onClick={() => hinzu(neuesBlatt(art))}>{t(ART_TITEL[art])}</Button>
        ))}
        <select className={`${feldCls} w-auto`} value="" aria-label={t("aus Vorlage")} data-testid="bauteil-vorlage"
          onChange={(e) => { const v = vorlagen.find((x) => x.schluessel === e.target.value); if (v) hinzu(blattAusVorlage(v)); }}>
          <option value="">{t("aus Vorlage …")}</option>
          {vorlagen.map((v) => <option key={v.schluessel} value={v.schluessel}>{v.herkunft === "buero" ? `${v.titel} (${t("Büro")})` : t(v.titel)}</option>)}
        </select>
        <select className={`${feldCls} w-auto`} value="" aria-label={t("Schrank aus der Möblierung")} data-testid="bauteil-moebel" disabled={!schraenke.length}
          onChange={(e) => { const m = e.target.value === "" ? null : schraenke[Number(e.target.value)]; if (m) hinzu(schrankAusMoebel(m)); }}>
          <option value="">{schraenke.length ? t("Schrank aus der Möblierung …") : t("keine Schränke in der Möblierung")}</option>
          {schraenke.map((m, i) => <option key={`${m.typ}|${m.b}|${m.t}`} value={i}>{`${m.name} ${massText(m.b)} × ${massText(m.t)}${m.anzahl ? ` (${m.anzahl}×)` : ""}`}</option>)}
        </select>
      </div>

      {!aktiv ? (
        <p className="rounded border border-dashed border-border p-6 text-sm text-muted-foreground">
          {t("Noch kein Bauteilblatt. Oben eine Art wählen – das Blatt zeigt Isometrie, Grundriss und Ansicht mit Maßketten und Preis.")}
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[22rem_1fr]">
          <div className="space-y-3">
            <ul className="space-y-1" data-testid="bauteil-liste">
              {blaetter.map((b) => (
                <li key={b.id}>
                  <button type="button" onClick={() => speichern({ aktiv: b.id })}
                    className={`w-full rounded border px-2 py-1 text-left text-sm ${b.id === aktiv.id ? "border-primary bg-accent text-foreground" : "border-border text-muted-foreground hover:bg-accent"}`}>
                    {b.titel} <span className="text-xs">· {t(ART_TITEL[b.art])}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="space-y-2 rounded border border-border p-2">
              {zeile(t("Titel"), <Input className="h-8" value={aktiv.titel} onChange={(e) => blattSetzen({ ...aktiv, titel: e.target.value })} />, "titel")}
              {FELDER[aktiv.art].filter((f) => !f[5] || f[5] === p.variante).map(([key, label, art, einheit, step]) => {
                const titel = `${t(label)}${einheit ? ` (${einheit})` : ""}`;
                if (art === "ja") return zeile(titel, <input type="checkbox" className="h-4 w-4 justify-self-start" checked={!!p[key]} onChange={(e) => param(key, e.target.checked)} />, key);
                if (art === "text") return zeile(titel, <Input className="h-8" value={p[key] ?? ""} onChange={(e) => param(key, e.target.value)} />, key);
                if (art.startsWith("wahl:")) {
                  const optionen = art.slice(5).split("|");
                  return zeile(titel, (
                    <select className={feldCls} value={String(p[key] ?? "")} onChange={(e) => param(key, /^\d+$/.test(e.target.value) ? Number(e.target.value) : e.target.value)}>
                      {optionen.map((o) => <option key={o} value={o}>{WAHL_TEXT[o] ? t(WAHL_TEXT[o]) : o}</option>)}
                    </select>), key);
                }
                const wert = p[key];
                return zeile(titel, (
                  <Input className="h-8" type="number" step={step ?? 1} min={0} value={wert == null ? "" : wert}
                    disabled={aktiv.art === "zaun" && key === "laenge" && !!p.grenze}
                    onChange={(e) => param(key, e.target.value === "" ? "" : art === "ganz" ? Math.round(Number(e.target.value)) : Number(e.target.value))} />), key);
              })}
              {aktiv.art === "zaun" ? zeile(t("Entlang Grenze"), (
                <select className={feldCls} value={p.grenze?.nr ?? ""} data-testid="bauteil-grenze" disabled={!grenzen.length}
                  onChange={(e) => {
                    const g = grenzen.find((x) => String(x.nr) === e.target.value);
                    blattSetzen({ ...aktiv, parameter: { ...aktiv.parameter, grenze: g ? { nr: g.nr, name: g.name, laenge: g.laenge } : undefined, ...(g ? { laenge: g.laenge } : {}) } });
                  }}>
                  <option value="">{grenzen.length ? t("frei (Länge eingeben)") : t("keine Parzelle gezeichnet")}</option>
                  {grenzen.map((g) => <option key={g.nr} value={g.nr}>{`${g.name} ${massText(g.laenge)} m`}</option>)}
                </select>), "grenze") : null}
              {aktiv.art === "ofen" ? (
                <p className="text-xs text-muted-foreground">
                  {badRaeume > 0
                    ? t("Raumprogramm: {{n}} Bad-/WC-Räume – Abluftventilatoren wahrscheinlich.").replace("{{n}}", String(badRaeume))
                    : t("Raumprogramm: keine Bad-/WC-Räume gefunden.")}
                </p>
              ) : null}
              <label className="block text-xs text-muted-foreground">{t("Notiz auf dem Blatt")}
                <textarea className="mt-1 w-full rounded border border-input bg-background p-2 text-sm text-foreground" rows={2} value={aktiv.notiz || ""}
                  onChange={(e) => blattSetzen({ ...aktiv, notiz: e.target.value })} />
              </label>
            </div>

            <div className="space-y-2 rounded border border-border p-2" data-testid="bauteil-preis">
              <p className="text-sm font-medium text-foreground">{t("Preis")}</p>
              {zeile(t("LV-Position (Hauptposten)"), (
                <select className={feldCls} value={aktiv.lv_id || ""} data-testid="bauteil-lv" onChange={(e) => blattSetzen({ ...aktiv, lv_id: e.target.value || null })}>
                  <option value="">{lv.length ? t("aus Einheitspreisen") : t("kein LV im Projekt")}</option>
                  {lv.map((x) => <option key={x.id} value={x.id}>{`${x.oz || ""} ${x.short_text || x.title || ""}`.trim().slice(0, 60)}</option>)}
                </select>), "lv")}
              {SAETZE[aktiv.art].map(([key, label, einheit]) => zeile(`${t(label)} (${einheit})`, (
                <Input className="h-8" type="number" step={10} min={0} value={aktiv.saetze?.[key] ?? ""} placeholder={String(s[key] ?? "")} onChange={(e) => satz(key, e.target.value)} />), key))}
              {layout ? (
                <div className="text-sm">
                  <div className="flex justify-between text-muted-foreground"><span>{t("netto")}</span><span>{euroText(layout.preis.netto)}</span></div>
                  <div className="flex justify-between font-semibold text-foreground"><span>{t("brutto (19 % USt)")}</span><span data-testid="bauteil-brutto">{euroText(layout.preis.brutto)}</span></div>
                  {layout.preis.quelle === "vorlage" ? <p className="text-xs text-muted-foreground" data-testid="bauteil-buero">{t("Preis aus der Bürovorlage")}</p> : null}
                  {masseHinweis ? <p className="text-xs text-warnung" data-testid="bauteil-masse-hinweis">{t(masseHinweis)}</p> : null}
                  {!layout.preis.lv ? <Button size="sm" variant="outline" className="mt-1" disabled={laeuft || !projectId} onClick={lvAnlegen} data-testid="bauteil-lv-anlegen">{t("Als LV-Position anlegen")}</Button> : null}
                  {layout.preis.fehlt_lv ? <p className="text-xs text-warnung">{t("Die verknüpfte LV-Position fehlt – Preis aus Einheitspreisen.")}</p> : null}
                </div>
              ) : null}
            </div>
            <div className="space-y-2 rounded border border-border p-2">
              {zeile(t("Vergleich A/B mit"), (
                <select className={feldCls} value={partner?.id || ""} data-testid="bauteil-vergleich"
                  onChange={(e) => { blattSetzen({ ...aktiv, vergleich_mit: e.target.value || null }); setZeigeVergleich(!!e.target.value); }}>
                  <option value="">{t("kein Vergleich")}</option>
                  {blaetter.filter((x) => x.id !== aktiv.id && x.art === aktiv.art).map((x) => <option key={x.id} value={x.id}>{x.titel}</option>)}
                </select>), "vergleich")}
              {vergleich ? (
                <p className="text-sm text-foreground" data-testid="bauteil-differenz">
                  {vergleich.differenz.netto >= 0 ? t("Ersparnis mit B") : t("Mehrkosten mit B")}: {euroText(Math.abs(vergleich.differenz.brutto))} {t("brutto")}
                </p>
              ) : null}
              {vergleich?.hinweise.map((h) => <p key={h} className="text-xs text-warnung" data-testid="bauteil-vergleich-hinweis">{t(h)}</p>)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => kopieren(aktiv)} data-testid="bauteil-kopieren">{t("Als Variante B kopieren")}</Button>
              <Button size="sm" variant="outline" onClick={() => loeschen(aktiv.id)}>{t("Blatt löschen")}</Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <select className={`${feldCls} w-auto`} value={format} aria-label={t("Format")} data-testid="bauteil-format" onChange={(e) => speichern({ format: e.target.value })}>
                <option value="A4">A4 quer</option>
                <option value="A3">A3 quer</option>
              </select>
              <Button size="sm" disabled={laeuft} onClick={herunterladen} data-testid="bauteil-pdf">{t("PDF herunterladen")}</Button>
              <Button size="sm" variant="outline" disabled={laeuft || !projectId} onClick={ablegen} data-testid="bauteil-ablegen">{t("In Projektablage legen")}</Button>
              {vergleich ? (
                <div className="flex gap-1" role="group" aria-label={t("Blattart")}>
                  <Button size="sm" variant={zeigeVergleich ? "outline" : "default"} onClick={() => setZeigeVergleich(false)} data-testid="bauteil-zeige-einzel">{t("Einzelblatt")}</Button>
                  <Button size="sm" variant={zeigeVergleich ? "default" : "outline"} onClick={() => setZeigeVergleich(true)} data-testid="bauteil-zeige-vergleich">{t("Vergleich A/B")}</Button>
                </div>
              ) : null}
              {layout && gezeigt === layout ? <span className="text-xs text-muted-foreground">{`${t("Grundriss und Ansicht")} M 1:${layout.massstab}`}</span> : null}
            </div>
            {meldung ? <p className="text-xs text-muted-foreground" role="status">{meldung}</p> : null}
            {gezeigt ? <BlattSvg layout={gezeigt} /> : null}
            {gezeigt === layout && layout?.hinweise.length ? (
              <ul className="space-y-1 text-xs">
                {layout.hinweise.map((h, i) => <li key={i} className={h.stufe === "warn" ? "text-warnung" : "text-muted-foreground"}>{t(h.text)}</li>)}
              </ul>
            ) : null}
          </div>
        </div>
      )}
      <StaenderKarte />
    </div>
  );
}
