// useKostenBrille.js — the cost lens of the BIM studio's 3D view as one hook (user 23.12.2026): loads the amounts from the cost source
// (@core/lib/kostenQuelle.js → document chain), spreads them over the elements of the model as the studio shows it, passes them on
// to the mesh keys of the scene and prepares the look (colour, text on the surface) and the legend. The lens stores nothing in the
// model; the switches (scale, numbers, per m², gross/net, escalation) are a setting of the browser — everything can be toggled
// (principle G3 of the user's wishes, 23.12.2026).
//
// The legend always adds up to the total of the cost estimate:
//   Σ classes shown + "ausgeblendet / nicht gezeichnet" + Σ "nicht zuordenbar" = total.
// "Nicht gezeichnet" is the amount on elements without a visible mesh (layer off, earthworks, workshop walls outside the 3D view).
//
// In:  aktiv (lens chosen), project id, the plan model (hull walls and slabs, createBuildingModel). Out: useKostenBrille() → state
//      for the legend, scene data for @designer/lib/kostenBrille3d.js, the entry of one mesh key (inspector). Euros, m².

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { classifiedElements } from "@core/lib/bimClassification";
import { aufKostenQuelle, hatKostenQuelle, kostenQuelle } from "@core/lib/kostenQuelle";
import { aufBimModelAenderung, bimModelLesen } from "@core/lib/useBimModelSync";
import { useWerkstattZonen } from "@core/lib/werkstattAbleitung";
import { KOSTEN_OHNE, KOSTEN_ZAHLEN, STANDARD_KOSTEN_SKALA, kostenFarbe, kostenGrenzen, kostenSkala, kostenTeile, stufenFarben } from "@core/lib/plan/kostenDarstellung.js";
import { kostenAufNetze } from "./kostenBrille.js";

/**
 * @typedef {object} KostenOptionen the switches of the lens
 * @property {'gruen'|'ampel'|'kostengruppe'} skala colour scale
 * @property {boolean} zahlen amount written on the surface
 * @property {'leuchtend'|'flaeche'} stil how the amount is written (KOSTEN_ZAHLEN.stile)
 * @property {'betrag'|'je_m2'} modus colour and text by the element's amount, or by its amount per m²
 * @property {boolean} brutto with VAT
 * @property {boolean|null} steigerung with the escalation until execution; null = as the project counts it in
 */

/** Storage key of the switches. */
const SPEICHER = "bit.kostenBrille";
/** @type {KostenOptionen} default: gross (principle "alles brutto"), amounts on the surface, escalation as the project. */
export const KOSTEN_OPTIONEN_STANDARD = Object.freeze({ skala: STANDARD_KOSTEN_SKALA, zahlen: true, stil: /** @type {'leuchtend'} */ (KOSTEN_ZAHLEN.standard), modus: "betrag", brutto: true, steigerung: null });

/**
 * The switches as stored, in normal form (unknown values fall back to the default).
 * @param {any} roh parsed storage value
 * @returns {KostenOptionen}
 */
export function kostenOptionen(roh) {
  const r = roh && typeof roh === "object" ? roh : {};
  return {
    skala: kostenSkala(r.skala).id,
    zahlen: r.zahlen !== false,
    stil: r.stil in KOSTEN_ZAHLEN.stile ? r.stil : KOSTEN_OPTIONEN_STANDARD.stil,
    modus: r.modus === "je_m2" ? "je_m2" : "betrag",
    brutto: r.brutto !== false,
    steigerung: r.steigerung === true || r.steigerung === false ? r.steigerung : null,
  };
}

/**
 * @typedef {object} LegendeZeile
 * @property {string} schluessel @property {string|null} farbe "#rrggbb", null = no swatch
 * @property {number|null} von @property {number|null} bis class limits (euros, or euros per m²), null = open / not a class row
 * @property {string|null} label German text (i18n key), null = the limits are the text
 * @property {number} anzahl elements in the row @property {number} betrag their amounts, euros
 */

