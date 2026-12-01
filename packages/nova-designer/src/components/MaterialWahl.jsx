// 115-06 (W-1115-06): one select for a material role of the building model (roof covering, plinth, window frame, dormer front /
// cheeks / roof). The choices come from the harness catalogue (erscheinung.materialWahl → baustoffe.json), the value is a catalogue
// key or "" (nothing assigned: the default of the view, or — at a dormer — the model default). Material colours stay catalogue
// data (3D, elevation); this select carries no colour class of its own.
//
// In:  rolle, value (key | null), onChange(key | null), the studio's translate function and select class, test id and the text of
//      the empty option. Out: <select>. No state.
import { materialWahl } from "@core/lib/bauteil/erscheinung.js";

/**
 * @param {{rolle: string, value: string|null|undefined, onChange: (v: string|null) => void, tz: (s: string) => string, className?: string,
 *   testid?: string, label: string, leer?: string}} props label = German key of the aria label; leer = German key of the empty option
 * @returns {import("react").ReactElement}
 */
export default function MaterialWahl({ rolle, value, onChange, tz, className = "", testid, label, leer = "Standard der Ansicht" }) {
  const liste = materialWahl(rolle);
  const v = typeof value === "string" ? value : "";
  // a stored key the catalogue no longer lists stays visible (never silently replaced)
  const fremd = v && !liste.some((s) => s.schluessel === v);
  return (
    <select className={className} value={v} data-testid={testid} aria-label={tz(label)} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{tz(leer)}</option>
      {fremd && <option value={v}>{v}</option>}
      {liste.map((s) => <option key={s.schluessel} value={s.schluessel}>{s.name}</option>)}
    </select>
  );
}
