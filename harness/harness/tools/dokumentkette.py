"""dokumentkette tool — the client document chains of the app for agents (12.12.2026).

The chains (savings packages, readable LV, cost page, exemption request, neighbour sheet, report bundle) live in the app's
JavaScript (packages/*/src/lib, register in packages/nova-core/src/lib/dokumentKetten.js). This tool does not re-implement
them: it runs `node scripts/dokumentkette.mjs` in the repo, which reads the project from the running local API, so the agent
gets exactly the numbers and documents the app shows.

Read-only commands (ketten, kette, stand, sparpakete, preissteigerung) answer with their output; writing commands put the HTML into the
active project folder (dokumente/<befehl>.html, "alle": every outdated or missing document) and never into the repo. Since 23.12.2026 they
also note in the app project which document was made from which data (Project.kettenstand), marked as made by the harness.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from harness.tools.registry import ToolContext, registry, tool_error, tool_ok

LESEN = ("ketten", "kette", "stand", "sparpakete", "preissteigerung")
SCHREIBEN = ("lv", "kostenseite", "befreiung", "nachbarn", "alle")
SKIZZE = ("skizze", "skizze-uebernehmen")
BIBLIOTHEK = ("textbausteine", "bibliothek", "bibliothek-uebernehmen", "bibliothek-speichern")
TIMEOUT_S = 120


def _skizze(befehl: str, args: dict, ctx: ToolContext) -> str:
    """sketch -> walls -> quantities -> LV; the input goes to the script as a temporary JSON file."""
    eingabe = args.get("eingabe")
    if not isinstance(eingabe, dict):
        return tool_error("eingabe fehlt: {laenge, breite | punkte: [[x,z],…], geschosse, geschosshoehe, bauart, innenwaende_m}")
    projekt_id = str(args.get("projekt_id") or "").strip()
    if befehl == "skizze-uebernehmen" and not projekt_id:
        return tool_error("projekt_id fehlt — skizze-uebernehmen schreibt Umriss und LV-Positionen in dieses Projekt")
    node = shutil.which("node")
    if not node:
        return tool_error("node nicht gefunden — Node.js installieren, die Ketten laufen im App-Code")
    with tempfile.TemporaryDirectory() as tmp:
        pfad = Path(tmp) / "eingabe.json"
        pfad.write_text(json.dumps(eingabe), encoding="utf-8")
        cmd = [node, "scripts/dokumentkette.mjs", befehl] + ([projekt_id] if projekt_id and befehl == "skizze-uebernehmen" else []) + [str(pfad)]
        try:
            r = subprocess.run(cmd, cwd=_repo(ctx), capture_output=True, text=True, encoding="utf-8", timeout=TIMEOUT_S)
        except subprocess.TimeoutExpired:
            return tool_error(f"dokumentkette {befehl}: nach {TIMEOUT_S} s abgebrochen")
    if r.returncode != 0:
        return tool_error(f"dokumentkette {befehl}: {(r.stderr or r.stdout).strip()[-2000:]}")
    if befehl == "skizze":
        try:
            return tool_ok(befehl=befehl, ergebnis=json.loads(r.stdout))
        except json.JSONDecodeError:
            return tool_error("dokumentkette skizze: Ausgabe ist kein JSON")
    return tool_ok(befehl=befehl, ausgabe=r.stdout.strip())


def _repo(ctx: ToolContext) -> Path:
    # harness/harness/tools/dokumentkette.py -> repo root is three levels above the package
    return ctx.repo_root or Path(__file__).resolve().parents[3]


def _bibliothek(befehl: str, args: dict, ctx: ToolContext) -> str:
    """Office library: list the text blocks; savings blocks: list, take over into a project, save a project block."""
    cmd_args: list[str] = []
    if befehl not in ("bibliothek", "textbausteine"):
        projekt_id = str(args.get("projekt_id") or "").strip()
        ziel = str(args.get("baustein") or "").strip()
        if not projekt_id or not ziel:
            return tool_error(f"{befehl}: projekt_id und baustein angeben (Schlüssel aus 'bibliothek' bzw. Baustein-ID des Projekts)")
        cmd_args = [projekt_id, ziel]
    node = shutil.which("node")
    if not node:
        return tool_error("node nicht gefunden — Node.js installieren, die Ketten laufen im App-Code")
    try:
        r = subprocess.run([node, "scripts/dokumentkette.mjs", befehl, *cmd_args], cwd=_repo(ctx), capture_output=True, text=True,
                           encoding="utf-8", timeout=TIMEOUT_S)
    except subprocess.TimeoutExpired:
        return tool_error(f"dokumentkette {befehl}: nach {TIMEOUT_S} s abgebrochen")
    if r.returncode != 0:
        return tool_error(f"dokumentkette {befehl}: {(r.stderr or r.stdout).strip()[-2000:]}")
    try:
        return tool_ok(befehl=befehl, ergebnis=json.loads(r.stdout))
    except json.JSONDecodeError:
        return tool_error(f"dokumentkette {befehl}: Ausgabe ist kein JSON")


def dokumentkette(args: dict, ctx: ToolContext) -> str:
    befehl = str(args.get("befehl") or "").strip()
    if befehl in SKIZZE:
        return _skizze(befehl, args, ctx)
    if befehl in BIBLIOTHEK:
        return _bibliothek(befehl, args, ctx)
    if befehl not in LESEN + SCHREIBEN:
        return tool_error(f"befehl unbekannt: {befehl!r} — erlaubt: {', '.join(LESEN + SCHREIBEN + SKIZZE + BIBLIOTHEK)}")
    projekt_id = str(args.get("projekt_id") or "").strip()
    if befehl != "ketten" and not projekt_id:
        return tool_error("projekt_id fehlt (die ID des App-Projekts, z. B. aus project_info oder der App-Adresse)")
    node = shutil.which("node")
    if not node:
        return tool_error("node nicht gefunden — Node.js installieren, die Ketten laufen im App-Code")
    repo = _repo(ctx)
    cmd = [node, "scripts/dokumentkette.mjs", befehl]
    ziel: Path | None = None
    if befehl != "ketten":
        cmd.append(projekt_id)
    if befehl == "stand":
        cmd.append("--json")
    if befehl in SCHREIBEN:
        if not ctx.project_dir:
            return tool_error("Kein aktives Projekt — Dokumente werden in den Projektordner geschrieben (Projekt wählen)")
        ordner = ctx.project_dir / "dokumente"
        ordner.mkdir(parents=True, exist_ok=True)
        ziel = ordner if befehl == "alle" else ordner / f"{befehl}.html"
        cmd.append(str(ziel))
        if befehl == "alle" and args.get("nur_veraltet") is True:
            cmd.append("--nur-veraltet")
    try:
        # the stamp of a document names who made it
        r = subprocess.run(cmd, cwd=repo, capture_output=True, text=True, encoding="utf-8", timeout=TIMEOUT_S,
                           env={**os.environ, "BIT_KETTE_WEG": "harness"})
    except subprocess.TimeoutExpired:
        return tool_error(f"dokumentkette {befehl}: nach {TIMEOUT_S} s abgebrochen")
    if r.returncode != 0:
        # the script prints the cause in plain text (e.g. "fetch failed" = local API not running)
        return tool_error(f"dokumentkette {befehl}: {(r.stderr or r.stdout).strip()[-2000:]}")
    if befehl in ("ketten", "kette", "stand", "preissteigerung"):
        try:
            return tool_ok(befehl=befehl, ergebnis=json.loads(r.stdout))
        except json.JSONDecodeError:
            return tool_error(f"dokumentkette {befehl}: Ausgabe ist kein JSON")
    if befehl == "alle":
        return tool_ok(befehl=befehl, ordner=str(ziel), ausgabe=r.stdout.strip()[-20_000:],
                       hinweis="Zeilen mit 'offen' dem Nutzer nennen; HTML im Browser öffnen und als PDF drucken (A4)")
    if ziel is not None:
        return tool_ok(befehl=befehl, datei=str(ziel), hinweis="HTML im Browser öffnen und als PDF drucken (A4)")
    return tool_ok(befehl=befehl, ausgabe=r.stdout.strip()[-20_000:])


registry.register("dokumentkette", "both", {
    "description": (
        "Dokumentketten der App für ein Hausprojekt (Bauherren-Unterlagen): 'ketten' listet alle Glieder mit Zweck, "
        "Eingaben und Ergebnis; 'kette' zeigt, welche Glieder, welche Reserve und welche Kapitel die Bauaufgabe des "
        "Projekts braucht (Gebäudeart × Maßnahme × Standard); 'sparpakete' rechnet die Pakete gegen die Budgetgrenze; "
        "'stand' sagt je Dokument, ob es noch zu den Daten passt (aktuell, veraltet mit Grund, nie erzeugt); "
        "'alle' erzeugt Veraltetes und Fehlendes in der Reihenfolge der Kette neu; "
        "'preissteigerung' zeigt die Steigerung der Baupreise bis zur Ausführung (drei Szenarien, Termine und Faktor je Gewerk, "
        "Quelle der Indexreihe, eingerechnet oder nur Vorschau); "
        "'lv', 'kostenseite', 'befreiung', 'nachbarn' schreiben das Dokument als HTML in den Projektordner; "
        "'skizze' macht aus Maßen oder einem Umriss Wände, Mengen (Wandfläche m², Beton m³, Mauerwerk m², Stahl kg) "
        "und LV-Positionen; 'skizze-uebernehmen' schreibt Umriss und Positionen ins Projekt; "
        "'textbausteine' listet die Büro-Texte für Befreiung, Nachbarn und Berichte: erst dort suchen, nicht frei formulieren; "
        "Angaben in [Klammern] füllt der Druck aus dem Projekt; Begründungen einer Befreiung und vorgelegte Unterlagen als Liste "
        "speichern (ein Eintrag je Zeile), Erklärung der Nachbarn und Berichtseinleitung als Text; "
        "'bibliothek' listet die büroweiten Sparbausteine, 'bibliothek-uebernehmen' ordnet einen davon über den LV-Kurztext "
        "den OZ des Projekts zu (Offenes wird gemeldet), 'bibliothek-speichern' legt einen Projekt-Baustein fürs Büro ab. "
        "Erzeugte Dokumente werden im App-Projekt vermerkt (Kettenstand), sonst ändern sie dort nichts. "
        "Liest das Projekt über die laufende lokale App-API."),
    "parameters": {"type": "object", "properties": {
        "befehl": {"type": "string", "enum": list(LESEN + SCHREIBEN + SKIZZE + BIBLIOTHEK)},
        "baustein": {"type": "string", "description": "bibliothek-uebernehmen: Schlüssel aus 'bibliothek'; bibliothek-speichern: Baustein-ID im Sparplan"},
        "eingabe": {"type": "object", "description": "nur skizze/skizze-uebernehmen: {laenge, breite | punkte, geschosse, "
                    "geschosshoehe, bauart: mauerwerk|beton|staenderwerk, innenwaende_m, aufbau_aussen, aufbau_innen, aufbau_decke, "
                    "aufbau_dach}; aufbau_* = Schlüssel eines Typs der Bauteilbibliothek (ersetzt die Bauart für dieses Bauteil, "
                    "Unbekanntes wird mit den passenden Typen abgelehnt)"},
        "nur_veraltet": {"type": "boolean", "description": "nur bei 'alle': noch nie erzeugte Dokumente auslassen"},
        "projekt_id": {"type": "string", "description": "ID des App-Projekts (nicht nötig bei 'ketten')"},
    }, "required": ["befehl"]},
}, dokumentkette)
