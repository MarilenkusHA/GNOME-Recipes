#!/usr/bin/env python3
"""Use native Android MethodArtwork paths, including its explicit fallbacks."""
import hashlib,io,json,subprocess,zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
ANDROID="chef-android/"
names=["knead_manual","knead_mixer","breadmaker","air_fryer","oven","frying_pan","multicooker","steamer","pot","grill","microwave","no_heat"]
packs=["chef-art-v1.zip","GNOME-CHEF-MASTER-UI-PACK-V1.0.zip","GNOME-CHEF-MASTER-UI-PACK-V1.1.zip","GNOME-CHEF-MASTER-UI-PACK-V1.2.zip","GNOME-CHEF-MY-RECIPES-ART-V1.0.zip"]
def get(path):return subprocess.check_output(["git","show",REF+":"+path],cwd=ROOT)
zips={n:zipfile.ZipFile(io.BytesIO(get(ANDROID+n))) for n in packs}
direct=set(subprocess.check_output(["git","ls-tree","-r","--name-only",REF,ANDROID+"app/src/main/assets"],cwd=ROOT,text=True).splitlines())
fallback={"knead_mixer":"mixer","breadmaker":"bread_maker","air_fryer":"air_fryer","oven":"oven","frying_pan":"frying_pan","steamer":"steamer"}
def source(key):
    for path in ["art/"+key+".webp","art/"+key+".png"]:
        d=ANDROID+"app/src/main/assets/"+path
        if d in direct:return d,get(d)
        for n,z in zips.items():
            for member in [path,"assets/"+path]:
                if member in z.namelist():return ANDROID+n+"!/"+member,z.read(member)
    return None
rows=[]
for name in names:
    hit=source("methods/"+name)
    if hit is None and name in fallback:hit=source("categories/"+fallback[name])
    if hit is None:raise RuntimeError("Missing original method art: "+name)
    src,raw=hit;im=Image.open(io.BytesIO(raw));im.load()
    dest=ROOT/"chef/art"/("method-"+name+".webp")
    dest.write_bytes(raw)
    rows.append(dict(sourceRef=REF,source=src,webPath=str(dest.relative_to(ROOT)),sha256=hashlib.sha256(raw).hexdigest(),size=list(im.size)))
(ROOT/"docs/pwa/METHOD-ANDROID-ASSETS.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("Exact method artwork:",len(rows))
