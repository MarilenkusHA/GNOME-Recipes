"""ART-09 integration tests across ART-04/05/06/07/08 and control recipes."""
from __future__ import annotations

import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from agent_artwork_manifest import build_manifest, validate_manifest
from agent_artwork_queue import inventory, manifest_path, prompt_document
from agent_completion import evaluate, fingerprint
from agent_recipe_check import ROOT, validate_addition, verify_recipe
from agent_recipe_text import validate_text
from ingredient_choices import (
    ChoiceValidationError,
    validate_catalog,
    validate_ingredient_choices,
)

BORSH_REF = "d97933ab8a0ace1a744abb65935229a6b53dcbdd"
KURNIK_REF = "ea2351a01a09807cf7b7c22c4ce5eebbb17f228d"
REQUESTS_014 = {
    "Лавровый лист": "bay_leaf",
    "Чёрный перец горошком": "black_peppercorns",
    "Душистый перец": "allspice",
    "Свёкла": "beetroot",
    "Белокочанная капуста": "cabbage",
    "Укроп": "dill",
    "Петрушка": "parsley",
    "Чёрный молотый перец": "ground_black_pepper",
    "Красный сладкий перец": "bell_pepper",
    "Уксус 9%": "vinegar",
    "Чесночные пампушки": "garlic_buns",
}
REQUESTS_015 = [
    {"product": "Молоко", "path": "recipes/product-icons/milk.webp"},
    {"product": "Яйца", "path": "recipes/product-icons/eggs.webp"},
    {"product": "Пшеничная мука", "path": "recipes/product-icons/flour.webp"},
    {"product": "Сливки 20%", "path": "recipes/product-icons/cream.webp"},
    {"product": "Сливочное масло", "path": "recipes/product-icons/butter.webp"},
    {"product": "Сметана 20%", "path": "recipes/product-icons/sour_cream_20.webp"},
    {"product": "Рис сухой", "path": "recipes/product-icons/rice.webp"},
    {"product": "Зелёный лук", "path": "recipes/product-icons/green_onion.webp"},
    {"product": "Укроп", "path": "recipes/product-icons/dill.webp"},
    {"product": "Чёрный молотый перец", "path": "recipes/product-icons/black_pepper.webp"},
]


def git(root: Path, *args: str) -> str:
    return subprocess.check_output(
        ["git", "-C", str(root), *args],
        stderr=subprocess.PIPE,
        encoding="utf-8",
    ).strip()


def load_recipe(ref: str, recipe_id: int) -> dict:
    rows = json.loads(git(ROOT, "show", ref + ":data.json"))
    return next(row for row in rows if row["id"] == recipe_id)


def requests_for_014(recipe: dict) -> list[dict]:
    base = {row["name"] for row in recipe["ingredients"]}
    return [
        {"product": name, "path": "recipes/product-icons/" + key + ".webp"}
        for name, key in REQUESTS_014.items()
        if name in base
    ]


