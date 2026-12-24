// SparplanEditor — form for the savings plan of a project (Project.sparpakete, format in @ava/lib/sparpakete.js): budget ceiling,
// building blocks (each with changes to LV positions picked from the LV, and an optional sheet with dimensions), packages as
// ticks over the blocks. The raw JSON stays available under "erweitert" for bulk edits. Controlled: the parent owns the plan.
//
// 23.12.2026: changes of the current design (plan.basis, applied before any package) are visible and editable; a change names its position by
// id, so an OZ used twice is no problem; numbers are taken over when the field is left (ZahlEingabe), "12,5" and "850.000" can be typed.
//
// In:  plan (raw object as stored), positions (LVPosition records for the OZ picker), onChange(plan).
// Out: the form; data-testids spe-deckel, spe-basis, spe-neu-basis, spe-baustein (data-id), spe-titel, spe-notiz, spe-oz, spe-menge, spe-ep, spe-blatt-art,
//      spe-vorlage (sheet from an object template, library first), spe-neu-aenderung, spe-neu-baustein, spe-beispiel, spe-paket (data-id), spe-paket-haken, spe-neu-paket, spe-json, spe-json-uebernehmen.
import React, { useEffect, useState } from "react";
import { Button } from "@core/components/ui/button";
import { Input } from "@core/components/ui/input";
import ZahlEingabe from "@core/components/ZahlEingabe";
import { useI18n } from "@core/lib/i18n";
import { bitApi } from "@core/api/bitApi";
import { positionSucher } from "@ava/lib/sparpakete";
import { objektVorlagen, vorlageAlsBlatt } from "@core/lib/bauteil/objektVorlagen";

/** Sheet kinds and their dimension fields (metres) with defaults; isoSkizze.js draws them. */
const BLATT_FELDER = /** @type {Record<string, Array<[string, string, number]>>} */ ({
  schrank: [["breite", "Breite (m)", 1.2], ["tiefe", "Tiefe (m)", 0.6], ["hoehe", "Höhe (m)", 2.2], ["boeden", "Böden", 4]],
  carport: [["stellplaetze", "Stellplätze", 1], ["tiefe", "Tiefe (m)", 5.5], ["hoehe", "Höhe (m)", 2.6]],
  zaun: [["laenge", "Länge (m)", 10], ["hoehe", "Höhe (m)", 1.2], ["torBreite", "Torbreite (m)", 1]],
});
const BLATT_ART = [["", "kein Blatt"], ["schrank", "Schrank / Regal"], ["carport", "Carport"], ["zaun", "Zaun mit Tor"]];
const AUSWAHL = "h-8 rounded border border-input bg-background px-2 text-sm";

/** Next free id with a prefix: P1, P2 … @param {any[]} liste @param {string} praefix */
const neueId = (liste, praefix) => {
  let i = liste.length + 1;
  while (liste.some((e) => e.id === `${praefix}${i}`)) i++;
  return `${praefix}${i}`;
};

/**
 * One change: the LV position (by id) and its new quantity or unit price.
 * @param {{a: any, liste: any[], onChange: (teil: Record<string, any>) => void, onEntfernen: () => void}} props liste = positions in LV order
 */
