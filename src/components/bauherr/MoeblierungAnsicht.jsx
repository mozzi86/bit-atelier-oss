// MoeblierungAnsicht — the client moves furniture in the released furnishing (W-1118-22).
//
// Shows the rooms of one storey as outlines with their furniture. A piece of furniture is picked by pressing it and moved by
// dragging — no tool to choose, no axis handles. It stays on the 5 cm grid, is pulled flush to a wall or to the side of a
// neighbouring piece it comes close to and can never leave its room. A button (or the key R) turns the picked piece by a
// quarter turn; the arrow keys move it by 10 cm. "Rückgängig" is always there. Nothing is written while the client tries
// things out: "Vorschlag senden" sends the changed places as ONE proposal to the office, which decides — the building model is
// never touched from here.
//
// Stage 2 (work plan 3.3):
//   - a small bar at the picked piece: turn, and the sizes of its catalogue family (swap / resize, no input field); the back
//     edge stays at the wall (bauherrMoeblierung.varianteWaehlen);
//   - while dragging, the piece's movement area appears (@core/lib/bewegungsflaeche.js, the same norm function as the office
//     plan, W-1118-11) and turns red on a collision; the piece itself turns red while its body overlaps another one;
//   - "Grundriss | 3D": the same editing inside the GLB of the BIM studio (Moeblierung3D, only when the office released the
//     building model with its file — one truth, no own renderer).
//
// All geometry and checks are the pure @core/lib/bauherrMoeblierung.js (no catalogue, no designer code in the portal bundle;
// the 3D part is loaded on demand). Works with a finger: pointer events with capture, `touch-action: none` on plan and 3D.
//
// In:  one projection row BauherrMoeblierung, the preview flag, the feedback callback; optionally the released BauherrModell row
//      and the URL callback for its file.
// Out: the view; side effect only through onRueckmeldung (art "moeblierung", proposal text).

import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@core/lib/i18n';
import { bewegungsflaecheBerechnen } from '@core/lib/bewegungsflaeche';
import { flaecheFehler, flaecheErfolg, flaecheKnopf, flaecheKnopfLeise, flaecheLeise, flaecheWarnung } from '@core/lib/portalFlaeche';
import {
  aenderungenAus, drehen, kollisionenVon, moebelBox, platzieren, stehtImRaum, ueberlappt, umrissLesen, varianteWaehlen, variantenLesen, vorschlagText,
} from '@core/lib/bauherrMoeblierung';

const Moeblierung3D = lazy(() => import('./Moeblierung3D'));

const knopf = `rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50 ${flaecheKnopf}`;
const knopfLeise = `rounded-md px-3 py-2 text-sm disabled:opacity-50 ${flaecheKnopfLeise}`;
/** Buttons of the bar at the piece: at least 40 px high, a finger hits them on a tablet. */
const leistenKnopf = `min-h-[40px] rounded-md px-3 py-1 text-sm disabled:opacity-50 ${flaecheKnopfLeise}`;
/** Free strip around the storey in the drawing (m). */
const RAND_M = 0.4;
/** Step of the arrow keys (m) — the office's keyboard step for furniture. */
const TASTEN_M = 0.1;

/** Size text "1,00 × 0,60 m" of a variant. @param {{b: number, t: number}} v */
const masse = (v) => `${v.b.toFixed(2).replace('.', ',')} × ${v.t.toFixed(2).replace('.', ',')} m`;

/**
 * @param {{ zeile: Record<string, any>, vorschau?: boolean,
 *   onRueckmeldung?: (eingabe: { art: string, bezug?: Record<string, any>|null, vorschlag?: string }) => Promise<void>,
 *   modell?: Record<string, any>|null, onDateiUrl?: (zeile: Record<string, any>) => Promise<string> }} props
 *   zeile: projection row (raeume, moebel, aenderbar); vorschau: office preview — everything can be tried, nothing is sent;
 *   modell: the released BauherrModell row with its file (enables "3D"); onDateiUrl: URL of that file
 * @returns {React.ReactElement|null}
 */