/**
 * Look and legend from the amounts per mesh key. Pure.
 * @param {ReturnType<typeof kostenAufNetze>} netz amounts per mesh key
 * @param {KostenOptionen} o
 * @param {string[]|null} gesehen mesh keys the scene showed in its last pass; null = not drawn yet (all count as shown)
 * @returns {{grenzen: number[], netze: Map<string, {farbe: string, betrag: number, zahl: string, einheit: string}>, zeilen: LegendeZeile[], gezeigt: number}}
 *   netze: look per mesh key; zeilen: class rows of the elements shown (plus "ohne Fläche" in per-m² mode); gezeigt: Σ of the rows, euros
 */
export function kostenBild(netz, o, gesehen) {
  const jeM2 = o.modus === "je_m2";
  const da = gesehen ? new Set(gesehen) : null;
  const alle = [...netz.netze.values()].map((n) => ({ ...n, wert: jeM2 ? n.je_m2 : n.betrag }));
  const mitWert = alle.filter((e) => e.wert !== null && Number.isFinite(e.wert) && e.wert > 0 && e.betrag > 0);
  const grenzen = kostenGrenzen(mitWert.map((e) => /** @type {number} */ (e.wert)));
  const skala = kostenSkala(o.skala);
  /** @type {Map<string, {farbe: string, betrag: number, zahl: string, einheit: string}>} */
  const netze = new Map();
  /** @type {Map<string, LegendeZeile>} */
  const zeilen = new Map();
  if (skala.gruppen) for (const [g, e] of Object.entries(skala.gruppen)) zeilen.set(g, { schluessel: g, farbe: e.hex, von: null, bis: null, label: e.label, anzahl: 0, betrag: 0 });
  else stufenFarben(skala.id, grenzen.length + 1).forEach((farbe, i) => zeilen.set(`stufe-${i}`, { schluessel: `stufe-${i}`, farbe, von: i === 0 ? null : grenzen[i - 1], bis: i === grenzen.length ? null : grenzen[i], label: null, anzahl: 0, betrag: 0 }));
  let gezeigt = 0;
  for (const e of mitWert) {
    const f = kostenFarbe(skala.id, { betrag: e.wert, kg: e.kg }, grenzen);
    netze.set(e.schluessel, { farbe: f.farbe, betrag: e.betrag, ...kostenTeile(e.wert, { jeM2 }) });
    if (da && !da.has(e.schluessel)) continue;
    const z = zeilen.get(f.gruppe ?? `stufe-${f.stufe}`);
    if (z) { z.anzahl += 1; z.betrag += e.betrag; gezeigt += e.betrag; }
  }
  const liste = [...zeilen.values()].filter((z) => !skala.gruppen || z.anzahl > 0);
  // per m²: pieces (windows, doors, columns) have no area — they stay grey and are listed with their amount
  const ohneFlaeche = alle.filter((e) => e.betrag > 0 && !netze.has(e.schluessel) && (!da || da.has(e.schluessel)));
  if (ohneFlaeche.length) {
    const b = ohneFlaeche.reduce((s, e) => s + e.betrag, 0);
    liste.push({ schluessel: "ohne-flaeche", farbe: KOSTEN_OHNE.hex, von: null, bis: null, label: "Stückweise, ohne Fläche", anzahl: ohneFlaeche.length, betrag: b });
    gezeigt += b;
  }
  const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  return { grenzen, netze, zeilen: liste.map((z) => ({ ...z, betrag: r2(z.betrag) })), gezeigt: r2(gezeigt) };
}

