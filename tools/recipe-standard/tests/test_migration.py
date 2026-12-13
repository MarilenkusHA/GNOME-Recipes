import copy, unittest
from check_migration import assert_legacy, MIGRATION
from common import load
from validate_recipe import routes

class MigrationRegressionTests(unittest.TestCase):
    def setUp(self):
        self.catalog=load(MIGRATION/"catalog.json")
    def test_candidate_files_match_and_draft(self):
        self.assertEqual(len(self.catalog),12)
        for r in self.catalog:
            self.assertEqual(r,load(MIGRATION/("recipe-%03d.json"%r["id"])))
            self.assertEqual(r["status"],"draft")
    def test_routes_and_overviews(self):
        for r in self.catalog:
            expected=[[s["id"] for i in rt for s in r["stepGroups"][i]["steps"]] for rt in routes(r["id"],r["stepGroups"])]
            actual=[m["routeStepIds"] for m in r["methods"]] or [[s["id"] for g in r["stepGroups"] for s in g["steps"]]]
            self.assertEqual(expected,actual)
            for m in r["methods"] or [{"id":None,"routeStepIds":actual[0]}]:
                self.assertEqual([x for o in r["overview"] if o["methodId"] in (None,m["id"]) for x in o["stepIds"]],m["routeStepIds"])
    def test_legacy_temperature_and_timer_mutation_detected(self):
        old=copy.deepcopy(self.catalog[0]); new=copy.deepcopy(old)
        new["stepGroups"][0]["steps"][3]["timers"][0]["minSeconds"]+=1
        with self.assertRaises(AssertionError):assert_legacy(old,new,old["ingredients"])
        new=copy.deepcopy(old);new["stepGroups"][0]["steps"][0]["text"]="changed"
        with self.assertRaises(AssertionError):assert_legacy(old,new,old["ingredients"])
    def test_inventory_and_advice_types(self):
        ss=[s for r in self.catalog for g in r["stepGroups"] for s in g["steps"]]
        self.assertEqual(len(ss),91);self.assertEqual(sum(len(s["timers"]) for s in ss),45)
        self.assertEqual(sum(bool(s["image"]) for s in ss),90)
        self.assertEqual(sum(len(r["ingredients"]) for r in self.catalog),99)
        self.assertTrue(all(not s["advice"] or s["advice"]["type"] in ("tip","warning","waiting") for s in ss))
        self.assertTrue(all(r["successAdvice"]["type"]=="success" for r in self.catalog))
