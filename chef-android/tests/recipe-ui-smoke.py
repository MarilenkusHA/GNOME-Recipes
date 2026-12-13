#!/usr/bin/env python3
"""Offline clean emulator only. Real Android screenshots and functional checks."""
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PKG = "home.gnome.chef.review.home"
ACT = PKG + "/home.gnome.chef.MainActivity"
OUT = Path("recipe-ui-captures")
OUT.mkdir(exist_ok=True)
BOOK = json.loads(Path("chef-android/app/src/main/assets/recipes.json").read_text(encoding="utf-8"))["recipes"]
CANDIDATE = json.loads(Path("docs/recipe-standard/migration/recipe-012.json").read_text(encoding="utf-8"))
CANDIDATE["groups"] = CANDIDATE["stepGroups"]
CANDIDATE["sourceMarkdown"] = CANDIDATE["markdown"]
TITLES = {r["id"]: r["title"] for r in BOOK}
fixture = [] if 12 in TITLES else [CANDIDATE]
TITLES.setdefault(12, CANDIDATE["title"])
DEMO=json.loads(Path("chef-android/tests/recipe-method-groups-fixture.json").read_text(encoding="utf-8"))
fixture.append(DEMO)
TITLES[901]=DEMO["title"]

def adb(*args, input=None):
    return subprocess.run(["adb", *args], input=input, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True).stdout

def shell(*args, input=None):
    return adb("shell", *args, input=input)

def wait(seconds=0.7):
    time.sleep(seconds)

def dump():
    for _ in range(3):
        try:
            shell("rm", "-f", "/sdcard/recipe-ui.xml")
            shell("uiautomator", "dump", "/sdcard/recipe-ui.xml")
            data = adb("exec-out", "cat", "/sdcard/recipe-ui.xml")
            return ET.fromstring(data), data
        except (subprocess.CalledProcessError, ET.ParseError):
            wait(1)
    raise AssertionError("Android UI hierarchy not available")

def node(root, label):
    return next((n for n in root.iter("node") if n.get("text") == label or
                 n.get("content-desc") == label), None)

def visible(label):
    return node(dump()[0], label) is not None