class Art09IntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.borsch = load_recipe(BORSH_REF, 14)
        cls.kurnik = load_recipe(KURNIK_REF, 15)

    def test_parallel_icon_reservations(self):
        from agent_recipe_text import audit_icons
        name="  ЧЕРНЫЙ   молотый Перец "
        recipe={"ingredients":[{"name":name}]}
        expected="recipes/product-icons/ground_black_pepper.webp"
        self.assertEqual(audit_icons(ROOT,recipe,[])[name],expected)
        recipe["ingredients"][0]["iconKey"]="black_peppercorns"
        with self.assertRaisesRegex(ValueError,"Choice icon mismatch"):
            audit_icons(ROOT,recipe,[])

    def test_control_recipes_pass_draft_and_block_strict_final(self):
        for name, recipe, missing_icon in (
            ("014", self.borsch, "bell_pepper"),
            ("015", self.kurnik, "chicken"),
        ):
            with self.subTest(recipe=name):
                self.assertTrue(validate_text(recipe))
                validate_ingredient_choices(recipe, root=ROOT, require_icons=False)
                present, missing = verify_recipe(recipe, ROOT, assembly=True)
                self.assertEqual(present, set())
                self.assertTrue(missing)
                self.assertEqual(len(missing), len(set(missing)))
                with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey: " + missing_icon):
                    validate_ingredient_choices(recipe, root=ROOT)
                with self.assertRaises(ValueError):
                    verify_recipe(recipe, ROOT, assembly=False)

        with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey"):
            validate_catalog([self.kurnik], root=ROOT)
        validate_catalog([self.kurnik], root=ROOT, require_icons=False)

    def test_manifests_cover_variants_and_share_one_icon_per_icon_key(self):
        manifest_014 = build_manifest(ROOT, self.borsch, requests_for_014(self.borsch))
        self.assertEqual(manifest_014["count"], 29)
        self.assertEqual(len(manifest_014["missingProductIcons"]), 11)
        self.assertEqual(validate_manifest(ROOT, self.borsch, manifest_014)["count"], 29)
        queue_014 = inventory(self.borsch, ROOT, icon_requests=manifest_014["missingProductIcons"])
        self.assertIn("Красный сладкий перец", queue_014["productIconAudit"]["products"])

        manifest_015 = build_manifest(ROOT, self.kurnik, REQUESTS_015)
        self.assertEqual(manifest_015["count"], 28)
        self.assertEqual(len(manifest_015["missingProductIcons"]), 17)
        self.assertEqual(validate_manifest(ROOT, self.kurnik, manifest_015), manifest_015)
        queue_015 = inventory(self.kurnik, ROOT, icon_requests=manifest_015["missingProductIcons"])
        self.assertFalse(queue_015["publicationApproved"])
        self.assertEqual(queue_015["required"], 28)
        still = next(job for job in queue_015["jobs"] if job["kind"] == "still")
        for name in ("Филе куриного бедра", "Шампиньоны", "Сыр гауда"):
            self.assertIn(name, still["subject"])
        self.assertNotIn("Мускатный орех", still["subject"])
        products = queue_015["productIconAudit"]["products"]
        for name in ("Филе куриного бедра", "Куриная грудка", "Шампиньоны", "Вешенки",
                     "Сыр гауда", "Сыр российский", "Мускатный орех"):
            self.assertIn(name, products)

        shared = {
            "recipes/product-icons/chicken.webp": ("Филе куриного бедра", "Куриная грудка"),
            "recipes/product-icons/mushrooms.webp": ("Шампиньоны", "Вешенки"),
            "recipes/product-icons/cheese.webp": ("Сыр гауда", "Сыр российский"),
        }
        jobs = [job for job in queue_015["jobs"] if job["kind"] == "product-icon"]
        by_path = {job["path"]: job for job in jobs}
        for path, names in shared.items():
            self.assertIn(path, by_path)
            self.assertEqual([job["path"] for job in jobs].count(path), 1)
            for name in names:
                self.assertIn(name, by_path[path]["subject"])

        document = prompt_document(queue_015)
        self.assertIn("Количество изображений: 28", document)
        self.assertIn("Новых изображений: 26. Повторно использовать: 2.", document)
        for key in ("ground_black_pepper", "dill"):
            path=f"recipes/product-icons/{key}.webp"
            self.assertIn(path,manifest_014["iconInventory"].values())
            self.assertIn(path,manifest_015["iconInventory"].values())
            self.assertIn(f"{key}.webp — общий оригинал",document)
            self.assertNotIn(f"named exactly {key}.webp",document)
            self.assertIn(f"named exactly {key}.webp",prompt_document(queue_014))
        self.assertNotIn("/black_pepper.webp",document)
        self.assertIn("recipes/product-icons/black_peppercorns.webp",manifest_014["iconInventory"].values())
        for path in (*shared, "recipes/product-icons/nutmeg.webp"):
            self.assertIn("Path: " + path, document)
            self.assertIn("Target key: ", document)
        self.assertIn("Deliver a ready WebP file named exactly chicken.webp", document)

    def test_combined_choices_and_methods_stays_blocked(self):
        mixed = copy.deepcopy(self.kurnik)
        mixed["methodGroups"] = [{
            "id": "appliance",
            "required": True,
            "defaultOptionId": "oven",
            "options": [{"id": "oven", "title": "Духовка"}],
        }]
        mixed["conditionalInstructions"] = {"version": 1}
        with self.assertRaisesRegex(ChoiceValidationError, "conditionalInstructions"):
            validate_ingredient_choices(mixed, root=ROOT, require_icons=False)

    def test_015_isolated_lifecycle_manifest_prompts_and_strict_gate(self):
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            work = td / "work"
            remote = td / "remote.git"
            subprocess.run(
                ["git", "clone", "-q", "--shared", "--no-checkout", str(ROOT), str(work)],
                check=True,
            )
            git(work, "checkout", "-q", "--detach", "HEAD")
            # Exercise uncommitted integration code during local development too.
            for source in (ROOT / "recipes").glob("*.py"):
                shutil.copy2(source, work / "recipes" / source.name)
            shutil.copy2(ROOT / "recipes" / "client-icon-map.json", work / "recipes" / "client-icon-map.json")
            git(work, "config", "user.name", "ART-09 Test")
            git(work, "config", "user.email", "test@example.invalid")
            git(work, "add", "recipes")
            git(work, "commit", "--allow-empty", "-qm", "integration infrastructure snapshot")

            main_rows = json.loads(git(work, "show", "HEAD:data.json"))
            base_rows = main_rows + [copy.deepcopy(self.borsch)]
            (work / "data.json").write_text(json.dumps(base_rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            git(work, "add", "data.json")
            git(work, "commit", "-qm", "control recipe 014 base")

            git(work, "switch", "-q", "-C", "main")
            subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
            git(work, "remote", "set-url", "origin", str(remote))
            git(work, "push", "-q", "origin", "main")
            git(work, "fetch", "-q", "origin")
            branch = "recipe/work-015-integration-test"
            git(work, "switch", "-q", "-c", branch)

            head_rows = base_rows + [copy.deepcopy(self.kurnik)]
            (work / "data.json").write_text(json.dumps(head_rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            git(work, "add", "data.json")
            git(work, "commit", "-qm", "control recipe 015 draft")
            git(work, "push", "-q", "-u", "origin", branch)

            settings = json.loads((work / "recipes" / "agent-settings.json").read_text(encoding="utf-8"))
            contract = json.loads((work / "recipes" / "editor-contract.json").read_text(encoding="utf-8"))
            first = evaluate(
                self.kurnik,
                work,
                settings,
                contract,
                {
                    "recipeFingerprint": fingerprint(self.kurnik),
                    "missingProductIcons": REQUESTS_015,
                },
            )
            self.assertEqual(first["state"], "save-artwork-manifest")
            self.assertFalse(first["recipeSuccess"])
            manifest = first["manifest"]
            self.assertEqual(manifest["count"], 28)

            manifest_file = work / manifest_path(self.kurnik)
            manifest_file.parent.mkdir(parents=True)
            manifest_file.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            git(work, "add", manifest_path(self.kurnik))
            git(work, "commit", "-qm", "commit artwork handoff manifest")
            git(work, "push", "-q", "origin", branch)

            second = evaluate(self.kurnik, work, settings, contract, None)
            self.assertEqual(second["state"], "await-user-artwork")
            self.assertTrue(second["finalAllowed"])
            self.assertFalse(second["recipeSuccess"])
            self.assertEqual(set(second["pendingPaths"]), {target["path"] for target in manifest["targets"]})
            self.assertEqual(second["handoff"]["targets"], manifest["targets"])

            assembly = validate_addition(
                base_rows,
                head_rows,
                work,
                {"data.json", manifest_path(self.kurnik)},
                assembly=True,
            )
            self.assertEqual(assembly[0]["id"], 15)
            self.assertEqual(assembly[1], set())
            self.assertEqual(len(assembly[2]), 14)
            with self.assertRaisesRegex(ChoiceValidationError, "unknown or missing iconKey"):
                verify_recipe(self.kurnik, work, assembly=False)

            prompts = td / "prompts.md"
            env = {**os.environ, "GITHUB_REF_NAME": branch}
            subprocess.run(
                [
                    sys.executable,
                    str(work / "recipes" / "agent_artwork_queue.py"),
                    "--root", str(work),
                    "--id", "15",
                    "--work-branch", branch,
                    "--prompts-out", str(prompts),
                ],
                cwd=work,
                env=env,
                check=True,
                stdout=subprocess.DEVNULL,
            )
            document = prompts.read_text(encoding="utf-8")
            self.assertIn("Количество изображений: 28", document)
            self.assertIn("recipes/product-icons/chicken.webp", document)
            self.assertIn("recipes/images/015/15-4-1.webp", document)
            self.assertIn("recipes/images/015/15-5-1.webp", document)


if __name__ == "__main__":
    unittest.main()
