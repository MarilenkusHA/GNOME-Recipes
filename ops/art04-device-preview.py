"""Repackage the exact tested ART-04 preview for physical device QA only."""
import json,re,sys,zipfile
from pathlib import Path
root=Path(sys.argv[1])
out=Path(sys.argv[2])
meta=json.loads((root/"build.json").read_text(encoding="utf-8"))
assert meta["test"] is True and meta["production_api_enabled"] is False
assert meta["branch"]=="feature/chef-art04-pwa" and meta["sha"]=="53d969cd98ca45e4f015ef6be874ec47a66a224b"
book=root/"GNOME-Recipes/data.json"
catalog=json.loads(book.read_text(encoding="utf-8"))
assert all(r["id"]!=913 for r in catalog)
names=["Аэрогриль","Духовка","Сковорода","Мультиварка"]
def step(key,title,text):
    return {"id":"913-"+key,"title":title,"text":text,"image":None,
            "timers":[{"label":"ТЕСТ — "+title,"minSeconds":60,"maxSeconds":60}],
            "advice":[{"type":"tip","text":"Это тест интерфейса, не инструкция к настоящему приготовлению."}]}
r={"id":913,"title":"ТЕСТ ART-04 — рецепт без иллюстраций","category":"Домашняя выпечка",
   "markdown":"# ТЕСТ ART-04\n\nТолько для проверки приложения. Не использовать как рецепт.\n\n## Ингредиенты\n\n| Продукт | Количество |\n|---|---|\n| Яблоки | 400 г |\n",
   "cookingTime":"≈ 15 мин","catalogLabel":"ТЕСТ без графики","catalogIcon":"pastry",
   "yieldLabel":"4 порции","basePortions":4,"difficulty":"Легко",
   "recipeTip":"Тестовый рецепт: проверьте текст, советы, таймеры и переключение способов.",
   "dishImage":None,"ingredientImage":None,"ingredients":[{"name":"Яблоки","quantity":"400 г","group":"ТЕСТ"}],"notes":[],
   "stepGroups":[{"title":"Общие шаги","alternative":False,"steps":[step("prep","Подготовка","Проверка общей инструкции.")]}]+
   [{"title":name,"alternative":True,"steps":[step("route-"+str(i),name,"Проверка маршрута: "+name)]} for i,name in enumerate(names)]+
   [{"title":"Завершение","alternative":False,"steps":[step("finish","Завершение","Проверка финального шага.")]}]}
r["artworkException"]={"version":1,"reason":"image_generation_quota_exhausted","scope":"account_global","observedAt":"2026-12-15T08:00:00Z",
                       "missingPaths":["recipes/photos/913.webp","recipes/ingredients/913.webp"]+["recipes/images/913/"+s["id"]+".webp" for g in r["stepGroups"] for s in g["steps"]]}
assert not any((root/"GNOME-Recipes"/p).exists() for p in r["artworkException"]["missingPaths"])
catalog.append(r)
book.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
meta["public_recipe_count"]=len(catalog)
meta["art04DeviceFixture"]=913
meta["fixtureOnly"]=True
(root/"build.json").write_text(json.dumps(meta,indent=2)+"\n",encoding="utf-8")
landing=root/"index.html"
html=landing.read_text(encoding="utf-8")
landing.write_text(html.replace("</main>","<p>ART-04: найдите в каталоге «ТЕСТ ART-04 — рецепт без иллюстраций». Только проверка интерфейса; не готовить по нему.</p></main>"),encoding="utf-8")
# A separate entry is outside the old worker's cached navigation and core URLs.
# Keep the normal offline shell intact. Version only this QA entry's JS request.
app=root/"GNOME-Recipes/chef"
page=(app/"index.html").read_text(encoding="utf-8")
entry="art04-check.html"
assert page.count('src="./chef.js"')==1
page=page.replace('src="./chef.js"','src="./chef.js?art04='+meta["sha"]+'"')
page=re.sub(r'(href="\./[^"]+\.css)"',r'\1?art04='+meta["sha"]+'"',page)
page=page.replace("TEST · этап 06", "TEST · ART-04 · свежий вход")
(app/entry).write_text(page,encoding="utf-8")
landing.write_text(landing.read_text(encoding="utf-8").replace("</main>",'<p><a href="/GNOME-Recipes/chef/art04-check.html">Открыть ART-04 напрямую (без старого кеша оболочки)</a></p></main>'),encoding="utf-8")
js=(app/"chef.js").read_text(encoding="utf-8")
assert not re.search(r"https?://[^'\"]*supabase\.co|sb_publishable_|sb_secret_",js)
allowed=re.compile(r"(?:index\.html|build\.json|robots\.txt|GNOME-Recipes/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:html|json|js|css|webmanifest|png|webp|jpg|jpeg|svg|ttf|woff|woff2|mp3|txt))")
files=[root/n for n in ("index.html","build.json","robots.txt")]
files.extend(p for p in (root/"GNOME-Recipes").rglob("*") if p.is_file())
assert len(files)<10000
assert all(not p.is_symlink() and allowed.fullmatch(p.relative_to(root).as_posix()) and p.stat().st_size<=67108864 for p in files)
assert sum(p.stat().st_size for p in files)<=536870912
with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_DEFLATED) as z:
    for p in sorted(files): z.write(p,p.relative_to(root).as_posix())
assert out.stat().st_size<=268435456
print("Isolated TEST package:",meta["sha"],"fixture",r["id"],"routes",names,"files",len(files))
