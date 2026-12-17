import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_artwork_queue import jobs,inventory,batches,prompt_document,handoff_manifest,owner_brief

class QueueTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.recipe={"id":13,"title":"Шарлотка","dishImage":"recipes/photos/013.webp",
                     "ingredientImage":"recipes/ingredients/013.webp",
                     "ingredients":[{"name":"Яблоки"},{"name":"Мука"}],"stepGroups":[]}
        for g,(title,n,alt) in enumerate([("Подготовка",4,False),("Аэрогриль",2,True),("Духовка",2,True),("Сковорода",2,True),("Мультиварка",2,True),("Завершение",1,False)],1):
            self.recipe["stepGroups"].append({"title":title,"alternative":alt,"steps":[
                {"id":f"13-{g}-{i}","title":f"{title} {i}","text":f"Действие {i}","image":f"recipes/images/013/13-{g}-{i}.webp"} for i in range(1,n+1)]})
    def tearDown(self):
        self.temp.cleanup()
    def write(self,job,i=0):
        p=self.root/job["path"];p.parent.mkdir(parents=True,exist_ok=True)
        if job["kind"]=="dish": im=Image.new("RGB",(1280,720),(i,20,30))
        elif job["kind"]=="still": im=Image.new("RGBA",(600,600),(0,0,0,0))
        else: im=Image.new("RGB",(1200,600),(i*11,20,30))
        im.save(p,"WEBP",lossless=True)
    def test_exact_four_route_inventory(self):
        plan=jobs(self.recipe)
        self.assertEqual(len(plan),15)
        self.assertEqual(len({j["path"] for j in plan}),15)
        self.assertEqual(sum(j["kind"]=="step" for j in plan),13)
        self.assertEqual(len({j["group"] for j in plan if j.get("alternative")}),4)
        self.assertTrue(all("ONE" in j["brief"] for j in plan))
    def test_resume_and_completion_do_not_approve_publication(self):
        plan=jobs(self.recipe)
        for i,j in enumerate(plan[:2]): self.write(j,i)
        a=inventory(self.recipe,self.root)
        self.assertEqual((a["verified"],a["remaining"]),(2,13))
        self.assertEqual(a["next"],plan[2]["path"])
        for i,j in enumerate(plan[2:],2): self.write(j,i)
        b=inventory(self.recipe,self.root)
        self.assertEqual((b["verified"],b["remaining"]),(15,0))
        self.assertIsNone(b["next"])
        self.assertFalse(b["publicationApproved"])
    def test_duplicate_and_invalid_file_are_not_completed(self):
        plan=jobs(self.recipe)
        self.write(plan[2],4);self.write(plan[3],4)
        p=self.root/plan[4]["path"];p.write_bytes(b"not webp")
        a=inventory(self.recipe,self.root)
        self.assertEqual(a["verified"],1)
        self.assertEqual(a["jobs"][3]["status"],"invalid")
        self.assertEqual(a["jobs"][4]["status"],"invalid")
    def test_batch_resume_13_as_10_plus_3(self):
        plan=jobs(self.recipe)
        for i,j in enumerate(plan[:2]): self.write(j,i)
        a=inventory(self.recipe,self.root)
        self.assertEqual([len(x) for x in a["batchPlan"]],[10,3])
        self.assertEqual(a["nextBatch"],[j["path"] for j in plan[2:12]])
        for i,j in enumerate(plan[2:12],2): self.write(j,i)
        b=inventory(self.recipe,self.root)
        self.assertEqual((b["verified"],b["remaining"]),(12,3))
        self.assertEqual(b["nextBatch"],[j["path"] for j in plan[12:]])
        for i,j in enumerate(plan[12:],12): self.write(j,i)
        c=inventory(self.recipe,self.root)
        self.assertEqual((c["verified"],c["remaining"],c["pendingBatches"]),(15,0,0))
        self.assertEqual(c["nextBatch"],[])
        self.assertFalse(c["publicationApproved"])
    def test_prompt_export_skips_verified_and_preserves_target_paths(self):
        plan=jobs(self.recipe)
        self.write(plan[0])
        q=inventory(self.recipe,self.root)
        document=prompt_document(q)
        self.assertNotIn(plan[0]["path"],document)
        for job in plan[1:]:
            self.assertIn(job["path"],document)
            self.assertIn(job["brief"],document)
        self.assertIn("прозрачный фон",document)
        self.assertEqual(q["state"],"AWAITING_OWNER_ARTWORK")

    def test_shared_icon_prompt_requires_audited_product_and_safe_path(self):
        requests=[{"product":"Мука","path":"recipes/product-icons/flour.webp"}]
        q=inventory(self.recipe,self.root,icon_requests=requests)
        self.assertEqual(q["jobs"][-1]["kind"],"product-icon")
        self.assertIn("flour.webp",prompt_document(q))
        with self.assertRaises(ValueError):
            inventory(self.recipe,self.root,icon_requests=[{"product":"Соль","path":"recipes/product-icons/salt.webp"}])
        with self.assertRaises(ValueError):
            inventory(self.recipe,self.root,icon_requests=[{"product":"Мука","path":"../flour.webp"}])

    def test_each_prompt_contains_delivery_contract(self):
        queue=inventory(self.recipe,self.root)
        manifest=handoff_manifest(queue)
        self.assertEqual(manifest["count"],15)
        for job,target in zip(queue["jobs"],manifest["targets"]):
            self.assertIn(target["outputName"],target["prompt"])
            self.assertIn("WebP",target["prompt"])
            self.assertIn("minimum",target["prompt"])
            self.assertIn("recommended",target["prompt"])
            self.assertIn("Aspect ratio",target["prompt"])
            if job["kind"]=="still":
                self.assertIn("transparent",target["prompt"])
            if job["kind"]=="step":
                self.assertIn(job["action"],target["prompt"])
                self.assertIn(job["group"],target["prompt"])

    def test_content_addressed_icon_uses_stable_temporary_name(self):
        self.recipe["ingredients"][0]["image"]="recipes/images/013/ingredient-"+"a"*64+".webp"
        q=inventory(self.recipe,self.root)
        icon=handoff_manifest(q)["targets"][-1]
        self.assertRegex(icon["outputName"],r"^ingredient-[0-9a-f]{12}\.webp$")
        self.assertIn(icon["outputName"],icon["prompt"])
        self.assertNotEqual(icon["outputName"],Path(icon["path"]).name)

    def test_batch_limits_and_smaller_provider_capacity(self):
        self.assertEqual([len(x) for x in batches(list(range(23)))],[10,10,3])
        self.assertEqual([len(x) for x in batches(list(range(13)),4)],[4,4,4,1])
        self.assertEqual(batches([]),[])
        for size in (0,-1,11,True,1.5):
            with self.assertRaises(ValueError): batches([1],size)
    def test_failed_item_stays_pending_without_regenerating_successes(self):
        plan=jobs(self.recipe)
        for i,j in enumerate(plan[:12]):
            if i!=5: self.write(j,i)
        a=inventory(self.recipe,self.root)
        self.assertEqual(a["nextBatch"],[plan[5]["path"]]+[j["path"] for j in plan[12:]])
        self.assertEqual(a["remaining"],4)
if __name__=="__main__":
    unittest.main()
