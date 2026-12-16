import copy
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_recipe_check import validate_addition, validate_edit

class AgentRecipeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.old = [{"id": 12, "title": "existing"}]
        self.recipe = dict(id=13,title="Test",category="Основные блюда",markdown="# Test",cookingTime="20 мин",catalogLabel="Тест",catalogIcon="pot",yieldLabel="1 порция",basePortions=1,difficulty="Легко",recipeTip="General tip",ingredients=[dict(group="Ингредиенты",name="Мука",quantity="100 г")],notes=[],dishImage="recipes/photos/013.webp",ingredientImage="recipes/ingredients/013.webp",stepGroups=[dict(title="Подготовка",alternative=False,steps=[dict(id="13-1-1",title="Замес",text="Замесите",image="recipes/images/013/13-1-1.webp",timers=[],advice=[dict(type="tip",text="Use warm water")])])])
        self.paths = {"data.json"}
        import json
        icons=self.root/"recipes/product-icons";icons.mkdir(parents=True)
        (icons/"index.json").write_text(json.dumps({"flour":["Мука"]}),encoding="utf-8")
        Image.new("RGBA",(600,600),(1,2,3,0)).save(icons/"flour.webp","WEBP")
        for path, size, mode in [(self.recipe["dishImage"],(1280,720),"RGB"),(self.recipe["ingredientImage"],(600,600),"RGBA"),(self.recipe["stepGroups"][0]["steps"][0]["image"],(1200,600),"RGB")]:
            p=self.root/path
            p.parent.mkdir(parents=True,exist_ok=True)
            Image.new(mode,size).save(p,"WEBP")
            self.paths.add(path)
    def tearDown(self):
        self.temp.cleanup()
    def check(self, recipe=None, old=None, paths=None):
        return validate_addition(self.old, (self.old if old is None else old)+[self.recipe if recipe is None else recipe], self.root, self.paths if paths is None else paths)
    def test_reserved_work_id(self):
        base = [{"id":11}]
        def run(branch, assembly):
            return validate_addition(base,base+[self.recipe],self.root,self.paths,
                                     assembly=assembly,work_branch=branch)
        self.assertEqual(run("recipe/work-013-test",True)[0]["id"],13)
        for name, mode in [("recipe/work-013-test",False),("recipe/work-012-test",True),("",True)]:
            with self.assertRaisesRegex(ValueError,"next recipe ID"):
                run(name,mode)
    def test_complete(self):
        self.assertEqual(self.check()[0]["id"],13)
    def test_missing_advice(self):
        self.recipe["stepGroups"][0]["steps"][0]["advice"]=[]
        with self.assertRaisesRegex(ValueError,"step tip"): self.check()
    def test_old_record_change(self):
        with self.assertRaisesRegex(ValueError,"append-only"): self.check(old=[{"id":12,"title":"changed"}])
    def test_extra_file(self):
        with self.assertRaisesRegex(ValueError,"Unexpected changed path"): self.check(paths=self.paths|{"unrelated.txt"})
    def test_wrong_image_ratio(self):
        Image.new("RGB",(1200,800)).save(self.root/self.recipe["stepGroups"][0]["steps"][0]["image"],"WEBP")
        with self.assertRaisesRegex(ValueError,"native 2:1"): self.check()
    def test_wrong_id(self):
        self.recipe["id"]=15
        with self.assertRaisesRegex(ValueError,"next recipe ID"): self.check()
    def test_confirmed_edit_only_requested_record(self):
        old = copy.deepcopy(self.recipe)
        new = copy.deepcopy(old)
        new["recipeTip"] = "New tip"
        self.assertEqual(validate_edit([old], [new], self.root, {"data.json"}, 13)[0], new)
        with self.assertRaisesRegex(ValueError, "requested recipe"):
            validate_edit([old], [new], self.root, {"data.json"}, 12)
    def test_edit_cannot_add_other_recipe(self):
        with self.assertRaisesRegex(ValueError, "retain recipe count"):
            validate_edit(self.old, self.old+[self.recipe], self.root, self.paths, 12)
    def test_incomplete_assembly_is_not_ready(self):
        path = self.recipe["stepGroups"][0]["steps"][0]["image"]
        (self.root/path).unlink()
        changed = self.paths-{path}
        recipe, present, missing = validate_addition(self.old,self.old+[self.recipe],self.root,changed,assembly=True)
        self.assertEqual(recipe["id"],13)
        self.assertEqual(missing,[path])
        self.assertEqual(present,changed-{"data.json"})
        with self.assertRaisesRegex(ValueError,"Missing recipe artwork"):
            self.check(paths=changed)
    def test_assembly_still_rejects_bad_art(self):
        Image.new("RGB",(1200,800)).save(self.root/self.recipe["stepGroups"][0]["steps"][0]["image"],"WEBP")
        with self.assertRaisesRegex(ValueError,"native 2:1"):
            validate_addition(self.old,self.old+[self.recipe],self.root,self.paths,assembly=True)
    def test_assembly_still_rejects_old_record_edit(self):
        with self.assertRaisesRegex(ValueError,"append-only"):
            validate_addition(self.old,[{"id":12,"title":"changed"},self.recipe],self.root,self.paths,assembly=True)
if __name__=="__main__":
    unittest.main()
