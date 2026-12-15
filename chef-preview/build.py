#!/usr/bin/env python3
"""Build a dedicated TEST origin, never a production deploy. No source mutation."""
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".chef-preview-dist"
EXPECTED = "feature/chef-pwa-parity"
branch = os.environ.get("BRANCH") or subprocess.check_output(
    ["git", "branch", "--show-current"], cwd=ROOT, text=True).strip()
if branch != EXPECTED and not (branch in ('feature/chef-art04-pwa', 'feature/chef-pwa-17-universal-routes', 'feature/chef-multi-family-pwa', 'feature/chef-pwa-06-integration', 'feature/chef-pwa-card-frames', 'feature/chef-pwa-catalog-parity', 'feature/chef-pwa-recipe-parity', 'feature/chef-pwa-method-parity', 'feature/chef-pwa-method-geometry', 'feature/chef-pwa-cooking-visual', 'feature/chef-pwa-16-quick-ingredients') and os.environ.get('CHEF_LOCAL_QA') == '1' and os.environ.get('GITHUB_ACTIONS') == 'true' and os.environ.get('NETLIFY') != 'true'):
    raise SystemExit(f"Refusing preview build from {branch!r}; expected {EXPECTED}")
sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
subprocess.run(["node", "chef/tests/bundle.cjs", "--check"], cwd=ROOT, check=True)
subprocess.run(["python3", "chef/tools/extract-home-android-frames.py"], cwd=ROOT, check=True)
if OUT.exists():
    shutil.rmtree(OUT)
app = OUT / "GNOME-Recipes" / "chef"
app.mkdir(parents=True)
public = app.parent
for file in ("index.html", "chef.css", "family-v2.css", "chef.js", "sw.js", "manifest.webmanifest"):
    shutil.copyfile(ROOT / "chef" / file, app / file)
# Stage02 runtime artwork only; no test sheet, archives or source tools.
for asset in re.findall(r"\x27\./(art/[^\x27]+)\x27", (ROOT / "chef/sw.js").read_text(encoding="utf-8")):
    assert (ROOT / "chef" / asset).is_file(), f"Required shell artwork missing: {asset}"
shutil.copytree(ROOT / "chef/art", app / "art")
# Public recipe sources, copied exactly. Never publish the repository root.
shutil.copyfile(ROOT / "data.json", public / "data.json")
catalog = json.loads((public / "data.json").read_text(encoding="utf-8"))
assert isinstance(catalog, list) and len(catalog) > 0
allowed = re.compile(r"[A-Za-z0-9_/-]+\.(?:webp|png|jpe?g)$", re.I)
count = 0
for folder in ("photos", "ingredients", "images", "product-icons"):
    src = ROOT / "recipes" / folder
    if not src.is_dir():
        continue
    for p in sorted(src.rglob("*")):
        relative = p.relative_to(ROOT).as_posix()
        if p.is_file() and not p.is_symlink() and allowed.fullmatch(relative):
            dest = public / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, dest)
            count += 1
assert count > 0, "missing recipe images"
for relative in ("download/chef.webp", "download/family-cooking.webp", "chef/family-dinner.webp"):
    p = ROOT / relative
    if p.is_file():
        dest = public / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dest)
assert (public / "download/chef.webp").is_file()
# Supply only the two public JSON tables needed by loadPhotos(), not the old app.
old = (ROOT / "index.html").read_text(encoding="utf-8")
data = re.search(r"\bDATA\s*=\s*(\[.*?\])\s*,META\s*=", old, re.S)
photos = re.search(r"\bPHOTOS\s*=\s*(\{[^}]+\})\s*,ICONS\s*=", old)
assert data and photos, "legacy photo table not found"
titles = [{"title": r["title"]} for r in json.loads(data.group(1))]
images = {str(k): v for k, v in json.loads(photos.group(1)).items()
          if isinstance(v, str) and re.fullmatch(r"data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+", v)}
