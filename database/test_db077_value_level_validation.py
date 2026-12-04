"""DB077 - Value-level validation tests for nutrition and allergen fields.

Structural contract checks (DB074) verify keys and types; these tests
cover the value-level layer: plausible ranges, cross-field consistency
and allergen vocabulary. The checks run in warning mode, so they report
problems without blocking the release gate.
"""

from __future__ import annotations

from pathlib import Path

from database.validation.value_checks import (
    validate_dataset_values,
    validate_product_values,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def _mapped(norm=None, allergens=None):
    """Minimal mapped ProductDetail document for value checks."""
    return {
        "nutriments_normalized": norm if norm is not None else {},
        "allergens": allergens if allergens is not None else [],
    }


CLEAN_NORM = {
    # 3160 kJ / 4.184 ≈ 755.3 kcal  -> consistent
    "energy_kj": 3160.0,
    "energy_kcal": 755.3,
    "fat_g": 4.0,
    "saturated_fat_g": 2.0,
    "carbohydrates_g": 56.0,
    "sugars_g": 28.0,
    "proteins_g": 28.0,
    "salt_g": 1.7,      # 1.7 g salt ≈ 680 mg sodium  -> consistent
    "sodium_mg": 680.0,
    "fiber_g": 8.0,
}


# --- range checks -----------------------------------------------------------

def test_clean_record_has_no_warnings():
    assert validate_product_values(_mapped(norm=CLEAN_NORM)) == []


def test_out_of_bounds_value_is_flagged():
    norm = {**CLEAN_NORM, "fat_g": 160.0, "energy_kj": 11000.0}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("fat_g" in w for w in warnings)
    assert any("energy_kj" in w for w in warnings)


def test_negative_value_is_flagged():
    norm = {**CLEAN_NORM, "proteins_g": -1.0}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("proteins_g" in w for w in warnings)


def test_non_numeric_value_is_flagged():
    norm = {**CLEAN_NORM, "energy_kj": "not-a-number"}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("not numeric" in w for w in warnings)


def test_missing_norm_key_is_not_flagged():
    """Missing values are structural concerns, not value-level ones."""
    norm = {**CLEAN_NORM}
    norm.pop("fiber_g")
    assert validate_product_values(_mapped(norm=norm)) == []


# --- consistency checks -----------------------------------------------------

def test_saturated_fat_exceeding_total_fat_is_flagged():
    norm = {**CLEAN_NORM, "fat_g": 2.0, "saturated_fat_g": 5.0}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("saturated_fat_g" in w for w in warnings)


def test_sugars_exceeding_carbohydrates_is_flagged():
    norm = {**CLEAN_NORM, "carbohydrates_g": 1.0, "sugars_g": 45.8}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("sugars_g" in w for w in warnings)


def test_energy_kj_kcal_mismatch_is_flagged():
    norm = {**CLEAN_NORM, "energy_kj": 400.0, "energy_kcal": 400.0}
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("energy_kj" in w for w in warnings)


def test_salt_sodium_mismatch_is_flagged():
    norm = {**CLEAN_NORM, "salt_g": 10.0, "sodium_mg": 100.0}  # expect ~4000 mg
    warnings = validate_product_values(_mapped(norm=norm))
    assert any("sodium_mg" in w for w in warnings)


def test_micro_scale_salt_sodium_not_flagged():
    """Rounding noise dominates below ~5 mg sodium; skip micro values."""
    norm = {**CLEAN_NORM, "salt_g": 0.001, "sodium_mg": 0.48}
    assert validate_product_values(_mapped(norm=norm)) == []


# --- allergen vocabulary ----------------------------------------------------

def test_unrecognised_allergen_label_is_flagged():
    warnings = validate_product_values(_mapped(allergens=["Gluten Free"]))
    assert any("unrecognised allergen" in w for w in warnings)


def test_allergen_aliases_and_capitalisation_not_flagged():
    mapped = _mapped(allergens=["Soy", "Egg", "Tree Nuts", "Crustacea", "Milk", "Unknown"])
    assert validate_product_values(mapped) == []


# --- dataset sweep ----------------------------------------------------------

def test_dataset_sweep_reports_aggregates_and_samples():
    dataset = REPO_ROOT / "database/Release/v1.1/foodremedy_release_v1.1.json"
    report = validate_dataset_values(dataset, max_records=200)

    assert report["total_records"] == 200
    assert report["mapping_errors"] == 0
    assert report["total_warnings"] == sum(report["warning_counts_by_rule"].values())
    assert len(report["samples"]) <= 20
    for sample in report["samples"]:
        assert "barcode" in sample and "warning" in sample
        assert sample["warning"].startswith("[")
