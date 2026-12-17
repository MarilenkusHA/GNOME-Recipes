"""ART-07 regression and isolated recipe-014 integration tests."""
import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_artwork_manifest import build_manifest,validate_manifest
from agent_artwork_queue import manifest_path
from agent_client_icons import legacy_map,stage_reused_icons
from agent_recipe_check import validate_addition
from agent_recipe_text import audit_icons

ROOT=Path(__file__).resolve().parents[1]
BORSH_REF="d97933ab8a0ace1a744abb65935229a6b53dcbdd"
PRE_014_MAIN_REF="ea7b5983394df2199bccdb10fa08f911f87c85f8"
REQUESTS={
    "Лавровый лист":"bay_leaf","Чёрный перец горошком":"black_peppercorns",
    "Душистый перец":"allspice","Свёкла":"beetroot","Белокочанная капуста":"cabbage",
    "Укроп":"dill","Петрушка":"parsley","Чёрный молотый перец":"ground_black_pepper",
    "Красный сладкий перец":"bell_pepper","Уксус 9%":"vinegar","Чесночные пампушки":"garlic_buns"}

def git(root,*args):
    return subprocess.check_output(["git","-C",str(root),*args],stderr=subprocess.PIPE,text=True).strip()

def borsch(root=ROOT):
    rows=json.loads(subprocess.check_output(["git","-C",str(root),"show",BORSH_REF+":data.json"]))
    return rows,rows[-1]

def requests_for(recipe):
    base={i["name"] for i in recipe["ingredients"]}
    return [{"product":n,"path":"recipes/product-icons/"+k+".webp"} for n,k in REQUESTS.items() if n in base]