export default function MoeblierungAnsicht({ zeile, vorschau = false, onRueckmeldung, modell = null, onDateiUrl }) {
  const { t } = useI18n();
  const raeume = useMemo(() => (Array.isArray(zeile?.raeume) ? zeile.raeume : []).map((/** @type {any} */ r) => ({ ...r, punkte: umrissLesen(r.umriss) })).filter((/** @type {any} */ r) => r.punkte.length >= 3), [zeile]);
  const freigegeben = useMemo(() => (Array.isArray(zeile?.moebel) ? zeile.moebel : []), [zeile]);
  const geschosse = useMemo(() => [...new Set(raeume.map((/** @type {any} */ r) => String(r.geschoss || '')))], [raeume]);
  const [geschoss, setGeschoss] = useState(/** @type {string|null} */ (null));
  const [moebel, setMoebel] = useState(/** @type {any[]} */ (freigegeben));
  const [verlauf, setVerlauf] = useState(/** @type {any[][]} */ ([]));
  const [gewaehlt, setGewaehlt] = useState(/** @type {string|null} */ (null));
  const [zieht, setZieht] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meldung, setMeldung] = useState('');
  const [fehler, setFehler] = useState('');
  const [ansicht, setAnsicht] = useState(/** @type {'plan'|'3d'} */ ('plan'));
  const [url3d, setUrl3d] = useState('');
  const [leiste, setLeiste] = useState(/** @type {{left: number, top: number}|null} */ (null));
  const svgRef = useRef(/** @type {SVGSVGElement|null} */ (null));
  const leisteRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const planRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const zugRef = useRef(/** @type {{ key: string, dx: number, dy: number, vorher: any[] }|null} */ (null));
  // the current furniture for pointer callbacks that outlive a render (3D view)
  const moebelRef = useRef(moebel);
  moebelRef.current = moebel;

  const aktiv = geschoss ?? geschosse[0] ?? '';
  const sichtbar = raeume.filter((/** @type {any} */ r) => String(r.geschoss || '') === aktiv);
  const raumNach = useMemo(() => new Map(raeume.map((/** @type {any} */ r) => [r.schluessel, r])), [raeume]);
  const schluessel = (/** @type {any} */ m) => `${m.raum}\u0000${m.id}`;
  const aenderungen = useMemo(() => aenderungenAus(freigegeben, moebel), [freigegeben, moebel]);
  const mit3d = Boolean(modell?.datei && onDateiUrl);

  // drawing frame of the storey in metres
  const rahmen = useMemo(() => {
    const p = sichtbar.flatMap((/** @type {any} */ r) => r.punkte);
    if (!p.length) return null;
    const x0 = Math.min(...p.map((/** @type {any} */ q) => q.x)) - RAND_M, y0 = Math.min(...p.map((/** @type {any} */ q) => q.y)) - RAND_M;
    const x1 = Math.max(...p.map((/** @type {any} */ q) => q.x)) + RAND_M, y1 = Math.max(...p.map((/** @type {any} */ q) => q.y)) + RAND_M;
    return { x0, y0, b: x1 - x0, h: y1 - y0 };
  }, [sichtbar]);

  const gewaehltes = moebel.find((m) => schluessel(m) === gewaehlt) || null;

  // the bar sits just below the picked piece in the plan (screen position from the drawing's transform)
  useLayoutEffect(() => {
    const svg = svgRef.current, host = planRef.current;
    if (ansicht !== 'plan' || !gewaehltes || zieht || !svg || !host) { setLeiste(null); return undefined; }
    const setzen = () => {
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const k = moebelBox(gewaehltes);
      const unten = new window.DOMPoint((k.x0 + k.x1) / 2, k.y1).matrixTransform(ctm);
      const h = host.getBoundingClientRect();
      setLeiste({ left: Math.max(0, Math.min(h.width - 8, unten.x - h.left)), top: unten.y - h.top + 6 });
    };
    setzen();
    window.addEventListener('resize', setzen);
    return () => window.removeEventListener('resize', setzen);
  }, [ansicht, gewaehltes, zieht]);

  // the bar's width is known only once it is drawn: keep it inside the plan right after drawing (before paint)
  useLayoutEffect(() => {
    const el = leisteRef.current, breite = planRef.current?.clientWidth || 0;
    if (!el || !leiste) return;
    const halb = el.offsetWidth / 2;
    if (breite > 2 * halb) el.style.left = `${Math.min(Math.max(leiste.left, halb), breite - halb)}px`;
  }, [leiste]);

  // the GLB URL for "3D": asked once when the client switches, released (blob) when the view goes
  useEffect(() => () => { if (url3d.startsWith('blob:')) URL.revokeObjectURL(url3d); }, [url3d]);

  // ---- editing, shared by plan and 3D: plan points in metres ------------------------------------------------------------
  /** Replaces one piece. @param {any} neu */
  const setze = (neu) => setMoebel((alle) => alle.map((m) => (schluessel(m) === schluessel(neu) ? neu : m)));
  /** One undo step with the state before a change. @param {any[]} vorher */
  const merke = (vorher) => setVerlauf((v) => [...v.slice(-98), vorher]);
  /** The other pieces of the room of `m` — the neighbours it snaps to. @param {any} m @param {any[]} alle */
  const nachbarnVon = (m, alle) => alle.filter((n) => n.raum === m.raum && n.id !== m.id);

  /** @param {string|null} key @param {{x: number, y: number}|null} p */
  const ziehStart = (key, p) => {
    setGewaehlt(key);
    setMeldung(''); setFehler('');
    const m = key ? moebelRef.current.find((x) => schluessel(x) === key) : null;
    if (!m || !p) return;
    zugRef.current = { key: schluessel(m), dx: m.x - p.x, dy: m.y - p.y, vorher: moebelRef.current };
    setZieht(true);
  };
  /** @param {{x: number, y: number}} p */
  const ziehen = (p) => {
    const z = zugRef.current;
    if (!z) return;
    const alle = moebelRef.current;
    const m = alle.find((x) => schluessel(x) === z.key);
    const raum = m ? raumNach.get(m.raum) : null;
    if (!m || !raum) return;
    const neu = platzieren(m, p.x + z.dx, p.y + z.dy, raum.punkte, { nachbarn: nachbarnVon(m, alle) });
    if (neu !== m) { moebelRef.current = alle.map((x) => (schluessel(x) === z.key ? neu : x)); setze(neu); }
  };
  const ziehEnde = () => {
    const z = zugRef.current;
    zugRef.current = null;
    setZieht(false);
    // the whole drag is one undo step, and only when the piece really moved
    if (z && JSON.stringify(z.vorher) !== JSON.stringify(moebelRef.current)) merke(z.vorher);
  };
  // callbacks for the 3D view, current on every render
  const rueckruf = useRef({ onRunter: ziehStart, onZiehen: ziehen, onHoch: ziehEnde });
  rueckruf.current = { onRunter: ziehStart, onZiehen: ziehen, onHoch: ziehEnde };

  if (!raeume.length) return null;

  /** Pointer position in metres of the drawing. @param {{clientX: number, clientY: number}} e */
  const meter = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new window.DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  /** @param {React.PointerEvent} e @param {any} m */
  const runter = (e, m) => {
    ziehStart(schluessel(m), meter(e));
    /** @type {Element} */ (e.currentTarget).setPointerCapture?.(e.pointerId);
  };
  /** @param {React.PointerEvent} e */
  const bewegt = (e) => {
    const p = zugRef.current ? meter(e) : null;
    if (p) ziehen(p);
  };

  const dreheGewaehltes = () => {
    const raum = gewaehltes ? raumNach.get(gewaehltes.raum) : null;
    if (!gewaehltes || !raum) return;
    const neu = drehen(gewaehltes, raum.punkte);
    if (neu === gewaehltes) { setFehler(t('Gedreht passt das Möbel hier nicht in den Raum — erst verschieben.')); return; }
    setFehler('');
    merke(moebel); setze(neu);
  };
  /** @param {string} typ */
  const groesseWaehlen = (typ) => {
    const raum = gewaehltes ? raumNach.get(gewaehltes.raum) : null;
    if (!gewaehltes || !raum || typ === gewaehltes.typ) return;
    const neu = varianteWaehlen(gewaehltes, typ, raum.punkte);
    if (neu === gewaehltes) { setFehler(t('In dieser Größe passt das Möbel hier nicht in den Raum — erst verschieben.')); return; }
    setFehler('');
    merke(moebel); setze(neu);
  };
  /** @param {React.KeyboardEvent} e @param {any} m */
  const taste = (e, m) => {
    const raum = raumNach.get(m.raum);
    if (!raum) return;
    const schritt = { ArrowLeft: [-TASTEN_M, 0], ArrowRight: [TASTEN_M, 0], ArrowUp: [0, -TASTEN_M], ArrowDown: [0, TASTEN_M] }[e.key];
    if (schritt) {
      e.preventDefault();
      const neu = platzieren(m, m.x + schritt[0], m.y + schritt[1], raum.punkte, { fang_m: 0 });
      if (neu !== m) { merke(moebel); setze(neu); }
    } else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); setGewaehlt(schluessel(m)); const neu = drehen(m, raum.punkte); if (neu !== m) { merke(moebel); setze(neu); } }
  };
  const rueckgaengig = () => {
    const letzter = verlauf[verlauf.length - 1];
    if (!letzter) return;
    setVerlauf((v) => v.slice(0, -1));
    setMoebel(letzter);
  };
  const zuruecksetzen = () => { if (aenderungen.length) merke(moebel); setMoebel(freigegeben); setGewaehlt(null); };

  const zu3d = async () => {
    if (ansicht === '3d') { setAnsicht('plan'); return; }
    setFehler('');
    if (!url3d && modell && onDateiUrl) {
      setBusy(true);
      try { setUrl3d(await onDateiUrl(modell)); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); setBusy(false); return; }
      setBusy(false);
    }
    setAnsicht('3d');
  };

  const senden = async () => {
    setBusy(true); setFehler(''); setMeldung('');
    try {
      await onRueckmeldung?.({ art: 'moeblierung', bezug: zeile, vorschlag: vorschlagText(aenderungen) });
      setMeldung(t('Ihr Vorschlag ist beim Büro angekommen. Das Büro prüft ihn und meldet sich.'));
      setVerlauf([]);
    } catch (e) {
      setFehler(String(/** @type {any} */ (e)?.message || e));
    } finally {
      setBusy(false);
    }
  };

  // furniture of the storey shown; a piece overlapping another one of its room is marked (reported, not forbidden)
  const imGeschoss = moebel.filter((m) => sichtbar.some((/** @type {any} */ r) => r.schluessel === m.raum));
  const kollidiert = new Set(imGeschoss.filter((a) => imGeschoss.some((b) => a !== b && a.raum === b.raum && ueberlappt(a, b))).map(schluessel));
  const geaendert = new Set(aenderungen.map(([rk, id]) => `${rk}\u0000${id}`));
  const darfSenden = zeile.aenderbar === true && !vorschau;
  // the piece being dragged: red while it collides (W-1118-22 "färbt sich bei Kollision")
  const gezogen = zieht && gewaehltes ? gewaehltes : null;
  const gezogenKollidiert = gezogen ? kollisionenVon(gezogen, moebel).length > 0 : false;
  // its movement area while dragging (W-1118-11, the office's own norm function): every part drawn, red as soon as anything
  // collides — wall, another body, a side distance. Only a warning, the place is never refused (bewegungsflaeche.js header).
  const bewegung = gezogen ? bewegungsflaecheBerechnen(gezogen, raumNach.get(gezogen.raum)?.punkte || null, { moebel: nachbarnVon(gezogen, moebel) }) : null;
  const flaechen = bewegung ? bewegung.teile.map((punkte) => ({ punkte, kollision: bewegung.kollisionen.length > 0 })) : [];
  // label size in metres so it reads at every sheet size: 1.6 % of the longer side, at least 12 cm
  const schrift = rahmen ? Math.max(0.12, Math.max(rahmen.b, rahmen.h) * 0.016) : 0.15;
  const varianten = gewaehltes ? variantenLesen(gewaehltes.varianten) : [];
  /** Centre of the bar (px) kept so the whole bar stays inside the plan (its width as last drawn). @param {number} x */
  const leisteLinks = (x) => {
    const halb = (leisteRef.current?.offsetWidth || 0) / 2, breite = planRef.current?.clientWidth || 0;
    return breite > 2 * halb ? Math.min(Math.max(x, halb), breite - halb) : x;
  };
  const hoehe = Number(sichtbar.find((/** @type {any} */ r) => Number.isFinite(Number(r.hoehe)))?.hoehe) || 0;

  // the sizes of the family in ascending order (moebel.js MOEBEL_VARIANTEN): "−" and "+" step through them, the label names the
  // current one — four buttons at most, so the bar stays small at the piece and covers little of the plan
  const stufe = varianten.findIndex((v) => v.typ === gewaehltes?.typ);
  const jetzt = stufe >= 0 ? varianten[stufe] : null;
  const leistenInhalt = gewaehltes && (
    <>
      <button type="button" className={leistenKnopf} onClick={dreheGewaehltes} data-testid="bauherr-leiste-drehen" aria-label={t('Drehen')} title={t('Drehen')}>⟳ 90°</button>
      {varianten.length > 1 && jetzt && (
        <>
          <button type="button" className={leistenKnopf} disabled={stufe <= 0} onClick={() => groesseWaehlen(varianten[stufe - 1].typ)}
            data-testid="bauherr-leiste-kleiner" aria-label={t('Kleiner')} title={stufe > 0 ? `${varianten[stufe - 1].name} · ${masse(varianten[stufe - 1])}` : t('Kleiner')}>−</button>
          <span className="flex min-h-[40px] items-center whitespace-nowrap px-1 text-sm font-medium" data-testid="bauherr-leiste-groesse" data-typ={jetzt.typ}
            title={masse(jetzt)}>{jetzt.name}</span>
          <button type="button" className={leistenKnopf} disabled={stufe >= varianten.length - 1} onClick={() => groesseWaehlen(varianten[stufe + 1].typ)}
            data-testid="bauherr-leiste-groesser" aria-label={t('Größer')} title={stufe < varianten.length - 1 ? `${varianten[stufe + 1].name} · ${masse(varianten[stufe + 1])}` : t('Größer')}>+</button>
        </>
      )}
    </>
  );

  return (
    <div className="mt-2 space-y-2" data-testid="bauherr-moeblierung">
      <p className={`text-xs ${flaecheLeise}`}>
        {t('Möbel antippen und ziehen. Sie bleiben im Raum und rasten an Wand und Nachbarmöbeln ein. Gespeichert wird nichts — erst „Vorschlag senden“ schickt Ihre Fassung ans Büro.')}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {geschosse.length > 1 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('Geschoss')}>
            {geschosse.map((g) => (
              <button key={g} type="button" className={g === aktiv ? knopf : knopfLeise} aria-pressed={g === aktiv} data-testid="bauherr-moebel-geschoss"
                onClick={() => { setGeschoss(g); setGewaehlt(null); }}>{g || t('Geschoss')}</button>
            ))}
          </div>
        )}
        {mit3d && (
          <div className="ml-auto flex gap-1" role="group" aria-label={t('Ansicht')}>
            <button type="button" className={ansicht === 'plan' ? knopf : knopfLeise} aria-pressed={ansicht === 'plan'} onClick={() => setAnsicht('plan')}
              data-testid="bauherr-moebel-ansicht-plan">{t('Grundriss')}</button>
            <button type="button" className={ansicht === '3d' ? knopf : knopfLeise} aria-pressed={ansicht === '3d'} disabled={busy} onClick={zu3d}
              data-testid="bauherr-moebel-ansicht-3d">{t('3D')}</button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={knopfLeise} disabled={!gewaehltes} onClick={dreheGewaehltes} data-testid="bauherr-moebel-drehen">{t('Drehen')}</button>
        <button type="button" className={knopfLeise} disabled={!verlauf.length} onClick={rueckgaengig} data-testid="bauherr-moebel-undo">{t('Rückgängig')}</button>
        <button type="button" className={knopfLeise} disabled={!aenderungen.length} onClick={zuruecksetzen} data-testid="bauherr-moebel-zurueck">{t('Alles wie freigegeben')}</button>
      </div>
      {/* its own line with a fixed height: the plan below must not jump when a piece is picked (a jump under the finger moves the piece) */}
      <p className={`min-h-[1.25rem] truncate text-xs ${flaecheLeise}`} data-testid="bauherr-moebel-anzahl" data-anzahl={aenderungen.length}>
        {gewaehltes ? `${gewaehltes.name} · ` : ''}{aenderungen.length} {t('Möbel geändert')}
      </p>
      {ansicht === '3d' && url3d ? (
        <>
          {/* in 3D the bar stands above the view (a screen position inside WebGL would move with every turn of the camera) */}
          <div className="flex min-h-[44px] flex-wrap items-center gap-1" role="toolbar" aria-label={t('Möbel ändern')} data-testid="bauherr-moebel-leiste">
            {leistenInhalt || <span className={`text-xs ${flaecheLeise}`}>{t('Ein Möbel antippen, um es zu drehen oder seine Größe zu ändern.')}</span>}
          </div>
          <Suspense fallback={<p className={`text-sm ${flaecheLeise}`}>{t('Gebäudemodell wird geladen …')}</p>}>
            <Moeblierung3D url={url3d} rueckruf={rueckruf}
              rahmen={rahmen ? { x0: rahmen.x0, y0: rahmen.y0, x1: rahmen.x0 + rahmen.b, y1: rahmen.y0 + rahmen.h } : null}
              zustand={{ moebel: imGeschoss, hoehe, gewaehlt, kollidiert: gezogenKollidiert && gezogen ? new Set([...kollidiert, schluessel(gezogen)]) : kollidiert, flaechen }} />
          </Suspense>
        </>
      ) : rahmen && (
        <div ref={planRef} className="relative">
          <svg ref={svgRef} viewBox={`${rahmen.x0} ${rahmen.y0} ${rahmen.b} ${rahmen.h}`} role="group" aria-label={`${t('Möblierung')} ${aktiv}`}
            className="w-full max-h-[70vh] rounded-md border border-border bg-card" style={{ touchAction: 'none' }}
            onPointerMove={bewegt} onPointerUp={ziehEnde} onPointerCancel={ziehEnde} data-testid="bauherr-moebel-plan" data-zieht={zieht ? '1' : undefined}>
            {sichtbar.map((/** @type {any} */ r) => (
              <g key={r.schluessel}>
                <polygon points={r.punkte.map((/** @type {any} */ q) => `${q.x},${q.y}`).join(' ')} className="fill-muted stroke-foreground" strokeWidth={schrift * 0.25} strokeLinejoin="round"
                  onPointerDown={() => setGewaehlt(null)} data-raum={r.schluessel} />
                <text x={r.punkte.reduce((/** @type {number} */ s, /** @type {any} */ q) => s + q.x, 0) / r.punkte.length} y={Math.min(...r.punkte.map((/** @type {any} */ q) => q.y)) + schrift * 1.4}
                  textAnchor="middle" fontSize={schrift} className="fill-muted-foreground" style={{ pointerEvents: 'none' }}>{r.name}</text>
              </g>
            ))}
            {flaechen.map((f, i) => (
              <polygon key={`bf-${i}`} points={f.punkte.map((q) => `${q.x},${q.y}`).join(' ')} data-testid="bauherr-moebel-flaeche" data-kollision={f.kollision ? '1' : undefined}
                className={f.kollision ? 'fill-destructive/25 stroke-destructive' : 'fill-primary/15 stroke-primary'} strokeWidth={schrift * 0.12}
                strokeDasharray={`${schrift * 0.4} ${schrift * 0.3}`} style={{ pointerEvents: 'none' }} />
            ))}
            {imGeschoss.map((m) => {
              const k = moebelBox(m), key = schluessel(m), an = key === gewaehlt;
              const raum = raumNach.get(m.raum);
              const draussen = raum ? !stehtImRaum(m, raum.punkte) : false;
              const rot = gezogen && key === schluessel(gezogen) && gezogenKollidiert;
              return (
                <g key={key} tabIndex={0} role="button" aria-pressed={an}
                  aria-label={`${m.name}, ${t('Raum')} ${raum?.name || ''}${geaendert.has(key) ? `, ${t('geändert')}` : ''}`}
                  className="cursor-grab outline-none focus-visible:[&>rect]:stroke-ring" data-testid="bauherr-moebel" data-id={m.id} data-x={m.x} data-y={m.y} data-rot={m.rot}
                  data-typ={m.typ} data-geaendert={geaendert.has(key) ? '1' : undefined} data-kollision={rot ? '1' : undefined}
                  onPointerDown={(e) => runter(e, m)} onFocus={() => setGewaehlt(key)} onKeyDown={(e) => taste(e, m)}>
                  <rect x={k.x0} y={k.y0} width={k.x1 - k.x0} height={k.y1 - k.y0} rx={schrift * 0.3}
                    className={`${rot ? 'fill-destructive/30 stroke-destructive' : an ? 'fill-accent stroke-primary' : 'fill-card stroke-foreground'} ${!rot && (kollidiert.has(key) || draussen) ? 'stroke-warnung' : ''}`}
                    strokeWidth={schrift * (an ? 0.35 : 0.18)} strokeDasharray={geaendert.has(key) ? `${schrift * 0.6} ${schrift * 0.4}` : undefined} />
                  <text x={m.x} y={m.y + schrift * 0.35} textAnchor="middle" fontSize={schrift * 0.9} className="fill-foreground" style={{ pointerEvents: 'none', userSelect: 'none' }}>
                    {String(m.name).length * schrift * 0.5 <= k.x1 - k.x0 ? m.name : String(m.name).slice(0, 2)}
                  </text>
                </g>
              );
            })}
          </svg>
          {leiste && leistenInhalt && (
            <div role="toolbar" aria-label={t('Möbel ändern')} data-testid="bauherr-moebel-leiste"
              className="absolute z-10 flex -translate-x-1/2 flex-nowrap items-center gap-1 rounded-md border border-border bg-card p-1 shadow-md"
              ref={leisteRef} style={{ left: leisteLinks(leiste.left), top: leiste.top }}>
              {leistenInhalt}
            </div>
          )}
        </div>
      )}
      {kollidiert.size > 0 && <p role="status" className={`rounded-md ${flaecheWarnung} px-3 py-2 text-sm`}>{t('Einige Möbel überlappen sich. Sie können den Vorschlag trotzdem senden — das Büro sieht den Hinweis.')}</p>}
      {fehler && <p role="alert" className={`rounded-md ${flaecheFehler} px-3 py-2 text-sm`}>{fehler}</p>}
      {meldung && <p role="status" className={`rounded-md ${flaecheErfolg} px-3 py-2 text-sm`}>{meldung}</p>}
      {zeile.aenderbar === true ? (
        <button type="button" className={knopf} disabled={busy || !aenderungen.length || !darfSenden} onClick={senden} data-testid="bauherr-moebel-senden"
          title={vorschau ? t('Vorschau: hier wird nichts gesendet.') : undefined}>
          {busy ? t('Wird gesendet …') : t('Vorschlag senden')}
        </button>
      ) : (
        <p className={`text-xs ${flaecheLeise}`}>{t('Zum Ansehen freigegeben — das Büro hat keinen Vorschlag angefragt.')}</p>
      )}
    </div>
  );
}
