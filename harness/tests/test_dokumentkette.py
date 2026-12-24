"""dokumentkette tool: registered, validates its arguments, reads the chain register through the real Node script."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from harness.tools import builtin  # noqa: F401  (registers the tools)
from harness.tools.dokumentkette import dokumentkette
from harness.tools.registry import ToolContext, registry

REPO = Path(__file__).resolve().parents[2]


def _ctx(project_dir: Path | None = None) -> ToolContext:
    return ToolContext(mode="developer", projekt=None, sandbox_roots=[], project_dir=project_dir, repo_root=REPO)


def test_registered():
    assert "dokumentkette" in registry.names("developer")
    assert "dokumentkette" in registry.names("user")


def test_rejects_unknown_command_and_missing_project():
    assert "unbekannt" in json.loads(dokumentkette({"befehl": "rakete"}, _ctx()))["error"]
    assert "projekt_id fehlt" in json.loads(dokumentkette({"befehl": "kette"}, _ctx()))["error"]
    assert "projekt_id fehlt" in json.loads(dokumentkette({"befehl": "preissteigerung"}, _ctx()))["error"]
    assert "projekt_id fehlt" in json.loads(dokumentkette({"befehl": "stand"}, _ctx()))["error"]
    for befehl in ("lv", "alle"):
        assert "Kein aktives Projekt" in json.loads(dokumentkette({"befehl": befehl, "projekt_id": "x"}, _ctx()))["error"]


@pytest.mark.skipif(not shutil.which("node") or not (REPO / "node_modules").exists(), reason="needs node and the app's node_modules")
def test_ketten_lists_the_register():
    out = json.loads(dokumentkette({"befehl": "ketten"}, _ctx()))
    ids = [g["id"] for g in out["ergebnis"]]
    assert {"sparpakete", "lv", "kostenseite", "befreiung", "nachbarn", "bericht"} <= set(ids)


@pytest.mark.skipif(not shutil.which("node") or not (REPO / "node_modules").exists(), reason="needs node and the app's node_modules")
def test_preissteigerung_names_the_cause_without_the_app(monkeypatch):
    monkeypatch.setenv("BIT_API", "http://127.0.0.1:9/api")  # nothing listens there
    assert "dokumentkette preissteigerung" in json.loads(dokumentkette({"befehl": "preissteigerung", "projekt_id": "x"}, _ctx()))["error"]


def test_stand_and_alle_call_the_script(monkeypatch, tmp_path):
    aufrufe = []

    class Ergebnis:
        returncode, stderr = 0, ""
        stdout = json.dumps({"stand": [], "neu_zu_erzeugen": ["lv"], "fehlend": []})

    def run(cmd, **kw):
        aufrufe.append((cmd[2:], kw["env"]["BIT_KETTE_WEG"]))
        return Ergebnis()

    monkeypatch.setattr("harness.tools.dokumentkette.shutil.which", lambda _: "node")
    monkeypatch.setattr("harness.tools.dokumentkette.subprocess.run", run)
    out = json.loads(dokumentkette({"befehl": "stand", "projekt_id": "x"}, _ctx()))
    assert out["ergebnis"]["neu_zu_erzeugen"] == ["lv"]
    out = json.loads(dokumentkette({"befehl": "alle", "projekt_id": "x", "nur_veraltet": True}, _ctx(tmp_path)))
    ordner = str(tmp_path / "dokumente")
    assert out["ordner"] == ordner
    assert aufrufe == [(["stand", "x", "--json"], "harness"), (["alle", "x", ordner, "--nur-veraltet"], "harness")]


def test_skizze_validates_input():
    assert "eingabe fehlt" in json.loads(dokumentkette({"befehl": "skizze"}, _ctx()))["error"]
    out = json.loads(dokumentkette({"befehl": "skizze-uebernehmen", "eingabe": {"laenge": 10, "breite": 8}}, _ctx()))
    assert "projekt_id fehlt" in out["error"]


@pytest.mark.skipif(not shutil.which("node") or not (REPO / "node_modules").exists(), reason="needs node and the app's node_modules")
def test_skizze_gives_quantities_and_lv():
    out = json.loads(dokumentkette({"befehl": "skizze", "eingabe": {"laenge": 12, "breite": 9, "geschosse": 2, "innenwaende_m": 15}}, _ctx()))
    m = out["ergebnis"]["mengen"]
    assert m["grundflaeche_m2"] == 108
    assert m["wandflaeche_m2"] > 0 and m["beton_m3"] > 0 and m["bewehrung_kg"] > 0
    assert any("Bodenplatte" in p["title"] for p in out["ergebnis"]["positionen"])


def test_bibliothek_validates_arguments():
    out = json.loads(dokumentkette({"befehl": "bibliothek-uebernehmen", "projekt_id": "x"}, _ctx()))
    assert "baustein angeben" in out["error"]


@pytest.mark.skipif(not shutil.which("node") or not (REPO / "node_modules").exists(), reason="needs node and the app's node_modules")
def test_textbausteine_lists_the_base_stock_without_the_app(monkeypatch):
    monkeypatch.setenv("BIT_API", "http://127.0.0.1:9/api")  # nothing listens there: the base stock must still come
    out = json.loads(dokumentkette({"befehl": "textbausteine"}, _ctx()))
    assert {"befreiung", "nachbar_erklaerung", "nachbar_unterlagen", "bericht_einleitung"} == {b["art"] for b in out["ergebnis"]}
