from __future__ import annotations
import copy, json, os, stat, tempfile, unittest, uuid, zipfile
from pathlib import Path
from io import BytesIO
from PIL import Image
from common import *
from quantities import parse,check_quantity,convert
from artwork import inspect,problems
from validate_recipe import validate,routes,select_advice
from validate_package import verify_package,zip_bytes,MAX_ENTRIES
from validate_ingredients import validate_registry

PRODUCTS=load(REGISTRY/"ingredients.json")
UNITS=load(REGISTRY/"units.json")
def example(n=12):
    return load(STANDARD/"examples"/f"recipe-{n:03d}.json")
def codes(report):
    return {i.code for i in report.issues if i.level=="ERROR"}
def check(r,**kwargs):
    return validate(r,resource_reader=lambda p,k:[],products=PRODUCTS,units=UNITS,**kwargs)
def img(w,h,alpha=False,fmt="WEBP"):
    im=Image.new("RGBA" if alpha else "RGB",(w,h),(120,80,40,255) if alpha else (120,80,40))
    if alpha:im.putpixel((0,0),(0,0,0,0))
    f=BytesIO();im.save(f,format=fmt,lossless=True);return f.getvalue()

class SchemaAndSemantics(unittest.TestCase):
    def test_examples(self):
        for rid in (1,5,12):
            with self.subTest(rid=rid):self.assertTrue(check(example(rid)).ok,check(example(rid)).data())
        demo=load(STANDARD/"examples/recipe-012-gnome.json")
        self.assertTrue(check(demo).ok,check(demo).data())
    def test_empty_draft(self):
        self.assertTrue(check(load(STANDARD/"RECIPE-TEMPLATE.json")).ok)
    def test_ready_incomplete(self):
        r=example();r["status"]="ready";self.assertIn("SCHEMA",codes(check(r)))
    def test_active_over_total(self):
        r=example();r["time"]["activeMinutes"]=999;self.assertIn("TIME_ACTIVE",codes(check(r)))
    def test_timer_reverse(self):
        r=example();r["stepGroups"][0]["steps"][0]["timers"][0]["maxSeconds"]=1
        self.assertIn("TIMER_RANGE",codes(check(r)))
    def test_route_nonexistent(self):
        r=example();r["methods"][0]["routeStepIds"][0]="12-nonexistent"
        self.assertIn("ROUTE_REF",codes(check(r)))
    def test_quantity_changed(self):
        r=example();r["ingredientDetails"][0]["quantity"]["value"]=500
        self.assertIn("Q_MISMATCH",codes(check(r)))
    def test_invalid_date(self):
        r=example();r["provenance"]["createdAt"]="2026-02-31T12:00:00Z"
        self.assertIn("SCHEMA",codes(check(r)))
    def test_wrong_alternative_unit(self):
        r=example();r["ingredientDetails"][0]["alternatives"]=[{"productId":"egg","name":"Яйцо"}]
        # Flour and egg both support grams; a quantity measured in kg does not match egg.
        r["ingredients"][0]["quantity"]="0,25 кг";q=r["ingredientDetails"][0]["quantity"];q.update(raw="0,25 кг",value=.25,unit="kg")
        self.assertIn("PRODUCT_ALT_UNIT",codes(check(r)))
    def test_date_format_checker_enabled(self):
        from jsonschema import FormatChecker
        self.assertFalse(FormatChecker().conforms("2026-02-31T12:00:00Z","date-time"))
    def test_success_wrong_type(self):
        r=example();r["successAdvice"]={"type":"warning","text":"Предупреждение"}
        self.assertIn("SCHEMA",codes(check(r)))
    def test_success_in_step(self):
        r=example();r["stepGroups"][0]["steps"][0]["advice"]={"type":"success","text":"Готово"}
        self.assertIn("SCHEMA",codes(check(r)))
    def test_blank(self):
        r=example();r["stepGroups"][0]["steps"][0]["title"]="   "
        self.assertIn("SCHEMA",codes(check(r)))
    def test_negative_number(self):
        r=example();r["time"]["activeMinutes"]=-1;self.assertIn("SCHEMA",codes(check(r)))
    def test_zero_timer(self):
        r=example();r["stepGroups"][0]["steps"][0]["timers"][0]["minSeconds"]=0
        self.assertIn("SCHEMA",codes(check(r)))
    def test_duplicate_step(self):
        r=example();r["stepGroups"][0]["steps"][1]["id"]=r["stepGroups"][0]["steps"][0]["id"]
        self.assertIn("DUP_ID",codes(check(r)))
    def test_unknown_ingredient(self):
        r=example();r["stepGroups"][0]["steps"][0]["ingredientIds"]=["99-i1"]
        self.assertIn("STEP_ING",codes(check(r)))
    def test_unknown_unit(self):
        r=example();r["ingredientDetails"][0]["quantity"]["unit"]="xyz"
        self.assertIn("SCHEMA",codes(check(r)))
    def test_ingredient_wrong_alias(self):
        r=example();r["ingredientDetails"][0]["productId"]="wholegrain_flour"
        self.assertIn("PRODUCT_ALIAS",codes(check(r)))
    def test_changed_raw(self):
        r=example();r["ingredientDetails"][0]["quantity"]["raw"]="500 г"
        self.assertIn("ING_SOURCE",codes(check(r)))
    def test_bad_path(self):
        r=example();r["dishImage"]="recipes/photos/../012.webp"
        self.assertIn("SCHEMA",codes(check(r)))
    def test_wrong_recipe_path(self):
        r=example();r["dishImage"]="recipes/photos/011.webp"
        self.assertIn("ART_PATH",codes(check(r)))
    def test_mixed_route(self):
        r=example();r["methods"][0]["routeStepIds"].insert(-1,r["methods"][1]["routeStepIds"][-2])
        self.assertIn("ROUTE_STEPS",codes(check(r)))
    def test_missing_overview_step(self):
        r=example();r["overview"].pop(0);self.assertIn("OVERVIEW_COVERAGE",codes(check(r)))
    def test_duplicate_overview(self):
        r=example();r["overview"].insert(1,copy.deepcopy(r["overview"][0]))
        self.assertIn("DUP_ID",codes(check(r)))
    def test_multiple_timers(self):
        r=example();s=r["stepGroups"][0]["steps"][0];s["timers"].append({"id":s["id"]+"-timer-extra","minSeconds":10,"maxSeconds":20,"label":"Дополнительный тест"})
        self.assertTrue(check(r).ok)
    def test_routes_match_java(self):
        for rid,flags,expected in [(2,[False,True],[[0],[1]]),(3,[False,True,True,False],[[0,1,3],[0,2,3]]),(4,[False,True,True,False],[[0,1,3],[0,2,3]]),(12,[False,True,True,False],[[0,1,3],[0,2,3]]),(10,[False,False],[[0,1]])]:
            self.assertEqual(routes(rid,[{"alternative":f} for f in flags]),expected)
    def test_mantou_full_replacement(self):
        r=example();r["id"]=2;r["dishImage"]=None;r["ingredientImage"]=None
        groups=r["stepGroups"][:2];r["stepGroups"]=groups;r["methods"]=[];r["overview"]=[]
        for i,g in enumerate(groups):
            g["id"]=f"2-g{i+1}";g["order"]=i+1;g["methodId"]=f"2-m{i+1}";g["alternative"]=bool(i)
            g["steps"]=g["steps"][:1]
            s=g["steps"][0];s["id"]=f"2-{i+1}-1";s["groupId"]=g["id"];s["methodId"]=g["methodId"];s["order"]=1;s["image"]=None;s["timers"]=[]
            r["methods"].append({"id":g["methodId"],"title":g["title"],"groupIds":[g["id"]],"routeStepIds":[s["id"]]})
            r["overview"].append({"id":f"2-o{i+1}","text":s["title"],"stepIds":[s["id"]],"methodId":g["methodId"]})
        self.assertTrue(check(r).ok,check(r).data())
        r["methods"][1]["routeStepIds"].insert(0,r["methods"][0]["routeStepIds"][0])
        self.assertIn("ROUTE_STEPS",codes(check(r)))
    def test_gnome_priority(self):
        warning={"type":"warning","text":"Не перегревать"}
        self.assertEqual(select_advice(warning,True),warning)
        self.assertEqual(select_advice(None,True)["type"],"waiting")
        self.assertIsNone(select_advice(None,False,False))
        self.assertEqual(select_advice(None,False,True)["type"],"success")
        self.assertIsNone(select_advice({"type":"success","text":"Готово"},False,False))
    def test_repeat_readonly(self):
        r=example();before=json.dumps(r,sort_keys=True)
        a=check(r).data();b=check(r).data();self.assertEqual(a,b);self.assertEqual(before,json.dumps(r,sort_keys=True))
    def test_duplicate_json_key(self):
        with self.assertRaises(ValueError):loads('{"id":1,"id":2}')
    def test_nonfinite_json(self):
        with self.assertRaises(ValueError):loads('{"n":NaN}')

