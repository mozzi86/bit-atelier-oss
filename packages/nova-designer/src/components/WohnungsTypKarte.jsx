// WohnungsTypKarte — parametric apartment type (12.12.2026, PLAN-10X V3): pick the number of rooms, drag the width, the plan
// stretches and the furniture moves with its walls (@designer/lib/wohnungsTyp.js). Concept grid, no WoFlV proof.
//
// In:  nothing (local UI state). Out: the card; data-testids wt-karte, wt-zimmer, wt-breite, wt-flaeche, wt-raum, wt-moebel.
import React, { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { useI18n } from "@core/lib/i18n";
import { wohnungsTyp, WOHNUNGSTYP_GRENZEN } from "@designer/lib/wohnungsTyp";

const RAUM_FARBE = /** @type {Record<string, string>} */ ({ flur: "#f1f5f9", bad: "#cffafe", kochen: "#fef9c3", wohnen: "#fce7f3", schlafen: "#e0e7ff" });
const PX = 28; // px per metre in the preview

export default function WohnungsTypKarte() {
  const { t } = useI18n();
  const [zimmer, setZimmer] = useState(2);
  const g = WOHNUNGSTYP_GRENZEN(zimmer);
  const [anteil, setAnteil] = useState(0);
  const typ = useMemo(() => wohnungsTyp({ zimmer, breite_m: g.min_m + (g.max_m - g.min_m) * anteil }), [zimmer, anteil, g.min_m, g.max_m]);
  const breitePx = g.max_m * PX + 2;
  const zahl = (/** @type {number} */ v, d = 1) => v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });

  return (
    <Card data-testid="wt-karte">
      <CardHeader className="pb-2"><CardTitle className="text-sm">{t("Wohnungstyp strecken")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            {t("Zimmer")}
            <select data-testid="wt-zimmer" className="h-8 rounded-md border px-2 text-sm" value={zimmer} onChange={(e) => setZimmer(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
          <label className="flex flex-1 min-w-[200px] items-center gap-2">
            {t("Breite")}
            <input data-testid="wt-breite" type="range" min={0} max={1} step={0.01} value={anteil} onChange={(e) => setAnteil(Number(e.target.value))} className="flex-1" />
            <span className="tabular-nums">{zahl(typ.breite_m, 2)} m</span>
          </label>
          <span data-testid="wt-flaeche" className="font-semibold tabular-nums">{zahl(typ.flaeche_m2)} m²</span>
        </div>
        <div className="overflow-x-auto">
          <svg width={breitePx} height={typ.tiefe_m * PX + 2} role="img" aria-label={t("Grundriss des Wohnungstyps")}>
            {typ.raeume.map((r) => (
              <g key={r.name} data-testid="wt-raum">
                <rect x={1 + r.x * PX} y={1 + r.y * PX} width={r.w * PX} height={r.h * PX} fill={RAUM_FARBE[r.art]} stroke="#334155" strokeWidth="1.5" />
              </g>
            ))}
            {typ.moebel.map((m, i) => (
              <rect key={i} data-testid="wt-moebel" x={1 + m.x * PX} y={1 + m.y * PX} width={m.w * PX} height={m.h * PX} rx="2"
                fill="#ffffff" stroke="#64748b" strokeWidth="1" />
            ))}
            {/* labels last, in the middle of the room, so no furniture covers them */}
            {typ.raeume.map((r) => (
              <text key={`l${r.name}`} x={1 + (r.x + r.w / 2) * PX} y={1 + (r.y + r.h / 2) * PX} fontSize="10" textAnchor="middle" dominantBaseline="middle"
                fill="#1e293b" stroke="#ffffff" strokeWidth="3" paintOrder="stroke" pointerEvents="none">
                {t(r.name.startsWith("Zimmer") ? "Zimmer" : r.name)}{r.name.startsWith("Zimmer") ? ` ${r.name.split(" ")[1]}` : ""} · {zahl(r.w * r.h)} m²
              </text>
            ))}
          </svg>
        </div>
        <p className="text-[11px] text-slate-500">{t("Konzept-Raster, kein Wohnflächennachweis. Möbel hängen an ihrer Wand und wandern beim Strecken mit.")}</p>
      </CardContent>
    </Card>
  );
}
