"""Exercise actual validator and sync manifest on synthetic isolated catalogs."""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_quota_policy import prepare,validate_repair_transition

HERE=Path(__file__).resolve().parent
class IntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        (self.root/"recipes/product-icons").mkdir(parents=True)
        for file in ("validate.py","publish_sync.py","ingredient_choices.py"):
            (self.root/"recipes"/file).write_bytes((HERE/file).read_bytes())
        (self.root/"recipes/product-icons/index.json").write_text("{}")
        self.recipe=dict(id=13,title="Шарлотка",category="Выпечка",markdown="# Шарлотка",cookingTime="20 мин",catalogLabel="Яблоки",catalogIcon="pastry",yieldLabel="2 порции",basePortions=2,difficulty="Легко",recipeTip="Совет",ingredients=[dict(group="Ингредиенты",name="Яблоки",quantity="400 г")],notes=[],dishImage="recipes/photos/013.webp",ingredientImage="recipes/ingredients/013.webp",stepGroups=[dict(title="Подготовка",alternative=False,steps=[dict(id="13-1-1",title="Замес",text="Замесите",image="recipes/images/013/13-1-1.webp",timers=[dict(label="Таймер",minSeconds=60,maxSeconds=60)],advice=[dict(type="tip",text="Совет")])])])
        self.evidence={"reason":"image_generation_quota_exhausted","scope":"account_global","confirmed":True,"observedAt":"2026-12-15T08:00:00Z","providerMessage":"Test fixture: global quota exhausted"}
        self.settings={"onConfirmedGlobalImageQuotaExhaustion":"publish-partial"}
    def tearDown(self):
        self.temp.cleanup()
    def write(self,r):
        (self.root/"data.json").write_text(json.dumps([r],ensure_ascii=False),encoding="utf-8")
    def run_validator(self,ok):
        p=subprocess.run([sys.executable,str(self.root/"recipes/validate.py")],cwd=self.root,capture_output=True,text=True)
        self.assertEqual(p.returncode==0,ok,p.stdout+p.stderr)
    def img(self,path,kind):
        p=self.root/path;p.parent.mkdir(parents=True,exist_ok=True)
        size=(1280,720) if kind=="dish" else (600,600) if kind=="still" else (1200,600)
        Image.new("RGBA" if kind=="still" else "RGB",size).save(p,"WEBP")
    def git(self,*args):
        return subprocess.check_output(["git",*args],cwd=self.root,text=True,stderr=subprocess.STDOUT)
    def manifest(self):
        self.git("add",".")
        self.git("-c","user.name=Test","-c","user.email=test@example.invalid","commit","-m","fixture")
        subprocess.check_call([sys.executable,str(self.root/"recipes/publish_sync.py")],cwd=self.root)
        return json.loads((self.root/"recipes/sync-manifest.json").read_text())
    def test_zero_partial_complete_and_manifest(self):
        self.git("init","-q")
        old=prepare(self.recipe,self.root,self.evidence,self.settings)["candidate"]
        self.write(old);self.run_validator(True)
        self.assertEqual(set(self.manifest()["files"]),{"data.json"})
        bad=copy.deepcopy(old);bad.pop("artworkException");self.write(bad);self.run_validator(False)
        bad=copy.deepcopy(old);bad["artworkException"]["missingPaths"].pop();self.write(bad);self.run_validator(False)
        self.img(self.recipe["dishImage"],"dish")
        partial=prepare(self.recipe,self.root,self.evidence,self.settings)["candidate"]
        validate_repair_transition(old,partial,self.root,{"data.json",self.recipe["dishImage"]})
        self.write(partial);self.run_validator(True)
        self.assertEqual(set(self.manifest()["files"]),{"data.json",self.recipe["dishImage"]})
        self.img(self.recipe["ingredientImage"],"still")
        step=self.recipe["stepGroups"][0]["steps"][0]["image"]
        self.img(step,"step")
        validate_repair_transition(partial,self.recipe,self.root,{"data.json",self.recipe["ingredientImage"],step})
        self.write(self.recipe);self.run_validator(True)
        self.assertEqual(set(self.manifest()["files"]),{"data.json",self.recipe["dishImage"],self.recipe["ingredientImage"],step})
        with self.assertRaises(ValueError):validate_repair_transition(self.recipe,old,self.root,{"data.json"})
if __name__=="__main__":
    unittest.main()