function AenderungZeile({ a, liste, onChange, onEntfernen }) {
  const { t } = useI18n();
  const { position, grund } = positionSucher(liste)(a);
  const gewaehlt = Boolean(a.oz || a.position_id);
  const wert = (/** @type {any} */ p) => (p.id != null ? `id:${p.id}` : `oz:${p.oz}`);
  const waehlen = (/** @type {string} */ w) => {
    const p = liste.find((x) => wert(x) === w);
    onChange(p ? { position_id: p.id ?? undefined, oz: String(p.oz ?? "") } : { position_id: undefined, oz: "" });
  };
  return (
    <div className="flex flex-wrap gap-2 items-center pl-8">
      <select className={`${AUSWAHL} flex-1 min-w-48`} data-testid="spe-oz" value={position ? wert(position) : gewaehlt ? "offen" : ""} onChange={(e) => waehlen(e.target.value)} aria-label={t("LV-Position")}>
        <option value="">{t("LV-Position wählen")}</option>
        {!position && gewaehlt && <option value="offen">{a.oz} — {grund === "mehrdeutig" ? t("OZ mehrfach im LV, bitte Position wählen") : t("OZ fehlt im LV")}</option>}
        {liste.map((p) => <option key={wert(p)} value={wert(p)}>{p.oz} — {String(p.short_text || p.title || "").slice(0, 60)} ({p.quantity} {p.unit} × {p.unit_price ?? "—"} €)</option>)}
      </select>
      <ZahlEingabe className="h-8 w-24" data-testid="spe-menge" placeholder={t("Menge neu")} aria-label={t("Menge neu")} wert={a.quantity}
        onCommit={(n) => onChange({ quantity: n })} onLeer={() => onChange({ quantity: undefined })} />
      <ZahlEingabe className="h-8 w-28" data-testid="spe-ep" placeholder={t("EP neu (€)")} aria-label={t("EP neu (€)")} wert={a.unit_price}
        onCommit={(n) => onChange({ unit_price: n })} onLeer={() => onChange({ unit_price: undefined })} />
      <Button size="sm" variant="ghost" aria-label={t("Änderung entfernen")} onClick={onEntfernen}>✕</Button>
    </div>
  );
}

/** A change with new values; a key set to undefined is removed (= keep the position's value). @param {any[]} liste @param {number} k @param {Record<string, any>} teil */
const geaendert = (liste, k, teil) => liste.map((a, i) => (i === k ? Object.fromEntries(Object.entries({ ...a, ...teil }).filter(([, v]) => v !== undefined)) : a));

