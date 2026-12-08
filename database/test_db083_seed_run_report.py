"""DB083: every seed run persists a machine-readable seed_run_report.json."""

import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from database.seeding.seed_firestore import run

SAMPLE = REPO_ROOT / "database" / "seeding" / "cleanTestSample.json"


def test_dry_run_writes_reconciled_report(tmp_path):
    out = tmp_path / "seeded.json"
    result = run(str(SAMPLE), str(out), {"dry_run": True, "subset": 5})
    assert not result.get("error"), result

    report_file = tmp_path / "seed_run_report.json"
    assert report_file.exists(), "seed_run_report.json was not written next to the output"
    report = json.loads(report_file.read_text(encoding="utf-8"))

    assert report["schema"] == "food-remedy-seed-run-report-v1"
    assert report["status"] == "completed"
    assert report["dry_run"] is True
    assert report["input"]["records_in"] == 5

    # Numbers reconcile with the returned summary (same values as console output)
    assert report["documents"]["total"] == result["summary"]["documents"]["total"]
    assert report["documents"]["written"] == result["summary"]["documents"]["written"]
    assert report["batches"]["failed"] == result["failures"]

    # And reconcile with the seeded evidence file itself
    seeded = json.loads(out.read_text(encoding="utf-8"))
    assert report["documents"]["written"] == len(seeded)


def test_full_sample_report_covers_all_records(tmp_path):
    sample_records = json.loads(SAMPLE.read_text(encoding="utf-8"))
    out = tmp_path / "seeded.json"
    result = run(str(SAMPLE), str(out), {"dry_run": True})
    assert not result.get("error"), result

    report = json.loads((tmp_path / "seed_run_report.json").read_text(encoding="utf-8"))
    assert report["input"]["records_in"] == len(sample_records)
    assert report["documents"]["total"] == len(sample_records)
    assert report["duration_seconds"] >= 0
    assert report["failed_batches"] == []
    assert "batch_size" in report["config"]
    assert "throughput" in report and "docs_per_sec" in report["throughput"]
