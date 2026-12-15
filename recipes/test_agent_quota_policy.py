import tempfile
import unittest
from pathlib import Path
from PIL import Image
from agent_quota_policy import prepare,quota_record,require_client_release,validate_partial_addition
from validate import quota_missing
from agent_recipe_check import validate_addition

class QuotaPolicyTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.settings={"onConfirmedGlobalImageQuotaExhaustion":"publish-partial","partialArtworkClientCompatibility":False}
        self.evidence={"reason":"image_generation_quota_exhausted","scope":"account_global","confirmed":True,"observedAt":"2026-12-15T07:56:00Z","providerMessage":"Test fixture: account image quota exhausted."}
        self.recipe=dict(id=13,title="Test",category="Основные блюда",markdown="# Test",cookingTime="20 мин",catalogLabel="Тест",catalogIcon="pot",yieldLabel="1 порция",basePortions=1,difficulty="Легко",recipeTip="General tip",ingredients=[dict(group="Ингредиенты",name="Мука",quantity="100 г")],notes=[],dishImage="recipes/photos/013.webp",ingredientImage="recipes/ingredients/013.webp",stepGroups=[dict(title="Подготовка",alternative=False,steps=[dict(id="13-1-1",title="Замес",text="Замесите",image="recipes/images/013/13-1-1.webp",timers=[],advice=[dict(type="tip",text="Use warm water")])])])
    def tearDown(self):
        self.temp.cleanup()
    def test_zero_images_preserves_recipe_and_blocks_publication(self):
        r=prepare(self.recipe,self.root,self.evidence,self.settings)
        self.assertEqual(len(r["missing"]),3)
        self.assertEqual(r["present"],[])
        self.assertIsNone(r["candidate"]["dishImage"])
        self.assertIsNone(r["candidate"]["stepGroups"][0]["steps"][0]["image"])
        self.assertEqual(r["candidate"]["markdown"],self.recipe["markdown"])
        self.assertIsNotNone(self.recipe["dishImage"])
        self.assertEqual(r["state"],"COMPATIBILITY_RELEASE_REQUIRED")
        self.assertFalse(r["publicationApproved"])
    def test_partial_keeps_accepted_original(self):
        p=self.root/self.recipe["dishImage"];p.parent.mkdir(parents=True)
        Image.new("RGB",(1280,720)).save(p,"WEBP")
        r=prepare(self.recipe,self.root,self.evidence,self.settings)
        self.assertEqual(r["present"],[self.recipe["dishImage"]])
        self.assertEqual(r["candidate"]["dishImage"],self.recipe["dishImage"])
        self.assertEqual(len(r["missing"]),2)
    def test_no_exception_for_batch_rate_error_or_guess(self):
        for scope in ("batch","per_call","temporary_rate","unknown"):
            with self.assertRaises(ValueError): quota_record(dict(self.evidence,scope=scope))
        with self.assertRaises(ValueError): quota_record(dict(self.evidence,confirmed=False))
        with self.assertRaises(ValueError): quota_record(dict(self.evidence,reason="transport_failure"))
    def test_gate_requires_both_flags(self):
        with self.assertRaises(ValueError): require_client_release(self.settings,{})
        with self.assertRaises(ValueError): require_client_release(dict(self.settings,partialArtworkClientCompatibility=True),{})
        require_client_release(dict(self.settings,partialArtworkClientCompatibility=True),{"partialArtworkVersion":1,"partialArtworkPublicationEnabled":True})
    def test_exact_missing_and_strict_preflight_isolation(self):
        r=prepare(self.recipe,self.root,self.evidence,self.settings)["candidate"]
        self.assertEqual(len(quota_missing(r,self.root)),3)
        base=[{"id":12}]
        with self.assertRaisesRegex(ValueError,"separate preflight"):
            validate_addition(base,base+[r],self.root,{"data.json"})
        with self.assertRaisesRegex(ValueError,"blocked"):
            validate_partial_addition(base,base+[r],self.root,{"data.json"},self.settings,{})
        enabled=dict(self.settings,partialArtworkClientCompatibility=True)
        contract={"partialArtworkVersion":1,"partialArtworkPublicationEnabled":True}
        self.assertEqual(validate_partial_addition(base,base+[r],self.root,{"data.json"},enabled,contract)[1],set())
        r["artworkException"]["missingPaths"].pop()
        with self.assertRaisesRegex(ValueError,"missingPaths"):
            validate_partial_addition(base,base+[r],self.root,{"data.json"},enabled,contract)
    def test_missing_optional_icon_kept_as_exact_handoff(self):
        path="recipes/images/013/ingredient-"+"a"*64+".webp"
        self.recipe["ingredients"][0]["image"]=path
        r=prepare(self.recipe,self.root,self.evidence,self.settings)["candidate"]
        self.assertIn(path,quota_missing(r,self.root))
        self.assertEqual(r["artworkException"]["missingIngredientIcons"],[{"row":0,"path":path}])
        self.assertNotIn("image",r["ingredients"][0])
    def test_no_stale_waiver_when_file_present(self):
        r=prepare(self.recipe,self.root,self.evidence,self.settings)["candidate"]
        p=self.root/self.recipe["dishImage"];p.parent.mkdir(parents=True)
        Image.new("RGB",(1280,720)).save(p,"WEBP")
        with self.assertRaisesRegex(ValueError,"already exists"): quota_missing(r,self.root)
if __name__=="__main__":
    unittest.main()
