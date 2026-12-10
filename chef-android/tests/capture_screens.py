"""Capture the chef screens on a clean disposable Android emulator."""
import datetime
import json
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "home.gnome.chef"
COMPONENT = PACKAGE + "/.MainActivity"
OUTPUT = Path(sys.argv[1])


def adb(*args, data=None):
    return subprocess.run(["adb", *args], input=data, capture_output=True, check=True, timeout=30).stdout


def screenshot(name):
    time.sleep(.5)
    (OUTPUT / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))


def tap(label):
    for attempt in range(3):
        try:
            adb("shell", "rm", "-f", "/sdcard/chef-view.xml")
            adb("shell", "uiautomator", "dump", "/sdcard/chef-view.xml")
            root = ET.fromstring(adb("exec-out", "cat", "/sdcard/chef-view.xml"))
            for node in root.iter("node"):
                if label in (node.get("text"), node.get("content-desc")):
                    left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
                    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
                    return
        except (subprocess.CalledProcessError, ET.ParseError):
            if attempt == 2:
                raise
        time.sleep(1)
    raise RuntimeError("Missing view: " + label)


def fixture():
    now = int(time.time() * 1000)
    today = datetime.date.today()
    monday = today - datetime.timedelta(days=today.weekday())
    prefs = ET.Element("map")

    def scalar(kind, name, value):
        ET.SubElement(prefs, kind, name=name, value=str(value))

    def string(name, value):
        ET.SubElement(prefs, "string", name=name).text = value

    scalar("int", "cooking:recipe", 10)
    string("cooking:focus", "10-2-4")
    scalar("boolean", "notificationPrompted", "true")
    for recipe_id in (1, 2, 6):
        scalar("boolean", f"favorite:{recipe_id}", "true")
    scalar("int", "portions:base:1", 4)
    scalar("int", "portions:target:1", 6)
    string("factor:1", "1,5")
    for index, recipe_id in enumerate((9, 4, 2, 5, 10, 3, 6)):
        day = monday + datetime.timedelta(days=index)
        scalar("int", f"plan:{day.isoformat()}", recipe_id)
    for key, label, duration, remaining in (
            ("10-2-4:0", "Запекание рёбер", 7200, 5040),
            ("10-3-3:0", "Варка риса", 1200, 700),
            ("manual-eggs", "Варка яиц", 600, -60)):
        scalar("long", "timer:end:" + key, now + remaining * 1000)
        scalar("long", "timer:duration:" + key, duration * 1000)
        if remaining > 0:
            scalar("long", "timer:paused:" + key, remaining * 1000)
        scalar("int", "timer:recipe:" + key, 10 if key.startswith("10") else -1)
        string("timer:label:" + key, label)
    string("shopping", json.dumps([
        dict(id="1", source="9:0", name="Помидоры черри", quantity="300 г", recipe="Для пасты", checked=False),
        dict(id="2", source="10:0", name="Свиные рёбра", quantity="1,2 кг", recipe="Для запекания", checked=False),
        dict(id="3", source="9:3", name="Сливки", quantity="200 мл", recipe="Для пасты", checked=False),
        dict(id="4", source="1:0", name="Мука", quantity="400 г", recipe="Для хлеба", checked=False),
    ], ensure_ascii=False))
    string("journal", json.dumps([
        dict(id="1", recipeId=1, title="Белый хлеб", text="Хлеб получился идеальным", time=now),
    ], ensure_ascii=False))
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "run-as", PACKAGE, "mkdir", "-p", "shared_prefs")
    adb("shell", f"run-as {PACKAGE} sh -c 'cat > shared_prefs/chef.xml'", data=ET.tostring(prefs))


def open_app():
    adb("shell", "am", "start", "-W", "-n", COMPONENT)
    time.sleep(.5)


def capture(prefix, width, height):
    adb("shell", "wm", "size", f"{width}x{height}")
    adb("shell", "wm", "density", "320")
    fixture()
    open_app()
    screenshot(prefix + "-01-home")
    tap("Рецепты")
    screenshot(prefix + "-02-catalog")
    tap("Главная")
    tap("Готовить →")
    screenshot(prefix + "-03-recipe")
    tap("Начать готовить →")
    screenshot(prefix + "-04-cook")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    tap("Уведомления и таймеры")
    screenshot(prefix + "-05-timers")
    adb("shell", "input", "tap", str(width * 3 // 4), str(height - 82))
    screenshot(prefix + "-06-shopping")
    tap("План")
    screenshot(prefix + "-07-plan")
    tap("Профиль")
    screenshot(prefix + "-09-profile")
    tap("Главная")
    adb("shell", "input", "swipe", str(width // 2), str(height * 4 // 5),
        str(width // 2), str(height // 4), "450")
    tap("Калькулятор")
    tap("Белый хлеб на молоке в Kenwood BM450")
    screenshot(prefix + "-08-calculator")


OUTPUT.mkdir(parents=True, exist_ok=True)
capture("phone", 760, 1600)
capture("tablet", 1400, 2000)
