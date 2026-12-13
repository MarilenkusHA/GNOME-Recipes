import unittest, json, re
from pathlib import Path
from common import STANDARD, load
from validate_recipe import select_advice
P=STANDARD/"migration"
class Editorial31(unittest.TestCase):
    def setUp(self):
        self.base=load(P/"catalog.json")
        self.ed=load(P/"editorial31/editorial.json")
    def test_all_steps_and_originals(self):
        self.assertEqual(len(self.ed["recipes"]),12)
        count=0
        for a,b in zip(self.base,self.ed["recipes"]):
            self.assertEqual(a["id"],b["id"])
            steps=[s for g in a["stepGroups"] for s in g["steps"]]
            self.assertEqual([s["id"] for s in steps],[s["id"] for s in b["steps"]])
            for s,e in zip(steps,b["steps"]):
                self.assertEqual(e["originalText"],s["text"])
                self.assertNotEqual(e["text"],s["text"])
                self.assertTrue(e["text"].strip())
                self.assertEqual([t["id"] for t in s["timers"]],[t["id"] for t in e["timers"]])
                count+=1
        self.assertEqual(count,91)
    def test_route_estimates(self):
        count=0
        for a,b in zip(self.base,self.ed["recipes"]):
            self.assertEqual([m["id"] for m in a["methods"]] or [None],[m["methodId"] for m in b["estimates"]])
            for e in b["estimates"]:
                t=e["time"];self.assertTrue(t["estimated"])
                self.assertLessEqual(t["activeMinutes"],t["maxMinutes"])
                self.assertLessEqual(t["minMinutes"],t["maxMinutes"])
                self.assertLessEqual(*e["activeRange"]);self.assertLessEqual(*e["passiveRange"])
                count+=1
        self.assertEqual(count,16)
    def test_shopping_and_raw(self):
        count=0
        for a,b in zip(self.base,self.ed["recipes"]):
            self.assertEqual([i["id"] for i in a["ingredientDetails"]],[i["id"] for i in b["ingredients"]])
            for i,j in zip(a["ingredientDetails"],b["ingredients"]):
                self.assertEqual((i["productId"],i["quantity"]["raw"]),(j["productId"],j["raw"]))
                if j["productId"]=="pasta_water":self.assertFalse(j["shopping"])
                if j["productId"]=="crab_or_red_fish":self.assertIsNone(j["shopping"]);self.assertEqual(len(j["selection"]),2)
                if a["id"]==12 and j["productId"]=="butter":
                    self.assertTrue(j["shopping"]);self.assertTrue(j["required"]);self.assertFalse(j["scalable"])
                count+=1
        self.assertEqual(count,99)
    def test_timers_and_priority(self):
        ss=[s for r in self.ed["recipes"] for s in r["steps"]]
        self.assertEqual(sum(len(s["timers"]) for s in ss),45)
        for s in ss:
            if s["advice"] and s["advice"]["type"]=="warning": self.assertEqual(select_advice(s["advice"],True)["type"],"warning")
            self.assertTrue(all(isinstance(t["waiting"],bool) for t in s["timers"]))
        for id,minutes in [("3-rest","5 минут"),("4-rest","5–7 минут")]:
            self.assertIn(minutes,next(s["text"] for s in ss if s["id"]==id))
    def test_overview_and_character_manifest(self):
        for a,b in zip(self.base,self.ed["recipes"]):
            self.assertEqual([(o["id"],o["stepIds"],o["methodId"]) for o in a["overview"]],[(o["id"],o["stepIds"],o["methodId"]) for o in b["overview"]])
        self.assertEqual(set(self.ed["characters"]),{"tip","warning","waiting","success"})
        for k,x in self.ed["characters"].items():
            self.assertEqual(x["file"],f"gnome_{k}.webp")
            self.assertRegex(x["sha256"],r"^[a-f0-9]{64}$")

    def test_purchase_preview_not_per_step(self):
        from build_editorial31 import shopping_plan
        for r,e in zip(self.base,self.ed["recipes"]):
            p=shopping_plan(r,e)
            all_ids=[i for k in ("lines","pending","excluded") for row in p[k] for i in row["sourceIds"]]
            self.assertCountEqual(all_ids,[x["id"] for x in r["ingredientDetails"]])
            self.assertEqual(len(all_ids),len(set(all_ids)))
        p=shopping_plan(self.base[5],self.ed["recipes"][5])
        self.assertEqual(next(x for x in p["lines"] if x["productId"]=="sugar")["quantity"]["value"],170)
        self.assertEqual(next(x for x in p["lines"] if x["productId"]=="butter")["quantity"]["value"],110)
        p=shopping_plan(self.base[5],self.ed["recipes"][5],24)
        self.assertEqual(next(x for x in p["lines"] if x["productId"]=="sugar")["quantity"]["value"],340)
        self.assertFalse(any(x["productId"]=="pasta_water" for x in shopping_plan(self.base[8],self.ed["recipes"][8])["lines"]))
        p=shopping_plan(self.base[10],self.ed["recipes"][10])
        self.assertEqual([x["pendingKind"] for x in p["pending"] if x["productId"]=="crab_or_red_fish"],["one-choice"])
        self.assertFalse(any(x["productId"] in ("crab_sticks","red_fish") for x in p["lines"]))
        p=shopping_plan(self.base[11],self.ed["recipes"][11],24)
        butter=next(x for x in p["lines"] if x["productId"]=="butter")
        self.assertEqual(butter["raw"],["по необходимости"])
        self.assertEqual(len(butter["sourceIds"]),1)