/** @param {{plan: any, positions: any[], onChange: (p: any) => void}} props */
export default function SparplanEditor({ plan, positions, onChange }) {
  const { t } = useI18n();
  // library first (12.12.2026): the sheet of a block is picked from the object templates (base stock + office rows, ObjektVorlage)
  const [vorlagen, setVorlagen] = useState(() => objektVorlagen([]).vorlagen);
  useEffect(() => {
    let aktiv = true;
    bitApi.entities.ObjektVorlage.list().then((r) => { if (aktiv) setVorlagen(objektVorlagen(r || []).vorlagen); }).catch(() => { /* base stock stays */ });
    return () => { aktiv = false; };
  }, []);
  const bausteine = Array.isArray(plan?.bausteine) ? plan.bausteine : [];
  const pakete = Array.isArray(plan?.pakete) ? plan.pakete : [];
  const [json, setJson] = useState("");
  const [jsonFehler, setJsonFehler] = useState(/** @type {string|null} */ (null));
  useEffect(() => { setJson(JSON.stringify(plan || {}, null, 2)); }, [plan]);

  const setze = (/** @type {Record<string, any>} */ teil) => onChange({ ...(plan || {}), ...teil });
  const baustein = (/** @type {number} */ i, /** @type {Record<string, any>} */ teil) =>
    setze({ bausteine: bausteine.map((/** @type {any} */ b, /** @type {number} */ j) => (j === i ? { ...b, ...teil } : b)) });
  const basis = Array.isArray(plan?.basis) ? plan.basis : [];
  const sortiert = [...(positions || [])].sort((a, b) => String(a.oz).localeCompare(String(b.oz), "de", { numeric: true }));

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        {t("Budgetgrenze der Bauherren (€ brutto)")}
        <ZahlEingabe className="h-8 w-36" data-testid="spe-deckel" wert={plan?.deckel_brutto} onCommit={(n) => setze({ deckel_brutto: n })} onLeer={() => setze({ deckel_brutto: null })} />
      </label>

      <div className="space-y-2" data-testid="spe-basis">
        <div className="text-xs font-medium">{t("Änderungen am Entwurf (gelten immer, vor jedem Paket)")}</div>
        <p className="text-xs text-muted-foreground">{t("Für eine Umplanung, die noch nicht im LV steht. Sie gilt in Kostenschätzung, LV-Druck, Blättern und Sparpaketen.")}</p>
        {basis.map((/** @type {any} */ a, /** @type {number} */ k) => (
          <AenderungZeile key={k} a={a} liste={sortiert} onChange={(teil) => setze({ basis: geaendert(basis, k, teil) })} onEntfernen={() => setze({ basis: basis.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== k) })} />
        ))}
        <Button size="sm" variant="outline" data-testid="spe-neu-basis" onClick={() => setze({ basis: [...basis, { oz: "" }] })}>{t("+ Änderung")}</Button>
      </div>

      <div className="space-y-3">
        <div className="text-xs font-medium">{t("Bausteine")}</div>
        {bausteine.map((/** @type {any} */ b, /** @type {number} */ i) => {
          const art = b.blatt?.art || "";
          return (
            <div key={b.id} className="rounded border border-input p-2 space-y-2" data-testid="spe-baustein" data-id={b.id}>
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-xs text-muted-foreground w-8">{b.id}</span>
                <Input className="h-8 flex-1 min-w-40" data-testid="spe-titel" placeholder={t("Titel")} value={b.titel || ""} onChange={(e) => baustein(i, { titel: e.target.value })} />
                <Input className="h-8 flex-1 min-w-40" data-testid="spe-notiz" placeholder={t("Was sich ändert")} value={b.notiz || ""} onChange={(e) => baustein(i, { notiz: e.target.value })} />
                <Button size="sm" variant="ghost" aria-label={t("Baustein entfernen")}
                  onClick={() => setze({ bausteine: bausteine.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i),
                    pakete: pakete.map((/** @type {any} */ p) => ({ ...p, bausteine: (p.bausteine || []).filter((/** @type {string} */ id) => id !== b.id) })) })}>✕</Button>
              </div>
              {(b.aenderungen || []).map((/** @type {any} */ a, /** @type {number} */ k) => (
                <AenderungZeile key={k} a={a} liste={sortiert} onChange={(teil) => baustein(i, { aenderungen: geaendert(b.aenderungen, k, teil) })}
                  onEntfernen={() => baustein(i, { aenderungen: b.aenderungen.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== k) })} />
              ))}
              <div className="flex flex-wrap gap-2 items-center pl-8">
                <Button size="sm" variant="outline" data-testid="spe-neu-aenderung" onClick={() => baustein(i, { aenderungen: [...(b.aenderungen || []), { oz: "" }] })}>{t("+ Änderung")}</Button>
                <select className={AUSWAHL} data-testid="spe-vorlage" value={b.blatt?.vorlage || ""} aria-label={t("Objekt-Vorlage")}
                  onChange={(e) => { const v = vorlagen.find((x) => `${x.schluessel}@${x.version}` === e.target.value); baustein(i, { blatt: v ? vorlageAlsBlatt(v) : undefined }); }}>
                  <option value="">{t("Blatt aus Vorlage …")}</option>
                  {vorlagen.map((v) => <option key={`${v.schluessel}@${v.version}`} value={`${v.schluessel}@${v.version}`}>{t(v.titel)}</option>)}
                </select>
                <select className={AUSWAHL} data-testid="spe-blatt-art" value={art} aria-label={t("Blatt")}
                  onChange={(e) => {
                    const neu = e.target.value;
                    baustein(i, { blatt: neu ? { art: neu, ...Object.fromEntries(BLATT_FELDER[neu].map(([f, , d]) => [f, d])), ...(neu === "schrank" ? { offen: true } : {}) } : undefined });
                  }}>
                  {BLATT_ART.map(([w, l]) => <option key={w} value={w}>{t(l)}</option>)}
                </select>
                {art && (BLATT_FELDER[art] || []).map(([f, l, d]) => (
                  <label key={f} className="text-xs text-muted-foreground flex items-center gap-1">{t(l)}
                    {/* an emptied measure goes back to its default: a sheet cannot be drawn without it */}
                    <ZahlEingabe className="h-8 w-16" wert={b.blatt?.[f]} onCommit={(n) => baustein(i, { blatt: { ...b.blatt, [f]: n } })} onLeer={() => baustein(i, { blatt: { ...b.blatt, [f]: d } })} />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
        <Button size="sm" variant="outline" data-testid="spe-neu-baustein"
          onClick={() => setze({ bausteine: [...bausteine, { id: neueId(bausteine, "P"), titel: "", notiz: "", aenderungen: [{ oz: "" }] }] })}>{t("+ Baustein")}</Button>
        {!bausteine.length && !pakete.length && (
          <Button size="sm" variant="ghost" data-testid="spe-beispiel" onClick={() => setze({ bausteine: [{ id: "P1", titel: t("Position später"), notiz: "", aenderungen: [{ oz: "", quantity: 0 }] }],
            pakete: [{ id: "S1", titel: `${t("Paket")} S1`, bausteine: ["P1"] }] })}>{t("Beispiel einfügen")}</Button>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium">{t("Pakete")}</div>
        {pakete.map((/** @type {any} */ p, /** @type {number} */ i) => (
          <div key={p.id} className="flex flex-wrap gap-3 items-center" data-testid="spe-paket" data-id={p.id}>
            <Input className="h-8 w-40" value={p.titel || ""} aria-label={t("Titel")}
              onChange={(e) => setze({ pakete: pakete.map((/** @type {any} */ x, /** @type {number} */ j) => (j === i ? { ...x, titel: e.target.value } : x)) })} />
            {bausteine.map((/** @type {any} */ b) => (
              <label key={b.id} className="text-xs flex items-center gap-1">
                <input type="checkbox" data-testid="spe-paket-haken" checked={(p.bausteine || []).includes(b.id)}
                  onChange={(e) => setze({ pakete: pakete.map((/** @type {any} */ x, /** @type {number} */ j) => (j !== i ? x
                    : { ...x, bausteine: e.target.checked ? [...(x.bausteine || []), b.id] : (x.bausteine || []).filter((/** @type {string} */ id) => id !== b.id) })) })} />
                {b.titel || b.id}
              </label>
            ))}
            <Button size="sm" variant="ghost" aria-label={t("Paket entfernen")} onClick={() => setze({ pakete: pakete.filter((/** @type {any} */ _, /** @type {number} */ j) => j !== i) })}>✕</Button>
          </div>
        ))}
        <Button size="sm" variant="outline" data-testid="spe-neu-paket"
          onClick={() => { const id = neueId(pakete, "S"); setze({ pakete: [...pakete, { id, titel: `${t("Paket")} ${id}`, bausteine: [] }] }); }}>{t("+ Paket")}</Button>
      </div>

      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">{t("Erweitert: Plan als JSON")}</summary>
        <textarea className="mt-2 w-full h-40 font-mono text-xs border border-input rounded p-2 bg-background" data-testid="spe-json"
          value={json} onChange={(e) => setJson(e.target.value)} aria-label={t("Erweitert: Plan als JSON")} />
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" data-testid="spe-json-uebernehmen" onClick={() => {
            try {
              const roh = JSON.parse(json);
              if (!roh || typeof roh !== "object" || Array.isArray(roh)) throw new Error("kein Objekt");
              setJsonFehler(null); onChange(roh);
            } catch { setJsonFehler(t("Der Plan ist kein gültiges JSON.")); }
          }}>{t("JSON übernehmen")}</Button>
          {jsonFehler && <span className="text-xs text-fehler">{jsonFehler}</span>}
        </div>
      </details>
    </div>
  );
}