/**
 * The cost lens of the 3D view.
 * @param {object} e
 * @param {boolean} e.aktiv the lens is chosen (nothing is loaded before)
 * @param {string|null} e.projektId
 * @param {{walls?: any[], slabs?: any[]}|null|undefined} e.modell plan model of the studio (createBuildingModel)
 * @returns {{
 *   zustand: 'aus'|'ohne_quelle'|'ohne_projekt'|'laedt'|'fehler'|'leer'|'bereit', fehler: string|null,
 *   optionen: KostenOptionen, setzen: (teil: Partial<KostenOptionen>) => void, neuLaden: () => void,
 *   verteilung: any|null, zeilen: LegendeZeile[], grenzen: number[], nichtGezeichnet: number,
 *   szene: import("./kostenBrille3d.js").KostenSzene|null, eintrag: (schluessel: string|null) => import("./kostenBrille.js").NetzKosten|null,
 *   modellNeuer: boolean,
 * }} verteilung = KostenVerteilung of the cost source (sums, "nicht zuordenbar", escalation); nichtGezeichnet in euros; modellNeuer = the
 *   model differs from the state the BoQ was last checked against (modellNeuerAlsLv)
 */
export function useKostenBrille({ aktiv, projektId, modell }) {
  const [optionen, setOptionen] = useState(() => {
    try { return kostenOptionen(JSON.parse(window.localStorage.getItem(SPEICHER) || "null")); } catch { return kostenOptionen(null); }
  });
  const setzen = useCallback((/** @type {Partial<KostenOptionen>} */ teil) => setOptionen((alt) => {
    const neu = kostenOptionen({ ...alt, ...teil });
    try { window.localStorage.setItem(SPEICHER, JSON.stringify(neu)); } catch { /* storage blocked: keep in memory */ }
    return neu;
  }), []);

  const [stand, setStand] = useState(/** @type {{projektId: string|null, quelle: any, geladen: any, datensatz: any, fehler: string|null}} */ (
    { projektId: null, quelle: null, geladen: null, datensatz: null, fehler: null }));
  const [lauf, setLauf] = useState(0);
  const neuLaden = useCallback(() => setLauf((n) => n + 1), []);
  // the app root registers the source shortly after start: the lens follows the registration instead of reading it once
  const quelleDa = useSyncExternalStore(aufKostenQuelle, hatKostenQuelle);
  const laeuft = aktiv && Boolean(projektId) && quelleDa;

  useEffect(() => {
    if (!laeuft || !projektId) return undefined;
    let abgebrochen = false;
    (async () => {
      const quelle = await kostenQuelle();
      if (!quelle) throw new Error("Kostenquelle nicht geladen");
      const [geladen, datensatz] = await Promise.all([quelle.laden(projektId), bimModelLesen(projektId)]);
      if (!abgebrochen) setStand({ projektId, quelle, geladen, datensatz, fehler: null });
    })().catch((err) => { if (!abgebrochen) setStand({ projektId, quelle: null, geladen: null, datensatz: null, fehler: err instanceof Error ? err.message : String(err) }); });
    return () => { abgebrochen = true; };
  }, [laeuft, projektId, lauf]);

  // the model changed (saved patch or a draft of the page): read the record again — the amounts stay, their split follows
  useEffect(() => {
    if (!laeuft || !projektId) return undefined;
    return aufBimModelAenderung((pid) => {
      if (pid !== projektId) return;
      bimModelLesen(projektId).then((d) => setStand((alt) => (alt.projektId === projektId && alt.geladen ? { ...alt, datensatz: d } : alt)), () => { /* the next change reads again */ });
    });
  }, [laeuft, projektId]);

  // back in the window: the BoQ may have changed in another tab
  useEffect(() => {
    if (!laeuft) return undefined;
    const zurueck = () => { if (document.visibilityState === "visible") neuLaden(); };
    document.addEventListener("visibilitychange", zurueck);
    return () => document.removeEventListener("visibilitychange", zurueck);
  }, [laeuft, neuLaden]);

  const { zonen } = useWerkstattZonen(laeuft ? projektId : null);
  const da = laeuft && stand.projektId === projektId && Boolean(stand.geladen);
  const bauteile = useMemo(() => (da ? classifiedElements(stand.datensatz, stand.geladen.gebaeude, { werkstattZonen: zonen }) : []), [da, stand, zonen]);
  const verteilung = useMemo(() => (da ? stand.quelle.rechnen(stand.geladen, { bauteile, brutto: optionen.brutto, mitSteigerung: optionen.steigerung }) : null),
    [da, stand, bauteile, optionen.brutto, optionen.steigerung]);
  const waende = modell?.walls, decken = modell?.slabs;
  const netz = useMemo(() => (verteilung ? kostenAufNetze(verteilung.bauteile, { waende, decken },
    new Map(bauteile.map((/** @type {any} */ b) => [String(b.id), Number(b.mengen?.area) || 0]))) : null), [verteilung, bauteile, waende, decken]);

  const [gesehen, setGesehen] = useState(/** @type {string[]|null} */ (null));
  const onGesehen = useCallback((/** @type {string[]} */ liste) => setGesehen((alt) => (alt && alt.join("\n") === liste.join("\n") ? alt : liste)), []);
  const bild = useMemo(() => (netz ? kostenBild(netz, optionen, gesehen) : null), [netz, optionen, gesehen]);
  const bereit = Boolean(verteilung && !verteilung.leer && bild);

  // the scene data only change with the look, not with what the scene reports back (else every pass would start the next)
  const netzeBild = bild?.netze;
  const netzeSignatur = useMemo(() => (netzeBild ? [...netzeBild].map(([k, v]) => `${k}=${v.farbe}|${v.zahl}|${v.einheit}`).join(";") : ""), [netzeBild]);
  /** @type {import("./kostenBrille3d.js").KostenSzene|null} */
  const szene = useMemo(() => (bereit && netzeBild ? {
    netze: netzeBild, ohne: { farbe: KOSTEN_OHNE.hex, deckkraft: KOSTEN_OHNE.deckkraft }, zahlen: optionen.zahlen, stil: KOSTEN_ZAHLEN.stile[optionen.stil], onGesehen,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- netzeSignatur stands for netzeBild (same look = same scene data)
  } : null), [bereit, netzeSignatur, optionen.zahlen, optionen.stil, onGesehen]);

  const eintrag = useCallback((/** @type {string|null} */ schluessel) => (schluessel && netz ? netz.netze.get(schluessel) || null : null), [netz]);
  // The amounts are those of the BoQ: when the model was changed after the BoQ was last checked against it, the legend says so.
  // The comparison (@core/lib/modellAbgleich) is loaded only while the lens shows amounts — it is not on the studio's start path
  // (tests/e2e/bauteilkern-107-09.spec.js watches what the studio loads without being asked).
  const [modellNeuer, setModellNeuer] = useState(false);
  useEffect(() => {
    if (!da) { setModellNeuer(false); return undefined; }
    let abgebrochen = false;
    const projekt = /** @type {any} */ (stand.geladen)?.daten?.projekt, datensatz = stand.datensatz;
    import("@core/lib/modellAbgleich").then(
      (m) => { if (!abgebrochen) setModellNeuer(m.modellNeuerAlsLv(projekt, datensatz)); },
      // without the comparison the legend cannot warn: say so in the console instead of pretending the model is unchanged
      (err) => { if (!abgebrochen) { setModellNeuer(false); console.warn("Kosten-Brille: Abgleich von Modell und LV nicht geladen", err); } },
    );
    return () => { abgebrochen = true; };
  }, [da, stand]);

  /** @type {'aus'|'ohne_quelle'|'ohne_projekt'|'laedt'|'fehler'|'leer'|'bereit'} */
  const zustand = !aktiv ? "aus" : !quelleDa ? "ohne_quelle" : !projektId ? "ohne_projekt"
    : stand.projektId === projektId && stand.fehler ? "fehler" : !da ? "laedt" : verteilung?.leer ? "leer" : "bereit";
  return {
    zustand, fehler: zustand === "fehler" ? stand.fehler : null, optionen, setzen, neuLaden,
    verteilung: da ? verteilung : null, zeilen: bereit && bild ? bild.zeilen : [], grenzen: bild?.grenzen ?? [],
    // the rest of the elements' sum: on elements without a mesh, or on meshes the scene did not show
    nichtGezeichnet: bereit && bild && verteilung ? Math.round((verteilung.summe.bauteile - bild.gezeigt) * 100) / 100 : 0,
    szene, eintrag, modellNeuer,
  };
}
