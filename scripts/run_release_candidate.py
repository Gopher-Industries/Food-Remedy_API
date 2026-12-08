#!/usr/bin/env python3
"""DB079: run the manual release steps as one command and collect evidence.

What this automates (previously manual steps in the release runbook):
    1. Re-running the pipeline end-to-end with --force, so stale checkpoints
       do not silently skip stages on a re-run.
    2. Running the structural release-integrity gate and saving its
       JSON + Markdown reports.
    3. Assembling the release evidence bundle (gate reports, pipeline
       metadata, dataset quality report) into one timestamped directory.

Usage:
    python scripts/run_release_candidate.py [--dry-run] [--no-seed]
        [--config database/pipeline/pipeline.config.json]
        [--evidence-root database/pipeline/release_evidence]

The exit code follows the release gate: 0 only when the gate passes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

PIPELINE = REPO_ROOT / "database" / "pipeline" / "run_pipeline.py"
GATE = REPO_ROOT / "scripts" / "database_release_gate.py"
DEFAULT_CONFIG = "database/pipeline/pipeline.config.json"
DEFAULT_EVIDENCE_ROOT = "database/pipeline/release_evidence"


def _run(cmd: list[str], label: str) -> int:
    print(f"\n=== [{label}] {' '.join(cmd)} ===", flush=True)
    proc = subprocess.run(cmd, cwd=REPO_ROOT)
    if proc.returncode != 0:
        print(f"[{label}] FAILED with exit code {proc.returncode}", flush=True)
    return proc.returncode


def _copy_if_exists(src: Path, dest_dir: Path, manifest: list[dict]) -> None:
    if src.exists():
        dest = dest_dir / src.name
        if src.resolve() != dest.resolve():
            shutil.copy2(src, dest)
        try:
            source = str(src.relative_to(REPO_ROOT))
        except ValueError:
            source = str(src)
        manifest.append({"file": src.name, "source": source})


def _lf_rewrite_if_matches(path: Path, expected: str, label: str) -> None:
    """Rewrite ``path`` as LF only when the LF-normalised bytes match ``expected``.

    On Windows, checkout (autocrlf) and text-mode writes leave CRLF bytes on
    disk, so byte-sensitive SHA-256 checks fail. The canonical release bytes
    are LF; rewriting is safe only when the LF form is provably identical to
    the approved hash.
    """
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() == expected:
        return  # already canonical
    lf_data = data.replace(b"\r\n", b"\n")
    if hashlib.sha256(lf_data).hexdigest() == expected:
        path.write_bytes(lf_data)
        print(
            f"[normalize] {label} rewritten as LF "
            "(Windows text-mode CRLF artefact); hash now matches the manifest",
            flush=True,
        )
    else:
        print(
            f"[normalize] {label} hash does not match the manifest "
            "even after LF normalisation; leaving the file untouched",
            flush=True,
        )


def _normalize_release_files(config: dict, config_rel: str) -> None:
    """Normalise release-artifact files whose hashes the manifest verifies.

    Covers the enriched source and the pipeline config itself; both are
    byte-sensitive inputs of verify_approved_release_artifact.
    """
    release = config.get("pipeline", {}).get("release") or {}
    source = release.get("source")
    manifest_ref = release.get("manifest")
    if not source or not manifest_ref:
        return
    src = REPO_ROOT / source
    manifest_path = REPO_ROOT / manifest_ref
    if not src.exists() or not manifest_path.exists():
        return
    manifest_source = json.loads(manifest_path.read_text(encoding="utf-8")).get(
        "source", {}
    )
    expected = manifest_source.get("candidate_sha256")
    if expected:
        _lf_rewrite_if_matches(src, expected, "enriched source")
    config_expected = manifest_source.get("pipeline_config_sha256")
    config_path = REPO_ROOT / config_rel
    if config_expected and config_path.exists():
        _lf_rewrite_if_matches(config_path, config_expected, "pipeline config")


def collect_evidence(evidence_dir: Path, gate_json: Path, gate_md: Path) -> Path:
    """Assemble the release evidence bundle and write a manifest."""
    manifest: list[dict] = []
    _copy_if_exists(gate_json, evidence_dir, manifest)
    _copy_if_exists(gate_md, evidence_dir, manifest)
    _copy_if_exists(
        REPO_ROOT / "database" / "pipeline" / "pipeline_run_metadata.json",
        evidence_dir,
        manifest,
    )
    _copy_if_exists(
        REPO_ROOT / "database" / "Reports" / "dataset_quality_report.md",
        evidence_dir,
        manifest,
    )
    manifest_path = evidence_dir / "evidence_manifest.json"
    manifest_path.write_text(
        json.dumps(
            {
                "ticket": "DB079",
                "generated_at_utc": datetime.now(timezone.utc).isoformat(),
                "files": manifest,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    return manifest_path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", default=DEFAULT_CONFIG)
    parser.add_argument("--evidence-root", default=DEFAULT_EVIDENCE_ROOT)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run the pipeline in dry-run mode (no Firestore writes).",
    )
    parser.add_argument(
        "--no-seed",
        action="store_true",
        help="Disable the seed stage entirely (safe mode).",
    )
    args = parser.parse_args(argv)

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    evidence_dir = REPO_ROOT / args.evidence_root / stamp
    evidence_dir.mkdir(parents=True, exist_ok=True)

    pipeline_cmd = [
        sys.executable,
        str(PIPELINE),
        "--config",
        args.config,
        "--force",
    ]
    if args.dry_run:
        pipeline_cmd.append("--dry-run")
    if args.no_seed:
        pipeline_cmd.append("--no-seed")
    pipeline_rc = _run(pipeline_cmd, "pipeline")

    # Normalise the enriched source before the gate verifies it against the
    # approved manifest (Windows text-mode writes produce CRLF bytes).
    try:
        config_json = json.loads((REPO_ROOT / args.config).read_text(encoding="utf-8"))
        _normalize_release_files(config_json, args.config)
    except Exception as exc:
        print(f"[normalize] skipped: {exc}", flush=True)

    gate_json = evidence_dir / "database-release-integrity.json"
    gate_md = evidence_dir / "database-release-integrity.md"
    gate_rc = _run(
        [
            sys.executable,
            str(GATE),
            "--mode",
            "structural",
            "--json-output",
            str(gate_json),
            "--markdown-output",
            str(gate_md),
        ],
        "release-gate",
    )

    manifest_path = collect_evidence(evidence_dir, gate_json, gate_md)

    print("\n=== DB079 release candidate summary ===")
    print(f"pipeline exit:     {pipeline_rc}")
    print(f"release gate exit: {gate_rc}")
    print(f"evidence dir:      {evidence_dir}")
    print(f"manifest:          {manifest_path}")
    return gate_rc if pipeline_rc == 0 else pipeline_rc


if __name__ == "__main__":
    raise SystemExit(main())
