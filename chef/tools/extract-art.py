#!/usr/bin/env python3
"""Stage 02. Exact pinned Android artwork; never build or modify Android."""
import csv, hashlib, io, json, subprocess, zipfile
from pathlib import Path
from PIL import Image, ImageOps

ROOT=Path(__file__).resolve().parents[2]
REF="53887689c1c110941d6d7b78e24469df6750d9b2"
ANDROID="chef-android/"
TARGET=ROOT/"chef/art"
DOC=ROOT/"docs/pwa"
rows=[]
def read(path):
    return subprocess.check_output(["git","show",REF+":"+path],cwd=ROOT)
def sha(b): return hashlib.sha256(b).hexdigest()
def row(id,src,raw,dest="",out=None,px="",alpha="",screen="",license="Проект GNOME CHEF; внешняя лицензия не указана"):
    rows.append([id,src,len(raw),sha(raw),dest,sha(out) if out is not None else "",px,alpha,screen,license,REF])
packs={}
for name in ["chef-art-v1.zip","GNOME-CHEF-MASTER-UI-PACK-V1.0.zip","GNOME-CHEF-MASTER-UI-PACK-V1.1.zip","GNOME-CHEF-MASTER-UI-PACK-V1.2.zip","GNOME-CHEF-MY-RECIPES-ART-V1.0.zip","GNOME-CHEF-launcher-icons.zip"]:
    path=ANDROID+name;raw=read(path);z=zipfile.ZipFile(io.BytesIO(raw))
    assert z.testzip() is None
    if "MY-RECIPES" in name: assert sha(raw)=="d196e64318a1ee9fcc94f43eafa86a14c7ad6de6148225914eaf58e9d059e3a5"
    row(name,path,raw,screen="Проверен архив; целиком не публикуется")
    packs[name]=z
tree=subprocess.check_output(["git","ls-tree","-r","--name-only",REF,ANDROID+"app/src/main/assets"],cwd=ROOT,text=True).splitlines()
def source(id):
    suffix="art/"+id
    direct=ANDROID+"app/src/main/assets/"+suffix
    hits=[]
    if direct in tree: hits.append((direct,read(direct)))
    for pack,z in packs.items():
        for p in z.namelist():
            if p==suffix or p=="assets/"+suffix: hits.append((ANDROID+pack+"!/"+p,z.read(p)))
    if not hits: raise RuntimeError("Missing Android artwork: "+id)
    assert len({sha(b) for _,b in hits})==1, ("Conflicting artwork",id,[p for p,_ in hits])
    return hits[0]
def write(name,data):
    p=TARGET/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data);return "chef/art/"+name
def copy(id,dest,screen,trim=False):
    src,raw=source(id);im=Image.open(io.BytesIO(raw));im.load()
    box=im.convert("RGBA").getchannel("A").getbbox()
    assert box is not None,id
    out=raw
    if trim:
        im=im.convert("RGBA").crop(box);b=io.BytesIO();im.save(b,format="PNG");out=b.getvalue()
    path=write(dest,out)
    row(id,src,raw,path,out,f"{im.width}x{im.height}",str(box),screen)
    return im
copy("ui_v1/headers/home.webp","header-home.webp","Шапка №90")
copy("ui_v1/headers/profile.webp","header-profile.webp","Профиль")
paper=copy("decor/paper_main.webp","paper.webp","Фактура paperBackground()").convert("RGBA")
tile=Image.new("RGBA",(paper.width*2,paper.height*2))
tile.paste(paper,(0,0));tile.paste(ImageOps.mirror(paper),(paper.width,0))
tile.paste(ImageOps.flip(paper),(0,paper.height));tile.paste(ImageOps.flip(ImageOps.mirror(paper)),(paper.width,paper.height))
buf=io.BytesIO();tile.save(buf,format="PNG");out=buf.getvalue()
src,raw=source("decor/paper_main.webp");path=write("paper-mirror.png",out)
row("paper mirrored tile",src,raw,path,out,f"{tile.width}x{tile.height}",str(tile.getchannel("A").getbbox()),"Фактура; отражение без масштабирования")
for side in ("left","right"):
    copy("ui_v11/decor/heading_olive_"+side+".webp","olive-"+side+".png","Заголовок; удалены только прозрачные поля",True)
for icon in ("home","recipes","cook","plan","profile","shopping"):
    copy("ui_v1/icons/"+icon+".webp","nav-"+icon+".png","Навигация",True)
for icon in ("bell","settings","chef_hat"):
    copy("ui_v11/icons/"+icon+".webp",icon+".png","Круглая кнопка / шапка",True)
