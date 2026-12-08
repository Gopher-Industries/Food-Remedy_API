# DB079 – Release Runbook: Scripted Manual Steps

**Ticket:** DB079 (Database, Level 2) · **Sprint:** 2 · **Status:** implemented in `scripts/run_release_candidate.py`

## Manual steps before DB079

A release candidate previously required these manual actions, in order:

1. **Re-run the pipeline end to end.** `run_pipeline.py` skips any stage
   whose checkpoint is marked `completed`, so a full re-run required
   remembering to pass `--force` (or deleting `pipeline_checkpoints.json`
   by hand).
2. **Normalise the enriched source on Windows.** The pipeline writes JSON
   in text mode, so on Windows `database/seeding/products_enriched.json`
   lands on disk with CRLF line endings and its SHA-256 no longer matches
   the approved manifest, blocking the release gate. This previously had
   to be fixed by hand before every gate run.
3. **Run the structural release-integrity gate with the right flags.**
   `scripts/database_release_gate.py --mode structural` needed manual
   `--json-output` / `--markdown-output` paths to keep the reports.
4. **Collect the evidence bundle by hand.** The gate reports,
   `database/pipeline/pipeline_run_metadata.json` and
   `database/Reports/dataset_quality_report.md` live in different places
   and had to be gathered manually for the release record.

## After DB079

Steps 1–4 run as a single command:

```
python scripts/run_release_candidate.py
```

Useful variants:

```
python scripts/run_release_candidate.py --dry-run --no-seed   # safe rehearsal, no Firestore writes
python scripts/run_release_candidate.py --dry-run             # full pipeline incl. seed dry-run
```

Each run creates a timestamped evidence directory
(`database/pipeline/release_evidence/<UTC timestamp>/`) containing:

- `database-release-integrity.json` / `.md` — gate reports
- `pipeline_run_metadata.json` — per-stage pipeline stats
- `dataset_quality_report.md` — DB018 quality report (when the seed stage ran)
- `evidence_manifest.json` — machine-readable list of the bundle contents

The command exits non-zero unless the release gate passes, so it can be
used as a release check.

## Still manual (out of scope for DB079)

- `--with-firestore` readback: requires approved credentials, run
  deliberately per release.
- Human approval and merge of the release PR.
- Full scrape → release automation: cross-trimester work; this ticket
  scripted one step only.
