// Settings card "Projektdateien": one project = one .bitproj file in the project's folder (like a .pln on Google Drive).
// Lists every project with its linked file, links a project to a file path, drops a link, and opens a project file
// from another computer into this one. The server keeps linked files in step (server/projektDateien.js).
// A browser cannot hand over a file path, so the path is pasted (Explorer: Shift + right click → "Als Pfad kopieren").
//
// In:  nothing (reads GET /api/entities/Project and GET /api/projektdatei). Out: a card; data-testids
//      projektdatei-karte, projektdatei-zeile-<id>, projektdatei-pfad-<id>, projektdatei-verknuepfen-<id>,
//      projektdatei-trennen-<id>, projektdatei-oeffnen-pfad, projektdatei-oeffnen, projektdatei-meldung.
import React from "react";
import { FileArchive, Link2, Unlink, FolderOpen } from "lucide-react";
import { useI18n } from "@core/lib/i18n";

/** Quotes a pasted Windows path may carry ("Als Pfad kopieren" adds them). @param {string} s */
const ohneAnfuehrung = (s) => s.trim().replace(/^"(.*)"$/, "$1");

/** @param {string} url @param {any} [body] */
async function api(url, body) {
  const r = await fetch(url, body === undefined ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
}

const KNOPF = "inline-flex items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const FELD = "min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function ProjektDateien() {
  const { t } = useI18n();
  const [projekte, setProjekte] = React.useState(/** @type {Array<{id: string, name?: string, title?: string}>} */ ([]));
  const [links, setLinks] = React.useState(/** @type {Record<string, any>} */ ({}));
  const [pfade, setPfade] = React.useState(/** @type {Record<string, string>} */ ({}));
  const [oeffnenPfad, setOeffnenPfad] = React.useState("");
  const [meldung, setMeldung] = React.useState({ text: "", fehler: false });
  const [beschaeftigt, setBeschaeftigt] = React.useState(false);

  const laden = React.useCallback(async () => {
    try {
      const [p, l] = await Promise.all([api("/api/entities/Project"), api("/api/projektdatei")]);
      setProjekte(Array.isArray(p) ? p : []);
      setLinks(Object.fromEntries((l.links || []).map((/** @type {any} */ x) => [x.projektId, x])));
    } catch (e) {
      setMeldung({ text: `${t("Projektdateien nicht lesbar")}: ${/** @type {Error} */ (e).message}`, fehler: true });
    }
  }, [t]);
  React.useEffect(() => { laden(); }, [laden]);

  /** @param {() => Promise<string>} schritt returns the success text */
  const ausfuehren = async (schritt) => {
    setBeschaeftigt(true);
    try {
      setMeldung({ text: await schritt(), fehler: false });
      await laden();
    } catch (e) {
      setMeldung({ text: /** @type {Error} */ (e).message, fehler: true });
    } finally {
      setBeschaeftigt(false);
    }
  };

  const verknuepfen = (/** @type {string} */ id) => ausfuehren(async () => {
    const r = await api("/api/projektdatei/verknuepfen", { projektId: id, pfad: ohneAnfuehrung(pfade[id] || "") });
    return `${t("Verknüpft und gespeichert")}: ${r.pfad}`;
  });
  const trennen = (/** @type {string} */ id) => ausfuehren(async () => {
    await api("/api/projektdatei/trennen", { projektId: id });
    return t("Verknüpfung getrennt — Datei und Projekt bleiben erhalten.");
  });
  const oeffnen = () => ausfuehren(async () => {
    const r = await api("/api/projektdatei/oeffnen", { pfad: ohneAnfuehrung(oeffnenPfad) });
    setOeffnenPfad("");
    return `${t("Geöffnet")}: ${r.name || r.projektId}`;
  });

  /** @param {string|undefined} iso */
  const zeit = (iso) => (iso ? new Date(iso).toLocaleString() : "—");

  return (
    <div data-testid="projektdatei-karte" className="rounded-xl border border-border bg-card p-4 text-card-foreground">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-medium"><FileArchive className="h-4 w-4" aria-hidden="true" />{t("Projektdateien — ein Projekt, eine Datei")}</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        {t("Ein Projekt mit einer .bitproj-Datei im Projektordner verknüpfen (z. B. auf Google Drive). Änderungen landen nach wenigen Sekunden in der Datei, Änderungen anderer Rechner werden übernommen. Pfad im Explorer mit Umschalt + Rechtsklick → „Als Pfad kopieren“.")}
      </p>

      <ul className="space-y-3">
        {projekte.map((p) => {
          const l = links[p.id];
          return (
            <li key={p.id} data-testid={`projektdatei-zeile-${p.id}`} className="rounded-lg border border-border p-3">
              <div className="text-sm font-medium">{p.name || p.title || p.id}</div>
              {l ? (
                <div className="mt-1 space-y-2">
                  <code className="block break-all text-xs text-muted-foreground">{l.pfad}</code>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{t("gespeichert")} {zeit(l.gespeichertAm)} · {t("geladen")} {zeit(l.geladenAm)}</span>
                  <button type="button" data-testid={`projektdatei-trennen-${p.id}`} disabled={beschaeftigt} onClick={() => trennen(p.id)} className={KNOPF}>
                    <Unlink className="h-4 w-4" aria-hidden="true" /> {t("Trennen")}
                  </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    data-testid={`projektdatei-pfad-${p.id}`}
                    aria-label={`${t("Pfad der Projektdatei für")} ${p.name || p.id}`}
                    placeholder={t("Pfad zur .bitproj-Datei")}
                    value={pfade[p.id] || ""}
                    onChange={(e) => setPfade((alt) => ({ ...alt, [p.id]: e.target.value }))}
                    className={FELD}
                  />
                  <button type="button" data-testid={`projektdatei-verknuepfen-${p.id}`} disabled={beschaeftigt || !(pfade[p.id] || "").trim()} onClick={() => verknuepfen(p.id)} className={KNOPF}>
                    <Link2 className="h-4 w-4" aria-hidden="true" /> {t("Verknüpfen")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 border-t border-border pt-3">
        <div className="mb-1 text-xs text-muted-foreground">{t("Projektdatei von einem anderen Rechner öffnen (ersetzt ein gleiches Projekt hier; vorher wird gesichert):")}</div>
        <div className="flex flex-wrap gap-2">
          <input
            data-testid="projektdatei-oeffnen-pfad"
            aria-label={t("Pfad der Projektdatei zum Öffnen")}
            placeholder={t("Pfad zur .bitproj-Datei")}
            value={oeffnenPfad}
            onChange={(e) => setOeffnenPfad(e.target.value)}
            className={FELD}
          />
          <button type="button" data-testid="projektdatei-oeffnen" disabled={beschaeftigt || !oeffnenPfad.trim()} onClick={oeffnen} className={KNOPF}>
            <FolderOpen className="h-4 w-4" aria-hidden="true" /> {t("Öffnen")}
          </button>
        </div>
      </div>

      {meldung.text && (
        <p data-testid="projektdatei-meldung" role={meldung.fehler ? "alert" : "status"} className={`mt-3 break-all text-xs ${meldung.fehler ? "text-destructive" : "text-muted-foreground"}`}>{meldung.text}</p>
      )}
    </div>
  );
}