assert images, "empty legacy photo table"
def safe_json(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
(public / "index.html").write_text(
    '<!doctype html><meta charset="utf-8"><title>GNOME CHEF TEST</title>'
    '<p><a href="./chef/">Открыть GNOME CHEF TEST</a></p>'
    '<script type="application/json">DATA = '+safe_json(titles)+
    ',META = {},PHOTOS = '+safe_json(images)+',ICONS = {}</script>',
    encoding="utf-8")
# Preserve original artwork; overlay only a prominent TEST badge on a derived icon.
original = Image.open(public / "download/chef.webp").convert("RGBA")
icon = ImageOps.contain(original, (512, 512), Image.Resampling.LANCZOS)
canvas = Image.new("RGBA", (512, 512), (246, 237, 218, 255))
canvas.alpha_composite(icon, ((512-icon.width)//2, (512-icon.height)//2))
draw = ImageDraw.Draw(canvas)
draw.rounded_rectangle((24, 374, 488, 490), radius=25, fill="#983d2f", outline="#fff4dd", width=5)
font = ImageFont.load_default(size=76)
draw.text((256, 432), "TEST", anchor="mm", font=font, fill="white", stroke_width=1)
for size in (180, 192, 512):
    canvas.convert("RGB").resize((size, size), Image.Resampling.LANCZOS).save(
        app / f"icon-test-{size}.png")
manifest = json.loads((app / "manifest.webmanifest").read_text(encoding="utf-8"))
manifest.update(name="GNOME CHEF TEST", short_name="CHEF TEST",
                description="Изолированный тестовый стенд GNOME CHEF",
                icons=[{"src": f"./icon-test-{size}.png", "sizes": f"{size}x{size}",
                        "type": "image/png", "purpose": "any"} for size in (192, 512)])
(app / "manifest.webmanifest").write_text(safe_json(manifest)+"\n", encoding="utf-8")
page = (app / "index.html").read_text(encoding="utf-8")
page = page.replace("connect-src 'self' https://xekbzeeiohkuboxveezn.supabase.co", "connect-src 'self'")
page = page.replace('content="GNOME CHEF"', 'content="GNOME CHEF TEST"')
page = page.replace("GNOME CHEF — семейная кулинарная книга", "GNOME CHEF TEST")
page = page.replace("<h1>GNOME CHEF</h1>", "<h1>GNOME CHEF TEST</h1>")
page = page.replace('rel="apple-touch-icon" href="../download/chef.webp"', 'rel="apple-touch-icon" href="./icon-test-180.png"')
page = page.replace('rel="icon" href="../download/chef.webp" type="image/webp"', 'rel="icon" href="./icon-test-192.png" type="image/png"')
page = re.sub(r'<meta (?:property|name)="(?:og:url|og:image|og:image:type|twitter:image)"[^>]*>', "", page)
page = page.replace("</head>", '<meta name="robots" content="noindex,nofollow"></head>')
page = page.replace('<main id="main">', '<section class="panel test-marker"><small>TEST · этап 06 · '+sha[:12]+' · семейный сервер отключён</small></section><main id="main">')
assert "supabase.co" not in page and "github.io" not in page
(app / "index.html").write_text(page, encoding="utf-8")
# Fail closed: no production endpoint/key in deployed bundle, no login UI or invitation.
js = (app / "chef.js").read_text(encoding="utf-8")
js, n = re.subn(r"const BASE='[^']+', KEY='[^']+';", "const BASE='', KEY='';", js)
assert n == 1, "unexpected API configuration"
sig = "async function request(path,{method='GET',body,token,prefer}={}){"
assert js.count(sig) == 1
js = js.replace(sig, sig+"throw Error('Семейный сервер отключён на TEST.');")
sig = "function familyPage(){if(page!=='family')return;"
assert js.count(sig) == 1
js = js.replace(sig, sig+"main.replaceChildren(el('h2','Семья — TEST'),panel(el('p','Рабочий аккаунт отключён. Для этапа 06 используйте локальные функции.')));return;")
js, n = re.subn(r"const incomingInvite=.*?;", "const incomingInvite=null;", js, count=1)
assert n == 1
assert not re.search(r"https?://[^'\"]*supabase\.co|sb_publishable_|sb_secret_", js)
(app / "chef.js").write_text(js, encoding="utf-8")
# Original service worker logic, separate origin. The test-specific shell is
# versioned by its source bytes to prevent mixed cached versions.
sw = (app / "sw.js").read_text(encoding="utf-8")
fingerprint = hashlib.sha256(b"\0".join((app / n).read_bytes() for n in
    ("index.html", "chef.js", "chef.css", "family-v2.css", "manifest.webmanifest", "sw.js",
     "icon-test-180.png", "icon-test-192.png", "icon-test-512.png")) + b"\0" + b"\0".join(p.read_bytes() for p in sorted((app / "art").rglob("*")) if p.is_file())).hexdigest()[:16]
sw, n = re.subn(r"const CACHE='[^']+', PUBLIC='[^']+';",
    f"const CACHE='gnome-chef-test-shell-{fingerprint}', PUBLIC='gnome-chef-test-public-{fingerprint}';", sw)
assert n == 1
# Do not intercept editor, other routes, queries or secrets; only add our local icon paths.
assert "const CORE=" in sw
sw = sw.replace("const OLD=[", "const OLD=[\'gnome-chef-test-shell-4b3c231c841776fb\',\'gnome-chef-test-public-4b3c231c841776fb\',", 1)
sw = sw.replace("const CORE=[", "const CORE=['./icon-test-180.png','./icon-test-192.png','./icon-test-512.png',")
(app / "sw.js").write_text(sw, encoding="utf-8")
# A small standalone landing page. Users may seed synthetic old localStorage on
# the first visit BEFORE opening the new app. No clearing of existing data.
(OUT / "index.html").write_text(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    '<meta name="robots" content="noindex,nofollow"><title>GNOME CHEF TEST</title><link rel="stylesheet" href="/GNOME-Recipes/chef/chef.css">'
    '<main><h1>GNOME CHEF TEST</h1><p>Изолированный стенд этапа 06. Рабочие аккаунты отключены.</p>'
    '<p><a href="/GNOME-Recipes/chef/">Открыть тестовое приложение</a></p>'
    '<p><a href="/GNOME-Recipes/seed.html">Подготовить тест миграции старых записей (до первого запуска)</a></p>'
    '<p>Сборка '+sha[:12]+'</p></main></html>', encoding="utf-8")
(public / "seed.html").write_text(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    '<meta name="robots" content="noindex,nofollow"><title>Тест миграции</title><link rel="stylesheet" href="./chef/chef.css">'
    '<script src="./seed.js" defer></script><main><h1>Тест миграции</h1><p>Записывает только искусственные старые данные в пустое тестовое хранилище. Существующие данные не изменяются.</p>'
    '<button id="seed">Подготовить тестовые записи</button><p id="result" role="status"></p><p><a href="./chef/">Открыть GNOME CHEF TEST</a></p></main></html>', encoding="utf-8")
shutil.copyfile(ROOT / "chef-preview/seed.js", public / "seed.js")
headers = """/*
  X-Robots-Tag: noindex, nofollow, noarchive
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'
/GNOME-Recipes/chef/*
  Cache-Control: no-cache
/GNOME-Recipes/chef/sw.js
  Cache-Control: no-store
"""
(OUT / "_headers").write_text(headers, encoding="utf-8")
(OUT / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")
(OUT / "build.json").write_text(json.dumps({"test": True, "branch": branch, "sha": sha,
    "shell": fingerprint, "public_recipe_count": len(catalog), "images": count,
    "production_api_enabled": False}, indent=2)+"\n", encoding="utf-8")
# Verify that exact catalog and icon paths are available, and no secret-bearing sources are published.
assert (public / "data.json").read_bytes() == (ROOT / "data.json").read_bytes()
assert manifest["id"] == manifest["scope"] == manifest["start_url"] == "./"
assert not any(p.name in (".git", ".env", "chef-android", "supabase", "ops") for p in OUT.rglob("*"))
subprocess.run(["node", "--check", str(app / "chef.js")], check=True)
subprocess.run(["node", "--check", str(app / "sw.js")], check=True)
subprocess.run(["node", "--check", str(public / "seed.js")], check=True)
print(f"TEST package ready: {sha}, {len(catalog)} public recipes, {count} images; API disabled.")