class Quantities(unittest.TestCase):
    def test_formats(self):
        pairs=[("1,5 ч. л. без горки","exact",1.5,"tsp"),("1/3 ч. л.","fraction",1/3,"tsp"),("1 1/2 ст. л.","fraction",1.5,"tbsp"),("½ ч. л.","fraction",.5,"tsp"),("350–400 г","range",350,"g"),("1 стакан","exact",1,"glass"),("по вкусу","text",None,None),("по необходимости","text",None,None),("щепотка","text",None,None),("1 ч. л. с горкой","exact",1,"tsp"),("1 лист","exact",1,"sheet")]
        for raw,kind,value,unit in pairs:
            with self.subTest(raw=raw):
                q=parse(raw,UNITS);self.assertEqual(q["kind"],kind);self.assertEqual(q["unit"],unit)
                if value is not None:self.assertAlmostEqual(float(q["low"]),value)
    def test_conversion(self):
        self.assertEqual(convert(1,"kg","g",UNITS),1000)
        self.assertEqual(convert(1,"l","ml",UNITS),1000)
        with self.assertRaises(ValueError):convert(1,"glass","g",UNITS)
        with self.assertRaises(ValueError):convert(1,"ml","g",UNITS)
    def test_fraction_denominator(self):
        q={"kind":"fraction","raw":"1/0 г","unit":"g","value":1,"min":None,"max":None,"fraction":{"whole":0,"numerator":1,"denominator":1},"qualifier":None,"scalable":True}
        self.assertTrue(check_quantity(q,UNITS))
    def test_text_not_scalable(self):
        q={"kind":"text","raw":"по вкусу","unit":None,"value":None,"min":None,"max":None,"qualifier":"по вкусу","scalable":True}
        self.assertTrue(check_quantity(q,UNITS))