def click(label):
    root, _ = dump()
    n = node(root, label)
    assert n is not None, label
    bounds = list(map(int, re.findall(r"\d+", n.get("bounds", ""))))
    assert len(bounds) == 4 and bounds[0] < bounds[2] and bounds[1] < bounds[3], label
    shell("input", "tap", str((bounds[0]+bounds[2])//2), str((bounds[1]+bounds[3])//2))
    wait()

def capture(name):
    _, data = dump()
    (OUT / (name+".xml")).write_bytes(data)
    png = adb("exec-out", "screencap", "-p")
    assert png[:8] == b"\x89PNG\r\n\x1a\n", name
    (OUT / (name+".png")).write_bytes(png)

def seed():
    shell("am", "force-stop", PKG)
    shell("run-as", PKG, "mkdir", "-p", "shared_prefs")
    root = ET.Element("map")
    ET.SubElement(root, "boolean", name="profile:nameConfigured", value="true")
    ET.SubElement(root, "boolean", name="notificationPrompted", value="true")
    if fixture:
        ET.SubElement(root, "string", name="personalRecipes").text = json.dumps(fixture, ensure_ascii=False)
    ET.SubElement(root, "string", name="selectedMethods:901").text = json.dumps({"kneading":"manual","baking":"oven"})
    ET.SubElement(root, "string", name="shopping").text = json.dumps([
        {"id":"qa-manual","source":"manual","name":"Крабовые палочки","quantity":"50 г","checked":False},
        {"id":"qa-other","source":"3:0","name":"Красная рыба","quantity":"77 г","checked":True}
    ],ensure_ascii=False)
    shell("run-as "+PKG+" sh -c 'cat > shared_prefs/chef.xml'", input=ET.tostring(root, encoding="utf-8"))

def prefs():
    wait()
    root = ET.fromstring(shell("run-as", PKG, "cat", "shared_prefs/chef.xml"))
    return {n.get("name"): n.get("value", n.text) for n in root}

W, H = 780, 1600
def size(dp, scale):
    global W, H
    W = dp*2
    H = max(1600, dp*3+600)
    shell("wm", "size", f"{W}x{H}")
    shell("wm", "density", "320")
    shell("settings", "put", "system", "font_scale", str(scale))
    wait(1)

def open_recipe(rid):
    shell("am", "force-stop", PKG)
    shell("am", "start", "-W", "-n", ACT, "--ei", "pushRecipeId", str(rid))
    wait(3)
    assert shell("pidof", PKG).strip(), f"app not running {rid}"
    assert visible(TITLES[rid]), f"recipe {rid} title not found"

def scroll_to(label):
    for _ in range(12):
        root, _ = dump()
        if node(root, label) is not None:
            return
        scroll = next((n for n in root.iter("node") if n.get("scrollable") == "true" and n.get("class") == "android.widget.ScrollView"), None)
        assert scroll is not None, "no actual ScrollView"
        l,t,r,b = map(int, re.findall(r"\d+", scroll.get("bounds","")))
        assert b-t > 100 and r-l > 100, "invalid scroll viewport"
        x = (l+r)//2
        shell("input", "swipe", str(x), str(t+int((b-t)*.80)), str(x), str(t+int((b-t)*.30)), "400")
        wait()
    capture("scroll-failure-"+str(time.time_ns()))
    raise AssertionError("not found after scrolling: "+label)

def report(text):
    print(text, flush=True)

assert shell("getprop", "ro.kernel.qemu").strip() == b"1", "emulator only"
shell("svc", "wifi", "disable")
shell("svc", "data", "disable")
adb("install", "-r", "app-review.apk")
seed()
try:
    # Each real screenshot is accompanied by its real Android UI hierarchy.
    for width in (320, 360, 390, 412, 600, 768):
        for scale in (1, 1.15, 1.30):
            size(width, scale)
            open_recipe(11)
            prefix = f"roll-{width}-{round(scale*100)}"
            capture(prefix+"-top")
            scroll_to("Крабовые палочки, не выбрано")
            capture(prefix+"-alternatives")
            scroll_to("Начать готовить")
            capture(prefix+"-bottom")
            report("PASS open and scroll "+prefix)
    size(390, 1)
    for rid in sorted(TITLES):
        open_recipe(rid)
        capture(f"recipe-{rid:03d}-top")
        scroll_to("Начать готовить")
        capture(f"recipe-{rid:03d}-bottom")
        report(f"PASS open and scroll recipe {rid}")
    open_recipe(11)
    click("В избранное")
    assert visible("Убрать из избранного"), "favorite did not update"
    capture("favorite-selected")
    click("Убрать из избранного")
    scroll_to("Пересчёт")
    click("Пересчёт")
    assert visible("Кулинарный калькулятор"), "calculator did not open"
    capture("calculator")
    shell("input", "keyevent", "4")
    wait()
    open_recipe(11)
    scroll_to("Крабовые палочки, не выбрано")
    click("Крабовые палочки, не выбрано")
    assert visible("Крабовые палочки, выбрано")
    capture("crab-selected")
    scroll_to("Красная рыба, не выбрано")
    click("Красная рыба, не выбрано")
    assert visible("Красная рыба, выбрано")
    assert visible("Крабовые палочки, не выбрано")
    capture("fish-selected")
    open_recipe(11)
    scroll_to("Красная рыба, выбрано")
    scroll_to("Добавить продукты в покупки")
    click("Добавить продукты в покупки")
    assert visible("Продукты добавлены")
    data = json.loads(prefs().get("shopping") or "[]")
    filling = [r for r in data if r.get("source") == "11:5"]
    assert len(filling) == 1 and filling[0]["name"] == "Красная рыба", filling
    assert not any("Крабовые палочки" in r.get("name", "") for r in data if r.get("source","").startswith("11:"))
    click("Продолжить")
    scroll_to("Добавить продукты в покупки")
    click("Добавить продукты в покупки")
    assert len(json.loads(prefs()["shopping"])) == len(data), "duplicate shopping"
    click("Продолжить")
    open_recipe(11)
    scroll_to("Крабовые палочки, не выбрано")
    click("Крабовые палочки, не выбрано")
    assert visible("Заменить продукт в покупках?")
    capture("replacement-dialog")
    click("Оставить как есть")
    assert json.loads(prefs()["shopping"]) == data
    scroll_to("Добавить продукты в покупки")
    click("Добавить продукты в покупки")
    click("Заменить")
    replaced=json.loads(prefs()["shopping"])
    assert len(replaced)==len(data)
    assert [r for r in replaced if r.get("source")!="11:5"]==[r for r in data if r.get("source")!="11:5"]
    assert [r["name"] for r in replaced if r.get("source")=="11:5"]==["Крабовые палочки"]
    click("Продолжить")
    open_recipe(11)
    scroll_to("Красная рыба, не выбрано")
    click("Красная рыба, не выбрано")
    assert visible("Заменить продукт в покупках?")
    click("Заменить")
    final_list=json.loads(prefs()["shopping"])
    assert [r["name"] for r in final_list if r.get("source")=="11:5"]==["Красная рыба"]
    assert [r for r in final_list if r.get("source")!="11:5"]==[r for r in data if r.get("source")!="11:5"]
    report("PASS favorite, calculator, choice persistence, shopping and replacement")
    for rid, option in ((2, "Тестомес"), (3, "Аэрогриль"), (4, "Аэрогриль"), (12, "Аэрогриль")):
        open_recipe(rid)
        scroll_to(option)
        click(option)
        assert f"variant:{rid}" in prefs(), "route selection not persisted"
        capture(f"route-{rid:03d}")
        scroll_to("Начать готовить")
        capture(f"route-{rid:03d}-overview")
    click("Начать готовить")
    assert visible("Способ: Аэрогриль"), "selected route was not passed to cooking"
    capture("route-012-cooking")
    report("PASS route selection and start")
    # Seed separately: legacy recipe 012 has an active session. Do not mix it with the synthetic fixture.
    seed()
    size(390, 1)
    results=[]
    for k, klabel, kstep, ktimer, kmins in (("manual","Вручную","Ручной замес",600,30),("mixer","Тестомес","Замес тестомесом",300,25),("breadmaker","Хлебопечка","Цикл хлебопечки",1800,30)):
        for b, blabel, bstep, btimer, bmins in (("oven","Духовка","Выпекание в духовке",900,15),("airfryer","Аэрогриль","Выпекание в аэрогриле",600,10)):
            open_recipe(901)
            # Locate the group, not a bare option label.
            for group,label in (("Замес теста",klabel),("Выпечка",blabel)):
                open_recipe(901)
                prefix=group+": "+label
                for _ in range(12):
                    if visible(prefix+", выбрано"): break
                    if visible(prefix+", не выбрано"):
                        click(prefix+", не выбрано")
                        break
                    root,_=dump()
                    scroll=next(n for n in root.iter("node") if n.get("scrollable")=="true" and n.get("class")=="android.widget.ScrollView")
                    l,t,r,bot=map(int,re.findall(r"\d+",scroll.get("bounds","")))
                    shell("input","swipe",str((l+r)//2),str(t+int((bot-t)*.8)),str((l+r)//2),str(t+int((bot-t)*.3)),"400")
                    wait()
                else: raise AssertionError(prefix)
            saved=json.loads(prefs()["selectedMethods:901"])
            assert saved=={"kneading":k,"baking":b},saved
            open_recipe(901)
            scroll_to("Замес теста: "+klabel+", выбрано")
            capture("methods-"+k+"-"+b)
            # Verify dependent ingredient, equipment and exact recipe-owned purchases.
            ingredient="Сливочное масло" if b=="oven" else "Растительное масло"
            other_ingredient="Растительное масло" if b=="oven" else "Сливочное масло"
            scroll_to(ingredient)
            assert not visible(other_ingredient)
            scroll_to("Добавить продукты в покупки")
            click("Добавить продукты в покупки")
            purchases=json.loads(prefs()["shopping"])
            own=[r for r in purchases if r.get("source","").startswith("901:")]
            assert {r["name"] for r in own}=={"Мука",ingredient},own
            assert {r["id"] for r in purchases if r.get("source") in ("manual","3:0")}=={"qa-manual","qa-other"}
            click("Продолжить")
            expected=["Подготовка",kstep]+([] if k=="breadmaker" else ["Первая расстойка"])+[bstep,"Завершение"]
            summary=f"{len(expected)} шага" if len(expected)==4 else f"{len(expected)} шагов"
            open_recipe(901)
            scroll_to(summary+f" · ≈ {kmins+bmins} мин")
            for label in expected: scroll_to(label)
            capture("overview-"+k+"-"+b)
            # Start and traverse actual cooking UI; every active step is observed.
            scroll_to("Начать готовить")
            click("Начать готовить")
            assert json.loads(prefs()["cooking:selectedMethods"])==saved
            observed_timers=[]
            for index,label in enumerate(expected):
                scroll_to(label)
                seconds={kstep:ktimer,"Первая расстойка":1200,bstep:btimer}.get(label,0)
                if seconds:
                    scroll_to("QA "+label)
                    clock=f"{seconds//60:02d}:{seconds%60:02d}"
                    assert visible(clock), (k,b,label,clock)
                    observed_timers.append({"label":label,"seconds":seconds})
                else:
                    assert not visible("Старт"), (k,b,label,"unexpected timer")
                capture(f"cook-{k}-{b}-{index+1}")
                if index+1<len(expected):
                    scroll_to("Следующий\nшаг")
                    click("Следующий\nшаг")
            # Leave via back and try switching method; snapshot must remain locked.
            shell("input","keyevent","4")
            wait()
            other="Тестомес" if k=="manual" else "Вручную"
            scroll_to("Замес теста: "+other+", не выбрано")
            click("Замес теста: "+other+", не выбрано")
            assert json.loads(prefs()["cooking:selectedMethods"])==saved
            assert json.loads(prefs()["selectedMethods:901"])==saved
            # Explicit cancellation via existing UI, never reset data in a live session.
            scroll_to("Начать готовить")
            click("Начать готовить")
            scroll_to("Отменить приготовление")
            click("Отменить приготовление")
            click("Отменить")
            assert prefs().get("cooking:recipe") is None
            results.append({"kneading":k,"baking":b,"steps":expected,"timers":observed_timers,"timeMinutes":kmins+bmins,"ingredients":[r["name"] for r in own]})
            report("PASS method combination "+k+" + "+b)
    (OUT/"method-combinations.json").write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf-8")
finally:
    shell("settings", "put", "system", "font_scale", "1.0")
    shell("wm", "size", "reset")
    shell("wm", "density", "reset")
