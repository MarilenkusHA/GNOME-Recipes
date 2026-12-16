"""Regression tests for the shared ingredientChoices v1 server validator."""
from __future__ import annotations

import contextlib
import copy
import io
import json
import tempfile
import unittest
from pathlib import Path

import validate as canonical_validator
from ingredient_choices import (
    ChoiceValidationError,
    load_icon_registry,
    validate_catalog,
    validate_ingredient_choices,
)

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_PATH = ROOT / "recipes" / "fixtures" / "ingredient-choices" / "cases.json"


class IngredientChoicesContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        cls.cases = cls.fixture["cases"]

    def test_fixture_inventory_is_well_formed(self):
        self.assertEqual(self.fixture["schema"], 1)
        self.assertEqual(self.fixture["contract"], "ingredientChoices/v1")
        case_ids = [case["id"] for case in self.cases]
        self.assertEqual(len(case_ids), len(set(case_ids)), "fixture case IDs must be unique")
        self.assertGreaterEqual(sum(case["expected"]["server"] for case in self.cases), 5)
        self.assertGreaterEqual(sum(not case["expected"]["server"] for case in self.cases), 20)

    def test_all_fixture_expectations_use_real_registry(self):
        registry = load_icon_registry(ROOT)
        self.assertTrue(set(self.fixture["icons"]).issubset(registry))
        for icon in self.fixture["icons"]:
            self.assertTrue((ROOT / "recipes" / "product-icons" / (icon + ".webp")).is_file(), icon)

        for case in self.cases:
            with self.subTest(case=case["id"]):
                if case["expected"]["server"]:
                    validate_ingredient_choices(case["recipe"], root=ROOT)
                else:
                    with self.assertRaises(ChoiceValidationError):
                        validate_ingredient_choices(case["recipe"], root=ROOT)

    def test_catalog_helper_enforces_same_rule(self):
        valid = next(case for case in self.cases if case["expected"]["server"])
        invalid = next(case for case in self.cases if case["id"] == "invalid-version")
        validate_catalog([valid["recipe"]], root=ROOT)
        with self.assertRaisesRegex(ChoiceValidationError, "Recipe 909: ingredientChoices: unsupported version"):
            validate_catalog([invalid["recipe"]], root=ROOT)

    def test_all_published_recipes_remain_valid(self):
        catalog = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        for recipe in catalog:
            with self.subTest(recipe=recipe["id"]):
                validate_ingredient_choices(recipe, root=ROOT)
        validate_catalog(catalog, root=ROOT)

    def test_canonical_validator_is_wired_to_shared_rule(self):
        catalog = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
        recipe = copy.deepcopy(catalog[0])
        recipe["ingredientChoices"] = {
            "version": 2,
            "recipeId": recipe["id"],
            "groups": [],
        }
        recipe.pop("ingredientImage", None)
        for ingredient in recipe.get("ingredients", []):
            ingredient.pop("image", None)
        for group in recipe.get("stepGroups", []):
            for step in group.get("steps", []):
                step.pop("image", None)

        original_root = canonical_validator.ROOT
        try:
            with tempfile.TemporaryDirectory() as temp:
                temp_root = Path(temp)
                (temp_root / "data.json").write_text(
                    json.dumps([recipe], ensure_ascii=False),
                    encoding="utf-8",
                )
                canonical_validator.ROOT = temp_root
                stderr = io.StringIO()
                with contextlib.redirect_stderr(stderr):
                    result = canonical_validator.main()
        finally:
            canonical_validator.ROOT = original_root

        self.assertEqual(result, 1)
        self.assertIn("ingredientChoices: unsupported version", stderr.getvalue())

    def test_validator_does_not_touch_absent_choices(self):
        recipe = {"id": 1, "basePortions": 0, "ingredients": []}
        validate_ingredient_choices(recipe, root=ROOT)

    def test_draft_mode_defers_only_missing_icon_files(self):
        valid = copy.deepcopy(next(case for case in self.cases if case["id"] == "valid-optional"))
        valid["recipe"]["ingredientChoices"]["groups"][0]["options"][0]["iconKey"] = "planned_icon"
        validate_ingredient_choices(valid["recipe"], root=ROOT, require_icons=False)
        with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey"):
            validate_ingredient_choices(valid["recipe"], root=ROOT)
        validate_catalog([valid["recipe"]], root=ROOT, require_icons=False)
        with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey"):
            validate_catalog([valid["recipe"]], root=ROOT)

        for case in self.cases:
            if case["expected"]["server"]:
                continue
            if case["id"] in {"invalid-unknown-icon", "control-recipe-014"}:
                validate_ingredient_choices(case["recipe"], root=ROOT, require_icons=False)
                with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey"):
                    validate_ingredient_choices(case["recipe"], root=ROOT)
                continue
            with self.subTest(case=case["id"]):
                with self.assertRaises(ChoiceValidationError):
                    validate_ingredient_choices(case["recipe"], root=ROOT, require_icons=False)


if __name__ == "__main__":
    unittest.main()
