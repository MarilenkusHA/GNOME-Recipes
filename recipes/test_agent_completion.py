import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_completion import evaluate, fingerprint, target_key, PREFLIGHT
from agent_artwork_queue import jobs, inventory, handoff_manifest, manifest_path
from agent_artwork_manifest import build_manifest

class CompletionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)/"work"
        self.root.mkdir()
        self.recipe={"id":13,"title":"Шарлотка","category":"Выпечка",
            "markdown":"# Шарлотка","cookingTime":"40 мин","catalogLabel":"Яблоки",
            "catalogIcon":"pastry","yieldLabel":"8 порций","basePortions":8,
            "difficulty":"Легко","recipeTip":"Совет","notes":[],
            "dishImage":"recipes/photos/013.webp","ingredientImage":"recipes/ingredients/013.webp",
            "ingredients":[{"name":"Яблоки","group":"Начинка","quantity":"400 г"}],
            "stepGroups":[]}
        for g,(title,n,alt) in enumerate([("Подготовка",4,False),("Аэрогриль",2,True),("Духовка",2,True),("Сковорода",2,True),("Мультиварка",2,True),("Завершение",1,False)],1):
            self.recipe["stepGroups"].append({"title":title,"alternative":alt,"steps":[
                {"id":f"13-{g}-{i}","title":f"{title} {i}","text":f"Действие {i}",
                 "image":f"recipes/images/013/13-{g}-{i}.webp","timers":[],
                 "advice":[{"type":"tip","text":"Совет"}]} for i in range(1,n+1)]})
        self.settings={"newRecipeMode":"draft","onConfirmedGlobalImageQuotaExhaustion":"publish-partial",
                       "partialArtworkClientCompatibility":True}
        self.contract={"partialArtworkVersion":1,"partialArtworkPublicationEnabled":True}
        self.facts={"recipeFingerprint":fingerprint(self.recipe),"mainHead":"a"*40}
        self.plan=jobs(self.recipe)
        icons=self.root/"recipes/product-icons"
        icons.mkdir(parents=True)
        (icons/"index.json").write_text(json.dumps({"apple":["Яблоки"]},ensure_ascii=False),encoding="utf-8")
        Image.new("RGBA",(600,600),(1,2,3,0)).save(icons/"apple.webp","WEBP")
        self.git("init","-q","-b","recipe/work-013-charlotte")
        self.git("config","user.name","Test")
        self.git("config","user.email","test@example.invalid")
        remote=Path(self.temp.name)/"remote.git"
        subprocess.run(["git","init","--bare","-q",str(remote)],check=True)
        self.git("remote","add","origin",str(remote))
        self.save_checkpoint()

    def git(self,*args):
        return subprocess.check_output(["git","-C",str(self.root),*args],text=True,stderr=subprocess.PIPE)

    def save_checkpoint(self):
        (self.root/"data.json").write_text(json.dumps([self.recipe],ensure_ascii=False),encoding="utf-8")
        path=self.root/manifest_path(self.recipe)
        path.parent.mkdir(parents=True,exist_ok=True)
        requests=self.facts.get("missingProductIcons",[])
        path.write_text(json.dumps(build_manifest(self.root,self.recipe,requests),ensure_ascii=False),encoding="utf-8")
        self.git("add","data.json","recipes/product-icons",".agent")
        self.git("commit","-qm","checkpoint")
        self.git("push","-q","origin","HEAD:refs/heads/recipe/work-013-charlotte")

    def tearDown(self):
        self.temp.cleanup()

    def write(self, indices):
        for i in indices:
            j=self.plan[i]
            p=self.root/j["path"]
            p.parent.mkdir(parents=True,exist_ok=True)
            if j["kind"]=="dish": im=Image.new("RGB",(1280,720),(i,20,30))
            elif j["kind"]=="still": im=Image.new("RGBA",(600,600),(0,0,0,0))
            else: im=Image.new("RGB",(1200,600),(i*11,20,30))
            im.save(p,"WEBP",lossless=True)

    def run_gate(self):
        return evaluate(self.recipe,self.root,self.settings,self.contract,self.facts)

    def review(self):
        self.facts["visual"]={j["path"]:{"decision":"accepted","blob":j["gitBlobSha"],
            "targetKey":target_key(j),"observation":"fixture review"}
            for j in inventory(self.recipe,self.root)["jobs"] if j["status"]=="file_verified"}
        self.facts["icons"]={"Яблоки":{"product":"Яблоки","mainHead":self.facts["mainHead"],
            "decision":"accepted","android":"apple","pwa":"apple","observation":"fixture mapping"}}

    def candidate(self):
        r=self.run_gate()
        self.assertEqual(r["state"],"prepare-candidate")
        branch=r["branchPrefix"]+"charlotte"
        self.facts["candidate"]={"branch":branch,"head":"b"*40,"base":"a"*40,
            "recipeFingerprint":r["candidateFingerprint"],"assetsFingerprint":r["assetsFingerprint"]}
        return branch

    def ci(self, branch):
        self.facts["preflight"]={"head":"b"*40,"branch":branch,"workflow":PREFLIGHT,
            "conclusion":"success","status":"completed","url":"https://example.invalid/run"}

    def publish(self):
        r=self.run_gate()
        self.assertEqual(r["state"],"publish")
        self.facts["publication"]={"candidateHead":"b"*40,"mainContainsCandidate":True,
            "recipeFingerprint":r["candidateFingerprint"],"assetsFingerprint":r["assetsFingerprint"],
            "observedMainHead":"c"*40,"syncManifestRef":"d"*40,"manifestVerified":True,
            "pagesVerified":True,"canonicalCI":"success","observation":"fixture remote inspection"}

    def test_resume_real_file_count_and_exact_next(self):
        self.write(range(6))
        r=self.run_gate()
        self.assertEqual((r["fileVerified"],r["required"],r["remaining"]),(6,15,9))
        self.assertEqual(r["nextTarget"]["path"],"recipes/images/013/13-2-1.webp")
        self.assertIn("Аэрогриль",r["nextTarget"]["brief"])
        self.assertTrue(r["finalAllowed"])
        self.assertFalse(r["recipeSuccess"])
        self.write([6])
        self.assertEqual(self.run_gate()["nextTarget"]["path"],self.plan[7]["path"])

    def test_generated_local_does_not_count_and_reject_retries(self):
        self.write(range(6))
        j=self.plan[6]
        l={"targetKey":target_key(j),"artifactRef":"fixture-local","sha256":"a"*64,"available":True}
        self.facts["localArtwork"]={j["path"]:l}
        self.assertEqual(self.run_gate()["state"],"validate-artwork")
        l.update(decision="accepted",observation="fixture")
        self.assertEqual(self.run_gate()["state"],"transport-artwork")
        l.update(decision="rejected",observation="wrong appliance")
        r=self.run_gate()
        self.assertEqual(r["state"],"await-user-artwork")
        self.assertEqual(r["nextTarget"]["path"],j["path"])
        self.assertEqual(r["fileVerified"],6)

    def test_all_files_not_final_without_review(self):
        self.write(range(15))
        r=self.run_gate()
        self.assertTrue(r["assemblyComplete"])
        self.assertFalse(r["artworkComplete"])
        self.assertEqual(r["state"],"review-artwork")
        self.review()
        self.facts["icons"]={}
        self.assertEqual(self.run_gate()["state"],"review-product-icons")
        self.review()
        self.assertEqual(self.run_gate()["state"],"prepare-candidate")

    def test_rejected_existing_blob_not_complete(self):
        self.write(range(15))
        self.review()
        p=self.plan[6]["path"]
        self.facts["visual"][p].update(decision="rejected",observation="wrong appliance")
        r=self.run_gate()
        self.assertEqual(r["nextTarget"]["path"],p)
        self.assertFalse(r["artworkComplete"])
        self.assertTrue(r["finalAllowed"])

    def test_review_bound_to_blob(self):
        self.write(range(15))
        self.review()
        Image.new("RGB",(1200,600),(1,2,3)).save(self.root/self.plan[6]["path"],"WEBP")
        r=self.run_gate()
        self.assertEqual(r["state"],"review-artwork")
        self.assertEqual(r["nextTarget"]["path"],self.plan[6]["path"])

    def test_draft_requires_exact_preflight_and_discovery(self):
        self.write(range(15))
        self.review()
        branch=self.candidate()
        self.ci(branch)
        self.facts["preflight"]["workflow"]="assembly"
        self.assertEqual(self.run_gate()["state"],"preflight")
        self.ci(branch)
        self.facts["preflight"]["head"]="c"*40
        self.assertEqual(self.run_gate()["state"],"preflight")
        self.ci(branch)
        self.assertEqual(self.run_gate()["state"],"verify-draft")
        self.facts["draftDiscovery"]={"head":"b"*40,"branch":branch,"visible":True,"observation":"fixture editor"}
        r=self.run_gate()
        self.assertTrue(r["recipeSuccess"] and r["finalAllowed"])
        self.assertEqual(r["completionKind"],"draft")
        self.facts["mainHead"]="e"*40
        self.assertFalse(self.run_gate()["recipeSuccess"])

    def test_publish_requires_manifest_and_pages(self):
        self.settings["newRecipeMode"]="publish"
        self.write(range(15))
        self.review()
        self.ci(self.candidate())
        self.publish()
        self.facts["publication"]["manifestVerified"]=False
        self.assertEqual(self.run_gate()["state"],"final-verify")
        self.facts["publication"]["manifestVerified"]=True
        self.assertEqual(self.run_gate()["state"],"done")

    def test_blocker_must_match_action_and_target(self):
        self.write(range(6))
        self.review()
        self.write(range(15))
        self.review()
        self.facts["blocker"]={"kind":"transport_unavailable","state":"prepare-candidate","target":"other","observation":"fixture"}
        self.assertFalse(self.run_gate()["finalAllowed"])
        self.facts["blocker"]["target"]=None
        r=self.run_gate()
        self.assertEqual(r["state"],"blocked")
        self.assertTrue(r["finalAllowed"])
        self.assertFalse(r["recipeSuccess"])

    def test_stale_recipe_facts_ignored(self):
        self.write(range(6))
        self.facts["blocker"]={"kind":"generation_tool_unavailable","state":"await-user-artwork","target":self.plan[6]["path"],"observation":"fixture"}
        self.recipe["title"]="Changed"
        self.assertEqual(self.run_gate()["state"],"save-recipe-checkpoint")
        self.assertFalse(self.run_gate()["recipeSuccess"])

    def test_quota_evidence_never_allows_partial_new_recipe(self):
        self.write(range(6))
        self.facts["quotaEvidence"]={"reason":"image_generation_quota_exhausted","scope":"account_global",
            "confirmed":True,"providerMessage":"fixture account-wide quota","observedAt":"2026-12-15T10:00:00Z"}
        r=self.run_gate()
        self.assertEqual(r["state"],"await-user-artwork")
        self.assertTrue(r["finalAllowed"])
        self.assertFalse(r["recipeSuccess"] or r["partial"])
        self.assertEqual(len(r["promptTargets"]),9)
        self.assertEqual(r["nextTarget"]["path"],self.plan[6]["path"])
        self.assertNotIn("quotaMissingPaths",r)

    def test_uploaded_rejection_requests_only_replacement(self):
        self.write(range(15))
        self.review()
        path=self.plan[6]["path"]
        self.facts["visual"][path].update(decision="rejected",observation="wrong appliance")
        r=self.run_gate()
        self.assertEqual(r["state"],"await-user-artwork")
        self.assertEqual([x["path"] for x in r["promptTargets"]],[path])
        self.assertFalse(r["recipeSuccess"])

    def test_audited_missing_shared_icon_is_in_handoff(self):
        (self.root/"recipes/product-icons/index.json").write_text("{}",encoding="utf-8")
        (self.root/"recipes/product-icons/apple.webp").unlink()
        self.facts["missingProductIcons"]=[{"product":"Яблоки","path":"recipes/product-icons/apple.webp"}]
        self.save_checkpoint()
        r=self.run_gate()
        self.assertEqual(r["promptTargets"][-1]["kind"],"product-icon")
        self.assertEqual(r["promptTargets"][-1]["path"],"recipes/product-icons/apple.webp")

    def test_resume_from_fresh_clone_and_repeat_upload(self):
        self.write([0,1,2])
        self.git("add","recipes/photos","recipes/ingredients","recipes/images")
        self.git("commit","-qm","accepted uploads")
        self.git("push","-q","origin","HEAD:refs/heads/recipe/work-013-charlotte")
        before=self.run_gate()
        clone=Path(self.temp.name)/"fresh"
        remote=Path(self.temp.name)/"remote.git"
        subprocess.run(["git","clone","-q","-b","recipe/work-013-charlotte",str(remote),str(clone)],check=True)
        after=evaluate(self.recipe,clone,self.settings,self.contract,self.facts)
        self.assertEqual(after["state"],"await-user-artwork")
        self.assertEqual(after["pendingPaths"],before["pendingPaths"])
        self.assertEqual(after["handoff"],before["handoff"])
        # Replacing an upload with identical bytes does not create another target.
        p=self.root/self.plan[2]["path"]
        p.write_bytes(p.read_bytes())
        self.assertEqual(self.run_gate()["handoff"],before["handoff"])

    def test_uncommitted_manifest_blocks_handoff(self):
        path=self.root/manifest_path(self.recipe)
        self.git("rm",str(path))
        self.git("commit","-qm","remove manifest")
        self.git("push","-q","origin","HEAD:refs/heads/recipe/work-013-charlotte")
        r=self.run_gate()
        self.assertEqual(r["state"],"save-artwork-manifest")
        self.assertNotIn("handoff",r)

    def test_incomplete_text_blocks_prompts(self):
        self.recipe["stepGroups"][0]["steps"][0]["advice"]=[]
        r=self.run_gate()
        self.assertEqual(r["state"],"prepare-recipe-text")
        self.assertNotIn("handoff",r)

    def test_unsaved_text_and_unpushed_commit_block_prompts(self):
        self.recipe["title"]="Changed"
        self.assertEqual(self.run_gate()["state"],"save-recipe-checkpoint")
        (self.root/"data.json").write_text(json.dumps([self.recipe]),encoding="utf-8")
        self.git("add","data.json")
        self.git("commit","-qm","not pushed")
        self.assertEqual(self.run_gate()["state"],"save-recipe-checkpoint")

    def test_incomplete_icon_inventory_blocks_prompts(self):
        (self.root/"recipes/product-icons/index.json").write_text("{}",encoding="utf-8")
        self.git("rm",str(self.root/manifest_path(self.recipe)))
        self.git("add","recipes/product-icons")
        self.git("commit","-qm","remove known icon")
        self.git("push","-q","origin","HEAD:refs/heads/recipe/work-013-charlotte")
        r=self.run_gate()
        self.assertEqual(r["state"],"complete-icon-inventory")
        self.assertNotIn("handoff",r)

    def test_handoff_all_named_prompts_and_resume(self):
        r=self.run_gate()
        self.assertEqual(r["handoff"]["count"],15)
        for item in r["handoff"]["targets"]:
            self.assertIn(item["outputName"],item["prompt"])
            self.assertIn("WebP",item["prompt"])
        self.write([0,1,2])
        r=self.run_gate()
        self.assertEqual(r["handoff"]["count"],12)
        self.assertNotIn(self.plan[0]["path"],[t["path"] for t in r["handoff"]["targets"]])
        self.assertEqual(self.run_gate()["handoff"],r["handoff"])

    def test_waiting_is_not_a_blocker_or_publication(self):
        r=self.run_gate()
        self.assertEqual(r["state"],"await-user-artwork")
        self.assertEqual(len(r["promptTargets"]),15)
        self.assertTrue(r["finalAllowed"])
        self.assertFalse(r["recipeSuccess"] or r["partial"])


if __name__ == "__main__":
    unittest.main()
