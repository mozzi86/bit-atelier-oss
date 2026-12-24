// SparpaketeKarte — cost control card "Sparpakete" (12.12.2026): building blocks and
// packages of the project's savings plan with their gross effect against the budget ceiling, an form for the plan (SparplanEditor), and the
// clients' cost page as PDF (history, blocks, packages, sheets; @ava/lib/kostenseite.js).
//
// 23.12.2026: calculated by ketteRechnen() (@ava/lib/kette.js) like every other card; with the price escalation counted in, the ceiling is
// compared with the cost at execution time and the range low to high is shown.
//
// In:  positions (stored LVPosition records, for the pickers), kette (ketteRechnen() with the open drafts), entwuerfe (draft "plan"), druckbar =
//      all records loaded, onDrucken() from CostControl. Stores Project.sparpakete (additive JSON field, format in @ava/lib/sparpakete.js);
//      edited in SparplanEditor. A project without a plan starts empty.
// Office library of blocks in the plan section (SparBibliothek.jsx, entity SparBaustein).
// Out: the card; data-testids spk-karte, spk-entwurf (data-brutto), spk-paket (data-id, data-brutto), spk-baustein (data-id), spk-plan, spk-speichern, spk-drucken, spk-offen, spk-basis-offen, spk-fehler.
import React, { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@core/components/ui/card";
import { Button } from "@core/components/ui/button";
import { useI18n } from "@core/lib/i18n";
import { useProject } from "@core/lib/ProjectContext";
import { ungueltigeEingabe } from "@core/lib/zahlEingabe";
import { spanneText, steigerungAusgewiesen, steigerungText } from "@ava/lib/kette";
import { ozHinweis } from "@ava/lib/sparpakete";
import EntwurfHinweis from "./EntwurfHinweis";
import SparplanEditor from "./SparplanEditor";
import SparBibliothek from "./SparBibliothek";

const eur = (/** @type {number|null|undefined} */ v) => (v == null ? "—" : Number(v).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }));

/** @param {{positions: any[], kette: ReturnType<typeof import("@ava/lib/kette").ketteRechnen>, entwuerfe: ReturnType<typeof import("./useKettenEntwuerfe").useKettenEntwuerfe>,
 *   druckbar?: boolean, onDrucken: () => Promise<void>}} props */
export default function SparpaketeKarte({ positions, kette, entwuerfe, druckbar = true, onDrucken }) {
  const { t } = useI18n();
  const { project } = /** @type {any} */ (useProject());
  const projektId = project?.id || null;
  const { entwurf, setEntwurf } = entwuerfe.plan;
  const [fehler, setFehler] = useState(/** @type {string|null} */ (null));
  const planBereich = useRef(/** @type {HTMLDivElement|null} */ (null));
  const r = kette.pakete, ps = r.basis.preissteigerung, mitSteigerung = steigerungAusgewiesen(ps);
  const melden = (/** @type {() => Promise<any>} */ tun) => async () => { setFehler(null); try { await tun(); } catch (e) { setFehler(t(e instanceof Error ? e.message : String(e))); } };
  const speichern = melden(async () => {
    if (ungueltigeEingabe(planBereich.current)) throw new Error("Eine Eingabe ist keine gültige Zahl – zuerst korrigieren.");
    await entwuerfe.speichern(["plan"]);
  });

  return (
    <Card data-testid="spk-karte">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("Sparpakete")}</CardTitle>
        <p className="text-xs text-muted-foreground">
          {t("Bausteine ändern Menge oder Einheitspreis von LV-Positionen; Pakete fassen Bausteine zusammen. Gerechnet wie die Kostenschätzung: Reserve, GU-Zuschlag, USt je Position.")}
        </p>
        <EntwurfHinweis entwuerfe={entwuerfe} testid="spk-offen" />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <table className="w-full">
          <thead><tr className="text-left text-xs text-muted-foreground"><th>{t("Paket")}</th><th className="text-right">{t("brutto")}</th>{mitSteigerung && <th className="text-right">{t("niedrig bis hoch")}</th>}<th className="text-right">{t("Ersparnis")}</th><th className="text-right">{t("zur Grenze")}</th></tr></thead>
          <tbody>
            {mitSteigerung && (
              <tr className="border-t border-input text-muted-foreground"><td>{t("Entwurf zum Preisstand")} {spanneText(ps.preisstand)}</td><td className="text-right">{eur(r.basis.brutto_preisstand)}</td><td /><td /><td /></tr>
            )}
            <tr className="border-t border-input" data-testid="spk-entwurf" data-brutto={r.basis.brutto}><td>{t("Aktueller Entwurf")}</td><td className="text-right">{eur(r.basis.brutto)}</td>
              {mitSteigerung && <td className="text-right">{eur(r.basis.spanne.niedrig)} – {eur(r.basis.spanne.hoch)}</td>}<td /><td className="text-right">{r.basis.zum_deckel == null ? "—" : eur(r.basis.zum_deckel)}</td></tr>
            {r.pakete.map((p) => (
              <tr key={p.id} className="border-t border-input" data-testid="spk-paket" data-id={p.id} data-brutto={p.brutto}>
                <td>{p.titel}</td><td className="text-right">{eur(p.brutto)}</td>{mitSteigerung && <td className="text-right">{eur(p.spanne.niedrig)} – {eur(p.spanne.hoch)}</td>}<td className="text-right">{eur(p.ersparnis_brutto)}</td>
                <td className={`text-right ${p.unter_deckel == null ? "" : p.unter_deckel ? "text-erfolg" : "text-fehler"}`}>{p.zum_deckel == null ? "—" : eur(p.zum_deckel)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground" data-testid="spk-steigerung">
          {mitSteigerung ? `${t("einschließlich Preissteigerung bis Ausführung")} (${steigerungText(ps, t)})` : t("Preissteigerung bis zur Ausführung nicht enthalten (Karte Preissteigerung).")}
        </p>
        {ozHinweis(r.basis) && <p className="text-xs text-warnung" data-testid="spk-basis-offen">{t("Änderungen am Entwurf nicht vollständig gerechnet")}: {ozHinweis(r.basis, t)}</p>}
        {r.bausteine.length === 0 && <p className="text-xs text-muted-foreground" data-testid="spk-leer">{t("Noch kein Sparplan – unter „Plan bearbeiten“ anlegen.")}</p>}
        {r.bausteine.length > 0 && (
          <ul className="text-xs space-y-0.5">
            {r.bausteine.map((b) => (
              <li key={b.id} data-testid="spk-baustein" data-id={b.id}>
                {b.titel}: {eur(b.ersparnis_brutto)}
                {ozHinweis(b) && <span className="text-warnung"> · {ozHinweis(b, t)}</span>}
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground" data-testid="spk-plan">{t("Plan bearbeiten")}</summary>
          <div className="mt-2 space-y-2" ref={planBereich}><SparBibliothek plan={entwurf} positions={positions || []} onChange={setEntwurf} /><SparplanEditor plan={entwurf} positions={positions || []} onChange={setEntwurf} /></div>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" data-testid="spk-speichern" onClick={speichern} disabled={!projektId}>{t("Plan speichern")}</Button>
          <Button size="sm" variant="outline" data-testid="spk-drucken" onClick={melden(onDrucken)} disabled={!projektId || !druckbar}>{entwuerfe.wirksam.length > 0 ? t("Speichern und drucken") : t("Kostenseite als PDF")}</Button>
          {fehler && <span className="text-xs text-fehler" data-testid="spk-fehler">{fehler}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
