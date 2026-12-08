# DB083 – Seed Run Report (Pipeline Observability)

**Ticket:** DB083 (Database, Level 2) · **Sprint:** 2 · **Status:** implemented in `database/seeding/seed_firestore.py`

## What it is

Every completed seed run now writes a machine-readable JSON report next to
the seeded evidence file:

- **Location:** `database/seeding/seed_run_report.json` (same directory as
  `seeded_products.json`)
- **Written by:** `seed_firestore.run()` — both dry-run and real runs
- **Console output:** unchanged (human-readable); the JSON report is additive

## Schema (`food-remedy-seed-run-report-v1`)

| Field | Meaning |
| --- | --- |
| `schema` | Schema identifier, versioned |
| `status` | `completed` or `failed` (any batch failure) |
| `generated_at_utc` | ISO-8601 timestamp of the run |
| `dry_run` | Whether Firestore writes were simulated |
| `duration_seconds` | Elapsed wall time of the run |
| `input.path` / `input.sha256` / `input.records_in` | Input file identity and record count (after subset) |
| `output.path` / `output.evidence_written` | Seeded-evidence file; `false` when a partial failure suppresses it |
| `config` | `batch_size`, `writes_per_second_limit`, `max_retries`, `validate_before_seed`, `subset` |
| `batches` | `total`, `completed`, `failed` |
| `documents` | `total`, `written`, `failed`, `skipped` |
| `success_rate_pct` | Written / (written + failed) × 100 |
| `throughput` | `docs_per_sec`, `avg_batch_time_sec` |
| `failed_batches` | `[{batch, error}]` — failure reasons per failed batch |

## Reconciliation

- `documents.*` and `batches.*` match the console `SEEDING SUMMARY` block of
  the same run.
- `documents.written` equals the record count of `seeded_products.json`
  produced by the same run.
- `input.records_in` equals the record count of the input file after any
  `--subset` trimming; for a full release run it must equal the manifest's
  candidate record count (`release_validation_manifest.json`).

## Coordination notes

- **DB079 (same owner):** once DB079 merges, add `seed_run_report.json` to
  `collect_evidence()` in `scripts/run_release_candidate.py` so the report
  lands in the release evidence bundle automatically.
- **DB071:** this ticket touches `seed_firestore.run()`; whichever of DB071
  and DB083 merges second needs a small rebase (changes are in different
  sections of `run()`).
