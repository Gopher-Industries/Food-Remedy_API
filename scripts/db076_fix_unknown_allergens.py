import json
from pathlib import Path
from collections import defaultdict, Counter

from utils.detect_allergens import detect_allergens
from database.Allergens.load_allergens import load_allergens

ROOT = Path(__file__).resolve().parents[1]

RELEASE = ROOT / "database/Release/v1.1/foodremedy_release_v1.1.json"
CONFIG = ROOT / "database/Candidates/db069_candidate_config.json"
REPORT = ROOT / "database/Reports/DB076/allergen_recovery_audit.json"


def load_json(path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def derive_allergens(record, config):
    evidence = {
        "ingredients_text": record.get("ingredientsText"),
        "ingredients_tags": record.get("ingredients"),
        "allergens_tags": record.get("allergens"),
        "traces": record.get("traces"),
        "traces_from_ingredients": record.get("tracesFromIngredients")
    }

    detected = detect_allergens(
        product=evidence,
        keyword_entries=config
    )

    return sorted(set(detected)), evidence


def main():
    release = load_json(RELEASE)
    config = load_json(CONFIG)
    allergen_config = load_allergens()

    affected = [
        r for r in release
        if r.get("allergens") == ["Unknown"]
        or r.get("allergensDetected") == ["Unknown"]
    ]

    barcodes = {str(r["barcode"]) for r in affected}
    sources = defaultdict(list)

    for filename in config["source_files"]:
        print("Reading:", filename)

        for record in load_json(ROOT / filename):
            barcode = str(record.get("barcode", ""))

            if barcode in barcodes:
                sources[barcode].append((filename, record))

    audit = []
    counts = Counter()

    for record in affected:
        barcode = str(record["barcode"])
        matches = sources.get(barcode, [])
        source_evidence = []
        results = set()

        for filename, source in matches:
            detected, evidence = derive_allergens(
                source, allergen_config
            )

            results.add(tuple(detected))

            source_evidence.append({
                "file": filename,
                "evidence": evidence,
                "detected": detected
            })

        proposed = ["Unknown"]

        if not matches:
            status = "Unresolved"
            reason = "No matching source record"

        elif len(results) != 1:
            status = "Unresolved"
            reason = "Conflicting source results"

        else:
            detected = list(next(iter(results)))

            if detected and not any(
                v.lower() in ("unknown", "none")
                for v in detected
            ):
                status = "Review required"
                reason = "Potential allergen evidence detected"
                proposed = detected
            else:
                status = "Unresolved"
                reason = "No recognised allergen evidence"

        counts[status] += 1

        audit.append({
            "barcode": barcode,
            "productName": record.get("productName"),
            "original": record.get("allergens"),
            "proposed": proposed,
            "status": status,
            "reason": reason,
            "sources": source_evidence
        })

    REPORT.parent.mkdir(parents=True, exist_ok=True)

    REPORT.write_bytes(
        (json.dumps(audit, indent=2, ensure_ascii=False)
         + "\n").encode("utf-8")
    )

    print("\n===== DB076 RECOVERY AUDIT =====")
    print("Total release records:", len(release))
    print("Affected records:", len(affected))
    print("Recovery candidates:", counts["Review required"])
    print("Unresolved:", counts["Unresolved"])
    print("Report:", REPORT)
    print("Original release unchanged.")


if __name__ == "__main__":
    main()
