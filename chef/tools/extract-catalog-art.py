#!/usr/bin/env python3
"""Exact Android catalog category artwork from the active chef-art-v1 runtime pack."""
import hashlib,io,json,subprocess,zipfile
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
REF="cdbed538cb66f019d5c33182f9bc21dbad555e7e"
ARCHIVE="chef-android/chef-art-v1.zip"
z=zipfile.ZipFile(io.BytesIO(subprocess.check_output(["git","show",REF+":"+ARCHIVE],cwd=ROOT)))
names=["breakfast","drinks","baking","main_dishes","soups","salads","meat","seafood","pasta","desserts","air_fryer","bread_maker","steamer","mixer","oven","frying_pan"]
rows=[]
for name in names:
    member="art/categories/"+name+".webp"
    raw=z.read(member)
    im=Image.open(io.BytesIO(raw))
    im.load()
    dest=ROOT/"chef/art"/("catalog-"+name+".webp")
    dest.write_bytes(raw)
    assert dest.read_bytes()==raw
    rows.append(dict(androidRef=REF,source=ARCHIVE+"!/"+member,webPath=str(dest.relative_to(ROOT)),sha256=hashlib.sha256(raw).hexdigest(),size=list(im.size)))
(ROOT/"docs/pwa/CATALOG-ANDROID-ASSETS.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print("Exact Android icons",len(rows))
