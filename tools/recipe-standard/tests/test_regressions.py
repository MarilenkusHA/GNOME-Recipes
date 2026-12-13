"""Independent-audit regressions. Original 60 tests are unchanged."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from common import ROOT, STANDARD, load
from test_standard import check, codes, example


class CatalogRegression(unittest.TestCase):
    def run_catalog(self, records=None, *, raw=None):
        with tempfile.TemporaryDirectory() as tmp:
            src=Path(tmp)/"catalog.json"
            report=Path(tmp)/"report.json"
            src.write_text(json.dumps(records,ensure_ascii=False) if raw is None else raw,encoding="utf-8")
            before=src.read_bytes()
            result=subprocess.run(
                [sys.executable,str(ROOT/"tools/recipe-standard/validate_catalog.py"),
                 "--mode","catalog","--catalog",str(src),"--json-report",str(report)],
                capture_output=True,text=True,encoding="utf-8",timeout=30)
            self.assertNotIn("Traceback",result.stderr)
            self.assertEqual(src.read_bytes(),before)
            self.assertTrue(report.is_file(),result.stdout+"\n"+result.stderr)
            data=load(report)
            self.assertEqual(set(data),{"mode","ok","counts","issues","details"})
            self.assertEqual(data["mode"],"catalog")
            self.assertEqual(set(data["counts"]),{"ERROR","WARNING","INFO","MISSING"})
            self.assertEqual(sum(data["counts"].values()),len(data["issues"]))
            for issue in data["issues"]:
                self.assertEqual(set(issue),{"level","code","recipeId","path","objectId","message","recommendation"})
                self.assertTrue(issue["message"])
                self.assertTrue(issue["recommendation"])
            return result,data

    def assert_blocked(self, result, data, code, path):
        self.assertEqual(result.returncode,1,result.stdout+"\n"+result.stderr)
        self.assertFalse(data["ok"])
        self.assertGreater(data["counts"]["ERROR"],0)
        self.assertTrue(any(x["level"]=="ERROR" and x["code"]==code and x["path"]==path for x in data["issues"]),data)

    def test_empty_catalog(self):
        result,data=self.run_catalog([])
        self.assert_blocked(result,data,"CAT_EMPTY","/")
        self.assertEqual(data["details"]["count"],0)

    def test_null_catalog_entry(self):
        result,data=self.run_catalog([None])
        self.assert_blocked(result,data,"CAT_ENTRY","/0")
        self.assertEqual(data["details"]["count"],1)

    def test_wrong_root_type(self):
        for records in (None,{},{"recipes":[]},42,"catalog",True):
            with self.subTest(records=records):
                result,data=self.run_catalog(records)
                self.assert_blocked(result,data,"CAT_STRUCTURE","/")
                self.assertIsNone(data["details"]["count"])

    def test_wrong_entry_types(self):
        result,data=self.run_catalog([[],42,"recipe",True])
        self.assertEqual(data["details"]["count"],4)
        self.assertEqual(data["counts"]["ERROR"],4)
        for i in range(4):self.assert_blocked(result,data,"CAT_ENTRY",f"/{i}")

    def test_malformed_nested_structures(self):
        cases=[("id",[], "/0/id"),
               ("stepGroups",None,"/0/stepGroups"),
               ("stepGroups",[None],"/0/stepGroups/0"),
               ("stepGroups",[{"steps":[None]}],"/0/stepGroups/0/steps/0")]
        for field,value,path in cases:
            with self.subTest(field=field,value=value):
                r=example();r[field]=value
                result,data=self.run_catalog([r])
                self.assert_blocked(result,data,"SCHEMA",path)

    def test_invalid_json_report(self):
        result,data=self.run_catalog(raw="[")
        self.assert_blocked(result,data,"CAT_INPUT","/")

    def test_continues_after_bad_entry_and_checks_duplicates(self):
        r=example()
        result,data=self.run_catalog([None,r,copy.deepcopy(r)])
        self.assert_blocked(result,data,"CAT_ENTRY","/0")
        self.assert_blocked(result,data,"CAT_ID","/2/id")
        self.assertTrue(any(x["code"]=="CAT_STEP" and x["path"].startswith("/2/stepGroups/") for x in data["issues"]))

    def test_nonempty_valid_draft_catalog(self):
        # Catalog mode validates the declared status; draft remains a draft.
        result,data=self.run_catalog([example()])
        self.assertEqual(result.returncode,0,result.stdout+"\n"+result.stderr)
        self.assertTrue(data["ok"])
        self.assertEqual(data["details"]["count"],1)
        self.assertEqual(data["counts"]["ERROR"],0)


class TimeRegression(unittest.TestCase):
    def test_active_over_max_without_total(self):
        r=example()
        r["time"].update(totalMinutes=None,activeMinutes=151,maxMinutes=150)
        report=check(r)
        self.assertFalse(report.ok)
        self.assertIn("TIME_ACTIVE_MAX",codes(report))
        self.assertTrue(any(x.path=="/time/activeMinutes" and x.code=="TIME_ACTIVE_MAX" for x in report.issues))

    def test_active_over_max_with_total(self):
        r=example()
        r["time"].update(totalMinutes=160,activeMinutes=151,maxMinutes=150)
        self.assertIn("TIME_ACTIVE_MAX",codes(check(r)))

    def test_active_max_boundary(self):
        for total,active,maximum in ((None,150,150),(150,150,150),(None,149,150),(None,None,150),(None,151,None)):
            with self.subTest(total=total,active=active,maximum=maximum):
                r=example()
                r["time"].update(totalMinutes=total,activeMinutes=active,maxMinutes=maximum)
                report=check(r)
                self.assertTrue(report.ok,report.data())


if __name__=="__main__":unittest.main()
