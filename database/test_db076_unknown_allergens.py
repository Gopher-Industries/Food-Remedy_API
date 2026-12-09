import pytest

from utils.detect_allergens import detect_allergens
from utils.missing_value_utils import normalize_allergens
from database.Allergens.load_allergens import load_allergens


@pytest.mark.parametrize("keyword, expected", [
    ("peanuts", "Peanuts"),
    ("soybeans", "Soy"),
    ("eggs", "Egg"),
    ("sulphites", "Sulphites"),
    ("sulphur-dioxide-and-sulphites", "Sulphites"),
])
def test_missing_allergen_keywords(keyword, expected):
    result = detect_allergens(
        product={"allergens_tags": [keyword]},
        keyword_entries=load_allergens()
    )

    assert expected in result


def test_multiple_allergens():
    result = detect_allergens(
        product={
            "ingredients_text": "Contains wheat and peanuts"
        },
        keyword_entries=load_allergens()
    )

    assert set(result) == {"Gluten", "Peanuts"}


def test_missing_evidence_remains_unknown():
    result = detect_allergens(
        product={"ingredients_text": ""},
        keyword_entries=load_allergens()
    )

    assert normalize_allergens(result) == ["Unknown"]


def test_peanut_free_statement():
    result = detect_allergens(
        product={"ingredients_text": "peanut-free"},
        keyword_entries=load_allergens()
    )

    assert "Peanuts" not in result