def strip_published_recipe_014(root):
    """Restore the pre-publication artifact state for historical recipe-014 fixtures."""
    root=Path(root)
    for relative in ("recipes/photos/014.webp","recipes/ingredients/014.webp"):
        path=root/relative
        if path.exists():
            path.unlink()
    images=root/"recipes/images/014"
    if images.exists():
        shutil.rmtree(images)
    baseline=json.loads(git(ROOT,"show",PRE_014_MAIN_REF+":recipes/product-icons/index.json"))
    registry_path=root/"recipes/product-icons/index.json"
    current=json.loads(registry_path.read_text(encoding="utf-8"))
    for key in set(current)-set(baseline):
        path=root/"recipes/product-icons"/(key+".webp")
        if path.exists():
            path.unlink()
    registry_path.write_text(json.dumps(baseline,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

def isolated_pre_014_root(td):
    """Return an isolated checkout without the now-published recipe-014 assets."""
    work=Path(td)/"pre014"
    subprocess.run(["git","clone","-q","--shared",str(ROOT),str(work)],check=True)
    strip_published_recipe_014(work)
    return work

class InventoryTests(unittest.TestCase):
    def test_pinned_clients_and_real_borsch(self):
        with tempfile.TemporaryDirectory() as td:
            root=isolated_pre_014_root(td)
            _,r=borsch(root)
            mapping=audit_icons(root,r,requests_for(r))
            self.assertEqual(len(mapping),23)
            self.assertEqual(mapping["Говядина"],"recipes/product-icons/beef.webp")
            self.assertEqual(len(legacy_map(root)),12)
            m=build_manifest(root,r,requests_for(r))
            self.assertEqual(m["count"],29)
            self.assertEqual(len(m["missingProductIcons"]),11)
            self.assertEqual(len({t["targetKey"] for t in m["targets"]}),29)
            self.assertEqual(validate_manifest(root,r,m)["count"],29)
            bad=copy.deepcopy(m);bad["targets"][0]["targetKey"]="0"*64
            with self.assertRaisesRegex(ValueError,"targetKey"): validate_manifest(root,r,bad)
            bad=copy.deepcopy(m);bad["recipeFingerprint"]="0"*64
            with self.assertRaisesRegex(ValueError,"Stale"): validate_manifest(root,r,bad)
            bad=copy.deepcopy(m);bad["recipeId"]=15
            with self.assertRaisesRegex(ValueError,"foreign"): validate_manifest(root,r,bad)

    def test_no_fuzzy_or_duplicate_legacy_requests(self):
        with tempfile.TemporaryDirectory() as td:
            root=isolated_pre_014_root(td)
            _,r=borsch(root)
            req=requests_for(r)+[{"product":"Говядина","path":"recipes/product-icons/beef.webp"}]
            with self.assertRaisesRegex(ValueError,"Existing icon"): audit_icons(root,r,req)
            changed=copy.deepcopy(r);changed["ingredients"][0]["name"]="Говядина неизвестная"
            with self.assertRaisesRegex(ValueError,"inventory incomplete"): audit_icons(root,changed,requests_for(r))
            changed=copy.deepcopy(r);changed["ingredientChoices"]["groups"][0]["options"][0]["iconKey"]="wrong"
            with self.assertRaisesRegex(ValueError,"Choice icon mismatch"): audit_icons(root,changed,requests_for(r)+[{"product":"Красный сладкий перец","path":"recipes/product-icons/bell_pepper.webp"}])

    def test_manifest_only_allowed_in_assembly(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            r={"id":1,"title":"Test","category":"Основные блюда","markdown":"# Test",
               "cookingTime":"20 мин","catalogLabel":"Тест","catalogIcon":"pot","yieldLabel":"1 порция",
               "basePortions":1,"difficulty":"Легко","recipeTip":"Совет","notes":[],
               "ingredients":[{"name":"Яблоко","quantity":"1 шт.","group":"Для блюда"}],
               "dishImage":"recipes/photos/001.webp","ingredientImage":"recipes/ingredients/001.webp",
               "stepGroups":[{"title":"Подготовка","alternative":False,"steps":[{
                   "id":"1-1-1","title":"Шаг","text":"Нарежьте","image":"recipes/images/001/1-1-1.webp",
                   "timers":[],"advice":[{"type":"tip","text":"Совет"}]}]}]}
            icons=root/"recipes/product-icons";icons.mkdir(parents=True)
            (icons/"index.json").write_text("{}")
            req=[{"product":"Яблоко","path":"recipes/product-icons/apple.webp"}]
            manifest=root/manifest_path(r);manifest.parent.mkdir(parents=True)
            manifest.write_text(json.dumps(build_manifest(root,r,req),ensure_ascii=False))
            paths={"data.json",manifest_path(r)}
            validate_addition([], [r],root,paths,assembly=True)
            with self.assertRaisesRegex(ValueError,"Unexpected changed path"):
                validate_addition([], [r],root,paths|{".agent/recipe-work/002-artwork.json"},assembly=True)
            # Complete the required artwork so strict validation reaches the path gate.
            for path,mode,size in [(r["dishImage"],"RGB",(1280,720)),(r["ingredientImage"],"RGBA",(600,600)),
                                   (r["stepGroups"][0]["steps"][0]["image"],"RGB",(1200,600))]:
                p=root/path;p.parent.mkdir(parents=True,exist_ok=True);Image.new(mode,size).save(p,"WEBP")
            with self.assertRaisesRegex(ValueError,"Unexpected changed path"):
                validate_addition([], [r],root,paths|{r["dishImage"],r["ingredientImage"],
                    r["stepGroups"][0]["steps"][0]["image"]})

    def test_isolated_borsch_local_and_ci(self):
        with tempfile.TemporaryDirectory() as td:
            td=Path(td);work=td/"work";remote=td/"remote.git"
            subprocess.run(["git","clone","-q","--shared","--no-checkout",str(ROOT),str(work)],check=True)
            git(work,"checkout","-q","--detach","HEAD")
            strip_published_recipe_014(work)
            catalog=json.loads((work/"data.json").read_text(encoding="utf-8"))
            pre_014=[r for r in catalog if r["id"]!=14]
            (work/"data.json").write_text(json.dumps(pre_014,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
            # Overlay the current working changes, so local tests run before the commit too.
            files=["agent_client_icons.py","agent_artwork_manifest.py","agent_recipe_text.py",
                   "agent_artwork_queue.py","agent_recipe_check.py","agent_completion.py",
                   "agent_recipe_assembly.py","client-icon-map.json"]
            for f in files:shutil.copy2(ROOT/"recipes"/f,work/"recipes"/f)
            git(work,"config","user.name","ART-07 Test");git(work,"config","user.email","test@example.invalid")
            git(work,"add","-A","--","recipes","data.json");git(work,"commit","--allow-empty","-qm","isolated infrastructure snapshot")
            subprocess.run(["git","init","-q","--bare",str(remote)],check=True)
            (remote/"objects/info/alternates").write_bytes((str(work/".git/objects")+"\n").encode("utf-8"))
            git(work,"remote","set-url","origin",str(remote))
            base=git(work,"rev-parse","HEAD")
            git(remote,"update-ref","refs/heads/main",base)
            git(work,"update-ref","refs/remotes/origin/main",base)
            git(work,"switch","-q","-c","recipe/work-014-borsch")
            rows,r=borsch(work)
            (work/"data.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n")
            m=build_manifest(work,r,requests_for(r))
            p=work/manifest_path(r);p.parent.mkdir(parents=True);p.write_text(json.dumps(m,ensure_ascii=False))
            git(work,"add","data.json",".agent");git(work,"commit","-qm","isolated recipe handoff")
            git(remote,"update-ref","refs/heads/recipe/work-014-borsch",git(work,"rev-parse","HEAD"))
            env={**os.environ,"GITHUB_REF_NAME":"recipe/work-014-borsch"}
            out=td/"assembly.json"
            subprocess.run([sys.executable,"recipes/agent_recipe_assembly.py","origin/main",str(out)],
                           cwd=work,env=env,check=True,stdout=subprocess.DEVNULL)
            ci=json.loads(out.read_text());local=ci["completion"]
            self.assertEqual(local["state"],"await-user-artwork")
            self.assertEqual([j["path"] for j in ci["artworkQueue"]["jobs"] if j["status"]!="file_verified"],
                             local["pendingPaths"])
            self.assertEqual(m["targets"],local["handoff"]["targets"])
            self.assertEqual(len(local["pendingPaths"]),29)
            # Stale external facts cannot override the committed inventory.
            sys.path.insert(0,str(ROOT/"recipes"))
            from agent_completion import evaluate
            settings=json.loads((work/"recipes/agent-settings.json").read_text())
            contract=json.loads((work/"recipes/editor-contract.json").read_text())
            from unittest.mock import patch
            with patch.dict(os.environ,env):
                stale=evaluate(r,work,settings,contract,{"recipeFingerprint":"0"*64,
                    "missingProductIcons":[{"product":"fake","path":"bad"}]})
            self.assertEqual(stale["state"],"await-user-artwork")
            # Candidate staging copies only pinned, byte-identical legacy sources.
            git(work,"switch","-q","-c","recipe/agent-014-borsch")
            stage_reused_icons(work,r,m["missingProductIcons"])
            self.assertEqual((work/"recipes/product-icons/beef.webp").read_bytes(),
                             (work/"chef/art/recipe-product-ingredients-beef.webp").read_bytes())

if __name__=="__main__":unittest.main()