class Artwork(unittest.TestCase):
    def test_corrupt(self):self.assertFalse(inspect(b"not an image")["decodable"])
    def test_transparency(self):
        self.assertTrue(inspect(img(600,600,True))["transparent"])
        self.assertFalse(inspect(img(600,600))["transparent"])
        self.assertTrue(problems(inspect(img(600,600)),"icon"))
    def test_dimensions(self):
        self.assertFalse(problems(inspect(img(1200,600)),"step"))
        self.assertTrue(problems(inspect(img(600,600)),"step"))
    def test_format(self):self.assertTrue(problems(inspect(img(600,600,True,"PNG")),"icon"))

class Packages(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name);self.feature=self.root/"feature";self.feature.mkdir()
        (self.root/"data.json").write_text("[]")
        self.icon=img(600,600,True);p=self.root/"recipes/product-icons/water.webp";p.parent.mkdir(parents=True);p.write_bytes(self.icon)
        self.products=[{"id":"water","name":"Вода","aliases":["Вода"],"category":"напитки","units":["ml"],"artworkStatus":"verified","verification":"approved","icon":"recipes/product-icons/water.webp","artworkSource":"main","recipeIds":[]}]
        r=load(STANDARD/"RECIPE-TEMPLATE.json")
        r.update(id=998,title="Изолированный тест",shortTitle="Тест",description="Тестовый объект, не рецепт каталога",category="Чай и напитки",markdown="# Тест\n",cookingTime="1 мин",time={"totalMinutes":1,"activeMinutes":1,"minMinutes":1,"maxMinutes":1,"estimated":False},catalogLabel="Тест",catalogIcon="pot",yieldLabel="1 порция",basePortions=1,**{"yield":{"amount":1,"unit":"порция"}},difficulty="Легко",equipment=["Кастрюля"],dishImage="recipes/photos/998.webp",ingredientImage="recipes/ingredients/998.webp",recipeTip="Тестовая подсказка",advice={"type":"tip","text":"Тестовая подсказка"},provenance={"source":"synthetic unit test","author":"test","createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:00:00Z","contentVersion":1,"visibility":"public","missing":[]},status="ready")
        r["ingredients"]=[{"group":"Ингредиенты","name":"Вода","quantity":"100 мл"}]
        r["ingredientDetails"]=[{"id":"998-i1","productId":"water","group":"Ингредиенты","name":"Вода","quantity":{"kind":"exact","raw":"100 мл","unit":"ml","value":100,"min":None,"max":None,"qualifier":None,"scalable":True},"required":True,"shopping":True,"alternatives":[]}]
        r["stepGroups"]=[{"id":"998-g1","title":"Тест","alternative":False,"order":1,"methodId":None,"steps":[{"id":"998-1-1","title":"Тест","text":"Тестовая инструкция 1 минута","image":"recipes/images/998/998-1-1.webp","timers":[{"id":"998-1-1-timer-1","label":"Тест","minSeconds":60,"maxSeconds":60}],"order":1,"groupId":"998-g1","ingredientIds":["998-i1"],"equipment":[],"temperatureC":None,"mode":None,"durationSeconds":None,"readiness":None,"advice":None,"methodId":None,"voice":True}]}]
        r["overview"]=[{"id":"998-o1","text":"Тест","stepIds":["998-1-1"],"methodId":None}]
        self.r=r;self.ref="a"*40;self.path=self.root/"package.zip"
        self.files={"import.json":json.dumps({"recipeId":998,"mode":"new"}).encode(),"recipe-998.json":json.dumps(r,ensure_ascii=False).encode(),"recipe-998.md":r["markdown"].encode(),r["dishImage"]:img(1280,720),r["ingredientImage"]:img(600,600,True),r["stepGroups"][0]["steps"][0]["image"]:img(1200,600)}
        self.manifest={"formatVersion":"1.0","packageId":str(uuid.UUID(int=1)),"recipeId":998,"mode":"new","visibility":"public","contentVersion":1,"baseRef":self.ref,"recipePath":"recipe-998.json","markdownPath":"recipe-998.md","complete":True,"missing":[],"dependencies":[{"productId":"water","path":"recipes/product-icons/water.webp","sha256":digest(self.icon),"sourceRef":self.ref}],"files":[]}
    def tearDown(self):self.temp.cleanup()
    def write(self,mutate=None,extra=None):
        self.manifest["files"]=[{"path":p,"bytes":len(d),"sha256":digest(d)} for p,d in self.files.items()]
        if mutate:mutate(self.manifest)
        with zipfile.ZipFile(self.path,"w",zipfile.ZIP_DEFLATED) as z:
            for p,d in self.files.items():z.writestr(p,d)
            z.writestr("manifest.json",json.dumps(self.manifest))
            if extra:extra(z)
    def verify(self,**kw):
        return verify_package(self.path,self.root,self.feature,base_ref=self.ref,products=self.products,units=UNITS,**kw)
    def test_valid_package(self):
        self.write();before=digest(self.path.read_bytes());result=self.verify()
        self.assertTrue(result.ok,result.data());self.assertEqual(before,digest(self.path.read_bytes()))
    def test_published_requires_canonical(self):
        r=copy.deepcopy(self.r);r["status"]="published"
        kwargs=dict(canonical_root=self.root,feature_root=self.feature,products=self.products,units=UNITS,resource_reader=lambda p,k:[],icon_reader=lambda p:self.icon)
        self.assertIn("PUBLISHED_ID",codes(validate(r,source=r,**kwargs)))
        (self.root/"data.json").write_text(json.dumps([r],ensure_ascii=False))
        self.assertTrue(validate(r,**kwargs).ok,validate(r,**kwargs).data())
    def test_missing_resource(self):
        self.files.pop(self.r["dishImage"]);self.write()
        self.assertIn("PKG_ART",codes(self.verify()))
    def test_corrupt_resource(self):
        self.files[self.r["dishImage"]]=b"bad";self.write();self.assertIn("ART_INVALID",codes(self.verify()))
    def test_hash(self):
        self.write(lambda m:m["files"][0].update(sha256="0"*64));self.assertIn("PKG_HASH",codes(self.verify()))
    def test_wrong_dependency_hash(self):
        self.write(lambda m:m["dependencies"][0].update(sha256="0"*64));self.assertIn("PKG_DEP_HASH",codes(self.verify()))
    def test_path_traversal(self):
        self.write(extra=lambda z:z.writestr("../bad.webp",b"bad"));self.assertIn("PKG_INPUT",codes(self.verify()))
        self.assertFalse((self.root.parent/"bad.webp").exists())
    def test_symlink(self):
        def extra(z):
            info=zipfile.ZipInfo("link.webp");info.create_system=3;info.external_attr=(stat.S_IFLNK|0o777)<<16;z.writestr(info,"/etc/passwd")
        self.write(extra=extra);self.assertIn("PKG_INPUT",codes(self.verify()))
    def test_duplicate_path(self):
        self.write(extra=lambda z:z.writestr("RECIPE-998.JSON",b"duplicate"));self.assertIn("PKG_INPUT",codes(self.verify()))
    def test_extra_file(self):
        self.files["extra.md"]=b"extra";self.write();self.assertIn("PKG_EXTRA",codes(self.verify()))
    def test_existing_icon(self):
        self.files["product-icons/water.webp"]=self.icon;self.write();self.assertIn("PKG_ICON_DUP",codes(self.verify()))
    def test_id_conflict(self):
        (self.root/"data.json").write_text(json.dumps([{"id":998,"title":"Other"}]));self.write()
        self.assertIn("PKG_ID_CONFLICT",codes(self.verify()))
    def test_incomplete(self):
        self.write(lambda m:m.update(complete=False,missing=["test"]));self.assertIn("PKG_INCOMPLETE",codes(self.verify()))
    def test_missing_dependency(self):
        self.write(lambda m:m.update(dependencies=[]));self.assertIn("PKG_DEP_COVERAGE",codes(self.verify()))
    def test_mismatch_size(self):
        self.write(lambda m:m["files"][0].update(bytes=1));self.assertIn("PKG_HASH",codes(self.verify()))
    def test_invalid_zip(self):
        self.path.write_bytes(b"bad zip");self.assertIn("PKG_INPUT",codes(self.verify()))
    def test_replay_conflict(self):
        self.write();self.assertIn("PKG_REPLAY_CONFLICT",codes(self.verify(history={self.manifest["packageId"]:"0"*64})))
    def test_replay_same(self):
        self.write();r=self.verify(history={self.manifest["packageId"]:digest(self.path.read_bytes())})
        self.assertTrue(r.ok,r.data());self.assertIn("PKG_REPLAY",{x.code for x in r.issues})
    def test_readonly_fixture(self):
        self.write();before={p.relative_to(self.root).as_posix():digest(p.read_bytes()) for p in self.root.rglob("*") if p.is_file()}
        self.verify();self.verify()
        self.assertEqual(before,{p.relative_to(self.root).as_posix():digest(p.read_bytes()) for p in self.root.rglob("*") if p.is_file()})
    def test_entry_limit(self):
        self.write(extra=lambda z:[z.writestr(f"extra{i}.md",b"x") for i in range(MAX_ENTRIES)])
        self.assertIn("PKG_INPUT",codes(self.verify()))

if __name__=="__main__":unittest.main()