copy("ui_v11/decor/footer_divider.webp","footer-divider.png","Разделитель",True)
for pack,z in packs.items():
    for p in z.namelist():
        if p.endswith(".9.png") or ("launcher" in pack and p.endswith(".webp")):
            raw=z.read(p);im=Image.open(io.BytesIO(raw))
            row(p,ANDROID+pack+"!/"+p,raw,px=f"{im.width}x{im.height}",screen="Оригинал проверен; отдельный перенос экранов")
for p in ("MarckScript-Regular.ttf","MarckScript-OFL.txt"):
    src=ANDROID+"app/src/main/assets/fonts/"+p;raw=read(src);path=write(p,raw)
    row(p,src,raw,path,raw,screen="Семейная книга (11); компонент",license="SIL OFL 1.1")
for p in ("docs/timers-9.5/sprites.png","docs/timers-9.5/atlas.json"):
    raw=read(p);px=""
    if p.endswith(".png"):
        im=Image.open(io.BytesIO(raw));px=f"{im.width}x{im.height}"
    else: json.loads(raw)
    row(p,p,raw,px=px,screen="Проверен; отдельные таймеры этап 07")
for p in tree:
    if "/assets/art/" in p and p.endswith((".webp",".png")) and not any(p==r[1] for r in rows):
        raw=read(p);im=Image.open(io.BytesIO(raw));row(p.split("/assets/")[-1],p,raw,px=f"{im.width}x{im.height}",screen="Прямой ресурс проверен; перенос на соответствующем этапе")

# 04.0: exact active Android home assets; preserve prior rows and originals.
REF='ca3710b53eb4ef60e794fa4b7a57421c281ca511'
for name in list(packs):
    packs[name]=zipfile.ZipFile(io.BytesIO(read(ANDROID+name)))
tree=subprocess.check_output(['git','ls-tree','-r','--name-only',REF,ANDROID+'app/src/main/assets'],cwd=ROOT,text=True).splitlines()
copy("categories/soups.webp","home-soups.png","Главная 04.0",True)
copy("categories/main_dishes.webp","home-main-dishes.png","Главная 04.0",True)
copy("categories/salads.webp","home-salads.png","Главная 04.0",True)
copy("categories/baking.webp","home-baking.png","Главная 04.0",True)
copy("categories/desserts.webp","home-desserts.png","Главная 04.0",True)
copy("kitchen/cookbook.webp","home-cookbook.png","Главная 04.0",True)
copy("ui_v1/icons/timer.webp","home-timer.png","Главная 04.0",True)
copy("ui_v1/icons/pantry.webp","home-pantry.png","Главная 04.0",True)
copy("ui_v1/icons/calculator.webp","home-calculator.png","Главная 04.0",True)
copy("ui_v11/icons/action_next.webp","home-next.png","Главная 04.0",True)
copy("ui_v11/decor/featured_olive_pepper.webp","home-featured-olive.png","Главная 04.0",True)
copy("ui_v12/decor/timer_main_art.webp","home-timer-main.png","Главная 04.0",True)
copy("ui_v1/decor/family_notebook.webp","home-family.png","Главная 04.0",True)
copy("ui_v11/decor/footer_divider.webp","home-footer.png","Главная 04.0",True)
copy("ui_v12/icons/icon_timer_small.webp","home-timer-small.png","Главная 04.1",True)
copy("ui_v12/decor/profile_family_olive_left.webp","home-timer-olive-left.png","Главная 04.1",True)
copy("ui_v12/decor/timer_olive_corner.webp","home-timer-olive-right.png","Главная 04.1",True)
copy("ui_v11/decor/family_olive_corner.webp","home-family-olive.png","Главная 04.1",True)
# 05: exact quiet-kitchen gnome from pinned Android direct resource.
REF='e292920cc3c072d7817991b636ffb92e8f751cd5'
src=ANDROID+"app/src/main/assets/art/chef_guide/book.webp"
raw=read(src);im=Image.open(io.BytesIO(raw)).convert("RGBA");box=im.getchannel("A").getbbox()
assert box is not None
im=im.crop(box);buf=io.BytesIO();im.save(buf,format="PNG");out=buf.getvalue()
path=write("cook-quiet-gnome.png",out)
row("chef_guide/book.webp",src,raw,path,out,f"{im.width}x{im.height}",str(box),"Готовим 05; только alpha trim")
DOC.mkdir(parents=True,exist_ok=True)
with (DOC/"ASSETS-02.csv").open("w",encoding="utf-8",newline="") as out:
    w=csv.writer(out,delimiter=";");w.writerow(["Android ID","Оригинал","Bytes","SHA256 оригинала","Web path","SHA256 web","Размер px","Alpha bbox","Экран","Лицензия","Android SHA"]);w.writerows(rows)
print("ART02:",len(rows),"map rows;",len(list(TARGET.iterdir())),"web files")
