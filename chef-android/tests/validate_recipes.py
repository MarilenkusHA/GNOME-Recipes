import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
class Recipes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = json.loads((ROOT / "data.json").read_text())
        cls.data = json.loads((ROOT / "chef-android/app/src/main/assets/recipes.json").read_text())
    def test_source_preserved(self):
        actual = self.data["recipes"]
        self.assertEqual(len(actual), len(self.raw))
        self.assertEqual({r["id"]:r["sourceMarkdown"] for r in actual},
                         {r["id"]:r["markdown"] for r in self.raw})
    def test_catalog_metadata(self):
        raw = {r["id"]: r for r in self.raw}
        allowed = {"leaf", "heart", "bread", "bolt", "star", "pot", "pastry", "oven", "pasta", "catalog"}
        for recipe in self.data["recipes"]:
            for key in ("cookingTime", "catalogLabel", "catalogIcon"):
                value = raw[recipe["id"]][key]
                self.assertIsInstance(value, str)
                self.assertTrue(value.strip())
                self.assertNotIn(value.strip(), ("—", "Скоро"))
                self.assertEqual(value, recipe[key])
            self.assertRegex(recipe["cookingTime"], r"[0-9].*(мин|ч)")
            self.assertIn(recipe["catalogIcon"], allowed)
            self.assertLessEqual(len(recipe["catalogLabel"]), 22)
    def test_structured_recipe_source(self):
        raw = {r["id"]: r for r in self.raw}
        for recipe in self.data["recipes"]:
            source = raw[recipe["id"]]
            self.assertEqual(recipe["groups"], source["stepGroups"])
            for key in ("yieldLabel", "basePortions", "difficulty", "recipeTip"):
                self.assertEqual(recipe[key], source[key])
            for group in recipe["groups"]:
                for step in group["steps"]:
                    self.assertTrue(step["title"].strip())
                    self.assertIn("image", step)
                    if step["image"] is not None:
                        self.assertRegex(step["image"], r"^recipes/images/[0-9]{3}/[0-9A-Za-z-]+\.webp$")
                        self.assertTrue((ROOT / step["image"]).is_file(), step["image"])
    def test_steps_and_timers(self):
        ids = set()
        for recipe in self.data["recipes"]:
            self.assertTrue(recipe["ingredients"])
            self.assertTrue(recipe["groups"])
            for group in recipe["groups"]:
                for step in group["steps"]:
                    self.assertNotIn(step["id"], ids)
                    ids.add(step["id"])
                    self.assertTrue(step["text"])
                    for timer in step["timers"]:
                        self.assertGreater(timer["minSeconds"], 0)
                        self.assertGreaterEqual(timer["maxSeconds"], timer["minSeconds"])
    def test_verified_rolls(self):
        rolls = next(x for x in self.data["recipes"] if x["id"] == 4)
        air = next(g for g in rolls["groups"] if g["title"].startswith("Аэрогриль"))
        self.assertEqual([s["timers"][0]["minSeconds"] for s in air["steps"]], [1320,300])
    def test_ribs(self):
        ribs = next(x for x in self.data["recipes"] if x["id"] == 10)
        meat = next(g for g in ribs["groups"] if g["title"] == "Приготовление рёбер")
        self.assertEqual([t["minSeconds"] for s in meat["steps"] for t in s["timers"]], [7200,600])
        steps = [s for g in ribs["groups"] for s in g["steps"]]
        self.assertEqual(len(steps), 10)
        self.assertEqual(len({s["image"] for s in steps}), 10)
        for step in steps:
            path = ROOT / step["image"]
            header = path.read_bytes()[:12]
            self.assertEqual(header[:4], b"RIFF")
            self.assertEqual(header[8:12], b"WEBP")
    def test_ribs_hd_dimensions(self):
        ribs = next(x for x in self.data["recipes"] if x["id"] == 10)
        for group in ribs["groups"]:
            for step in group["steps"]:
                path = ROOT / step["image"]
                b = path.read_bytes()
                self.assertEqual(b[:4], b"RIFF", path)
                self.assertEqual(b[8:12], b"WEBP", path)
                tag = b[12:16]
                if tag == b"VP8 ":
                    self.assertEqual(b[23:26], b"\x9d\x01\x2a", path)
                    w = int.from_bytes(b[26:28], "little") & 0x3fff
                    h = int.from_bytes(b[28:30], "little") & 0x3fff
                elif tag == b"VP8X":
                    w = 1 + int.from_bytes(b[24:27], "little")
                    h = 1 + int.from_bytes(b[27:30], "little")
                elif tag == b"VP8L":
                    bits = int.from_bytes(b[21:25], "little")
                    w = 1 + (bits & 0x3fff)
                    h = 1 + ((bits >> 14) & 0x3fff)
                else:
                    self.fail(f"Unknown WebP header: {path}")
                self.assertGreaterEqual(w, 1200, path)
                self.assertGreaterEqual(h, 600, path)
                self.assertEqual(w, 2*h, path)
    def test_ingredient_compositions(self):
        directory = ROOT / "recipes/ingredients"
        self.assertTrue(directory.is_dir(), "Ingredient compositions must be published before building")
        for recipe in self.data["recipes"]:
            path = directory / ("%03d.webp" % recipe["id"])
            self.assertTrue(path.is_file(), path)
            header = path.read_bytes()[:12]
            self.assertEqual(header[:4], b"RIFF")
            self.assertEqual(header[8:12], b"WEBP")
    def test_recipe_011(self):
        recipe = next(r for r in self.data["recipes"] if r["id"] == 11)
        source = next(r for r in self.raw if r["id"] == 11)
        self.assertEqual(recipe["ingredients"], source["ingredients"])
        alternatives = [i for i in recipe["ingredients"] if "Крабовые палочки" in i["name"] or "красная рыба" in i["name"]]
        self.assertEqual(len(alternatives), 1)
        self.assertIn("или", alternatives[0]["name"])
        self.assertEqual(recipe["dishImage"], source["dishImage"])
        self.assertTrue((ROOT / recipe["dishImage"]).is_file())
        self.assertEqual(len(recipe["groups"][0]["steps"]), 5)
    def test_paper_texture(self):
        path = ROOT / "chef-android/app/src/main/assets/art/decor/paper_main.webp"
        header = path.read_bytes()[:12]
        self.assertEqual(header[:4], b"RIFF")
        self.assertEqual(header[8:12], b"WEBP")
if __name__ == "__main__":
    unittest.main()
