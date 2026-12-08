"""DB079: the release evidence bundle assembles gate reports and metadata."""

import importlib.util
import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "db079_runner", REPO_ROOT / "scripts" / "run_release_candidate.py"
)
db079_runner = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(db079_runner)


def test_collect_evidence_bundles_gate_reports(tmp_path):
    gate_json = tmp_path / "gate.json"
    gate_json.write_text("{}", encoding="utf-8")
    gate_md = tmp_path / "gate.md"
    gate_md.write_text("# gate\n", encoding="utf-8")
    evidence_dir = tmp_path / "evidence"
    evidence_dir.mkdir()

    manifest_path = db079_runner.collect_evidence(evidence_dir, gate_json, gate_md)

    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    names = {entry["file"] for entry in data["files"]}
    assert {"gate.json", "gate.md"} <= names
    assert (evidence_dir / "gate.json").exists()
    assert (evidence_dir / "gate.md").exists()
    assert data["ticket"] == "DB079"


def test_collect_evidence_writes_manifest_even_without_optional_files(tmp_path):
    gate_json = tmp_path / "missing.json"  # intentionally absent
    gate_md = tmp_path / "missing.md"      # intentionally absent
    evidence_dir = tmp_path / "evidence"
    evidence_dir.mkdir()

    manifest_path = db079_runner.collect_evidence(evidence_dir, gate_json, gate_md)

    assert manifest_path.exists()
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert all(
        (evidence_dir / entry["file"]).exists() for entry in data["files"]
    )


def test_normalize_enriched_source_rewrites_crlf_when_lf_matches(tmp_path, monkeypatch):
    import hashlib

    lf_bytes = b'[{"a": 1}]\n'
    crlf_bytes = lf_bytes.replace(b"\n", b"\r\n")
    expected = hashlib.sha256(lf_bytes).hexdigest()

    src = tmp_path / "source.json"
    src.write_bytes(crlf_bytes)
    manifest = tmp_path / "manifest.json"
    manifest.write_text(
        json.dumps({"source": {"candidate_sha256": expected}}), encoding="utf-8"
    )

    monkeypatch.setattr(db079_runner, "REPO_ROOT", tmp_path)
    db079_runner._normalize_release_files(
        {"pipeline": {"release": {"source": "source.json", "manifest": "manifest.json"}}}, "pipeline.config.json"
    )

    assert src.read_bytes() == lf_bytes


def test_normalize_enriched_source_leaves_unrelated_content_untouched(tmp_path, monkeypatch):
    content = b'[{"a": 2}]\r\n'
    src = tmp_path / "source.json"
    src.write_bytes(content)
    manifest = tmp_path / "manifest.json"
    manifest.write_text(
        json.dumps({"source": {"candidate_sha256": "0" * 64}}), encoding="utf-8"
    )

    monkeypatch.setattr(db079_runner, "REPO_ROOT", tmp_path)
    db079_runner._normalize_release_files(
        {"pipeline": {"release": {"source": "source.json", "manifest": "manifest.json"}}}, "pipeline.config.json"
    )

    assert src.read_bytes() == content
