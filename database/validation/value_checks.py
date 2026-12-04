"""DB077 - Value-level validation for nutrition and allergen fields.

The contract checks from DB074 verify *structure* (keys exist, types match,
the ``Unknown`` allergen sentinel is used correctly). This module adds
*value-level* checks that catch physically impossible or internally
inconsistent values, for example ``fat_g = 160`` per 100 g, ``sugars``
greater than ``carbohydrates``, or an allergen label outside the known
vocabulary.

These checks run in **warning mode**: findings are reported as evidence but
never block the release gate, so they can be triaged and promoted to hard
errors once the data has been cleaned up (DB076/DB078 handle the actual
data fixes).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

# Physically plausible bounds for per-100 g / per-100 ml values. Values
# outside these ranges cannot occur in real food:
#   - pure fat is the densest nutrient at ~37 kJ (9 kcal) per gram,
#     so 100 g of pure fat is ~3700 kJ / ~900 kcal.
#   - no component can exceed 100 g per 100 g of product.
#   - 100 g of pure salt contains ~40 000 mg of sodium.
NUTRIENT_RANGE_BOUNDS: dict[str, tuple[float, float]] = {
    "energy_kj": (0.0, 4000.0),
    "energy_kcal": (0.0, 1000.0),
    "fat_g": (0.0, 100.0),
    "saturated_fat_g": (0.0, 100.0),
    "carbohydrates_g": (0.0, 100.0),
    "sugars_g": (0.0, 100.0),
    "proteins_g": (0.0, 100.0),
    "salt_g": (0.0, 100.0),
    "sodium_mg": (0.0, 40000.0),
    "fiber_g": (0.0, 100.0),
}

# Relative tolerance for cross-field consistency comparisons. Small
# rounding drift from unit conversion is expected and tolerated.
CONSISTENCY_TOLERANCE = 0.05

# Sodium chloride is ~40% sodium by weight: 1 g of salt ≈ 400 mg sodium.
# Different salt sources vary a bit, so a wider tolerance is used here.
MG_SODIUM_PER_G_SALT = 400.0
SALT_SODIUM_TOLERANCE = 0.15

KJ_PER_KCAL = 4.184

# Allergen vocabulary used by the product contract and the pipeline.
# Anything outside this set is treated as an unrecognised label worth
# triaging (e.g. spelling variants such as "soya" or "milk products").
KNOWN_ALLERGENS: set[str] = {
    "celery",
    "crustaceans",
    "eggs",
    "fish",
    "gluten",
    "lupin",
    "milk",
    "molluscs",
    "mustard",
    "nuts",
    "peanuts",
    "sesame",
    "soybeans",
    "sulphites",
    "sulphur-dioxide-and-sulphites",
    "unknown",
}

# Labels observed in the v1.1 dataset that mean the same as a canonical
# allergen name. Values are lower-cased before lookup, so capitalisation
# never triggers a warning.
ALLERGEN_ALIASES: dict[str, str] = {
    "soy": "soybeans",
    "soya": "soybeans",
    "egg": "eggs",
    "tree nuts": "nuts",
    "tree-nuts": "nuts",
    "crustacea": "crustaceans",
}

# Absolute slack used in addition to the relative tolerance so that tiny
# values (e.g. 0.2 g of sugar) do not trigger spurious warnings.
ABS_SLACK = 0.5


def _to_float(value: Any) -> float | None:
    """Coerce a value to float; non-numeric / bool / None returns None."""
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# Single-record checks
# ---------------------------------------------------------------------------

def _check_ranges(norm: dict[str, Any]) -> list[str]:
    warnings: list[str] = []
    for key, (lo, hi) in NUTRIENT_RANGE_BOUNDS.items():
        raw = norm.get(key)
        if raw is None:
            continue  # missing values are a structural concern, not a value one
        val = _to_float(raw)
        if val is None:
            warnings.append(f"[range] 'nutriments_normalized.{key}' is not numeric: {raw!r}")
            continue
        if val < lo or val > hi:
            warnings.append(
                f"[range] 'nutriments_normalized.{key}' = {val} outside plausible bounds [{lo}, {hi}]"
            )
    return warnings


def _check_consistency(norm: dict[str, Any]) -> list[str]:
    warnings: list[str] = []

    def pair(a_key: str, b_key: str, relation: str) -> None:
        a = _to_float(norm.get(a_key))
        b = _to_float(norm.get(b_key))
        if a is None or b is None:
            return
        if b > a * (1 + CONSISTENCY_TOLERANCE) + ABS_SLACK:
            warnings.append(
                f"[consistency] '{b_key}' ({b}) exceeds '{a_key}' ({a}) for per-100g values"
            )

    # Component nutrients cannot exceed their parent totals.
    pair("fat_g", "saturated_fat_g", "saturated_fat_g <= fat_g")
    pair("carbohydrates_g", "sugars_g", "sugars_g <= carbohydrates_g")

    # Energy values must agree with the kJ/kcal conversion.
    kj = _to_float(norm.get("energy_kj"))
    kcal = _to_float(norm.get("energy_kcal"))
    if kj is not None and kcal is not None:
        expected_kj = kcal * KJ_PER_KCAL
        if max(kj, expected_kj) > 0 and abs(kj - expected_kj) / max(kj, expected_kj) > CONSISTENCY_TOLERANCE:
            warnings.append(
                f"[consistency] energy_kj ({kj}) does not match energy_kcal ({kcal}) "
                f"(expected ~{expected_kj:.1f} kJ per {KJ_PER_KCAL} kJ/kcal)"
            )

    # Sodium and salt must agree: 1 g salt ≈ 400 mg sodium.
    salt_g = _to_float(norm.get("salt_g"))
    sodium_mg = _to_float(norm.get("sodium_mg"))
    if salt_g is not None and sodium_mg is not None:
        expected_sodium = salt_g * MG_SODIUM_PER_G_SALT
        # Below ~5 mg of sodium, source-data rounding dominates the ratio
        # and produces noise; only check meaningful quantities.
        if max(sodium_mg, expected_sodium) >= 5.0:
            drift = abs(sodium_mg - expected_sodium) / max(sodium_mg, expected_sodium)
            if drift > SALT_SODIUM_TOLERANCE:
                warnings.append(
                    f"[consistency] sodium_mg ({sodium_mg}) does not match salt_g ({salt_g}) "
                    f"(expected ~{expected_sodium:.1f} mg sodium per {MG_SODIUM_PER_G_SALT:.0f} mg/g salt)"
                )

    return warnings


def _check_allergens(mapped: dict[str, Any]) -> list[str]:
    warnings: list[str] = []
    allergens = mapped.get("allergens")
    if not isinstance(allergens, list):
        return warnings
    for item in allergens:
        if not isinstance(item, str) or not item.strip():
            continue  # structural layer owns empty/non-string items
        label = item.strip().lower()
        if label in KNOWN_ALLERGENS or label in ALLERGEN_ALIASES:
            continue
        warnings.append(f"[allergen] unrecognised allergen label: {item!r}")
    return warnings


def validate_product_values(mapped: dict[str, Any]) -> list[str]:
    """Return value-level warnings for a mapped product. Empty list = clean.

    ``mapped`` must be a ProductDetail document as produced by
    ``map_enriched_to_product_detail``.
    """
    norm = mapped.get("nutriments_normalized")
    if not isinstance(norm, dict):
        return ["[range] 'nutriments_normalized' must be an object"]

    warnings: list[str] = []
    warnings.extend(_check_ranges(norm))
    warnings.extend(_check_consistency(norm))
    warnings.extend(_check_allergens(mapped))
    return warnings


# ---------------------------------------------------------------------------
# Dataset-level sweep
# ---------------------------------------------------------------------------

def validate_dataset_values(
    input_path: str | Path,
    max_records: int | None = None,
) -> dict[str, Any]:
    """Map every record and collect value-level warnings.

    Returns aggregate statistics plus a bounded list of samples so the
    caller can embed them in gate evidence without dumping thousands of
    lines into CI logs.
    """
    from mapping.map_enriched_to_product_detail import map_enriched_to_product_detail

    input_file = Path(input_path)
    with input_file.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        raise ValueError("Expected list of product records")
    if max_records is not None:
        data = data[:max_records]

    total = len(data)
    products_with_warnings = 0
    warning_counts: dict[str, int] = {}
    samples: list[dict[str, Any]] = []
    error_count = 0

    for record in data:
        barcode = record.get("barcode", "unknown") if isinstance(record, dict) else "unknown"
        try:
            mapped = map_enriched_to_product_detail(record)
            record_warnings = validate_product_values(mapped)
        except Exception as exc:  # mapping failure is structural, keep sweeping
            error_count += 1
            continue
        if record_warnings:
            products_with_warnings += 1
            for message in record_warnings:
                rule = message.split(" ", 1)[0].strip("[]")
                warning_counts[rule] = warning_counts.get(rule, 0) + 1
                if len(samples) < 20:
                    samples.append({"barcode": barcode, "warning": message})

    return {
        "total_records": total,
        "products_with_warnings": products_with_warnings,
        "total_warnings": sum(warning_counts.values()),
        "warning_counts_by_rule": warning_counts,
        "mapping_errors": error_count,
        "samples": samples,
    }
